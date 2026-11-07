import { createFileRoute } from "@tanstack/react-router";
import { ShiftDetailScreen } from "@/components/app/ShiftDetailScreen";

export const Route = createFileRoute("/shifts/$jobId")({
  component: ShiftDetailRoute,
});

function ShiftDetailRoute() {
  const { jobId } = Route.useParams();
  return <ShiftDetailScreen jobId={jobId} />;
}
