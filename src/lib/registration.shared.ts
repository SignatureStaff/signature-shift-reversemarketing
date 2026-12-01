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
// Mirrors the "Candidate Reverse Marketing Profile" Word questionnaire (sections 1–9),
// plus the online-only extras: how they heard about us, money/process questions, videos and uploads.
export const STEP_NAMES = [
  "Privacy and consent", "Your details", "Your ideal opportunity", "Location, availability and work rights",
  "Qualifications and capability", "Career achievements", "Career motivation and remuneration",
  "Employer approach and conflicts", "How may we represent you?", "Video questions", "Documents", "Review, authority and submit",
];
export const QUESTION_STEPS = [1, 2, 3, 4, 5, 6, 7, 8] as const;
export const VIDEO_STEP = 9;
export const DOCUMENT_STEP = 10;
export const REVIEW_STEP = 11;
export const MAX_COMPANIES = 10;
export const AUTHORITY_DAYS = 90;
export const REPRESENTATION_OPTIONS = [
  "Option A - Anonymous first: Share a de-identified summary initially. Release my name and CV only after I approve the employer.",
  "Option B - Approval each time: Obtain my approval before contacting or identifying me to every prospective employer.",
  "Option C - General authority: Contact suitable prospective employers and provide my name and CV, excluding the restrictions listed above.",
];
export const ACKNOWLEDGEMENTS = [
  "I confirm that the information I have provided is accurate to the best of my knowledge.",
  "I authorise Signature Staff to use this information to assess opportunities and prepare a candidate marketing profile.",
  "I authorise Signature Staff to approach prospective employers in accordance with the representation option I selected above.",
  "I understand that my information may be shared with relevant employers or recruitment partners where necessary to explore a suitable opportunity.",
  "I understand that Signature Staff does not guarantee employer interest, interviews or employment.",
  `This authority remains valid for ${AUTHORITY_DAYS} days from today. I may withdraw it earlier by notifying Signature Staff in writing.`,
];

