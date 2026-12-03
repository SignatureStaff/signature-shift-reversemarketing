import { describe, expect, it } from "vitest";
import {
  FLAG,
  ZREC_SOURCE,
  contactSafety,
  dncSignature,
  employerDncMatch,
  greetingLine,
  mentionsDnc,
  normaliseEmployerName,
  parseResearchReply,
  personDncMatch,
  plainText,
  retryMessage,
  screenReply,
  withGreeting,
  type DncEntry,
} from "@/lib/outreachResearch.shared";

const blank = { email: "", domain: "", note: "", aliases: [] as string[] };
const FOUR_SEASONS: DncEntry = { ...blank, type: "employer", name: "Four Seasons" };
const GAETANA: DncEntry = { ...blank, type: "person", name: "Gaetana Marmo" };

const row = (over: Record<string, unknown>) => ({
  employer_name: "",
  employer_url: "",
  is_existing_client: false,
  contact_first_name: "",
  contact_last_name: "",
  contact_role: "",
  contact_email: "",
  contact_source_url: "",
  contact_verified_current: true,
  personalisation_note: "",
  personalisation_source_url: "",
  reason: "",
  ...over,
});

// Shaped like the Vlasta search: spa and wellness employers, some existing clients.
const vlastaReply = {
  employers: [
    row({
      employer_name: "Four Seasons Resort Mallorca at Formentor",
      employer_url: "https://www.fourseasons.com/mallorca/",
      contact_first_name: "Diane",
      contact_last_name: "Eripret",
      contact_role: "Spa Director",
      reason: "Hiring massage therapists for 2027",
    }),
    row({
      employer_name: "Four Seasons Resort Maldives at Kuda Huraa",
      employer_url: "https://www.fourseasons.com/maldiveskh/",
      reason: "Spa Therapist role including yoga",
    }),
    row({
      employer_name: "Four Seasons Resort Peninsula Papagayo (Costa Rica)",
      employer_url: "https://www.fourseasons.com/costarica/",
      reason: "Massage Therapist role",
    }),
    row({
      employer_name: "The St. Regis Mardavall Mallorca Resort",
      employer_url:
        "https://www.marriott.com/en-us/hotels/pmisr-the-st-regis-mardavall-mallorca-resort/",
      contact_first_name: "Gaetana",
      contact_last_name: "Marmo",
      contact_role: "Director of Spa & Recreation",
      contact_email: "gaetana.marmo@stregis.com",
      contact_source_url: "https://linkedin.com/in/gaetana-marmo",
      personalisation_note: "Gaetana Marmo joined as Director of Spa in September 2026.",
      personalisation_source_url: "https://linkedin.com/in/gaetana-marmo",
      reason: "Massage Therapist role for the 2027 season at a 5-star resort",
    }),
    row({
      employer_name: "Pullman Palm Cove Sea Temple Resort & Spa",
      employer_url: "https://www.pullmanpalmcove.com.au",
      is_existing_client: true,
      contact_first_name: "Jenna",
      contact_last_name: "Wray",
      contact_role: "Client Admin",
      contact_email: "jenna.wray@accor.com",
      contact_source_url: "Z Rec",
      personalisation_note:
        "Vie Spa at Pullman Palm Cove is advertising for a qualified massage therapist.",
      personalisation_source_url: "https://www.seek.com.au/job/123",
      reason:
        "Existing client: award-winning Vie Spa on site needs qualified spa and massage therapists",
    }),
    row({
      employer_name: "Heron Island Resort",
      employer_url: "https://www.heronisland.com",
      is_existing_client: true,
      contact_email: "reception@heronisland.com",
      contact_source_url: "https://www.heronisland.com/contact-us",
      contact_verified_current: false,
      reason: "Existing client: three-room Aqua Soul Spa; island setting suits a live-in therapist",
    }),
    row({
      employer_name: "Two Emails Day Spa",
      employer_url: "https://twoemails.com.au",
      contact_first_name: "Ann",
      contact_email: "ann@twoemails.com.au, info@twoemails.com.au",
      contact_source_url: "https://twoemails.com.au/contact",
    }),
    row({
      employer_name: "Array Email Studio",
      employer_url: "https://arraystudio.com.au",
      contact_email: ["a@arraystudio.com.au", "b@arraystudio.com.au"],
      contact_source_url: "https://arraystudio.com.au",
    }),
    row({
      employer_name: "No Source Wellness",
      employer_url: "https://nosource.com.au",
      contact_first_name: "Ben",
      contact_email: "ben@nosource.com.au",
    }),
    row({
      employer_name: "Small Studio Pilates",
      employer_url: "https://smallstudio.com.au",
      contact_first_name: "Cara",
      contact_email: "smallstudio@gmail.com",
      contact_source_url: "https://smallstudio.com.au/contact",
    }),
  ],
  excluded_dnc_count: 2,
  notes: [
    "Four Seasons Formentor ad closes soon",
    "Gaetana Marmo may be moving roles",
    "Check Spanish language requirements for Mallorca roles",
  ],
};

