import type { ReactNode } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { useAuth } from "@/lib/auth";

const NAV = [
  { to: "/", label: "Candidates", admin: false },
  { to: "/settings", label: "Settings", admin: true },
  { to: "/people", label: "People", admin: true },
] as const;

export function Shell({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  // The public candidate profile page has its own minimal layout.
  if (pathname.startsWith("/p/") || pathname === "/register") return <>{children}</>;

  return <AuthedShell>{children}</AuthedShell>;
}

function AuthedShell({ children }: { children: ReactNode }) {
  const { user, isAdmin, signOut } = useAuth();

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="bg-brand-navy text-white">
        <div className="mx-auto max-w-3xl px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link to="/" className="flex items-center gap-3" aria-label="Signature Reverse Marketing home">
              <span className="inline-flex items-center rounded-full bg-white px-3 py-1.5">
                <img src="/brand/signature-staff-logo.png" alt="Signature Staff" className="h-7 w-auto" width={120} height={28} />
              </span>
              <span className="font-display text-xl font-extrabold tracking-wide">Reverse Marketing</span>
            </Link>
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
          </div>
          <nav className="mt-2 flex flex-wrap gap-1 text-sm" aria-label="Main">
            {NAV.filter((n) => !n.admin || isAdmin).map((n) => (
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
        <main className="pb-16">{children}</main>
      </div>
    </div>
  );
}

/** Shown on admin screens to non-admins. */
export function AdminOnly({ children }: { children: ReactNode }) {
  const { isAdmin } = useAuth();
  if (!isAdmin) return <p className="mt-6 text-muted-foreground">Only admins can open this page. Ask Jack, Stacey or Lorena.</p>;
  return <>{children}</>;
}
