// Recruiter-maintained do-not-contact entries for a candidate (employers and people).
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { dncEntrySchema } from "./outreachResearch.shared";
import { PENDING_MIGRATION, isMissingTable, outreachDb } from "./outreach-db.server";

export const addDoNotContact = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ candidateId: z.string().uuid(), entry: dncEntrySchema }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: me } = await supabase
      .from("app_users")
      .select("name")
      .eq("user_id", userId)
      .single();
    const { entry } = data;
    const { error } = await outreachDb(supabase)
      .from("candidate_do_not_contact")
      .insert({
        candidate_id: data.candidateId,
        type: entry.type,
        name: entry.name,
        aliases: entry.aliases,
        email: entry.email || null,
        domain: entry.domain || null,
        note: entry.note || null,
        created_by: userId,
        created_by_name: me?.name ?? null,
      });
    if (isMissingTable(error)) throw new Error(PENDING_MIGRATION);
    if (error) throw new Error("Couldn't save the do-not-contact entry.");
  });

export const removeDoNotContact = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await outreachDb(context.supabase)
      .from("candidate_do_not_contact")
      .delete()
      .eq("id", data.id);
    if (isMissingTable(error)) throw new Error(PENDING_MIGRATION);
    if (error) throw new Error("Couldn't remove the do-not-contact entry.");
  });
