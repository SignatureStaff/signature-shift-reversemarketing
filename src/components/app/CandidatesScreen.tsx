import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { listCandidates } from "@/lib/candidates.functions";
import { formatDate } from "@/lib/domain/time";
import { btnPrimary, Chip, Empty } from "./bits";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { retentionStatus } from "@/lib/retention";

export function CandidatesScreen() {
  const [filter, setFilter] = useState<"all" | "registrations" | "retention">("all");
  const { data, isLoading, error } = useQuery({
    queryKey: ["candidates"],
    queryFn: () => listCandidates(),
  });

  const rows = (data ?? []).map((c) => ({ ...c, retention: retentionStatus(Date.parse(c.created_at), c.placed_count > 0) }));
  const dueForReview = (c: (typeof rows)[number]) => c.retention.state === "due-soon" || c.retention.state === "overdue";

  return (
    <div className="mt-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-extrabold">Candidates</h1>
        <Link to="/candidates/new" className={btnPrimary}>
          New candidate
        </Link>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        Upload a screened candidate's resume, find employers likely to hire them, and prepare outreach you send yourself.
      </p>

      {isLoading && <p className="mt-6 text-muted-foreground">Loading candidates…</p>}
      {error && (
        <p role="alert" className="mt-4 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">
          Couldn't load candidates. Try refreshing the page.
        </p>
      )}
      {data && data.length === 0 && (
        <div className="mt-6">
          <Empty>No candidates yet. Upload the first resume with New candidate.</Empty>
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-2" aria-label="Candidate filters">
        <Button variant={filter === "all" ? "default" : "outline"} className="min-h-11" onClick={() => setFilter("all")}>All candidates</Button>
        <Button variant={filter === "registrations" ? "default" : "outline"} className="min-h-11" onClick={() => setFilter("registrations")}>New registrations ({rows.filter(c => c.status === "pending_review").length})</Button>
        <Button variant={filter === "retention" ? "default" : "outline"} className="min-h-11" onClick={() => setFilter("retention")}>12-month review ({rows.filter(dueForReview).length})</Button>
      </div>
      <ul className="mt-4 grid gap-3">
        {rows.filter(c => filter === "all" || (filter === "registrations" ? c.status === "pending_review" : dueForReview(c))).map((c) => (
          <li key={c.id}>
            <Link
              to="/candidates/$candidateId"
              params={{ candidateId: c.id }}
              className="block rounded-lg border bg-card p-4 hover:bg-accent/50"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-lg font-bold">
                  {c.first_name} {c.surname ?? ""}
                </span>
                <div className="flex gap-1">
                  {c.status === "pending_review" && <Chip tone="warn">New registration</Chip>}
                  {c.retention.state === "overdue" && <Chip tone="warn">Over 12 months — delete</Chip>}
                  {c.retention.state === "due-soon" && <Chip tone="warn">Delete by {formatDate(c.retention.deleteBy)}</Chip>}
                  {c.placed_count > 0 && <Chip tone="good">Placed</Chip>}
                  {c.match_count > 0 && <Chip tone="info">{c.match_count} employers</Chip>}
                  {c.match_count === 0 && <Chip>No employers yet</Chip>}
                </div>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                Added {formatDate(Date.parse(c.created_at))}
                {c.created_by_name ? ` by ${c.created_by_name}` : ""}
              </p>
            </Link>
          </li>
        ))}
      </ul>
      {filter === "registrations" && data && !rows.some(c => c.status === "pending_review") && <p className="mt-4 text-sm text-muted-foreground">No registrations awaiting review.</p>}
      {filter === "retention" && data && !rows.some(dueForReview) && <p className="mt-4 text-sm text-muted-foreground">No candidates are within 30 days of the 12-month mark.</p>}
    </div>
  );
}
