import { createFileRoute } from "@tanstack/react-router";
import { PeopleScreen } from "@/components/app/PeopleScreen";

export const Route = createFileRoute("/people")({
  component: PeopleScreen,
});
