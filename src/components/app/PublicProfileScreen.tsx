import { useQuery } from "@tanstack/react-query";
import { getPublicProfile } from "@/lib/publicProfile.functions";
import type { ProfileData } from "@/lib/types";

export function PublicProfileScreen({ token }: { token: string }) {
  const { data, isLoading } = useQuery({
    queryKey: ["public-profile", token],
    queryFn: () => getPublicProfile({ data: { token } }),
  });

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <p className="text-muted-foreground">Loading profile…</p>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <div className="max-w-md text-center">
          <h1 className="text-xl font-bold">This profile isn't available</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            The link may have been deactivated. Contact Signature Staff if you think this is a mistake.
          </p>
        </div>
      </div>
    );
  }

  const details = (data.details ?? {}) as Partial<ProfileData>;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="bg-brand-navy text-white print:hidden">
        <div className="mx-auto flex max-w-2xl items-center gap-3 px-4 py-3">
          <span className="inline-flex items-center rounded-full bg-white px-3 py-1.5">
            <img src="/brand/signature-staff-logo.png" alt="Signature Staff" className="h-7 w-auto" width={120} height={28} />
          </span>
          <span className="font-display text-lg font-extrabold tracking-wide">Candidate profile</span>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 py-8">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-3xl font-extrabold">{data.first_name}</h1>
            {data.headline && <p className="mt-1 text-lg text-muted-foreground">{data.headline}</p>}
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-11 items-center rounded-md bg-primary px-4 text-sm font-bold uppercase tracking-wide text-primary-foreground hover:bg-primary/90 print:hidden"
          >
            Download PDF
          </button>
        </div>

        <p className="mt-6 whitespace-pre-line leading-relaxed">{data.summary}</p>

        {details.skills && details.skills.length > 0 && (
          <section className="mt-6">
            <h2 className="text-xl font-bold">Skills</h2>
            <ul className="mt-2 flex flex-wrap gap-2">
              {details.skills.map((s) => (
                <li key={s} className="rounded-full border border-border bg-muted px-3 py-1 text-sm">
                  {s}
                </li>
              ))}
            </ul>
          </section>
        )}

        {details.experience && (
          <section className="mt-6">
            <h2 className="text-xl font-bold">Experience</h2>
            <p className="mt-2 whitespace-pre-line text-sm leading-relaxed">{details.experience}</p>
          </section>
        )}

        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {details.target_titles && details.target_titles.length > 0 && (
            <section>
              <h2 className="text-lg font-bold">Target roles</h2>
              <ul className="mt-1 list-inside list-disc text-sm">
                {details.target_titles.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </section>
          )}
          {details.locations && details.locations.length > 0 && (
            <section>
              <h2 className="text-lg font-bold">Locations</h2>
              <ul className="mt-1 list-inside list-disc text-sm">
                {details.locations.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
            </section>
          )}
          {details.industries && details.industries.length > 0 && (
            <section>
              <h2 className="text-lg font-bold">Industries</h2>
              <ul className="mt-1 list-inside list-disc text-sm">
                {details.industries.map((i) => (
                  <li key={i}>{i}</li>
                ))}
              </ul>
            </section>
          )}
          {details.availability && (
            <section>
              <h2 className="text-lg font-bold">Availability</h2>
              <p className="mt-1 text-sm">{details.availability}</p>
            </section>
          )}
        </div>

        <footer className="mt-10 border-t pt-4 text-sm text-muted-foreground">
          <p>
            {data.first_name} is represented by <strong>Signature Staff</strong>, Cairns. To arrange an introduction or
            discuss placement, contact the Signature Staff team.
          </p>
        </footer>
      </main>
    </div>
  );
}
