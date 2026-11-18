import { registrationDb } from "./registration-db.server";
import { blockedCompany, companyLines } from "./registration.shared";

export async function checkEmployerExclusion(supabase: Parameters<typeof registrationDb>[0], candidateId: string, name: string) {
  const { data, error } = await registrationDb(supabase).from("candidate_registrations").select("answers").eq("candidate_id", candidateId).maybeSingle();
  if (error) throw new Error("Couldn't check the candidate's do-not-contact list. No employer has been added.");
  const excluded = blockedCompany(name, companyLines(data?.answers['blockedCompanies']));
  if (excluded) throw new Error(`Do not contact: ${name} matches the candidate's excluded company “${excluded}”.`);
}