// Email-link sign-in. Only @signaturestaff.com.au addresses: checked here, and enforced
// by the database (the handle_new_auth_user trigger refuses any other address).
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { btn, btnPrimary, input } from "./bits";

export const ALLOWED_DOMAIN = "signaturestaff.com.au";

export function isAllowedEmail(email: string): boolean {
  return new RegExp(`^[^@\\s]+@${ALLOWED_DOMAIN.replace(/\./g, "\\.")}$`, "i").test(email.trim());
}

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="bg-brand-navy text-white">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3">
          <span className="inline-flex items-center rounded-full bg-white px-3 py-1.5">
            <img src="/brand/signature-staff-logo.png" alt="Signature Staff" className="h-7 w-auto" width={120} height={28} />
          </span>
          <span className="font-display text-xl font-extrabold tracking-wide">Reverse Marketing</span>
        </div>
      </header>
      <main className="mx-auto max-w-md px-4 py-10">{children}</main>
    </div>
  );
}

export function LoginScreen() {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [message, setMessage] = useState("");

  const send = async () => {
    if (!isAllowedEmail(email)) {
      setState("error");
      setMessage(`Use your @${ALLOWED_DOMAIN} email address.`);
      return;
    }
    setState("sending");
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim().toLowerCase(),
      options: { emailRedirectTo: window.location.origin, shouldCreateUser: true },
    });
    if (error) {
      setState("error");
      setMessage("Couldn't send the sign-in link. Check the address and try again in a minute.");
    } else setState("sent");
  };

  return (
    <Frame>
      <h1 className="text-3xl font-extrabold">Sign in</h1>
      {state === "sent" ? (
        <div className="mt-4 space-y-3">
          <p>
            Check your email: we've sent a sign-in link to <strong>{email.trim().toLowerCase()}</strong>. Open it on this device.
          </p>
          <button type="button" className={btn} onClick={() => setState("idle")}>
            Use a different address
          </button>
        </div>
      ) : (
        <form
          className="mt-4 grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <label className="grid gap-1 text-sm">
            <span>Work email</span>
            <input
              type="email"
              autoComplete="email"
              className={input}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={`you@${ALLOWED_DOMAIN}`}
              required
            />
          </label>
          <button type="submit" className={btnPrimary} disabled={state === "sending"}>
            {state === "sending" ? "Sending…" : "Email me a sign-in link"}
          </button>
          {state === "error" && (
            <p role="alert" className="text-sm text-destructive">
              {message}
            </p>
          )}
          <p className="text-xs text-muted-foreground">Signature Staff accounts only. No password needed.</p>
        </form>
      )}
    </Frame>
  );
}

export function NoAccessScreen({ email, onSignOut }: { email: string; onSignOut: () => void }) {
  return (
    <Frame>
      <h1 className="text-3xl font-extrabold">No access yet</h1>
      <p className="mt-4">
        You're signed in as <strong>{email}</strong>, but this account hasn't been given access to Signature Reverse Marketing. Ask Jack, Stacey or Lorena.
      </p>
      <button type="button" className={`${btn} mt-4`} onClick={onSignOut}>
        Sign out
      </button>
    </Frame>
  );
}
