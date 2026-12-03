// Supabase calls for removing a candidate's employers. Server only.
//
// The database has no delete policy on employers, matches, drafts or contacts, so
// deletes use the server's privileged client, the same way deleteCandidate does.
// Callers must check the user is invited staff first (assertInvitedStaff). Reads use
// the signed-in user's own client, so row-level security still applies to them.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { loadDoNotContact, outreachDb } from "./outreach-db.server";
import { RemovalError, type RemovalStore } from "./employer-removal";

/** Signed in is not enough: only invited staff (admin or recruiter) may remove employers. */
export async function assertInvitedStaff(
  supabase: Pick<SupabaseClient<Database>, "rpc">,
): Promise<void> {
  const { data, error } = await supabase.rpc("is_invited");
  if (error || data !== true)
    throw new RemovalError("Only Signature Staff team members can remove employers.");
}

export function supabaseRemovalStore(
  user: SupabaseClient<Database>,
  admin: SupabaseClient<Database>,
): RemovalStore {
  return {
    async candidateMatches(candidateId) {
      const { data: matches, error } = await user
        .from("matches")
        .select("id, employer_id")
        .eq("candidate_id", candidateId);
      if (error)
        throw new RemovalError("Couldn't load this candidate's employers. Nothing was removed.");
      if (!matches?.length) return [];
      const employerIds = [...new Set(matches.map((m) => m.employer_id))];
      const [employers, contacts] = await Promise.all([
        user.from("employers").select("id, name, ad_url").in("id", employerIds),
        outreachDb(user)
          .from("match_contacts")
          .select("match_id, employer_url, email, first_name, last_name")
          .in(
            "match_id",
            matches.map((m) => m.id),
          ),
      ]);
      if (employers.error || contacts.error)
        throw new RemovalError("Couldn't load this candidate's employers. Nothing was removed.");
      return matches.map((m) => ({
        id: m.id,
        employer_id: m.employer_id,
        employer: employers.data?.find((e) => e.id === m.employer_id) ?? null,
        contact: contacts.data?.find((c) => c.match_id === m.id) ?? null,
      }));
    },
    async doNotContact(candidateId) {
      return (await loadDoNotContact(user, candidateId)).entries;
    },
    async deleteMatches(candidateId, matchIds) {
      const { data, error } = await admin
        .from("matches")
        .delete()
        .eq("candidate_id", candidateId)
        .in("id", matchIds)
        .select("id");
      if (error) throw new RemovalError("Couldn't remove the employers. Nothing was removed.");
      return (data ?? []).map((r) => r.id);
    },
    async employersStillMatched(employerIds) {
      const { data, error } = await admin
        .from("matches")
        .select("employer_id")
        .in("employer_id", employerIds);
      if (error)
        throw new RemovalError(
          "The employers were removed from this candidate, but their records couldn't be checked for tidying up.",
        );
      return [...new Set((data ?? []).map((r) => r.employer_id))];
    },
    async deleteEmployers(employerIds) {
      // Only employers with no match left reach here. The app creates a new employer row for
      // every suggestion, so nothing links one of these to another candidate in the meantime.
      const { data, error } = await admin
        .from("employers")
        .delete()
        .in("id", employerIds)
        .select("id");
      if (error) console.error("Couldn't delete unused employer rows", error.message);
      return (data ?? []).map((r) => r.id);
    },
  };
}
