import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";

const db = new PGlite();
let candidate = "";
let other = "";

async function addMatch(candidateId: string, name: string): Promise<string> {
  const employer = await db.query<{ id: string }>(
    "insert into employers(name) values($1) returning id",
    [name],
  );
  const match = await db.query<{ id: string }>(
    "insert into matches(candidate_id,employer_id) values($1,$2) returning id",
    [candidateId, employer.rows[0]!.id],
  );
  return match.rows[0]!.id;
}

beforeAll(async () => {
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create schema storage;
    create function public.is_admin() returns boolean language sql as 'select true';
    create function public.is_invited() returns boolean language sql as 'select true';
    create table public.candidates(id uuid primary key default gen_random_uuid(), first_name text not null, surname text, email text, phone text, status text, resume_path text);
    create table public.employers(id uuid primary key default gen_random_uuid(),name text);
    create table public.matches(id uuid primary key default gen_random_uuid(),candidate_id uuid,employer_id uuid);
    create table storage.objects(bucket_id text,name text);
  `);
  for (const file of [
    "0002_candidate_registration.sql",
    "0003_outreach_contacts_and_do_not_contact.sql",
  ]) {
    await db.exec(await readFile(`drizzle/migrations/${file}`, "utf8"));
  }
  candidate = (
    await db.query<{ id: string }>(
      "insert into candidates(first_name) values('Vlasta') returning id",
    )
  ).rows[0]!.id;
  other = (
    await db.query<{ id: string }>(
      "insert into candidates(first_name) values('Other') returning id",
    )
  ).rows[0]!.id;
  await db.query(
    "insert into candidate_do_not_contact(candidate_id,type,name,aliases) values($1,'employer','Four Seasons','{Kuda Huraa}')",
    [candidate],
  );
  await db.query(
    "insert into candidate_do_not_contact(candidate_id,type,name,email) values($1,'person','Gaetana Marmo','g.marmo@stregis.com')",
    [candidate],
  );
}, 60000);
afterAll(async () => db.close());

describe.sequential("outreach database rules", () => {
  it("blocks a match with a do-not-contact employer by name or alias", async () => {
    await expect(addMatch(candidate, "Four Seasons Resort Mallorca at Formentor")).rejects.toThrow(
      /Do not contact/,
    );
    await expect(addMatch(candidate, "Resort at Kuda Huraa")).rejects.toThrow(/Do not contact/);
  });

  it("only blocks for the candidate whose list it is", async () => {
    await expect(addMatch(other, "Four Seasons Resort Maldives")).resolves.toBeTruthy();
  });

  it("refuses a listed person as a contact, by name or email, but allows someone else", async () => {
    const match = await addMatch(candidate, "The St. Regis Mardavall Mallorca Resort");
    await expect(
      db.query(
        "insert into match_contacts(match_id,first_name,last_name) values($1,'Gaetana','Marmo')",
        [match],
      ),
    ).rejects.toThrow(/Do not contact/);
    await expect(
      db.query("insert into match_contacts(match_id,email) values($1,'G.Marmo@stregis.com')", [
        match,
      ]),
    ).rejects.toThrow(/Do not contact/);
    await db.query(
      "insert into match_contacts(match_id,first_name,last_name,email,source_url) values($1,'Maria','Moreno','careers@stregis.com','https://example.test')",
      [match],
    );
    await expect(
      db.query(
        "update match_contacts set first_name='Gaetana', last_name='Marmo' where match_id=$1",
        [match],
      ),
    ).rejects.toThrow(/Do not contact/);
  });

  it("rejects more than one email in a contact", async () => {
    const match = await addMatch(candidate, "Two Emails Day Spa");
    await expect(
      db.query("insert into match_contacts(match_id,email) values($1,'a@x.com, b@x.com')", [match]),
    ).rejects.toThrow();
  });

  it("logs search counts and cascades on candidate delete", async () => {
    await db.query(
      "insert into employer_search_runs(candidate_id,employers_added,employers_excluded,claude_excluded) values($1,7,3,2)",
      [candidate],
    );
    await db.query("delete from candidates where id=$1", [candidate]);
    const left = await db.query<{ n: number }>(
      "select (select count(*) from candidate_do_not_contact)::int + (select count(*) from employer_search_runs)::int as n",
    );
    expect(left.rows[0]?.n).toBe(0);
  });
});
