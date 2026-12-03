import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import {
  RemovalError,
  removeCandidateEmployers,
  type RemovalMatch,
  type RemovalStore,
} from "@/lib/employer-removal";
import {
  isClearableNeedsContact,
  matchOutreachState,
  type DncEntry,
} from "@/lib/outreachResearch.shared";

/* ------------------------------------------------------------------ */
/* A real Postgres with the production cascades and the 0003 tables     */
/* ------------------------------------------------------------------ */

const db = new PGlite();

/** The same calls the Supabase store makes, written as SQL. */
const store: RemovalStore = {
  async candidateMatches(candidateId) {
    const { rows } = await db.query<{
      id: string;
      employer_id: string;
      name: string | null;
      ad_url: string | null;
      has_contact: boolean;
      employer_url: string | null;
      email: string | null;
      first_name: string | null;
      last_name: string | null;
    }>(
      `select m.id, m.employer_id, e.name, e.ad_url, c.match_id is not null as has_contact, c.employer_url, c.email, c.first_name, c.last_name
       from matches m left join employers e on e.id=m.employer_id left join match_contacts c on c.match_id=m.id where m.candidate_id=$1`,
      [candidateId],
    );
    return rows.map((r): RemovalMatch => ({
      id: r.id,
      employer_id: r.employer_id,
      employer: r.name === null ? null : { name: r.name, ad_url: r.ad_url },
      contact: r.has_contact
        ? {
            employer_url: r.employer_url,
            email: r.email,
            first_name: r.first_name,
            last_name: r.last_name,
          }
        : null,
    }));
  },
  async doNotContact(candidateId) {
    const { rows } = await db.query<{
      type: "employer" | "person";
      name: string;
      aliases: string[];
      email: string | null;
      domain: string | null;
      note: string | null;
    }>(
      "select type, name, aliases, email, domain, note from candidate_do_not_contact where candidate_id=$1",
      [candidateId],
    );
    return rows.map((r): DncEntry => ({
      type: r.type,
      name: r.name,
      aliases: r.aliases,
      email: r.email ?? "",
      domain: r.domain ?? "",
      note: r.note ?? "",
    }));
  },
  async deleteMatches(candidateId, matchIds) {
    const { rows } = await db.query<{ id: string }>(
      "delete from matches where candidate_id=$1 and id = any($2::uuid[]) returning id",
      [candidateId, matchIds],
    );
    return rows.map((r) => r.id);
  },
  async employersStillMatched(employerIds) {
    const { rows } = await db.query<{ employer_id: string }>(
      "select distinct employer_id from matches where employer_id = any($1::uuid[])",
      [employerIds],
    );
    return rows.map((r) => r.employer_id);
  },
  async deleteEmployers(employerIds) {
    const { rows } = await db.query<{ id: string }>(
      "delete from employers where id = any($1::uuid[]) returning id",
      [employerIds],
    );
    return rows.map((r) => r.id);
  },
};

const ids: Record<string, string> = {};
const one = async <T>(sql: string, params: unknown[] = []) =>
  (await db.query<T>(sql, params)).rows[0]!;
const count = async (sql: string, params: unknown[] = []) =>
  (await one<{ n: number }>(`select (${sql})::int as n`, params)).n;

async function addEmployer(
  key: string,
  name: string,
  candidate: string,
  contact?: { email?: string | null; first?: string; last?: string },
  draft = false,
) {
  const employer =
    ids[`e:${key}`] ??
    (await one<{ id: string }>("insert into employers(name) values($1) returning id", [name])).id;
  ids[`e:${key}`] = employer;
  const match = (
    await one<{ id: string }>(
      "insert into matches(candidate_id,employer_id) values($1,$2) returning id",
      [candidate, employer],
    )
  ).id;
  ids[`m:${key}:${candidate === ids["vlasta"] ? "v" : "o"}`] = match;
  if (contact) {
    await db.query(
      "insert into match_contacts(match_id,email,first_name,last_name,source_url) values($1,$2,$3,$4,'https://example.test')",
      [match, contact.email ?? null, contact.first ?? null, contact.last ?? null],
    );
  }
  if (draft)
    await db.query("insert into outreach_drafts(match_id,subject,body) values($1,'Hi','Body')", [
      match,
    ]);
  return match;
}

const DNC_SNAPSHOT =
  "select string_agg(id::text||type||name||coalesce(email,''), ',' order by id) from candidate_do_not_contact";

