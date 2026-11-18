import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import { validAnswers } from "./registration-fixtures";

const db = new PGlite();
const ip = "192.0.2.10";
beforeAll(async () => {
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create schema storage;
    create table public.test_access(admin boolean); insert into public.test_access values(true);
    create function public.is_admin() returns boolean language sql as 'select admin from public.test_access';
    create function public.is_invited() returns boolean language sql as 'select true';
    create table public.candidates(id uuid primary key default gen_random_uuid(), first_name text not null, surname text, email text, phone text, status text, resume_path text);
    create table public.employers(id uuid primary key default gen_random_uuid(),name text);
    create table public.matches(id uuid primary key default gen_random_uuid(),candidate_id uuid,employer_id uuid);
    create table storage.objects(bucket_id text,name text);
  `);
  const migration = await readFile(".lovable/drafts/drft_01m7pf7227fq78yhahx5brqxsn/migrations/20261118062300_candidate_registration.sql", "utf8");
  await db.exec(migration);
}, 60000);
afterAll(async () => db.close());

describe.sequential("staged registration database rules", () => {
  it("starts with the exact supplied consent version and free service wording", async () => {
    const result = await db.query<{ version: number; text: string }>("select version,text from public.registration_consent_versions");
    expect(Number(result.rows[0]?.version)).toBe(1);
    expect(result.rows[0]?.text).toContain("free of charge");
  });
  it("allows five attempts per IP per hour and blocks the sixth", async () => {
    for (let n = 0; n < 6; n++) {
      const result = await db.query<{ allowed: boolean }>("select public.registration_start($1,$2,'test',1,'Alex Example',false) as allowed", [n.toString(16).padStart(64, "0"), ip]);
      expect(result.rows[0]?.allowed).toBe(n < 5);
    }
    const result = await db.query<{ attempts: number }>("select attempts from public.registration_submission_limits where ip=$1", [ip]);
    expect(result.rows[0]?.attempts).toBe(6);
  });
  it("resets the attempt limit after one hour", async () => {
    await db.query("update public.registration_submission_limits set window_started_at=now()-interval '61 minutes' where ip=$1", [ip]);
    const result = await db.query<{ allowed: boolean }>("select public.registration_start($1,$2,'test',1,'Alex Example',false) as allowed", ["a".repeat(64), ip]);
    expect(result.rows[0]?.allowed).toBe(true);
  });
  it("rejects missing files without creating a partial candidate", async () => {
    await expect(db.query("select public.registration_submit($1,$2::jsonb,$3::text[])", ["a".repeat(64), JSON.stringify(validAnswers), ["cv"]])).rejects.toThrow();
    const result = await db.query<{ count: number }>("select count(*)::int as count from candidates");
    expect(result.rows[0]?.count).toBe(0);
  });
  it("increments consent version on each save and preserves old wording", async () => {
    const a = await db.query<{ v: number }>("select registration_save_consent('New consent text for candidates','https://example.test/privacy') as v");
    const b = await db.query<{ v: number }>("select registration_save_consent('A further consent text for candidates','https://example.test/privacy') as v");
    expect(Number(a.rows[0]?.v)).toBe(2); expect(Number(b.rows[0]?.v)).toBe(3);
    const original = await db.query<{ text: string }>("select text from registration_consent_versions where version=1");
    expect(original.rows[0]?.text).toContain("Your privacy and consent");
  });
  it("rejects non-admin consent edits", async () => {
    await db.exec("update test_access set admin=false");
    await expect(db.query("select registration_save_consent('No permission to change this','https://example.test')")).rejects.toThrow(/Only admins/);
    await db.exec("update test_access set admin=true");
  });
  it("creates one pending-review candidate and preserves accepted wording despite later changes", async () => {
    for (const slot of ["cv", "video-1", "video-2", "video-3"]) await db.query(`insert into candidate_registration_files(token_hash,slot,bucket,path,name,mime,size,type,duration)
      values($1,$2,$3,$4,$5,$6,1000,$7,$8)`, ["a".repeat(64), slot, slot === "cv" ? "candidate-registration-documents" : "candidate-registration-videos", `test/${slot}`, slot === "cv" ? "cv.pdf" : `${slot}.mp4`, slot === "cv" ? "application/pdf" : "video/mp4", slot === "cv" ? "cv" : "video", slot === "cv" ? null : 90]);
    const args = ["a".repeat(64), JSON.stringify(validAnswers), ["cv", "video-1", "video-2", "video-3"]];
    await db.query("select public.registration_submit($1,$2::jsonb,$3::text[])", args);
    await db.query("select public.registration_submit($1,$2::jsonb,$3::text[])", args);
    const result = await db.query<{ source: string; status: string }>("select source,status from candidates");
    expect(result.rows).toEqual([{ source: "self_registered", status: "pending_review" }]);
    const consent = await db.query<{ version: number; text: string; typed_name: string; other_roles: boolean }>("select version,text,typed_name,other_roles from candidate_registration_consents");
    expect(Number(consent.rows[0]?.version)).toBe(1);
    expect(consent.rows[0]?.typed_name).toBe("Alex Example");
    expect(consent.rows[0]?.other_roles).toBe(false);
    expect(consent.rows[0]?.text).toContain("Your privacy and consent");
  });
  it("blocks a Pty Ltd variant at database match creation", async () => {
    await db.exec("insert into employers(name) values('BLOCKED HOTEL')");
    await expect(db.exec("insert into matches(candidate_id,employer_id) select c.id,e.id from candidates c cross join employers e")).rejects.toThrow(/Do not contact/);
    await db.exec("insert into employers(name) values('Unrelated Resort')");
    await expect(db.exec("insert into matches(candidate_id,employer_id) select c.id,e.id from candidates c cross join employers e where e.name='Unrelated Resort'")).resolves.toBeDefined();
  });
  it("grants no anonymous candidate, consent, file or upload-session reads", async () => {
    await db.exec("set role anon");
    for (const table of ["candidate_registrations", "candidate_registration_consents", "candidate_registration_files", "registration_upload_sessions"]) await expect(db.query(`select * from public.${table}`)).rejects.toThrow(/permission denied/);
    await db.exec("reset role");
  });
});