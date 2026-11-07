import { createFileRoute } from "@tanstack/react-router";
import { AuditScreen } from "@/components/app/AuditScreen";

export const Route = createFileRoute("/audit")({
  component: AuditScreen,
});
