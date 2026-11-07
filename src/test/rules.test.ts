// Unit tests: hours worked examples, regions, ranking extras, grouping, texts, recruit copy.
import { describe, expect, it } from "vitest";
import { byName, demo, names, view, WEEK_HOURS } from "./helpers";
import { checkHours } from "@/lib/domain/hours";
import { regionFor, regionForPostcode, travelFor } from "@/lib/domain/regions";
import { venueRegion, KNOWN_SITES } from "@/lib/domain/sites";
import { DEFAULT_SETTINGS, parseSettings } from "@/lib/domain/types";
import { bne, DAY } from "@/lib/domain/time";
import { shiftList } from "@/lib/app/model";
import { isExcludedName } from "@/lib/domain/eligibility";
import { booleanSearch, roleFamily } from "@/lib/domain/recruit";
import { blockerToStep } from "@/lib/sync/sync";

const S = DEFAULT_SETTINGS;
const sh = (d: number, h1: number, m1: number, h2: number, m2: number, venue = "Arcadia", region = "Townsville") => ({
  start: bne(2026, 11, d, h1, m1),
  end: bne(2026, 11, d, h2, m2),
  venue,
  region,
});

describe("checkHours worked examples (spec table)", () => {
  it("10:30am–3pm + 5pm–8pm passes as a split", () => {
    const r = checkHours(sh(5, 17, 0, 20, 0), [sh(5, 10, 30, 15, 0)], S);
    expect(r.ok && r.note).toMatch(/Split shift/);
  });
  it("9am–12pm + 1:30pm–9:30pm passes", () => {
    expect(checkHours(sh(6, 9, 0, 12, 0), [sh(6, 13, 30, 21, 30)], S).ok).toBe(true);
  });
  it("6am–2pm + 4pm–10pm fails over 12h paid", () => {
    const r = checkHours(sh(6, 16, 0, 22, 0), [sh(6, 6, 0, 14, 0)], S);
    expect(r.ok ? "" : r.reason).toBe("Would work 13.5h (max 12h)");
  });
  it("7am–11am + 4pm–11:30pm fails span", () => {
    const r = checkHours(sh(6, 16, 0, 23, 30), [sh(6, 7, 0, 11, 0)], S);
    expect(r.ok ? "" : r.reason).toBe("Span would be 16.5h (max 16h)");
  });
  it("4pm–11pm then 6am–2pm next day fails (7h gap joins them)", () => {
    const r = checkHours(sh(6, 6, 0, 14, 0), [sh(5, 16, 0, 23, 0)], S);
    expect(r.ok ? "" : r.reason).toBe("Span would be 22h (max 16h)");
  });
  it("4pm–10pm then 6am–2pm next day passes (8h gap)", () => {
    expect(checkHours(sh(6, 6, 0, 14, 0), [sh(5, 16, 0, 22, 0)], S).ok).toBe(true);
  });
  it("11am–8:45pm alone passes", () => {
    expect(checkHours(sh(6, 11, 0, 20, 45), [], S).ok).toBe(true);
  });
});

describe("regions (approved postcode table)", () => {
  it.each([
    ["4877", "Port Douglas"], ["4873", "Port Douglas"], ["4870", "Cairns"], ["4861", "Cairns"], ["4881", "Cairns"],
    ["4878", "Cairns"], ["4872", "Tablelands"], ["4883", "Tablelands"], ["4854", "Cassowary Coast"],
    ["4871", "Cooktown"], ["4895", "Cooktown"], ["4874", "Elsewhere"], ["4875", "Elsewhere"], ["4876", "Elsewhere"],
    ["4810", "Townsville"], ["4819", "Townsville"], ["4000", "Elsewhere"],
  ])("%s → %s", (pc, region) => expect(regionForPostcode(pc)).toBe(region));

  it("falls back to suburb, and an unknown suburb is Location unknown (never dropped)", () => {
    expect(regionFor(null, "Babinda")).toBe("Cairns");
    expect(regionFor(null, "Kuranda")).toBe("Cairns");
    expect(regionFor(null, "Mossman")).toBe("Port Douglas");
    expect(regionFor(null, "Innisfail")).toBe("Cassowary Coast");
    expect(regionFor(null, "Somewhere Odd")).toBe("Location unknown");
    expect(regionFor(null, null)).toBe("Location unknown");
  });

  it("travel tiers", () => {
    expect(travelFor("Port Douglas", "Cairns")).toEqual({ tier: 1, travelCharge: true });
    expect(travelFor("Port Douglas", "Townsville")).toBeNull();
    expect(travelFor("Cairns", "Tablelands")).toEqual({ tier: 1, travelCharge: false });
    expect(travelFor("Cairns", "Cassowary Coast")).toEqual({ tier: 1, travelCharge: false });
    expect(travelFor("Cairns", "Townsville")).toBeNull();
    expect(travelFor("Cooktown", "Cooktown")).toEqual({ tier: 0, travelCharge: false });
    expect(travelFor("Cooktown", "Cairns")).toEqual({ tier: 1, travelCharge: false });
    expect(travelFor("Cooktown", "Port Douglas")).toEqual({ tier: 1, travelCharge: false });
    expect(travelFor("Cooktown", "Townsville")).toBeNull();
    expect(travelFor("Townsville", "Cairns")).toBeNull();
    expect(travelFor("Location unknown", "Cairns")).toBe("unknown");
  });

  it("venue region: sites table, then address, then name, else unknown", () => {
    expect(venueRegion({ siteId: KNOWN_SITES[1]!.site_id, sites: KNOWN_SITES }).region).toBe("Townsville");
    expect(venueRegion({ siteId: "x", sites: [], postcode: "4877" }).region).toBe("Port Douglas");
    expect(venueRegion({ siteId: "x", sites: [], clientName: "Oaks Port Douglas Resort" }).from).toBe("name");
    expect(venueRegion({ siteId: "x", sites: [], clientName: "Pop-up Event Co", siteName: "Marquee" })).toEqual({
      region: "Location unknown",
      from: "unknown",
    });
  });
});

