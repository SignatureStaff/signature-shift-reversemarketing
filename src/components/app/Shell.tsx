import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useApp } from "@/lib/app/context";
import { isAdmin } from "@/lib/app/model";
import { summarizeStatus } from "@/lib/sync/sync";
import { formatDate, formatTime } from "@/lib/domain/time";
import { btn } from "./bits";

const NAV = [
  { to: "/", label: "Shifts", admin: false },
  { to: "/offers", label: "Offers", admin: false },
  { to: "/audit", label: "Audit", admin: true },
  { to: "/data", label: "Data status", admin: true },
  { to: "/settings", label: "Settings", admin: true },
  { to: "/people", label: "People", admin: true },
] as const;

export function Shell({ children }: { children: ReactNode }) {
  const { backend, data, user, users, setUser, refreshNow, busy, signOut, error } = useApp();
  const demo = data?.modes.signature === "demo";
  const admin = isAdmin(user);
  const status = data
    ? summarizeStatus({
        runs: data.runs,
        shiftsRefreshedAt: null,
        modes: data.modes,
        now: data.now,
        jobadderExportedAt: data.jobadderImport?.exported_at ?? null,
      })
    : null;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="bg-brand-navy text-white">
        <div className="mx-auto max-w-3xl px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link to="/" className="flex items-center gap-3" aria-label="Shift Matcher home">
              <span className="inline-flex items-center rounded-full bg-white px-3 py-1.5">
                <img src="/brand/signature-staff-logo.png" alt="Signature Staff" className="h-7 w-auto" width={120} height={28} />
              </span>
              <span className="font-display text-xl font-extrabold tracking-wide">Shift Matcher</span>
            </Link>
            {backend === "browser" ? (
              <label className="flex items-center gap-2 text-sm">
                <span className="text-white/80">Demo · viewing as</span>
                <select
                  aria-label="Viewing as"
                  className="min-h-10 rounded-md border border-white/20 bg-white px-2 text-brand-navy"
                  value={user.id}
                  onChange={(e) => setUser(e.target.value)}
                >
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <div className="flex items-center gap-3 text-sm">
                <span className="text-white/80">{user.name}</span>
                <button
                  type="button"
                  className="min-h-10 rounded-full border border-white/30 px-3 font-semibold hover:bg-white/10"
                  onClick={() => void signOut()}
                >
                  Sign out
                </button>
              </div>
            )}
          </div>
          <nav className="mt-2 flex flex-wrap gap-1 text-sm" aria-label="Main">
            {NAV.filter((n) => !n.admin || admin).map((n) => (
              <Link
                key={n.to}
                to={n.to}
                className="rounded-full px-3 py-2 font-semibold text-white/90 hover:bg-white/10 data-[status=active]:bg-brand-sky data-[status=active]:text-brand-navy"
                activeOptions={{ exact: n.to === "/" }}
              >
                {n.label}
              </Link>
            ))}
          </nav>
        </div>
      </header>
      <div className="mx-auto max-w-3xl px-4">
        {data && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
            <span>
              {status?.line}
              {demo ? ` · Demo data, clock set to ${formatDate(data.now)} ${formatTime(data.now)}` : ""}
            </span>
            {admin && (
              <button type="button" className={btn} disabled={busy} onClick={() => void refreshNow()}>
                {busy ? "Refreshing…" : "Refresh now"}
              </button>
            )}
          </div>
        )}
        {error && (
          <p role="alert" className="mt-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">
            {error}
          </p>
        )}
        {status?.problems.map((p) => (
          <p key={p} role="alert" className="mt-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100">
            {p}
          </p>
        ))}
        <main className="pb-16">{data ? children : <p className="mt-6 text-muted-foreground">Loading shifts…</p>}</main>
      </div>
    </div>
  );
}

/** Shown on admin screens to non-admins. */
export function AdminOnly({ children }: { children: ReactNode }) {
  const { user } = useApp();
  if (!isAdmin(user)) return <p className="mt-6 text-muted-foreground">Only admins can open this page. Ask Jack, Stacey or Lorena.</p>;
  return <>{children}</>;
}
