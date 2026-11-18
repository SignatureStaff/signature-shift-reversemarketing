import { z } from "zod";

export const VIDEO_BUCKET = "candidate-registration-videos";
export const DOCUMENT_BUCKET = "candidate-registration-documents";
export const VIDEO_SECONDS = 120;
export const VIDEO_BYTES = 100 * 1024 * 1024;
export const DOCUMENT_BYTES = 20 * 1024 * 1024;
export const ATTEMPTS_PER_HOUR = 5;
export const DEFAULT_PRIVACY_URL = "https://www.signaturestaff.com.au";
export const DEFAULT_CONSENT = `Your privacy and consent
Signature Staff offers this reverse marketing service free of charge. By registering, you choose to give us your information so we can present you to potential employers.

What we collect: your questionnaire answers, video recordings, CV, certifications and licences, and any other details you provide.

Why we collect it: to prepare your candidate profile and market you to suitable employers.

Who sees what: employers first receive an anonymised brief that does not include your name or contact details. Your video and contact details will only be shared with prospective employers who request them through Signature Staff's recruitment services. We will never approach the companies you ask us not to contact.

Your choices: you can ask us to update your information, pause your profile, or withdraw and have your information deleted at any time by contacting us on (07) 4050 3888 or info@signaturestaff.com.au.

Your information is stored securely and handled in line with our Privacy Policy.`;
export const VIDEO_QUESTIONS = [
  "Please tell us about yourself and why you are seeking a new position.",
  "What do you consider important to you and why?",
  "How would your last manager describe you?",
] as const;
export const STEP_NAMES = ["Privacy and consent", "Your details", "Role and work preferences", "Companies", "Accomplishments", "Remuneration", "Video questions", "Documents", "Review and submit"];