describe("ranking extras", () => {
  it("a non-chef shift lists a chef-holding steward after the non-chefs, marked 'Also a chef'", async () => {
    const { data } = await demo();
    const ready = view(data, "J1001").evaluation.ready;
    const remy = ready.findIndex((c) => c.name === "Remy Chevalier");
    expect(remy).toBeGreaterThan(-1);
    expect(ready[remy]!.notes).toContain("Also a chef");
    expect(ready.slice(0, remy).every((c) => !c.chef)).toBe(true);
  });
  it("a worker holding only chef roles never appears on a non-chef shift", async () => {
    const { data } = await demo();
    expect(names(view(data, "J1001").evaluation.ready)).not.toContain("Luca Ravensworth");
  });
  it("placeholder and test names never appear; 'Testa' is kept", async () => {
    const { data } = await demo();
    for (const g of shiftList(data, WEEK_HOURS).groups) {
      const v = view(data, g.key);
      const all = [...v.evaluation.ready, ...v.evaluation.unknown, ...v.evaluation.onboarding, ...v.evaluation.notEligible];
      expect(all.some((c) => /placeholder|^test /i.test(c.name))).toBe(false);
    }
    expect(names(view(data, "J1009").evaluation.ready)).toContain("Marco Testa");
    expect(isExcludedName("Marco", "Testa", S.exclude_name_pattern)).toBe(false);
    expect(isExcludedName("Test", "Account", S.exclude_name_pattern)).toBe(true);
  });
  it("venue tier beats points: worked at this venue ranks above never worked there", async () => {
    const { data } = await demo();
    const ready = view(data, "J1010").evaluation.ready;
    expect(ready[0]!.venueTier).toBe(2);
    const firstNoVenue = ready.findIndex((c) => c.venueTier < 2 && c.tier === 0);
    expect(ready.slice(0, firstNoVenue).every((c) => c.venueTier === 2)).toBe(true);
  });
  it("visible reasons include the venue count and last date", async () => {
    const { data } = await demo();
    expect(byName(view(data, "J1004").evaluation.ready, "Otis Blackwood")?.reason).toMatch(
      /^Port Douglas local · 6 shifts at this venue, last \w{3} \d+ \w{3} · worked \d+ days ago · client favourite$/,
    );
  });
  it("Cairns shifts mark Tablelands staff 'Travel' with no charge note", async () => {
    const { data } = await demo();
    const zoe = byName(view(data, "J1006").evaluation.ready, "Zoe Clarke");
    expect(zoe?.notes).toContain("Travel");
    expect(zoe?.notes).not.toContain("Client pays 2hr travel");
    expect(zoe?.reason).toMatch(/^From Tablelands \(travel\)/);
  });
  it("preview: the Cairns steward shows on the Port Douglas steward shift with the travel label", async () => {
    const { data } = await demo();
    const ready = view(data, "J1001").evaluation.ready;
    const wren = byName(ready, "Wren Ashcombe");
    expect(wren?.tier).toBe(1);
    expect(wren?.notes).toContain("Client pays 2hr travel");
    expect(wren?.reason).toMatch(/^From Cairns \(travel\)/);
    expect(ready.indexOf(wren!)).toBeGreaterThan(ready.map((c) => c.tier).lastIndexOf(0));
  });
  it("preview: the pending chef shows under Needs onboarding on the chef shift, without changing the ready count", async () => {
    const { data } = await demo();
    const v = view(data, "J1010");
    const ezra = byName(v.evaluation.onboarding, "Ezra Penhallow");
    expect(ezra?.progress).toBe("Signing up, 100% done");
    expect(ezra?.steps).toEqual(["Upload: Food Safety Certificate", "Approval by Signature Staff"]);
    expect(ezra?.text).toMatch(/final stage before we can approve your account in the app is to sign some documents/);
    expect(v.evaluation.pool.total).toBe(14);
  });
  it("a venue with no known region lists everyone under Location unknown", async () => {
    const { data } = await demo();
    const v = view(data, "J1014");
    expect(v.venueRegionUnknown).toBe(true);
    expect(v.evaluation.ready).toHaveLength(0);
    expect(v.evaluation.unknown.length).toBeGreaterThan(0);
  });
});

