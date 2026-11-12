// Builds "open a draft" links for outreach emails. These only open a compose
// window — the app never sends email.
export const OUTLOOK_URL_LIMIT = 1800;

export interface DraftLinkInput {
  to?: string | null | undefined;
  subject: string;
  body: string;
}

export interface DraftLink {
  url: string;
  /** True when the body was left out because the link would be too long. */
  bodyOmitted: boolean;
}

function build(base: string, sep: string, { to, subject, body }: DraftLinkInput, includeBody: boolean) {
  const params = [`subject=${encodeURIComponent(subject)}`];
  if (includeBody) params.push(`body=${encodeURIComponent(body)}`);
  return `${base}${encodeURIComponent((to ?? "").trim())}${sep}${params.join("&")}`;
}

export function outlookComposeLink(input: DraftLinkInput): DraftLink {
  const base = "https://outlook.office.com/mail/deeplink/compose?to=";
  const full = build(base, "&", input, true);
  if (full.length <= OUTLOOK_URL_LIMIT) return { url: full, bodyOmitted: false };
  return { url: build(base, "&", input, false), bodyOmitted: true };
}

export function mailtoLink(input: DraftLinkInput): DraftLink {
  const full = build("mailto:", "?", input, true);
  if (full.length <= OUTLOOK_URL_LIMIT) return { url: full, bodyOmitted: false };
  return { url: build("mailto:", "?", input, false), bodyOmitted: true };
}
