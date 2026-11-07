import { useState } from "react";
import { useAuth } from "@/lib/auth";
import type { Role } from "@/lib/types";
import { AdminOnly } from "./Shell";
import { Chip } from "./bits";

const ALL_ROLES: { id: Role; label: string }[] = [
  { id: "recruiter", label: "Recruiter" },
  { id: "admin", label: "Admin" },
];

export function PeopleScreen() {
  const { people, user, setPersonRoles } = useAuth();
  const [problem, setProblem] = useState<string | null>(null);

  const toggle = async (userId: string, role: Role, on: boolean) => {
    const person = people.find((p) => p.id === userId);
    if (!person) return;
    const roles = on ? [...new Set([...person.roles, role])] : person.roles.filter((r) => r !== role);
    setProblem(null);
    try {
      await setPersonRoles(userId, roles);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Couldn't save that change.");
    }
  };

  return (
    <AdminOnly>
      <div className="mt-6">
        <h1 className="text-2xl font-extrabold">People</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Everyone who signs in with a @signaturestaff.com.au address gets recruiter access. Admins can also manage this page and settings.
        </p>
        {problem && (
          <p role="alert" className="mt-4 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">
            {problem}
          </p>
        )}
        <ul className="mt-4 grid gap-3">
          {people.map((p) => (
            <li key={p.id} className="rounded-lg border bg-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-bold">{p.name}</span>
                  {p.id === user.id && <span className="ml-2 text-sm text-muted-foreground">(you)</span>}
                  <p className="text-sm text-muted-foreground">{p.email}</p>
                </div>
                <div className="flex gap-1">
                  {p.roles.map((r) => (
                    <Chip key={r} tone={r === "admin" ? "info" : "plain"}>
                      {r}
                    </Chip>
                  ))}
                </div>
              </div>
              <div className="mt-2 flex flex-wrap gap-4 text-sm">
                {ALL_ROLES.map((r) => (
                  <label key={r.id} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      className="h-5 w-5"
                      checked={p.roles.includes(r.id)}
                      onChange={(e) => void toggle(p.id, r.id, e.target.checked)}
                    />
                    {r.label}
                  </label>
                ))}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </AdminOnly>
  );
}
