import { createFileRoute } from "@tanstack/react-router";
import { SettingsScreen } from "@/components/app/SettingsScreen";

export const Route = createFileRoute("/settings")({
  component: SettingsScreen,
});
