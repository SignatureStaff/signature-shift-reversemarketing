import { createFileRoute } from "@tanstack/react-router";
import { CandidateNewScreen } from "@/components/app/CandidateNewScreen";

export const Route = createFileRoute("/candidates/new")({
  head: () => ({
    meta: [
      { title: "New candidate — Signature Reverse Marketing" },
      { name: "description", content: "Upload a screened candidate's resume for analysis" },
      { property: "og:title", content: "New candidate — Signature Reverse Marketing" },
      { property: "og:description", content: "Upload a screened candidate's resume for analysis" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: CandidateNewScreen,
});
