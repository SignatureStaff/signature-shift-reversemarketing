import { createFileRoute } from "@tanstack/react-router";
import { RegistrationScreen } from "@/components/app/RegistrationScreen";

export const Route = createFileRoute("/register")({
  head: () => ({ meta: [
    { title: "Candidate registration — Signature Staff" },
    { name: "description", content: "Register for Signature Staff's free candidate reverse marketing service." },
    { property: "og:title", content: "Candidate registration — Signature Staff" },
    { property: "og:description", content: "Share your skills and work preferences securely with Signature Staff." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: RegistrationScreen,
});