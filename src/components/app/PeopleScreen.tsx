import { useApp } from "@/lib/app/context";
import type { Role } from "@/lib/app/model";
import { AdminOnly } from "./Shell";
import { Empty } from "./bits";

const ROLES: { role: Role; label: string; help: string }[] = [
  { role: "admin", label: "Admin", help: "Audit, Data status, Settings and People" },
  { role: "sender", label: "Sender", help: "Copy staff texts and download the CSV with real data" },
  { role: "tester", label: "Tester", help: "Can look; copies texts in demo mode only" },
];

export function PeopleScreen() {
  return (
    <AdminOnly>
      <People />
    </AdminOnly>
  );
}

function People() {
  const { backend, people, user, setPersonRoles, busy } = useApp();
  return (
    <div>
      <h1 className="mt-4 text-3xl font-extrabold">People</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Anyone with an @signaturestaff.com.au address can sign in and starts as a tester. Jack, Stacey and Lorena start as admin and sender.
        {backend === "browser" ? " (Demo: changes here aren't saved.)" : ""}
      </p>
      {!people.length && (
        <div className="mt-4">
          <Empty>Nobody has signed in yet.</Empty>
        </div>
      )}
      <ul className="mt-4 space-y-2">
        {people.map((p) => (
          <li key={p.user_id} className="rounded-lg border bg-card p-3">
            <div className="font-medium">
              {p.name}
              {p.user_id === user.id ? " (you)" : ""}
            </div>
            {p.email && <div className="text-sm text-muted-foreground">{p.email}</div>}
            <div className="mt-2 flex flex-wrap gap-4">
              {ROLES.map((r) => {
                const has = p.roles.includes(r.role);
                const lockOwnAdmin = r.role === "admin" && p.user_id === user.id && has;
                return (
                  <label key={r.role} className="flex min-h-11 items-center gap-2 text-sm" title={r.help}>
                    <input
                      type="checkbox"
                      className="h-5 w-5"
                      checked={has}
                      disabled={busy || lockOwnAdmin || backend === "browser"}
                      onChange={(e) =>
                        void setPersonRoles(p.user_id, e.target.checked ? [...p.roles, r.role] : p.roles.filter((x) => x !== r.role))
                      }
                      aria-label={`${r.label} for ${p.name}`}
                    />
                    {r.label}
                  </label>
                );
              })}
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-xs text-muted-foreground">You can't remove your own admin role; ask another admin.</p>
    </div>
  );
}
