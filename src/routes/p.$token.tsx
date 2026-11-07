import { createFileRoute } from "@tanstack/react-router";
import { PublicProfileScreen } from "@/components/app/PublicProfileScreen";

export const Route = createFileRoute("/p/$token")({
  head: () => ({
    meta: [
      { title: "Candidate profile — Signature Staff" },
      { name: "description", content: "A screened candidate represented by Signature Staff, Cairns" },
      { property: "og:title", content: "Candidate profile — Signature Staff" },
      { property: "og:description", content: "A screened candidate represented by Signature Staff, Cairns" },
      { property: "og:type", content: "profile" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: function PublicProfileRoute() {
    const { token } = Route.useParams();
    return <PublicProfileScreen token={token} />;
  },
});
