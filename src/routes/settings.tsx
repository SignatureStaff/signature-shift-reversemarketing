import { createFileRoute } from "@tanstack/react-router";
import { SettingsScreen } from "@/components/app/SettingsScreen";

export const Route = createFileRoute("/settings")({
  head: () => ({
    meta: [
      { title: "Settings — Signature Reverse Marketing" },
      { name: "description", content: "Outreach signature and job search settings" },
      { property: "og:title", content: "Settings — Signature Reverse Marketing" },
      { property: "og:description", content: "Outreach signature and job search settings" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: SettingsScreen,
});
