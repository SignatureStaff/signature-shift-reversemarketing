import { createFileRoute } from "@tanstack/react-router";
import { PeopleScreen } from "@/components/app/PeopleScreen";

export const Route = createFileRoute("/people")({
  head: () => ({
    meta: [
      { title: "People — Signature Reverse Marketing" },
      { name: "description", content: "Manage who has access and their roles" },
      { property: "og:title", content: "People — Signature Reverse Marketing" },
      { property: "og:description", content: "Manage who has access and their roles" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: PeopleScreen,
});
