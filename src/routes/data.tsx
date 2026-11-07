import { createFileRoute } from "@tanstack/react-router";
import { DataStatusScreen } from "@/components/app/DataStatusScreen";

export const Route = createFileRoute("/data")({
  component: DataStatusScreen,
});