const reply = (value: unknown) =>
  "Here are the employers.\n\n```json\n" + JSON.stringify(value, null, 2) + "\n```\n";

function screened(entries: DncEntry[] = [FOUR_SEASONS, GAETANA]) {
  const parsed = parseResearchReply(reply(vlastaReply));
  if (!parsed.ok) throw new Error(parsed.error);
  return screenReply(parsed.reply, entries);
}

describe("acceptance: Vlasta search", () => {
  it("Four Seasons on the list → no Four Seasons rows, notes or text anywhere", () => {
    const result = screened();
    expect(result.rows.map((r) => r.employer_name)).not.toEqual(
      expect.arrayContaining([expect.stringMatching(/four seasons/i)]),
    );
    expect(JSON.stringify(result)).not.toMatch(/four seasons/i);
    expect(result.employersExcluded).toBe(3);
  });

  it("Gaetana Marmo on the list → St. Regis stays, needs a contact, and she appears nowhere", () => {
    const result = screened();
    const stRegis = result.rows.find((r) => /st\.? regis/i.test(r.employer_name));
    expect(stRegis).toBeDefined();
    expect(stRegis?.needs_contact).toBe(true);
    expect(stRegis?.contact.email).toBe("");
    expect(stRegis?.flags).toContain(FLAG.personRemoved);
    expect(stRegis?.personalisation_note).toBe("");
    expect(JSON.stringify(result)).not.toMatch(/gaetana|marmo/i);
    expect(result.contactsExcluded).toBe(1);
  });

  it("Pullman Palm Cove (existing client) → To jenna.wray@accor.com and greeting 'Hi Jenna,'", () => {
    const pullman = screened().rows.find((r) => r.employer_name.startsWith("Pullman Palm Cove"));
    expect(pullman?.contact.email).toBe("jenna.wray@accor.com");
    expect(pullman?.contact.source_url).toBe(ZREC_SOURCE);
    expect(pullman?.is_existing_client).toBe(true);
    expect(pullman?.needs_contact).toBe(false);
    expect(pullman?.flags).toEqual([]);
    expect(greetingLine(pullman?.contact.first_name ?? "", pullman?.employer_name ?? "")).toBe(
      "Hi Jenna,",
    );
  });

  it("Heron Island (no named contact) → To reception@heronisland.com and 'Hello Heron Island Resort team,'", () => {
    const heron = screened().rows.find((r) => r.employer_name === "Heron Island Resort");
    expect(heron?.contact.email).toBe("reception@heronisland.com");
    expect(heron?.needs_contact).toBe(false);
    expect(greetingLine(heron?.contact.first_name ?? "", heron?.employer_name ?? "")).toBe(
      "Hello Heron Island Resort team,",
    );
  });

  it("two emails, an email list, or an email with no source → rejected and marked needs contact", () => {
    const rows = screened().rows;
    const two = rows.find((r) => r.employer_name === "Two Emails Day Spa");
    const list = rows.find((r) => r.employer_name === "Array Email Studio");
    const noSource = rows.find((r) => r.employer_name === "No Source Wellness");
    expect(two).toMatchObject({ needs_contact: true, contact: { email: "" } });
    expect(two?.flags).toContain(FLAG.badEmail);
    expect(list).toMatchObject({ needs_contact: true, contact: { email: "" } });
    expect(noSource).toMatchObject({ needs_contact: true, contact: { email: "" } });
    expect(noSource?.flags).toContain(FLAG.noSource);
  });

  it("free-mail addresses are flagged for review but not blocked", () => {
    const studio = screened().rows.find((r) => r.employer_name === "Small Studio Pilates");
    expect(studio?.contact.email).toBe("smallstudio@gmail.com");
    expect(studio?.needs_contact).toBe(false);
    expect(studio?.flags).toContain(FLAG.freeMail);
  });

  it("gives the excluded count with no blocked names in the notes", () => {
    const result = screened();
    expect(result.claudeExcluded).toBe(2);
    expect(result.claudeExcluded + result.employersExcluded).toBe(5);
    expect(result.notes).toEqual(["Check Spanish language requirements for Mallorca roles"]);
  });

  it("keeps everything when the list is empty", () => {
    const result = screened([]);
    expect(result.rows).toHaveLength(10);
    expect(result.employersExcluded + result.contactsExcluded).toBe(0);
  });
});

