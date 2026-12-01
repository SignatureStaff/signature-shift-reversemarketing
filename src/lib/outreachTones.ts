/** Tone presets for outreach drafts. Fees vary by position, so no draft may quote a fee or percentage. */
export const OUTREACH_TONES = [
  { id: "warm", label: "Warm and local", instruction: "Warm, friendly and local: write like a Cairns recruiter who knows the region's businesses. Conversational, but still professional." },
  { id: "concise", label: "Concise and professional", instruction: "Concise and professional: short sentences, straight to the point, suited to a busy manager or corporate HR contact. Aim for the lower end of the word range." },
  { id: "consultative", label: "Consultative", instruction: "Consultative: open with the employer's likely hiring need, then show how the candidate solves it. Confident and helpful, never pushy." },
] as const;
export type OutreachTone = (typeof OUTREACH_TONES)[number]["id"];
export const DEFAULT_TONE: OutreachTone = "warm";
export const DEFAULT_CLOSING = "Signature Staff will handle the introduction and placement. Let us know if you'd like to discuss further.";
export const TONE_SETTING = "outreach_default_tone";
export const CLOSING_SETTING = "outreach_closing";

export function isTone(value: unknown): value is OutreachTone {
  return OUTREACH_TONES.some(t => t.id === value);
}
export function toneInstruction(tone: OutreachTone): string {
  return OUTREACH_TONES.find(t => t.id === tone)?.instruction ?? OUTREACH_TONES[0].instruction;
}