describe("Shifts list", () => {
  it("groups identical jobs with the right short N, skips started shifts, shows labour", async () => {
    const { data } = await demo();
    const list = shiftList(data, WEEK_HOURS);
    const hilton = list.groups.find((g) => g.jobIds.includes("J1009"))!;
    expect(hilton.jobIds).toEqual(["J1009", "J1012"]);
    expect(hilton.short).toBe(2);
    expect(list.groups.some((g) => g.jobIds.includes("J1013"))).toBe(false);
    expect(list.startedSkipped).toBe(1);
    expect(list.labourHidden).toBe(0);
    expect(list.groups.some((g) => g.jobIds.includes("J1008"))).toBe(true); // the demo labourer shift
    expect(list.groups.find((g) => g.key === "J1001")?.short).toBe(2);
  });
  it("72-hour window is narrower than 7 days", async () => {
    const { data } = await demo();
    expect(shiftList(data, 72).groups.length).toBeLessThanOrEqual(shiftList(data, WEEK_HOURS).groups.length);
    expect(shiftList({ ...data, now: data.now + 30 * DAY }, 72).groups).toHaveLength(0);
  });
});

describe("texts", () => {
  it("break text appears only over 6h", async () => {
    const { data } = await demo();
    expect(view(data, "J1001").evaluation.ready[0]!.text).toMatch(/includes a 30-min unpaid break/); // 8h
    expect(view(data, "J1004").evaluation.ready[0]!.text).not.toMatch(/break/); // 3h
    expect(view(data, "J1006").evaluation.ready[0]!.text).not.toMatch(/break/); // exactly 6h
    expect(view(data, "J1004").evaluation.ready[0]!.text).toMatch(/Reply YES and we'll confirm\.$/);
  });
  it("blockers map to steps; contract blockers keep their wording", () => {
    expect(blockerToStep({ pageKey: "contract", questionTitle: "Contract not signed" })).toBe("Contract not signed");
    expect(blockerToStep({ pageKey: "documents", questionTitle: "RSA" })).toBe("Upload: RSA");
    expect(blockerToStep({ pageKey: "bank", questionTitle: "Bank details" })).toBe("Complete: Bank details");
  });
});

describe("recruit copy", () => {
  it("picks the role family and swaps the location clause", () => {
    expect(roleFamily("Chef de Partie")).toBe("chef");
    expect(roleFamily("Kitchen Hand")).toBe("steward");
    expect(roleFamily("Housekeeper")).toBe("housekeeping");
    expect(roleFamily("Bartender")).toBe("fnb");
    expect(booleanSearch("Cook", "Cooktown", S)).toMatch(/AND \(Cooktown OR "Cape York"\)$/);
    expect(booleanSearch("Gardener", "Cairns", S)).toBe('("Gardener") AND (Cairns OR "Far North")');
  });
  it("uses an admin-edited template from settings", () => {
    const s = parseSettings([{ key: "boolean_chef", value: '("chef") AND {location}' }]);
    expect(booleanSearch("Sous Chef", "Townsville", s)).toBe('("chef") AND (Townsville OR "Magnetic Island")');
  });
});

describe("Data status venue regions", () => {
  it("lists only venues with no known region (a venue known from a shift's postcode isn't listed)", async () => {
    const { data } = await demo();
    const { venuesWithoutRegion } = await import("@/lib/app/model");
    const names = venuesWithoutRegion(data).map((v) => v.name);
    expect(names).toContain("Marquee Hire Site");
    expect(names).not.toContain("Sheraton Grand Mirage");
    expect(names).not.toContain("Pullman Reef Hotel Casino");
  });
});
