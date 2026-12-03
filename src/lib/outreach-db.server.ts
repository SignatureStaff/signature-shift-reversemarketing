// Server-only typed access to the outreach tables added in migration 0003, until the
// generated Supabase types catch up. Never import from client code.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { registrationDb } from "./registration-db.server";
import { companyLines } from "./registration.shared";
import { registrationDncEntries, type DncEntry, type DncType } from "./outreachResearch.shared";

type Table<Row, Required extends keyof Row = never> = {
  Row: Row;
  Insert: Partial<Row> & Pick<Row, Required>;
  Update: Partial<Row>;
  Relationships: [];
};

export type DncRow = {
  id: string;
  candidate_id: string;
  type: DncType;
  name: string;
  aliases: string[];
  email: string | null;
  domain: string | null;
  note: string | null;
  created_by: string | null;
  created_by_name: string | null;
  created_at: string;
};

export type MatchContactRow = {
  match_id: string;
  employer_url: string | null;
  is_existing_client: boolean;
  first_name: string | null;
  last_name: string | null;
  role: string | null;
  email: string | null;
  source_url: string | null;
  verified_current: boolean;
  personalisation_note: string | null;
  personalisation_source_url: string | null;
  review_flags: string[];
  updated_by: string | null;
  updated_at: string;
};

export type SearchRunRow = {
  id: string;
  candidate_id: string;
  employers_added: number;
  needs_contact: number;
  employers_excluded: number;
  contacts_excluded: number;
  claude_excluded: number;
  created_by: string | null;
  created_by_name: string | null;
  created_at: string;
};

type OutreachDatabase = Omit<Database, "public"> & {
  public: Omit<Database["public"], "Tables"> & {
    Tables: Database["public"]["Tables"] & {
      candidate_do_not_contact: Table<DncRow, "candidate_id" | "type" | "name">;
      match_contacts: Table<MatchContactRow, "match_id">;
      employer_search_runs: Table<SearchRunRow, "candidate_id">;
    };
  };
};

export function outreachDb(client: SupabaseClient<Database>): SupabaseClient<OutreachDatabase> {
  return client as unknown as SupabaseClient<OutreachDatabase>;
}

/** True when the 0003 tables haven't been applied to this database yet. */
export function isMissingTable(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === "PGRST205" ||
    error.code === "42P01" ||
    /could not find the table|does not exist/i.test(error.message ?? "")
  );
}

export const PENDING_MIGRATION =
  "The database update for contacts and the do-not-contact list hasn't been applied yet. Ask Lovable to apply pending database migrations, then try again.";

export function dncEntryFromRow(row: DncRow): DncEntry {
  return {
    type: row.type,
    name: row.name,
    aliases: row.aliases ?? [],
    email: row.email ?? "",
    domain: row.domain ?? "",
    note: row.note ?? "",
  };
}

export interface DoNotContactList {
  /** Everything to check against: the candidate's registration answers plus the recruiter's entries. */
  entries: DncEntry[];
  manual: DncRow[];
  registration: string[];
  pendingMigration: boolean;
}

/**
 * Loads the candidate's full do-not-contact list. Fails closed: if either source can't
 * be read, it throws rather than returning a partial list. The one exception is the
 * recruiter table not existing yet: then no recruiter entries can exist either.
 */
export async function loadDoNotContact(
  supabase: SupabaseClient<Database>,
  candidateId: string,
): Promise<DoNotContactList> {
  const [registrationResult, manualResult] = await Promise.all([
    registrationDb(supabase)
      .from("candidate_registrations")
      .select("answers")
      .eq("candidate_id", candidateId)
      .maybeSingle(),
    outreachDb(supabase)
      .from("candidate_do_not_contact")
      .select("*")
      .eq("candidate_id", candidateId)
      .order("created_at"),
  ]);
  if (registrationResult.error)
    throw new Error("Couldn't load the candidate's do-not-contact list. Nothing was changed.");
  const pendingMigration = isMissingTable(manualResult.error);
  if (manualResult.error && !pendingMigration)
    throw new Error("Couldn't load the candidate's do-not-contact list. Nothing was changed.");
  const registration = companyLines(registrationResult.data?.answers["blockedCompanies"]);
  const manual = pendingMigration ? [] : (manualResult.data ?? []);
  return {
    entries: [...registrationDncEntries(registration), ...manual.map(dncEntryFromRow)],
    manual,
    registration,
    pendingMigration,
  };
}