beforeAll(async () => {
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create schema storage;
    create function public.is_admin() returns boolean language sql as 'select true';
    create function public.is_invited() returns boolean language sql as 'select true';
    create table public.candidates(id uuid primary key default gen_random_uuid(), first_name text not null, surname text, email text, phone text, status text, resume_path text);
    create table public.employers(id uuid primary key default gen_random_uuid(), name text not null, ad_url text);
    create table public.matches(id uuid primary key default gen_random_uuid(),
      candidate_id uuid not null references public.candidates(id) on delete cascade,
      employer_id uuid not null references public.employers(id) on delete cascade);
    create table public.outreach_drafts(id uuid primary key default gen_random_uuid(),
      match_id uuid not null references public.matches(id) on delete cascade, subject text, body text);
    create table storage.objects(bucket_id text,name text);
  `);
  for (const file of [
    "0002_candidate_registration.sql",
    "0003_outreach_contacts_and_do_not_contact.sql",
  ]) {
    await db.exec(await readFile(`drizzle/migrations/${file}`, "utf8"));
  }
}, 60000);
afterAll(async () => db.close());

beforeEach(async () => {
  await db.exec("delete from candidates; delete from employers;");
  for (const key of Object.keys(ids)) delete ids[key];
  ids["vlasta"] = (
    await one<{ id: string }>("insert into candidates(first_name) values('Vlasta') returning id")
  ).id;
  ids["other"] = (
    await one<{ id: string }>("insert into candidates(first_name) values('Other') returning id")
  ).id;
  const v = ids["vlasta"];
  await db.query(
    "insert into candidate_do_not_contact(candidate_id,type,name) values($1,'employer','Four Seasons'),($1,'person','Gaetana Marmo')",
    [v],
  );
  await db.query("insert into employer_search_runs(candidate_id,employers_added) values($1,9)", [
    v,
  ]);
  // Vlasta's list.
  await addEmployer(
    "pullman",
    "Pullman Palm Cove Sea Temple Resort & Spa",
    v,
    { email: "jenna.wray@accor.com", first: "Jenna", last: "Wray" },
    true,
  );
  await addEmployer("heron", "Heron Island Resort", v, undefined, true); // no contact record at all
  await addEmployer("daintree", "Daintree Ecolodge", v, { email: null }); // contact record, no email
  await addEmployer(
    "stregis",
    "The St. Regis Mardavall Mallorca Resort",
    v,
    { email: null, first: "Maria", last: "Moreno" },
    true,
  );
  await addEmployer("fourseasons", "Four Seasons Resort Mallorca at Formentor", v, undefined).catch(
    () => undefined,
  ); // trigger refuses it
  // A shared employer row: both candidates have it on their list.
  await addEmployer("shared", "Crystalbrook Riley", v);
  await addEmployer(
    "shared",
    "Crystalbrook Riley",
    ids["other"]!,
    { email: "careers@crystalbrook.com" },
    true,
  );
  await addEmployer("otheronly", "Daydream Island", ids["other"]!, undefined, true);
});

/* ------------------------------------------------------------------ */

describe("Remove one employer", () => {
  it("removes the employer with its match, outreach draft and contact", async () => {
    const match = ids["m:stregis:v"]!;
    const result = await removeCandidateEmployers(store, {
      mode: "one",
      candidateId: ids["vlasta"]!,
      matchId: match,
    });
    expect(result).toEqual({ removed: 1, sharedEmployersKept: 0 });
    expect(await count("select count(*) from matches where id=$1", [match])).toBe(0);
    expect(await count("select count(*) from outreach_drafts where match_id=$1", [match])).toBe(0);
    expect(await count("select count(*) from match_contacts where match_id=$1", [match])).toBe(0);
    expect(await count("select count(*) from employers where id=$1", [ids["e:stregis"]])).toBe(0);
  });

  it("leaves other candidates' employers, matches and drafts alone", async () => {
    await removeCandidateEmployers(store, {
      mode: "one",
      candidateId: ids["vlasta"]!,
      matchId: ids["m:pullman:v"]!,
    });
    expect(await count("select count(*) from matches where candidate_id=$1", [ids["other"]])).toBe(
      2,
    );
    expect(
      await count(
        "select count(*) from outreach_drafts d join matches m on m.id=d.match_id where m.candidate_id=$1",
        [ids["other"]],
      ),
    ).toBe(2);
    expect(await count("select count(*) from employers where name='Daydream Island'")).toBe(1);
  });

  it("keeps an employer row another candidate still uses", async () => {
    const result = await removeCandidateEmployers(store, {
      mode: "one",
      candidateId: ids["vlasta"]!,
      matchId: ids["m:shared:v"]!,
    });
    expect(result).toEqual({ removed: 1, sharedEmployersKept: 1 });
    expect(await count("select count(*) from employers where id=$1", [ids["e:shared"]])).toBe(1);
    expect(await count("select count(*) from matches where id=$1", [ids["m:shared:o"]])).toBe(1);
    expect(
      await count("select count(*) from match_contacts where match_id=$1", [ids["m:shared:o"]]),
    ).toBe(1);
  });

  it("fails clearly and changes nothing for a missing match or another candidate's match", async () => {
    const before = await count("select count(*) from matches");
    await expect(
      removeCandidateEmployers(store, {
        mode: "one",
        candidateId: ids["vlasta"]!,
        matchId: crypto.randomUUID(),
      }),
    ).rejects.toThrow(/no longer on this candidate's list\. Nothing was removed/);
    await expect(
      removeCandidateEmployers(store, {
        mode: "one",
        candidateId: ids["vlasta"]!,
        matchId: ids["m:otheronly:o"]!,
      }),
    ).rejects.toBeInstanceOf(RemovalError);
    expect(await count("select count(*) from matches")).toBe(before);
  });
});

describe("Clear Needs contact", () => {
  async function clearableIds() {
    const entries = await store.doNotContact(ids["vlasta"]!);
    return (await store.candidateMatches(ids["vlasta"]!))
      .filter((m) => isClearableNeedsContact(matchOutreachState(m.employer, m.contact, entries)))
      .map((m) => m.id);
  }

  it("removes only employers with no contact email", async () => {
    const chosen = await clearableIds();
    expect(chosen.sort()).toEqual(
      [ids["m:heron:v"], ids["m:daintree:v"], ids["m:stregis:v"], ids["m:shared:v"]].sort(),
    );
    const result = await removeCandidateEmployers(store, {
      mode: "needs-contact",
      candidateId: ids["vlasta"]!,
      matchIds: chosen,
    });
    expect(result).toEqual({ removed: 4, sharedEmployersKept: 1 });
    const left = await db.query<{ name: string }>(
      "select e.name from matches m join employers e on e.id=m.employer_id where m.candidate_id=$1",
      [ids["vlasta"]],
    );
    expect(left.rows.map((r) => r.name)).toEqual(["Pullman Palm Cove Sea Temple Resort & Spa"]);
    expect(
      await count(
        "select count(*) from outreach_drafts d join matches m on m.id=d.match_id where m.candidate_id=$1",
        [ids["vlasta"]],
      ),
    ).toBe(1);
  });

  it("keeps an employer blocked by the do-not-contact list, even with no contact", async () => {
    // Added before the employer went on the list, so the database trigger didn't refuse it.
    await db.query("delete from candidate_do_not_contact where name='Four Seasons'");
    const blocked = await addEmployer(
      "fs",
      "Four Seasons Resort Maldives at Kuda Huraa",
      ids["vlasta"]!,
    );
    await db.query(
      "insert into candidate_do_not_contact(candidate_id,type,name) values($1,'employer','Four Seasons')",
      [ids["vlasta"]],
    );
    const chosen = await clearableIds();
    expect(chosen).not.toContain(blocked);
    await removeCandidateEmployers(store, {
      mode: "needs-contact",
      candidateId: ids["vlasta"]!,
      matchIds: chosen,
    });
    expect(await count("select count(*) from matches where id=$1", [blocked])).toBe(1);
    // And asking for it directly is refused without removing anything.
    const before = await count("select count(*) from matches");
    await expect(
      removeCandidateEmployers(store, {
        mode: "needs-contact",
        candidateId: ids["vlasta"]!,
        matchIds: [blocked],
      }),
    ).rejects.toThrow(/changed since the page loaded/);
    expect(await count("select count(*) from matches")).toBe(before);
  });

  it("refuses the whole request if any employer gained a contact email since the page loaded", async () => {
    const chosen = await clearableIds();
    await db.query("update match_contacts set email='hello@daintree.com.au' where match_id=$1", [
      ids["m:daintree:v"],
    ]);
    const before = await count("select count(*) from matches");
    await expect(
      removeCandidateEmployers(store, {
        mode: "needs-contact",
        candidateId: ids["vlasta"]!,
        matchIds: chosen,
      }),
    ).rejects.toThrow(/1 of these employers has changed.*Nothing was removed/);
    expect(await count("select count(*) from matches")).toBe(before);
  });

  it("treats a contact who is on the do-not-contact list as no contact", async () => {
    await db.query("alter table match_contacts disable trigger outreach_block_contact");
    await db.query(
      "update match_contacts set first_name='Gaetana', last_name='Marmo', email='g@stregis.com' where match_id=$1",
      [ids["m:stregis:v"]],
    );
    await db.query("alter table match_contacts enable trigger outreach_block_contact");
    expect(await clearableIds()).toContain(ids["m:stregis:v"]);
  });

  it("never changes the do-not-contact list, the candidate or the search log", async () => {
    const dnc = await one<{ string_agg: string }>(DNC_SNAPSHOT);
    await removeCandidateEmployers(store, {
      mode: "needs-contact",
      candidateId: ids["vlasta"]!,
      matchIds: await clearableIds(),
    });
    await removeCandidateEmployers(store, {
      mode: "one",
      candidateId: ids["vlasta"]!,
      matchId: ids["m:pullman:v"]!,
    });
    expect(await one<{ string_agg: string }>(DNC_SNAPSHOT)).toEqual(dnc);
    expect(
      await count("select count(*) from candidate_do_not_contact where candidate_id=$1", [
        ids["vlasta"],
      ]),
    ).toBe(2);
    expect(await count("select count(*) from candidates")).toBe(2);
    expect(await count("select count(*) from employer_search_runs")).toBe(1);
  });

  it("rejects an empty request", async () => {
    await expect(
      removeCandidateEmployers(store, {
        mode: "needs-contact",
        candidateId: ids["vlasta"]!,
        matchIds: [],
      }),
    ).rejects.toThrow(/no employers to remove/);
  });
});

/* ------------------------------------------------------------------ */
/* Who can call it                                                     */
/* ------------------------------------------------------------------ */

const request = vi.hoisted(() => ({
  current: new Request("https://app.test/_serverFn") as Request,
}));
vi.mock("@tanstack/react-start/server", () => ({ getRequest: () => request.current }));

describe("access", () => {
  it("rejects calls with no sign-in or a malformed token before any database work", async () => {
    vi.stubEnv("SUPABASE_URL", "https://example.supabase.test");
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
    const { requireSupabaseAuth } = await import("@/integrations/supabase/auth-middleware");
    const server = (
      requireSupabaseAuth as unknown as {
        options: { server: (a: { next: () => unknown }) => Promise<unknown> };
      }
    ).options.server;
    const next = vi.fn();
    request.current = new Request("https://app.test/_serverFn");
    await expect(server({ next })).rejects.toThrow(/Unauthorized: No authorization header/);
    request.current = new Request("https://app.test/_serverFn", {
      headers: { authorization: "Bearer not-a-jwt" },
    });
    await expect(server({ next })).rejects.toThrow(/Unauthorized: Invalid token/);
    expect(next).not.toHaveBeenCalled();
    vi.unstubAllEnvs();
  });

  it("puts both actions behind the sign-in check", async () => {
    const source = await readFile("src/lib/employers.functions.ts", "utf8");
    for (const name of ["removeEmployer", "clearNeedsContact"]) {
      expect(source).toMatch(
        new RegExp(
          `export const ${name} = createServerFn\\(\\{ method: "POST" \\}\\)\\s*\\.middleware\\(\\[requireSupabaseAuth\\]\\)`,
        ),
      );
    }
    expect(source).toMatch(
      /async function removeEmployers[\s\S]*?await assertInvitedStaff\(supabase\);[\s\S]*?supabaseAdmin/,
    );
  });

  it("allows only invited staff, since deletes bypass row-level security", async () => {
    vi.doMock("@/lib/outreach-db.server", () => ({
      loadDoNotContact: vi.fn(),
      outreachDb: vi.fn(),
    }));
    const { assertInvitedStaff } = await import("@/lib/employer-removal.server");
    const rpc = (data: unknown, error: unknown = null) =>
      ({ rpc: vi.fn().mockResolvedValue({ data, error }) }) as never;
    await expect(assertInvitedStaff(rpc(true))).resolves.toBeUndefined();
    await expect(assertInvitedStaff(rpc(false))).rejects.toThrow(
      /Only Signature Staff team members/,
    );
    await expect(assertInvitedStaff(rpc(null, { message: "JWT expired" }))).rejects.toThrow(
      /Only Signature Staff team members/,
    );
  });
});