describe("do-not-contact matching", () => {
  it("normalises accents, punctuation and filler words", () => {
    expect(normaliseEmployerName("The Hôtel Formentor S.L.")).toBe("formentor");
    expect(normaliseEmployerName("Four Seasons Resort & Spa Pty Ltd")).toBe("four seasons and");
    expect(normaliseEmployerName("Café Group")).toBe("cafe");
  });

  it("blocks by name, alias, website domain and contact email domain", () => {
    const entry: DncEntry = {
      ...blank,
      type: "employer",
      name: "Accor",
      aliases: ["Pullman Hotels"],
      domain: "https://www.accor.com/",
    };
    expect(employerDncMatch({ employer_name: "Pullman Hotels Cairns" }, [entry])).toBe(entry);
    expect(
      employerDncMatch(
        { employer_name: "Vie Spa", employer_url: "https://careers.accor.com/vie" },
        [entry],
      ),
    ).toBe(entry);
    expect(
      employerDncMatch({ employer_name: "Sea Temple", contact_email: "x@accor.com" }, [entry]),
    ).toBe(entry);
    expect(
      employerDncMatch(
        { employer_name: "Crystalbrook Riley", employer_url: "https://crystalbrook.com" },
        [entry],
      ),
    ).toBeUndefined();
  });

  it("never treats a free-mail domain as an employer domain", () => {
    const entry: DncEntry = {
      ...blank,
      type: "employer",
      name: "Tiny Studio",
      email: "tinystudio@gmail.com",
    };
    expect(
      employerDncMatch({ employer_name: "Other Studio", contact_email: "other@gmail.com" }, [
        entry,
      ]),
    ).toBeUndefined();
    expect(
      employerDncMatch({ employer_name: "Other Studio", contact_email: "tinystudio@gmail.com" }, [
        entry,
      ]),
    ).toBe(entry);
  });

  it("does not match unrelated names that share letters", () => {
    expect(
      employerDncMatch({ employer_name: "Foothotel" }, [
        { ...blank, type: "employer", name: "Hotel" },
      ]),
    ).toBeUndefined();
    expect(employerDncMatch({ employer_name: "Seasons Day Spa" }, [FOUR_SEASONS])).toBeUndefined();
  });

  it("matches people by name (any order, accents), alias, email or first name alone", () => {
    expect(
      personDncMatch({ first_name: "Gaëtana", last_name: "MARMO", email: "" }, [GAETANA]),
    ).toBe(GAETANA);
    expect(
      personDncMatch({ first_name: "Gaetana Maria", last_name: "Marmo", email: "" }, [GAETANA]),
    ).toBe(GAETANA);
    expect(personDncMatch({ first_name: "Gaetana", last_name: "", email: "" }, [GAETANA])).toBe(
      GAETANA,
    );
    expect(
      personDncMatch({ first_name: "", last_name: "", email: "G.Marmo@x.com" }, [
        { ...GAETANA, email: "g.marmo@x.com" },
      ]),
    ).toBeDefined();
    expect(
      personDncMatch({ first_name: "Maria", last_name: "Moreno", email: "" }, [GAETANA]),
    ).toBeUndefined();
  });

  it("a person entry never blocks the employer", () => {
    expect(
      contactSafety(
        { employer_name: "The St. Regis Mardavall" },
        { first_name: "Gaetana", last_name: "Marmo", email: "" },
        [GAETANA],
      ),
    ).toEqual({ employerBlocked: undefined, personBlocked: true });
  });

  it("finds listed names inside free text", () => {
    expect(mentionsDnc("Formerly part of the Four Seasons group", [FOUR_SEASONS])).toBe(true);
    expect(mentionsDnc("Ask for Gaetana Marmo at the spa", [GAETANA])).toBe(true);
    expect(mentionsDnc("A new spa opening in Port Douglas", [FOUR_SEASONS, GAETANA])).toBe(false);
  });

  it("changes the signature when the list changes", () => {
    expect(dncSignature([FOUR_SEASONS])).toBe(
      dncSignature([{ ...FOUR_SEASONS, note: "notes don't count" }]),
    );
    expect(dncSignature([FOUR_SEASONS])).not.toBe(dncSignature([FOUR_SEASONS, GAETANA]));
  });
});

