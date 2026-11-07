import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { scrub } from "@/lib/domain/roles";

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(scrub(text));
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = scrub(text);
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

export function CopyButton({ text, label = "Copy", className }: { text: string; label?: string; className?: string }) {
  const [state, setState] = useState<"idle" | "ok" | "fail">("idle");
  return (
    <button
      type="button"
      className={cn(
        "inline-flex min-h-10 items-center justify-center rounded-md border border-input bg-background px-3 text-sm font-medium hover:bg-accent",
        className,
      )}
      onClick={async () => {
        setState((await copyText(text)) ? "ok" : "fail");
        setTimeout(() => setState("idle"), 2000);
      }}
    >
      {state === "ok" ? "Copied" : state === "fail" ? "Couldn't copy" : label}
    </button>
  );
}

export function Chip({ children, tone = "plain" }: { children: ReactNode; tone?: "plain" | "warn" | "info" | "good" }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium",
        tone === "plain" && "border-border bg-muted text-foreground",
        tone === "warn" && "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100",
        tone === "info" && "border-brand-sky/60 bg-secondary text-brand-navy dark:bg-brand-sky/15 dark:text-white",
        tone === "good" && "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950 dark:text-emerald-100",
      )}
    >
      {children}
    </span>
  );
}

export function Section({ title, count, children, id }: { title: string; count?: number; children: ReactNode; id?: string }) {
  return (
    <section className="mt-6" aria-labelledby={id}>
      <h2 id={id} className="mb-2 text-xl font-bold">
        {title}
        {count !== undefined && <span className="ml-1 font-normal text-muted-foreground">({count})</span>}
      </h2>
      {children}
    </section>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">{children}</p>;
}

export const btn =
  "inline-flex min-h-11 items-center justify-center rounded-md border border-input bg-background px-4 text-sm font-medium hover:bg-accent disabled:opacity-50";
export const btnPrimary =
  "inline-flex min-h-11 items-center justify-center rounded-md bg-primary px-4 text-sm font-bold uppercase tracking-wide text-primary-foreground hover:bg-primary/90 disabled:opacity-50";
export const input = "min-h-11 w-full rounded-md border border-input bg-background px-3 text-sm";
