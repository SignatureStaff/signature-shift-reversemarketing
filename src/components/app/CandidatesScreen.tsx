import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { listCandidates } from "@/lib/candidates.functions";
import { formatDate } from "@/lib/domain/time";
import { btnPrimary, Chip, Empty } from "./bits";

export function CandidatesScreen() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["candidates"],
    queryFn: () => listCandidates({ data: {} }),
  });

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

      <ul className="mt-4 grid gap-3">
        {(data ?? []).map((c) => (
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
    </div>
  );
}