describe("reading Claude's reply", () => {
  it("rejects replies with no JSON, broken JSON or the wrong structure", () => {
    expect(parseResearchReply("Name | link | reason")).toMatchObject({ ok: false });
    expect(parseResearchReply('```json\n{"employers": [\n```')).toMatchObject({
      ok: false,
      error: expect.stringContaining("couldn't be read"),
    });
    const wrong = parseResearchReply(reply({ results: [] }));
    expect(wrong).toMatchObject({
      ok: false,
      error: expect.stringContaining("employers is missing"),
    });
    const badRow = parseResearchReply(reply({ employers: [{ employer_name: 5 }] }));
    expect(badRow).toMatchObject({
      ok: false,
      error: expect.stringContaining("employers.0.employer_name must be text"),
    });
  });

  it("fills missing optional fields and accepts a bare object", () => {
    const parsed = parseResearchReply(
      JSON.stringify({ employers: [{ employer_name: "Oaks Resort" }] }),
    );
    expect(parsed.ok && parsed.reply.employers[0]).toMatchObject({
      employer_name: "Oaks Resort",
      contact_email: "",
      is_existing_client: false,
    });
    expect(parsed.ok && parsed.reply.excluded_dnc_count).toBe(0);
  });

  it("builds a retry message containing the error and the structure", () => {
    const message = retryMessage("No JSON block was found in the reply.");
    expect(message).toContain("No JSON block was found");
    expect(message).toContain('"contact_email":""');
  });
});

describe("drafts", () => {
  it("replaces any greeting with the required one", () => {
    expect(withGreeting("Dear Jenna,\n\nCongratulations on the new spa.", "Hi Jenna,")).toBe(
      "Hi Jenna,\n\nCongratulations on the new spa.",
    );
    expect(withGreeting("Congratulations on the new spa.", "Hello Heron Island Resort team,")).toBe(
      "Hello Heron Island Resort team,\n\nCongratulations on the new spa.",
    );
    expect(withGreeting("Hello there!\nWe have a candidate.", "Hi Jenna,")).toBe(
      "Hi Jenna,\n\nWe have a candidate.",
    );
  });

  it("strips emails, links and phone numbers from older notes", () => {
    expect(
      plainText(
        "Jenna Wray, Client Admin (Z Rec) | jenna.wray@accor.com, +61 416 949 439 ; https://x.com/a | Existing client: Vie Spa",
      ),
    ).toBe("Jenna Wray, Client Admin (Z Rec) | Existing client: Vie Spa");
    expect(plainText("Existing client: three-room Aqua Soul Spa; island setting")).toBe(
      "Existing client: three-room Aqua Soul Spa; island setting",
    );
  });
});
