import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { loadDoNotContact } from "./outreach-db.server";
import { employerDncMatch, type DncEntry, type EmployerFacts } from "./outreachResearch.shared";

/** Throws if the employer (by name, website or contact email domain) is on the candidate's do-not-contact list. */
export async function checkEmployerExclusion(
  supabase: SupabaseClient<Database>,
  candidateId: string,
  employer: string | EmployerFacts,
  entries?: DncEntry[],
) {
  const list = entries ?? (await loadDoNotContact(supabase, candidateId)).entries;
  const facts = typeof employer === "string" ? { employer_name: employer } : employer;
  const excluded = employerDncMatch(facts, list);
  if (excluded)
    throw new Error(
      `Do not contact: ${facts.employer_name} matches the candidate's excluded company “${excluded.name}”.`,
    );
}
