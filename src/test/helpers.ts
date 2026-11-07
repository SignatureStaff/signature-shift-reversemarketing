import { buildDemoData, type DemoBuildOptions } from "@/lib/app/demo";
import { evaluateGroup, shiftList, type AppData, type ShiftView } from "@/lib/app/model";
import { findGroup } from "@/lib/domain/shifts";
import type { Card } from "@/lib/domain/eligibility";

export const WEEK_HOURS = 7 * 24;

export async function demo(opts: DemoBuildOptions = {}) {
  return buildDemoData(opts);
}

export function view(data: AppData, jobId: string): ShiftView {
  const g = findGroup(shiftList(data, WEEK_HOURS), jobId);
  if (!g) throw new Error(`No open shift group for ${jobId}`);
  return evaluateGroup(data, g);
}

export const names = (cards: Card[]) => cards.map((c) => c.name);
export const byName = (cards: Card[], name: string) => cards.find((c) => c.name === name);

export function allCards(v: ShiftView): Card[] {
  const e = v.evaluation;
  return [...e.ready, ...e.unknown, ...e.onboarding, ...e.notEligible];
}