export type Field = {
  key: string; label: string; hint?: string;
  type?: "email" | "tel" | "url" | "date" | "textarea" | "select" | "multi" | "radio" | "companies";
  options?: string[]; required?: boolean; when?: [string, string]; allRequired?: boolean;
};
const achievementHint = "What was the situation, what did you do, and what result did you achieve? Use figures, percentages, timeframes or scale where possible.";
export const QUESTIONNAIRE: Record<number, Field[]> = {
  1: [
    { key: "firstName", label: "First name", required: true }, { key: "surname", label: "Surname", required: true },
    { key: "preferredName", label: "Preferred name" },
    { key: "mobile", label: "Mobile number", type: "tel", required: true }, { key: "email", label: "Email address", type: "email", required: true },
    { key: "city", label: "Current suburb / location", required: true }, { key: "state", label: "State", type: "select", required: true, options: ["QLD", "NSW", "VIC", "SA", "WA", "TAS", "ACT", "NT"] },
    { key: "linkedin", label: "LinkedIn profile URL", type: "url" },
    { key: "currentTitle", label: "Current job title" }, { key: "currentEmployer", label: "Current employer and industry" },
    { key: "heardFrom", label: "How did you hear about Signature Staff?", type: "select", required: true, options: ["Website", "Google", "LinkedIn", "Seek", "Referral", "Social media", "Other"] },
    { key: "professionalSummary", label: "Professional summary", hint: "In 3–5 sentences, describe your experience, level of responsibility and strongest capabilities.", type: "textarea", required: true },
  ],
  2: [
    { key: "idealRoles", label: "Preferred role titles", hint: "Include alternative titles you would genuinely consider.", type: "textarea", required: true },
    { key: "preferredIndustries", label: "Preferred industries" },
    { key: "organisationTypes", label: "Preferred organisation types", hint: "For example: private business, corporate, government, not-for-profit or family-owned." },
    { key: "employmentType", label: "Employment types you will consider", type: "multi", required: true, options: ["Permanent full-time", "Permanent part-time", "Casual", "Fixed-term contract", "Temporary assignment", "Consulting / contracting"] },
    { key: "workArrangement", label: "Work arrangement", type: "multi", required: true, options: ["On-site", "Hybrid", "Remote"] },
    { key: "preferredHours", label: "Preferred hours / roster" }, { key: "minimumTerm", label: "Minimum acceptable assignment length" },
    { key: "culture", label: "Preferred workplace culture and management style", type: "textarea" },
    { key: "nonNegotiables", label: "Role requirements and non-negotiables", hint: "Include duties, roster arrangements, travel limits or conditions you would not accept.", type: "textarea" },
  ],
  3: [
    { key: "earliestStart", label: "Earliest commencement date", type: "date", required: true }, { key: "noticePeriod", label: "Notice period", required: true },
    { key: "locationFlexibility", label: "Location flexibility", type: "multi", required: true, options: ["Local only", "Travel", "DIDO", "FIFO", "Relocate within state", "Relocate interstate", "Overseas"] },
    { key: "preferredLocations", label: "Preferred locations and travel details", hint: "State preferred locations and any limits on travel, DIDO, FIFO or relocation.", type: "textarea" },
    { key: "workRights", label: "Australian work rights", type: "select", required: true, options: ["Australian citizen", "Permanent resident", "Visa holder"] },
    { key: "visa", label: "Visa type", required: true, when: ["workRights", "Visa holder"] },
    { key: "visaExpiry", label: "Visa expiry date", type: "date", required: true, when: ["workRights", "Visa holder"] },
    { key: "driverLicence", label: "Driver's licence", type: "select", required: true, options: ["Yes", "No"] },
    { key: "licenceType", label: "Licence type", required: true, when: ["driverLicence", "Yes"] },
    { key: "ownVehicle", label: "Own vehicle", type: "select", required: true, options: ["Yes", "No"] },
    { key: "interviewAvailability", label: "Availability for interviews" },
  ],
  4: [
    { key: "qualification", label: "Highest qualification", required: true },
    { key: "qualificationsDetail", label: "Qualifications, licences, tickets and clearances", hint: "Include expiry dates where relevant.", type: "textarea" },
    { key: "skills", label: "Systems, software, equipment and technical skills", type: "textarea", required: true },
    { key: "leadership", label: "Leadership and scope of responsibility", hint: "Include team size, budgets, sites, customers, projects or operational volume managed.", type: "textarea" },
    { key: "coreStrengths", label: "Core strengths", hint: "List 5–8 capabilities most relevant to your target roles.", type: "textarea", required: true },
  ],
  5: [
    { key: "achievement1", label: "Achievement 1", hint: achievementHint, type: "textarea", required: true },
    { key: "achievement2", label: "Achievement 2", hint: achievementHint, type: "textarea", required: true },
    { key: "achievement3", label: "Achievement 3", hint: achievementHint, type: "textarea" },
    { key: "achievement4", label: "Achievement 4", hint: achievementHint, type: "textarea" },
    { key: "saveMoney", label: "How do you save your company money?", type: "textarea" },
    { key: "makeMoney", label: "How do you make your company money?", type: "textarea" },
    { key: "improveProcesses", label: "How do you personally improve processes and procedures?", type: "textarea" },
    { key: "recognition", label: "Professional recognition or feedback", hint: "Include awards, promotions, client feedback or recurring strengths identified by managers and colleagues.", type: "textarea" },
    { key: "differentiator", label: "What differentiates you from candidates with similar experience?", type: "textarea", required: true },
  ],
  6: [
    { key: "motivation", label: "Why are you considering a new opportunity?", hint: "Keep this factual and professional.", type: "textarea", required: true },
    { key: "currentPackage", label: "Current remuneration and benefits", hint: "Include base salary or hourly rate, superannuation, bonuses, allowances, vehicle, accommodation or other benefits.", type: "textarea", required: true },
    { key: "expectedPackage", label: "Target remuneration", hint: "State whether superannuation is included.", required: true },
    { key: "acceptableRange", label: "Minimum package you would realistically accept", required: true },
    { key: "importantBenefits", label: "Benefits or conditions that are important to you", type: "textarea" },
  ],
  7: [
    { key: "dreamCompanies", label: "Preferred employers or organisations", hint: `List up to ${MAX_COMPANIES}, one per line. Add any particular interest if helpful.`, type: "companies" },
    { key: "blockedCompanies", label: "Employers Signature Staff must not contact", hint: `Include your current employer, related companies or confidential exclusions. Up to ${MAX_COMPANIES}, one per line.`, type: "companies" },
    { key: "applications", label: "Organisations you have applied to or spoken with during the past 12 months", hint: "Include the role, approximate date and whether you applied directly or through an agency.", type: "textarea" },
    { key: "agencies", label: "Recruitment agencies currently representing you", type: "textarea" },
    { key: "conflicts", label: "Other confidentiality concerns or potential conflicts", type: "textarea" },
  ],
  8: [
    { key: "representation", label: "Marketing approach", hint: "Select one. Signature Staff will respect the option you choose.", type: "radio", required: true, options: REPRESENTATION_OPTIONS },
    { key: "representationNotes", label: "Additional instructions about how you may represent me", type: "textarea" },
  ],
};
/** Section 9 of the Word form: shown on the review step, all six ticks plus a typed signature are required. */
export const AUTHORITY_FIELDS: Field[] = [
  { key: "acknowledgements", label: "Candidate authority and acknowledgement", type: "multi", required: true, allRequired: true, options: ACKNOWLEDGEMENTS },
  { key: "authoritySignature", label: "Type your full name as your signature", required: true },
];
export const ALL_FIELDS: Field[] = [...Object.values(QUESTIONNAIRE).flat(), ...AUTHORITY_FIELDS];
export function authorityExpiry(from: Date): string {
  return new Date(from.getTime() + AUTHORITY_DAYS * 86_400_000).toISOString().slice(0, 10);
}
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
  const groups: [number, Field[]][] = [...Object.entries(QUESTIONNAIRE).map(([n, f]) => [Number(n), f] as [number, Field[]]), [REVIEW_STEP, AUTHORITY_FIELDS]];
  for (const [number, fields] of groups) {
    if (step !== undefined && number !== step) continue;
    for (const field of fields) {
      if (!fieldVisible(field, answers)) continue;
      const value = answers[field.key];
      if (value !== undefined && field.type !== "multi" && Array.isArray(value)) return `Enter a single answer for ${field.label}.`;
      if (value !== undefined && field.type === "multi" && !Array.isArray(value)) return `Choose options for ${field.label}.`;
      const entries = Array.isArray(value) ? value : [value ?? ""];
      if (field.required && !entries.some(v => v.trim())) return `Please complete: ${field.label}.`;
      if (field.options && entries.some(v => v && !field.options?.includes(v))) return `Choose a valid option for ${field.label}.`;
      if (field.allRequired && field.options?.some(option => !entries.includes(option))) return `Please tick every statement under ${field.label}.`;
      if (field.key === "authoritySignature" && value && String(value).trim().split(/\s+/).length < 2) return "Type your full name (first name and surname) as your signature.";
      if (field.type === "companies" && companyLines(value).length > MAX_COMPANIES) return `Enter no more than ${MAX_COMPANIES} companies in each list.`;
      if (field.type === "email" && !z.string().email().safeParse(value).success) return "Enter a valid email address.";
      if (field.type === "tel" && !/^[+()\d\s-]{8,25}$/.test(String(value ?? ""))) return "Enter a valid mobile number.";
      if (field.type === "url" && value && !z.string().url().safeParse(value).success) return "Enter a full LinkedIn URL.";
      if (field.type === "url" && value && !/^https?:\/\//i.test(String(value))) return "Use an HTTPS or HTTP URL.";
      if (field.type === "date" && value && (!/^\d{4}-\d{2}-\d{2}$/.test(String(value)) || !Number.isFinite(Date.parse(String(value))))) return `Enter a valid date for ${field.label}.`;
    }
  }
  return null;
}
export const answersSchema = z.record(z.union([z.string().trim().max(4000), z.array(z.string().trim().max(300)).max(10)])).superRefine((a, ctx) => {
  const error = validateAnswers(a);
  if (error) ctx.addIssue({ code: z.ZodIssueCode.custom, message: error });
  const keys = new Set(ALL_FIELDS.map(f => f.key));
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