import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import type { Answers, ConsentVersion, RegistrationConsent, RegistrationFile } from "./registration.shared";

type Table<Row> = { Row: Row; Insert: Partial<Row>; Update: Partial<Row>; Relationships: [] };
type SessionRow = { token_hash: string; expires_at: string; consent_version: number; typed_name: string; other_roles: boolean; ip: string; user_agent: string | null; candidate_id: string | null };
type NewTables = {
  registration_consent_versions: Table<ConsentVersion>;
  candidate_registrations: Table<{ candidate_id: string; answers: Answers; submitted_at: string }>;
  candidate_registration_consents: Table<RegistrationConsent>;
  candidate_registration_files: Table<RegistrationFile & { token_hash: string }>;
  registration_upload_sessions: Table<SessionRow>;
};
type RegistrationDatabase = Omit<Database, "public"> & { public: Omit<Database["public"], "Tables" | "Functions"> & {
  Tables: Omit<Database["public"]["Tables"], "candidates"> & NewTables & { candidates: Table<Database["public"]["Tables"]["candidates"]["Row"] & { source: string }> };
  Functions: Database["public"]["Functions"] & {
    registration_start: { Args: { p_hash: string; p_ip: string; p_agent: string; p_version: number; p_name: string; p_other: boolean }; Returns: boolean };
    registration_submit: { Args: { p_hash: string; p_answers: Json; p_slots: string[] }; Returns: boolean };
    registration_save_consent: { Args: { p_text: string; p_url: string }; Returns: number };
  };
} };
// Additive draft schema types live here until the generated client catches up on acceptance.
export function registrationDb(client: SupabaseClient<Database>): SupabaseClient<RegistrationDatabase> {
  return client as unknown as SupabaseClient<RegistrationDatabase>;
}
export async function tokenHash(token: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, "0")).join("");
}
export async function checkUploadSession(token: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = registrationDb(supabaseAdmin);
  const hash = await tokenHash(token);
  const { data, error } = await db.from("registration_upload_sessions").select("*").eq("token_hash", hash).single();
  if (error || !data || Date.parse(data.expires_at) < Date.now()) throw new Error("Your upload session has expired. Return to Privacy and consent to start again.");
  return { db, hash, session: data, supabaseAdmin };
}