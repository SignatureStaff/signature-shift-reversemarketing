import type { Settings } from "./types";
import { HOUR, formatWhen, isoDate } from "./time";
import { APPROVAL_STEP, CCC_STEP, SIGNUP_STEP, scrub } from "./roles";

export const firstNameOf = (first: string) => first.trim().split(/\s+/)[0] ?? "";

/**
 * The venue name used in texts and job briefs: client first, then site
 * ("Pullman Cairns International – Kitchen", "Eureka Holdings – Townsville Lakes Holiday Park").
 * Just the client when the site only repeats it ("Cairns Harbour Lights Site").
 */
export function venueName(clientName: string, siteName: string | null | undefined): string {
  const site = (siteName ?? "").trim();
  const client = (clientName ?? "").trim();
  if (!site) return client;
  if (!client) return site;
  if (site.toLowerCase().includes(client.toLowerCase())) return client;
  return `${client} – ${site}`;
}

export function readyText(
  first: string,
  shift: { role: string; site_name: string; start: number; end: number },
  settings: Settings,
): string {
  const len = (shift.end - shift.start) / HOUR;
  const brk = len > settings.break_after_hours ? ` (includes a ${settings.break_minutes}-min unpaid break)` : "";
  return scrub(
    `Hi ${firstNameOf(first)}, it's Signature Staff. We have a ${shift.role} shift at ${shift.site_name} on ${formatWhen(shift.start, shift.end)}${brk}. Are you available? Reply YES and we'll confirm.`,
  );
}

/** Lower-case ordinary words but keep acronyms such as RSA, RMLV, ABN. */
function softLower(s: string): string {
  return s
    .split(/(\s+)/)
    .map((w) => (/^[A-Z0-9&]{2,}$/.test(w) ? w : w.toLowerCase()))
    .join("");
}

export function stepToAction(step: string): string | null {
  if (step === APPROVAL_STEP) return null;
  if (step === CCC_STEP) return "make sure every document is current and on file";
  if (step === SIGNUP_STEP) return "sign up";
  // Contracts aren't signed in the app yet: we send them through JobAdder, so a text never asks for one.
  if (/contract/i.test(step)) return null;
  const m = /^(Upload|Complete):\s*(.+)$/i.exec(step);
  if (m) return `${(m[1] ?? "").toLowerCase() === "upload" ? "upload your" : "complete"} ${softLower(m[2] ?? "")}`;
  return softLower(step.charAt(0)) + step.slice(1);
}

function joinAnd(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

export const APPLE_APP_LINK = "https://apps.apple.com/au/app/signature-staff-workforce/id6756941622";
export const ANDROID_APP_LINK =
  "https://play.google.com/store/apps/details?id=com.zrec.signaturestaff.worker.prod.android&hl=en_AU";
export const QUICK_GUIDE_LINK = "https://bit.ly/SS_QuickGuide";

/** JobAdder lead (not in the app yet): the shift, then how to download the app and get started. */
export function leadText(first: string, shift: { role: string; site_name: string; start: number; end: number }): string {
  return scrub(
    [
      `Hi ${firstNameOf(first)}, it's Signature Staff. We have a ${shift.role} shift at ${shift.site_name} on ${formatWhen(shift.start, shift.end)}.`,
      `Below is the link for our app where we can add you into the shifts. If you have issues attaching your documents in the "upload section" please take a screen shot of said document and upload it via your gallery.`,
      "Please click on the below app links to download:",
      `1. Apple Candidate App Link (${APPLE_APP_LINK})`,
      `2. Google Play Store App Link - Android (${ANDROID_APP_LINK})`,
      `📖 Your quick start guide\nTo make onboarding easy, we’ve created a step-by-step user guide:\n👉 ${QUICK_GUIDE_LINK}`,
    ].join("\n\n"),
  );
}

/**
 * Nudge for someone in the app but not yet approved, about one specific shift. Never promises a booking and
 * never asks for a contract to be signed in the app (contracts go out through JobAdder).
 * Same shape every time; only the middle sentence changes:
 * - Profile at 100%: the final stage is signing documents, including the casual employment contract.
 * - Below 100%: finish onboarding in the Signature Staff App.
 */
export function onboardingText(
  first: string,
  shift: { role: string; site_name: string; start: number; end: number },
  steps: string[],
  opts: { profileComplete?: boolean } = {},
): string {
  const intro = `Hi ${firstNameOf(first)}, it's Signature Staff. We have a ${shift.role} shift at ${shift.site_name} on ${formatWhen(shift.start, shift.end)}.`;
  const middle = opts.profileComplete
    ? "The final stage before we can approve your account in the app is to sign some documents, including your casual employment contract, so you can claim shifts like this."
    : "Finish your onboarding in the Signature Staff App so you can claim shifts like this.";
  return scrub(`${intro} ${middle} Reply here for the next steps. Thanks, Signature Staff.`);
}

const q = (v: string) => `"${v.replace(/"/g, '""')}"`;

export function buildCsv(rows: { group: string; name: string; phone: string; text: string }[]): string {
  const lines = [["Group", "Name", "Phone", "Text"].join(",")];
  for (const r of rows) lines.push([r.group, r.name, r.phone, r.text].map((v) => q(scrub(v))).join(","));
  return lines.join("\r\n") + "\r\n";
}

export function csvFileName(role: string, start: number): string {
  const slug = role
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `texts-${slug}-${isoDate(start)}.csv`;
}

/**
 * A phone number for an sms: link: digits only, Australian 04xx… mobiles as +614…
 * Returns null when there's nothing usable (no Text button then).
 */
export function smsNumber(phone: string | null | undefined): string | null {
  const raw = String(phone ?? "").trim();
  const plus = raw.startsWith("+");
  const digits = raw.replace(/\D/g, "");
  if (digits.length < 8) return null;
  if (plus) return `+${digits}`;
  if (/^0\d{9}$/.test(digits)) return `+61${digits.slice(1)}`;
  if (/^61\d{9}$/.test(digits)) return `+${digits}`;
  return digits;
}

/**
 * sms: link that opens the phone's Messages app with the number in To and the draft
 * filled in. It never sends: the person presses Send themselves. "?&body=" works on
 * both iPhone and Android.
 */
export function smsHref(phone: string | null | undefined, body: string): string | null {
  const to = smsNumber(phone);
  if (!to) return null;
  return `sms:${to}?&body=${encodeURIComponent(scrub(body))}`;
}
