// Scheduled sync: Lovable Cloud calls POST /api/public/cron/sync at 6:00am and 2:00pm Brisbane
// (cron "0 20,4 * * *" in UTC). "public" only means the scheduler may call it: every request
// must carry the project's cron secret, and anything else is refused. Responds with which
// steps worked, never with data.
import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

export const Route = createFileRoute("/api/public/cron/sync")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const denied = await authenticateCronRequest(request);
        if (denied) return denied;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { syncWithDb } = await import("@/lib/db/sync-db.server");
        const result = await syncWithDb(supabaseAdmin as never);
        return Response.json({ ok: true, result });
      },
    },
  },
});
