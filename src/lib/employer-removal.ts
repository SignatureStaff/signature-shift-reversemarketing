// Removing employers from one candidate's list: a single employer, or every employer
// in the "Needs contact" state. The rules live here, apart from the database calls,
// so they can be tested against a real Postgres. Nothing here touches the candidate,
// their registration, uploads, profile link, search log or do-not-contact list.
import {
  isClearableNeedsContact,
  matchOutreachState,
  type DncEntry,
  type SavedContactFacts,
} from "./outreachResearch.shared";

export interface RemovalMatch {
  id: string;
  employer_id: string;
  employer: { name: string; ad_url: string | null } | null;
  contact: SavedContactFacts | null;
}

/** The database calls the removal needs. Every call is scoped to one candidate where it can be. */
export interface RemovalStore {
  /** All of this candidate's matches, with employer and saved contact. */
  candidateMatches(candidateId: string): Promise<RemovalMatch[]>;
  /** The candidate's do-not-contact list (read only). */
  doNotContact(candidateId: string): Promise<DncEntry[]>;
  /** Deletes these matches for this candidate (drafts and contacts cascade). Returns the ids deleted. */
  deleteMatches(candidateId: string, matchIds: string[]): Promise<string[]>;
  /** Of these employers, the ones that still have a match with any candidate. */
  employersStillMatched(employerIds: string[]): Promise<string[]>;
  /** Deletes these employer rows. Returns the ids deleted. */
  deleteEmployers(employerIds: string[]): Promise<string[]>;
}

export type RemovalRequest =
  | { mode: "one"; candidateId: string; matchId: string }
  | { mode: "needs-contact"; candidateId: string; matchIds: string[] };

export interface RemovalResult {
  removed: number;
  /** Employer rows kept because another candidate still has them on their list. */
  sharedEmployersKept: number;
}

export class RemovalError extends Error {}

export async function removeCandidateEmployers(
  store: RemovalStore,
  request: RemovalRequest,
): Promise<RemovalResult> {
  const { candidateId } = request;
  const requested = request.mode === "one" ? [request.matchId] : [...new Set(request.matchIds)];
  if (!requested.length) throw new RemovalError("There are no employers to remove.");

  const rows = await store.candidateMatches(candidateId);
  const byId = new Map(rows.map((row) => [row.id, row]));
  const chosen = requested.map((id) => byId.get(id));

  // Check everything before deleting anything.
  if (chosen.some((row) => !row)) {
    throw new RemovalError(
      request.mode === "one"
        ? "That employer is no longer on this candidate's list. Nothing was removed."
        : "Some of these employers are no longer on this candidate's list. Nothing was removed. Reload the page and try again.",
    );
  }
  const matches = chosen as RemovalMatch[];
  if (request.mode === "one" && !matches[0]?.employer) {
    throw new RemovalError("That employer record is missing. Nothing was removed.");
  }
  if (request.mode === "needs-contact") {
    const entries = await store.doNotContact(candidateId);
    const changed = matches.filter(
      (m) => !isClearableNeedsContact(matchOutreachState(m.employer, m.contact, entries)),
    );
    if (changed.length) {
      throw new RemovalError(
        `${changed.length} of these employers ${changed.length === 1 ? "has" : "have"} changed since the page loaded (a contact was added, or it's now on the do-not-contact list). Nothing was removed. Reload the page and try again.`,
      );
    }
  }

  const ids = matches.map((m) => m.id);
  const deleted = await store.deleteMatches(candidateId, ids);
  if (deleted.length !== ids.length) {
    throw new RemovalError(
      `Only ${deleted.length} of ${ids.length} employers could be removed. Reload the page to see what's left.`,
    );
  }

  // Employer rows go too, unless another candidate still has them on their list.
  const employerIds = [...new Set(matches.map((m) => m.employer_id))];
  const shared = new Set(await store.employersStillMatched(employerIds));
  const orphans = employerIds.filter((id) => !shared.has(id));
  if (orphans.length) await store.deleteEmployers(orphans);
  return { removed: deleted.length, sharedEmployersKept: shared.size };
}
