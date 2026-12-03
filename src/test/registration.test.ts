import { describe, expect, it } from "vitest";
import { ACKNOWLEDGEMENTS, REVIEW_STEP, authorityExpiry, answersSchema, blockedCompany, consentAcceptanceSchema, fileSchema, normaliseCompany, requiredFilesPresent, validateAnswers, VIDEO_BYTES, DOCUMENT_BYTES, type FileMetadata } from "@/lib/registration.shared";
import { buildClaudePrompt, buildChatGptPrompt } from "@/lib/claudePrompt";

import { validAnswers, validFiles } from "./registration-fixtures";

describe("registration consent", () => {
  it("requires agreement before accepting a typed full-name signature", () => {
    expect(consentAcceptanceSchema.safeParse({ agreed: false, typedName: "Alex Example", otherRoles: false, version: 1 }).success).toBe(false);
    expect(consentAcceptanceSchema.safeParse({ agreed: true, typedName: "Alex Example", otherRoles: false, version: 1 }).success).toBe(true);
  });
  it("requires the full name, not a blank or first-name-only signature", () => {
    expect(consentAcceptanceSchema.safeParse({ agreed: true, typedName: "Alex", otherRoles: false, version: 1 }).success).toBe(false);
  });
  it("keeps optional contact consent separate from service consent", () => {
    expect(consentAcceptanceSchema.parse({ agreed: true, typedName: "Alex Example", otherRoles: false, version: 3 }).otherRoles).toBe(false);
  });
});
describe("questionnaire validation", () => {
  it("accepts all requested answers with valid Australian options", () => expect(answersSchema.safeParse(validAnswers).success).toBe(true));
  it("treats the minimum assignment length as optional", () => {
    expect(validateAnswers({ ...validAnswers, employmentType: ["Fixed-term contract"] })).toBeNull();
  });
  it("requires visa type and expiry for visa holders", () => {
    expect(validateAnswers({ ...validAnswers, workRights: "Visa holder" })).toContain("Visa type");
    expect(validateAnswers({ ...validAnswers, workRights: "Visa holder", visa: "482" })).toContain("Visa expiry date");
  });
  it("requires licence type only when the candidate has a licence", () => {
    expect(validateAnswers({ ...validAnswers, driverLicence: "Yes" })).toContain("Licence type");
    expect(validateAnswers({ ...validAnswers, driverLicence: "Yes", licenceType: "C" })).toBeNull();
  });
  for (const key of ["dreamCompanies", "blockedCompanies"]) it(`limits ${key} to ten companies`, () => {
    expect(validateAnswers({ ...validAnswers, [key]: "A\nB\nC\nD\nE\nF\nG\nH\nI\nJ" })).toBeNull();
    expect(validateAnswers({ ...validAnswers, [key]: "A\nB\nC\nD\nE\nF\nG\nH\nI\nJ\nK" })).toContain("10 companies");
  });
  it("requires one of the three representation options", () => {
    expect(validateAnswers({ ...validAnswers, representation: "" })).toContain("Marketing approach");
    expect(validateAnswers({ ...validAnswers, representation: "Option D" })).toContain("valid option");
  });
  it("requires all six authority statements and a full-name signature", () => {
    expect(validateAnswers({ ...validAnswers, acknowledgements: ACKNOWLEDGEMENTS.slice(0, 5) })).toContain("tick every statement");
    expect(validateAnswers({ ...validAnswers, authoritySignature: "Alex" })).toContain("full name");
    expect(validateAnswers(validAnswers, REVIEW_STEP)).toBeNull();
  });
  it("sets the authority to expire after 90 days", () => {
    expect(authorityExpiry(new Date("2026-12-01T00:00:00Z"))).toBe("2027-03-01");
  });
  it("rejects invalid email and unexpected fields server-side", () => {
    expect(answersSchema.safeParse({ ...validAnswers, email: "bad" }).success).toBe(false);
    expect(answersSchema.safeParse({ ...validAnswers, unexpected: "payload" }).success).toBe(false);
  });
});
describe("required private files", () => {
  it("requires all three separate videos", () => {
    expect(requiredFilesPresent(validFiles)).toBe(true);
    for (const slot of ["video-1", "video-2", "video-3"]) expect(requiredFilesPresent(validFiles.filter(f => f.slot !== slot))).toBe(false);
  });
  it("requires a PDF or Word CV", () => {
    expect(requiredFilesPresent(validFiles.filter(f => f.slot !== "cv"))).toBe(false);
    for (const ext of ["pdf", "doc", "docx"]) expect(fileSchema.safeParse({ ...validFiles[3], name: `cv.${ext}` }).success).toBe(true);
    expect(fileSchema.safeParse({ ...validFiles[3], name: "cv.exe" }).success).toBe(false);
  });
  it("enforces the 120-second video limit", () => {
    expect(fileSchema.safeParse({ ...validFiles[0], duration: 120 }).success).toBe(true);
    expect(fileSchema.safeParse({ ...validFiles[0], duration: 120.01 }).success).toBe(false);
  });
  it("caps videos at 100 MB", () => {
    expect(fileSchema.safeParse({ ...validFiles[0], size: VIDEO_BYTES }).success).toBe(true);
    expect(fileSchema.safeParse({ ...validFiles[0], size: VIDEO_BYTES + 1 }).success).toBe(false);
  });
  it("caps documents at 20 MB", () => {
    expect(fileSchema.safeParse({ ...validFiles[3], size: DOCUMENT_BYTES }).success).toBe(true);
    expect(fileSchema.safeParse({ ...validFiles[3], size: DOCUMENT_BYTES + 1 }).success).toBe(false);
  });
  it("rejects duplicate slots and more than 20 supporting documents", () => {
    expect(requiredFilesPresent([...validFiles, validFiles[0] as FileMetadata])).toBe(false);
    const docs: FileMetadata[] = Array.from({ length: 21 }, (_, n) => ({ slot: `document-${n}`, name: "certificate.pdf", mime: "application/pdf", size: 100, type: "certification" }));
    expect(requiredFilesPresent([...validFiles, ...docs])).toBe(false);
  });
});
describe("do-not-contact protection", () => {
  it("matches case, punctuation and Pty Ltd variants without blocking unrelated names", () => {
    expect(normaliseCompany("THE Blocked Hotel Pty. Ltd.")).toBe("blocked hotel");
    expect(blockedCompany("BLOCKED HOTEL", ["Blocked Hotel Pty Ltd"])).toBe("Blocked Hotel Pty Ltd");
    expect(blockedCompany("Blocked Hotel Cairns", ["Blocked Hotel"])).toBe("Blocked Hotel");
    expect(blockedCompany("Other Hotel", ["Blocked Hotel"])).toBeUndefined();
    expect(blockedCompany("Foothotel", ["Hotel"])).toBeUndefined();
  });
  it("includes dream-company priorities and the do-not-contact list in both prompts, without private answers", () => {
    for (const builder of [buildClaudePrompt, buildChatGptPrompt]) {
      const prompt = builder({ firstName: "Alex", profile: { target_titles: ["Chef"], skills: ["Menu planning"], industries: ["Hospitality"], locations: ["Cairns"] }, dreamCompanies: ["Dream Resort"], doNotContact: [{ type: "employer", name: "Blocked Hotel", aliases: [], email: "", domain: "", note: "Current employer, confidential" }] });
      expect(prompt).toContain("Prioritise these if suitable: Dream Resort.");
      expect(prompt).toContain('DO NOT CONTACT (JSON list from screening): [{"type":"employer","name":"Blocked Hotel"');
      expect(prompt).not.toContain("Current employer, confidential");
      expect(prompt).not.toContain("alex@example.test");
      expect(prompt).not.toContain("$70,000");
      expect(prompt).toContain("reply with ONE fenced json block only");
    }
  });
});