export type Field = { key: string; label: string; type?: "email" | "tel" | "url" | "date" | "textarea" | "select" | "multi" | "companies"; options?: string[]; required?: boolean; when?: [string, string] };
export const QUESTIONNAIRE: Record<number, Field[]> = {
  1: [
    { key: "firstName", label: "First name", required: true }, { key: "surname", label: "Surname", required: true },
    { key: "email", label: "Email", type: "email", required: true }, { key: "mobile", label: "Mobile", type: "tel", required: true },
    { key: "city", label: "Current suburb/city", required: true }, { key: "state", label: "State", type: "select", required: true, options: ["QLD", "NSW", "VIC", "SA", "WA", "TAS", "ACT", "NT"] },
    { key: "linkedin", label: "LinkedIn profile URL (optional)", type: "url" },
    { key: "heardFrom", label: "How did you hear about Signature Staff?", type: "select", required: true, options: ["Website", "Google", "LinkedIn", "Seek", "Referral", "Social media", "Other"] },
  ],
  2: [
    { key: "idealRoles", label: "Ideal roles/titles sought", type: "textarea", required: true },
    { key: "employmentType", label: "Employment type", type: "multi", required: true, options: ["Full-time", "Part-time", "Casual", "Contract/temp"] },
    { key: "minimumTerm", label: "Minimum contract/temp term", required: true, when: ["employmentType", "Contract/temp"] },
    { key: "workArrangement", label: "Work arrangement", type: "multi", required: true, options: ["On-site", "Hybrid", "Remote"] },
    { key: "locationFlexibility", label: "Location flexibility", type: "multi", required: true, options: ["Local only", "FIFO", "Relocate within state", "Relocate interstate", "Overseas"] },
    { key: "workRights", label: "Work rights", type: "select", required: true, options: ["Australian citizen", "Permanent resident", "Visa holder"] },
    { key: "visa", label: "Which visa?", required: true, when: ["workRights", "Visa holder"] },
    { key: "visaExpiry", label: "Visa expiry", type: "date", required: true, when: ["workRights", "Visa holder"] },
    { key: "noticePeriod", label: "Notice period", required: true }, { key: "earliestStart", label: "Earliest start date", type: "date", required: true },
    { key: "driverLicence", label: "Driver's licence", type: "select", required: true, options: ["Yes", "No"] },
    { key: "licenceType", label: "Licence type", required: true, when: ["driverLicence", "Yes"] },
    { key: "ownVehicle", label: "Own vehicle", type: "select", required: true, options: ["Yes", "No"] },
    { key: "qualification", label: "Highest qualification", required: true }, { key: "skills", label: "Key skills, software and systems", type: "textarea", required: true },
  ],
  3: [
    { key: "dreamCompanies", label: "Companies you would love to work for (up to 5)", type: "companies" },
    { key: "blockedCompanies", label: "Companies NOT to contact (up to 5)", type: "companies" },
    { key: "applications", label: "Companies already considering you or you have applied to", type: "textarea" },
    { key: "agencies", label: "Recruitment agencies you are actively registered with", type: "textarea" },
  ],
  4: [
    { key: "saveMoney", label: "How do you save your company money?", type: "textarea", required: true },
    { key: "makeMoney", label: "How do you make your company money?", type: "textarea", required: true },
    { key: "improveProcesses", label: "How do you personally improve processes and procedures?", type: "textarea", required: true },
  ],
  5: [
    { key: "currentPackage", label: "Current annual remuneration and benefits (total remuneration package), itemised", type: "textarea", required: true },
    { key: "expectedPackage", label: "Expected package for a new role", type: "textarea", required: true },
    { key: "acceptableRange", label: "The remuneration range you will accept", required: true },
  ],
};
export type Answers = Record<string, string | string[]>;
export function fieldVisible(field: Field, answers: Answers) {
  if (!field.when) return true;
  const [key, value] = field.when;
  const selected = answers[key];
  return Array.isArray(selected) ? selected.includes(value) : selected === value;
}
export function companyLines(value: string | string[] | undefined): string[] {
  return (Array.isArray(value) ? value : (value ?? "").split(/\r?\n/)).map(s => s.trim()).filter(Boolean);
}
export function validateAnswers(answers: Answers, step?: number): string | null {
  for (const [number, fields] of Object.entries(QUESTIONNAIRE)) {
    if (step !== undefined && Number(number) !== step) continue;
    for (const field of fields) {
      if (!fieldVisible(field, answers)) continue;
      const value = answers[field.key];
      if (value !== undefined && field.type !== "multi" && Array.isArray(value)) return `Enter a single answer for ${field.label}.`;
      if (value !== undefined && field.type === "multi" && !Array.isArray(value)) return `Choose options for ${field.label}.`;
      const entries = Array.isArray(value) ? value : [value ?? ""];
      if (field.required && !entries.some(v => v.trim())) return `Please complete: ${field.label}.`;
      if (field.options && entries.some(v => v && !field.options?.includes(v))) return `Choose a valid option for ${field.label}.`;
      if (field.type === "companies" && companyLines(value).length > 5) return "Enter no more than 5 companies in each list.";
      if (field.type === "email" && !z.string().email().safeParse(value).success) return "Enter a valid email address.";
      if (field.type === "tel" && !/^[+()\d\s-]{8,25}$/.test(String(value ?? ""))) return "Enter a valid mobile number.";
      if (field.type === "url" && value && !z.string().url().safeParse(value).success) return "Enter a full LinkedIn URL.";
      if (field.type === "url" && value && !/^https?:\/\//i.test(String(value))) return "Use an HTTPS or HTTP URL.";
      if (field.type === "date" && value && (!/^\d{4}-\d{2}-\d{2}$/.test(String(value)) || !Number.isFinite(Date.parse(String(value))))) return `Enter a valid date for ${field.label}.`;
    }
  }
  return null;
}
export const answersSchema = z.record(z.union([z.string().trim().max(4000), z.array(z.string().trim().max(200)).max(10)])).superRefine((a, ctx) => {
  const error = validateAnswers(a);
  if (error) ctx.addIssue({ code: z.ZodIssueCode.custom, message: error });
  const keys = new Set(Object.values(QUESTIONNAIRE).flat().map(f => f.key));
  if (Object.keys(a).some(key => !keys.has(key))) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Unexpected questionnaire field." });
});
export const consentAcceptanceSchema = z.object({ agreed: z.literal(true), typedName: z.string().trim().min(3).max(200).refine(v => v.split(/\s+/).length >= 2, "Type your full name."), otherRoles: z.boolean(), version: z.number().int().positive() });
export const fileSchema = z.object({
  slot: z.string().regex(/^(video-[123]|cv|document-\d{1,2})$/), name: z.string().trim().min(1).max(200),
  mime: z.string().max(100), size: z.number().int().positive(), duration: z.number().positive().max(VIDEO_SECONDS).optional(),
  type: z.enum(["video", "cv", "certification", "licence", "other"]), expiry: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
}).superRefine((file, ctx) => {
  const video = file.slot.startsWith("video-");
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (file.slot.startsWith("document-") && Number(file.slot.split("-")[1]) >= 20) ctx.addIssue({ code: "custom", message: "Upload no more than 20 supporting documents." });
  if (video && (file.type !== "video" || !file.duration || !["mp4", "webm", "mov", "m4v", "ogv"].includes(extension))) ctx.addIssue({ code: "custom", message: "Choose a supported video no longer than 2 minutes." });
  if (file.slot === "cv" && (file.type !== "cv" || !["pdf", "doc", "docx"].includes(extension))) ctx.addIssue({ code: "custom", message: "Upload a PDF or Word CV." });
  if (file.slot.startsWith("document-") && (!["pdf", "doc", "docx", "jpg", "jpeg", "png"].includes(extension) || !["certification", "licence", "other"].includes(file.type))) ctx.addIssue({ code: "custom", message: "Choose a PDF, Word or image document and its type." });
  if (file.size > (video ? VIDEO_BYTES : DOCUMENT_BYTES)) ctx.addIssue({ code: "custom", message: video ? "Videos must be 100 MB or less." : "Documents must be 20 MB or less." });
});
export type FileMetadata = z.infer<typeof fileSchema>;
export function requiredFilesPresent(files: FileMetadata[]): boolean {
  return ["video-1", "video-2", "video-3", "cv"].every(slot => files.some(f => f.slot === slot)) && files.length <= 24 && new Set(files.map(f => f.slot)).size === files.length;
}
export function normaliseCompany(name: string): string {
  return name.toLowerCase().replace(/&/g, " and ").replace(/\b(proprietary|pty|limited|ltd|incorporated|inc|the)\b/g, " ").replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
}
export function blockedCompany(name: string, blocked: string[]): string | undefined {
  const normal = normaliseCompany(name);
  if (!normal) return undefined;
  return blocked.find(item => {
    const target = normaliseCompany(item);
    return Boolean(target) && (normal === target || (` ${normal} `).includes(` ${target} `) || (` ${target} `).includes(` ${normal} `));
  });
}
export type ConsentVersion = { version: number; text: string; privacy_url: string; created_at: string };
export type RegistrationFile = FileMetadata & { bucket: string; path: string; candidate_id: string | null };
export type RegistrationConsent = { candidate_id: string; version: number; text: string; typed_name: string; other_roles: boolean; accepted_at: string; ip: string | null; user_agent: string | null };