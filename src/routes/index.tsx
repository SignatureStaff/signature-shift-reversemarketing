import { createFileRoute } from "@tanstack/react-router";
import { CandidatesScreen } from "@/components/app/CandidatesScreen";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Candidates — Signature Reverse Marketing" },
      { name: "description", content: "Screened candidates ready to market to employers" },
      { property: "og:title", content: "Candidates — Signature Reverse Marketing" },
      { property: "og:description", content: "Screened candidates ready to market to employers" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CandidatesScreen,
});
