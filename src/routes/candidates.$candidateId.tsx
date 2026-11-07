import { createFileRoute } from "@tanstack/react-router";
import { CandidateDetailScreen } from "@/components/app/CandidateDetailScreen";

export const Route = createFileRoute("/candidates/$candidateId")({
  head: () => ({
    meta: [
      { title: "Candidate — Signature Reverse Marketing" },
      { name: "description", content: "Candidate profile, employer matches and outreach drafts" },
      { property: "og:title", content: "Candidate — Signature Reverse Marketing" },
      { property: "og:description", content: "Candidate profile, employer matches and outreach drafts" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: function CandidateDetailRoute() {
    const { candidateId } = Route.useParams();
    return <CandidateDetailScreen candidateId={candidateId} />;
  },
});
