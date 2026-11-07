import { createFileRoute } from "@tanstack/react-router";
import { ShiftsScreen } from "@/components/app/ShiftsScreen";

export const Route = createFileRoute("/")({
  component: ShiftsScreen,
});
