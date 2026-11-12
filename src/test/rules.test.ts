import { describe, expect, it } from "vitest";
import { buildPublicPayload, groupByEmployer, requireConsent, scoreJob } from "@/lib/fit";
import { EMPTY_PROFILE } from "@/lib/types";

const profile = {
  ...EMPTY_PROFILE,
  target_titles: ["Chef de Partie", "Sous Chef"],
  locations: ["Cairns", "Port Douglas"],
  skills: ["fine dining", "menu planning"],
};

describe("consent", () => {
  it("refuses a candidate without the screened-and-authorised confirmation", () => {
    expect(() => requireConsent(false)).toThrow(/screened and has authorised/);
  });

  it("accepts the confirmation", () => {
    expect(() => requireConsent(true)).not.toThrow();
  });
});

describe("anonymised public payload", () => {
  it("contains the first name and never the surname, phone or email", () => {
    const payload = buildPublicPayload(
      { first_name: "Maria" },
      profile,
      "Maria is an experienced chef.",
      "Experienced chef de partie",
    );
    const json = JSON.stringify(payload);
    expect(payload.first_name).toBe("Maria");
    expect(json).not.toContain("Consuela");
    expect(json).not.toContain("0412");
    expect(json).not.toContain("@");
    expect(Object.keys(payload)).toEqual(["first_name", "headline", "summary", "details"]);
  });
});

describe("employer fit scoring", () => {
  const now = Date.parse("2026-11-07T00:00:00Z");

  it("ranks a matching title and location above an unrelated ad", () => {
    const good = scoreJob(
      { title: "Chef de Partie", company: "Oaks Resort", location: "Port Douglas QLD", created: "2026-11-06T00:00:00Z" },
      profile,
      now,
    );
    const bad = scoreJob(
      { title: "Accountant", company: "Bean Counters", location: "Brisbane QLD", created: "2026-09-01T00:00:00Z" },
      profile,
      now,
    );
    expect(good.score).toBeGreaterThan(bad.score);
    expect(good.reason).toContain("Chef de Partie");
    expect(good.reason).toContain("Port Douglas");
  });

  it("groups jobs by employer, keeping the best-scoring ad", () => {
    const grouped = groupByEmployer(
      [
        { title: "Kitchen Hand", company: "Oaks Resort", location: "Brisbane", created: "2026-10-01T00:00:00Z" },
        { title: "Chef de Partie", company: "Oaks Resort", location: "Port Douglas", created: "2026-11-06T00:00:00Z" },
        { title: "Sous Chef", company: "Sheraton", location: "Cairns", created: "2026-11-05T00:00:00Z" },
      ],
      profile,
      now,
    );
    expect(grouped).toHaveLength(2);
    const oaks = grouped.find((g) => g.company === "Oaks Resort");
    expect(oaks?.job.title).toBe("Chef de Partie");
  });
});

import { buildChatGptPrompt, buildClaudePrompt, chatgptUrl, parseEmployerLines } from "@/lib/claudePrompt";

describe("Claude employer prompt", () => {
  it("uses only first name and profile details", () => {
    const p = buildClaudePrompt({ firstName: "Sam", profile });
    expect(p).toContain("Candidate: Sam");
    expect(p).toContain("Chef de Partie");
    expect(p).toContain("Employer name | website or job ad link | one-line reason");
    expect(p).toContain("Existing client");
  });

  it("drops the existing-client step for ChatGPT but keeps the reply format", () => {
    const p = buildChatGptPrompt({ firstName: "Sam", profile });
    expect(p).not.toContain("Existing client");
    expect(p).not.toContain("Z Rec");
    expect(p).toContain("Candidate: Sam");
    expect(p).toContain("Employer name | website or job ad link | one-line reason");
    expect(p).toContain("1. Search the web");
    expect(p).toContain("2. Reply with a plain list");
    expect(chatgptUrl(p)).toBe(`https://chatgpt.com/?q=${encodeURIComponent(p)}`);
  });

  it("parses pasted lines, skipping blanks and tolerating missing fields", () => {
    const rows = parseEmployerLines("Oaks Resort | https://oaks.com | Hiring chefs\n\nSheraton\nCrystalbrook | Existing client, hires often");
    expect(rows).toEqual([
      { name: "Oaks Resort", link: "https://oaks.com", reason: "Hiring chefs" },
      { name: "Sheraton", link: "", reason: "" },
      { name: "Crystalbrook", link: "", reason: "Existing client, hires often" },
    ]);
  });
});

import { mailtoLink, outlookComposeLink, OUTLOOK_URL_LIMIT } from "@/lib/emailLinks";
import { buildChatGptPrompt as _gpt, buildClaudePrompt as _claude } from "@/lib/claudePrompt";

describe("open-draft links", () => {
  it("encodes subject and body, keeping line breaks as %0A", () => {
    const { url, bodyOmitted } = outlookComposeLink({ to: "jo@cafe.com.au", subject: "Chef & cook?", body: "Hi\nThere" });
    expect(bodyOmitted).toBe(false);
    expect(url).toBe("https://outlook.office.com/mail/deeplink/compose?to=jo%40cafe.com.au&subject=Chef%20%26%20cook%3F&body=Hi%0AThere");
  });
  it("leaves 'to' blank when the lead has no email", () => {
    expect(outlookComposeLink({ to: null, subject: "S", body: "B" }).url).toContain("compose?to=&subject=S");
    expect(mailtoLink({ to: "", subject: "S", body: "B" }).url).toBe("mailto:?subject=S&body=B");
  });
  it("drops the body but keeps the subject when the link would exceed ~1,800 chars", () => {
    const r = outlookComposeLink({ to: null, subject: "Intro", body: "x".repeat(2000) });
    expect(r.bodyOmitted).toBe(true);
    expect(r.url).not.toContain("body=");
    expect(r.url).toContain("subject=Intro");
    expect(r.url.length).toBeLessThanOrEqual(OUTLOOK_URL_LIMIT);
  });
});

describe("Exa instruction", () => {
  it("opens both prompts with the Exa instruction and keeps the reply format", () => {
    for (const p of [_claude, _gpt]) {
      const text = p({ firstName: "Sam", profile: { target_titles: ["Chef"], skills: [], locations: ["Cairns"], industries: [] } });
      expect(text.startsWith("If you have the Exa search tool connected")).toBe(true);
      expect(text).toContain("Employer name | website or job ad link | one-line reason");
    }
  });
});
