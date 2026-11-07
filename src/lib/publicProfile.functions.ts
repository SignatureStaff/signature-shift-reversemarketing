// The public, no-login candidate profile page. Reads through the publishable
// key with a narrow anon policy (active links only) and returns only the
// anonymised fields — surname, phone and email are never in this table.
import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

export const getPublicProfile = createServerFn({ method: "GET" })
  .inputValidator((input: { token: string }) => input)
  .handler(async ({ data }) => {
    const key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
    const supabasePublic = createClient<Database>(process.env["SUPABASE_URL"]!, key, {
      auth: { persistSession: false },
      global: {
        fetch: (input, init) => {
          const h = new Headers(init?.headers);
          if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
          h.set("apikey", key);
          return fetch(input, { ...init, headers: h });
        },
      },
    });
    const { data: link } = await supabasePublic
      .from("profile_links")
      .select("first_name, headline, summary, details")
      .eq("token", data.token)
      .eq("active", true)
      .maybeSingle();
    return link ?? null;
  });
