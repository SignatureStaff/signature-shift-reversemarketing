// Sign-in state and the signed-in person's access row. Every screen except the
// public profile page (/p/…) needs a signed-in Signature Staff account.
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useRouterState } from "@tanstack/react-router";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { LoginScreen, NoAccessScreen } from "@/components/app/LoginScreen";
import type { AppUser, Role } from "./types";

interface AuthValue {
  user: AppUser;
  isAdmin: boolean;
  people: AppUser[];
  setPersonRoles(userId: string, roles: Role[]): Promise<void>;
  signOut(): Promise<void>;
}

const Ctx = createContext<AuthValue | null>(null);

export function useAuth(): AuthValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth outside AuthProvider");
  return v;
}

async function loadMe(userId: string): Promise<AppUser | null> {
  const { data } = await supabase.from("app_users").select("user_id, name, email, roles").eq("user_id", userId).maybeSingle();
  if (!data) return null;
  return { id: data.user_id, name: data.name, email: data.email, roles: (data.roles ?? []) as Role[] };
}

async function loadPeople(): Promise<AppUser[]> {
  const { data } = await supabase.from("app_users").select("user_id, name, email, roles").order("name");
  return (data ?? []).map((r) => ({ id: r.user_id, name: r.name, email: r.email, roles: (r.roles ?? []) as Role[] }));
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [me, setMe] = useState<AppUser | null | undefined>(undefined);
  const [people, setPeople] = useState<AppUser[]>([]);
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  useEffect(() => {
    let live = true;
    void supabase.auth.getSession().then(({ data }) => live && setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => {
      live = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    setMe(undefined);
    if (!session) return;
    let live = true;
    void (async () => {
      const [m, p] = await Promise.all([loadMe(session.user.id), loadPeople()]);
      if (live) {
        setMe(m);
        setPeople(p);
      }
    })();
    return () => {
      live = false;
    };
  }, [session]);

  const setPersonRoles = useCallback(
    async (userId: string, roles: Role[]) => {
      if (userId === me?.id && !roles.includes("admin")) {
        throw new Error("You can't remove your own admin role — ask another admin.");
      }
      const { error } = await supabase.from("app_users").update({ roles }).eq("user_id", userId);
      if (error) throw new Error("Couldn't save that change.");
      setPeople(await loadPeople());
    },
    [me?.id],
  );

  // The public candidate profile page works without sign-in.
  if (pathname.startsWith("/p/") || pathname === "/register") return <>{children}</>;

  if (session === undefined || (session && me === undefined)) {
    return <p className="p-6 text-muted-foreground">Loading…</p>;
  }
  if (!session) return <LoginScreen />;
  if (!me) return <NoAccessScreen email={session.user.email ?? ""} onSignOut={() => void supabase.auth.signOut()} />;

  const value: AuthValue = {
    user: me,
    isAdmin: me.roles.includes("admin"),
    people,
    setPersonRoles,
    signOut: async () => {
      await supabase.auth.signOut();
    },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
