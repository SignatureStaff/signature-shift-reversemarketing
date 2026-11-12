import { useQuery } from "@tanstack/react-query";
import { Briefcase, Building2, CalendarClock, MapPin, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { getPublicProfile } from "@/lib/publicProfile.functions";
import type { ProfileData } from "@/lib/types";

// Public contact address for the "Contact Signature Staff" button. Settings has no
// public contact address the anonymous page can read, so the button stays hidden.
const CONTACT_EMAIL: string | null = null;

function yearsOfExperience(text?: string): string | null {
  const m = text?.match(/(\d{1,2})\+?\s*(?:years?|yrs?)/i);
  return m ? `${m[1]}+ years experience` : null;
}

function Hero({ children, showPrint }: { children?: ReactNode; showPrint?: boolean }) {
  return (
    <header className="profile-hero relative overflow-hidden bg-brand-navy text-white">
      <svg aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" preserveAspectRatio="none" viewBox="0 0 100 100">
        <polygon points="62,0 100,0 100,100 82,100" className="fill-brand-sky" opacity="0.14" />
        <polygon points="78,0 100,0 100,100 94,100" className="fill-brand-sky" opacity="0.22" />
      </svg>
      <div className="relative mx-auto max-w-3xl px-4 pb-10 pt-4 sm:px-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center rounded-full bg-white px-3 py-1.5">
              <img src="/brand/signature-staff-logo.png" alt="Signature Staff" className="h-7 w-auto" width={120} height={28} />
            </span>
            <span className="font-display text-sm font-bold uppercase tracking-[0.2em] text-brand-sky">Candidate profile</span>
          </div>
          {showPrint && (
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex min-h-11 items-center rounded-md bg-primary px-4 text-sm font-bold uppercase tracking-wide text-primary-foreground hover:bg-primary/90 print:hidden"
            >
              Download PDF
            </button>
          )}
        </div>
        {children}
      </div>
    </header>
  );
}

const card = "profile-card rounded-xl bg-card p-5 text-card-foreground shadow-[0_6px_24px_-12px_color-mix(in_oklab,var(--brand-navy)_35%,transparent)] sm:p-6";

function SmallCard({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: ReactNode }) {
  return (
    <section className={card}>
      <h2 className="flex items-center gap-2 text-lg font-bold">
        <Icon aria-hidden className="h-5 w-5 text-brand-sky" strokeWidth={1.75} />
        {title}
      </h2>
      <div className="mt-2 text-sm leading-relaxed">{children}</div>
    </section>
  );
}

function List({ items }: { items: string[] }) {
  return (
    <ul className="space-y-1">
      {items.map((i) => (
        <li key={i}>{i}</li>
      ))}
    </ul>
  );
}

function Footer() {
  return (
    <footer className="mx-auto max-w-3xl px-4 pb-10 pt-6 text-center text-xs text-muted-foreground sm:px-6">
      <p>Represented by Signature Staff · Cairns &amp; Townsville, QLD</p>
      <p className="mt-1">Profile shared in confidence. Please don't forward.</p>
    </footer>
  );
}

export function PublicProfileScreen({ token }: { token: string }) {
  const { data, isLoading } = useQuery({
    queryKey: ["public-profile", token],
    queryFn: () => getPublicProfile({ data: { token } }),
  });

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background">
        <Hero />
        <p className="mt-10 text-center text-muted-foreground">Loading profile…</p>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="min-h-screen bg-background">
        <Hero />
        <main className="mx-auto -mt-4 max-w-md px-4">
          <div className={`${card} text-center`}>
            <h1 className="text-2xl">This profile isn't available</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              The link may have been deactivated. Contact Signature Staff if you think this is a mistake.
            </p>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  const d = (data.details ?? {}) as Partial<ProfileData>;
  const facts = [d.target_titles?.[0], d.locations?.[0], d.availability, yearsOfExperience(d.experience)].filter(
    (f): f is string => !!f && f.trim().length > 0,
  );

  return (
    <div className="profile-page min-h-screen bg-background text-foreground">
      <Hero showPrint>
        <div className="mt-8">
          <h1 className="font-display text-5xl font-extrabold leading-none sm:text-6xl">{data.first_name}</h1>
          {data.headline && <p className="mt-2 text-lg font-semibold text-brand-sky sm:text-xl">{data.headline}</p>}
          {facts.length > 0 && (
            <ul className="mt-5 flex flex-wrap gap-2">
              {facts.map((f) => (
                <li key={f} className="rounded-full border border-brand-sky/50 bg-brand-sky/15 px-3 py-1.5 text-sm font-medium">
                  {f}
                </li>
              ))}
            </ul>
          )}
        </div>
      </Hero>

      <main className="mx-auto -mt-4 max-w-3xl space-y-4 px-4 sm:px-6">
        {data.summary && (
          <section className={card}>
            <h2 className="text-xl font-bold">About</h2>
            <p className="mt-3 max-w-[65ch] whitespace-pre-line leading-relaxed">{data.summary}</p>
          </section>
        )}

        {d.skills && d.skills.length > 0 && (
          <section className={card}>
            <h2 className="text-xl font-bold">Skills</h2>
            <ul className="mt-3 flex flex-wrap gap-2">
              {d.skills.map((s) => (
                <li key={s} className="rounded-full bg-secondary px-3 py-1.5 text-sm font-medium text-brand-navy">
                  {s}
                </li>
              ))}
            </ul>
          </section>
        )}

        {d.experience && (
          <section className={`${card} border-l-4 border-brand-sky`}>
            <h2 className="text-xl font-bold">Experience</h2>
            <p className="mt-3 max-w-[70ch] whitespace-pre-line text-sm leading-relaxed">{d.experience}</p>
          </section>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          {d.target_titles && d.target_titles.length > 0 && (
            <SmallCard icon={Briefcase} title="Target roles"><List items={d.target_titles} /></SmallCard>
          )}
          {d.locations && d.locations.length > 0 && (
            <SmallCard icon={MapPin} title="Locations"><List items={d.locations} /></SmallCard>
          )}
          {d.industries && d.industries.length > 0 && (
            <SmallCard icon={Building2} title="Industries"><List items={d.industries} /></SmallCard>
          )}
          {d.availability && (
            <SmallCard icon={CalendarClock} title="Availability"><p>{d.availability}</p></SmallCard>
          )}
        </div>

        <section className="profile-card profile-hero rounded-xl bg-brand-navy p-6 text-white">
          <h2 className="text-2xl font-bold">Interested in meeting {data.first_name}?</h2>
          <p className="mt-2 leading-relaxed">Signature Staff will arrange the introduction and handle the placement.</p>
          {CONTACT_EMAIL && (
            <a
              href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(`Introduction to ${data.first_name}`)}`}
              className="mt-4 inline-flex min-h-11 items-center rounded-md bg-primary px-5 text-sm font-bold uppercase tracking-wide text-primary-foreground hover:bg-primary/90 print:hidden"
            >
              Contact Signature Staff
            </a>
          )}
        </section>
      </main>
      <Footer />
    </div>
  );
}
