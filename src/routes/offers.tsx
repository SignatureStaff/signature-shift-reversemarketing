import { createFileRoute } from "@tanstack/react-router";
import { OffersScreen } from "@/components/app/OffersScreen";

export const Route = createFileRoute("/offers")({
  component: OffersScreen,
});
