// Demo-mode seed. Every name and phone number is made up; no real candidate data.
import { bne, DAY } from "../domain/time";

export const CL = {
  steward: { id: "CL-STW", name: "Kitchen Steward" },
  housekeeper: { id: "CL-HKP", name: "Housekeeper" },
  cdp: { id: "CL-CDP", name: "Chef de Partie" },
  bartender: { id: "CL-BAR", name: "Bartender" },
  kitchenHand: { id: "CL-KHD", name: "Kitchen Hand" },
  cook: { id: "CL-COK", name: "Cook" },
  labourer: { id: "CL-LAB", name: "Labourer" },
};

export const CLIENTS = {
  sheraton: { clientId: "C-SHER", clientName: "Sheraton Grand Mirage", siteId: "S-SHER", siteName: "Sheraton Grand Mirage" },
  oaks: { clientId: "C-OAKS", clientName: "Oaks Port Douglas Resort", siteId: "S-OAKS", siteName: "Oaks Port Douglas Resort" },
  arcadia: { clientId: "C-ARCA", clientName: "Arcadia Village Hotel", siteId: "S-ARCA", siteName: "Arcadia Village Hotel" },
  ccc: { clientId: "C-CCC", clientName: "Cairns Convention Centre", siteId: "S-CCC", siteName: "Cairns Convention Centre" },
  pullman: { clientId: "C-PULL", clientName: "Pullman Reef Hotel Casino", siteId: "S-PULL", siteName: "Pullman Reef Hotel Casino" },
  rainforestation: { clientId: "C-RAIN", clientName: "Rainforestation Nature Park", siteId: "S-RAIN", siteName: "Rainforestation Nature Park" },
  hilton: { clientId: "C-HILT", clientName: "Hilton Cairns", siteId: "S-HILT", siteName: "Hilton Cairns" },
  builder: { clientId: "C-BLDR", clientName: "Northside Builders", siteId: "S-BLDR", siteName: "Northside Builders Yard" },
  grand: { clientId: "C-GRND", clientName: "The Grand Townsville", siteId: "S-GRND", siteName: "The Grand Townsville" },
  popup: { clientId: "C-POP", clientName: "Pop-up Event Co", siteId: "S-POP", siteName: "Marquee Hire Site" },
};

export const SITES: Record<string, { postcode?: string; suburb?: string }> = {
  "S-SHER": { postcode: "4877", suburb: "Port Douglas" },
  "S-OAKS": { postcode: "4877", suburb: "Port Douglas" },
  "S-ARCA": { postcode: "4819", suburb: "Arcadia" },
  "S-CCC": { postcode: "4870", suburb: "Cairns City" },
  "S-PULL": { postcode: "4870", suburb: "Cairns City" },
  "S-RAIN": { postcode: "4881", suburb: "Kuranda" },
  "S-HILT": { postcode: "4870", suburb: "Cairns City" },
  "S-BLDR": { postcode: "4870", suburb: "Cairns" },
  "S-GRND": { postcode: "4810", suburb: "Townsville" },
};

type Client = (typeof CLIENTS)[keyof typeof CLIENTS];

function shift(jobId: string, c: Client, cl: { id: string; name: string }, start: number, end: number, needed = 1) {
  return {
    jobId,
    title: cl.name,
    status: "UNFILLED",
    ...c,
    startDate: String(start),
    endDate: String(end),
    classificationId: cl.id,
    classificationName: cl.name,
    numberOfWorkersRequired: needed,
  };
}

export const DEMO_SHIFTS = [
  shift("J1001", CLIENTS.sheraton, CL.steward, bne(2026, 11, 5, 7), bne(2026, 11, 5, 15), 2),
  shift("J1002", CLIENTS.arcadia, CL.cdp, bne(2026, 11, 5, 10, 30), bne(2026, 11, 5, 15)),
  shift("J1003", CLIENTS.arcadia, CL.cdp, bne(2026, 11, 5, 17), bne(2026, 11, 5, 20)),
  shift("J1004", CLIENTS.oaks, CL.housekeeper, bne(2026, 11, 6, 9), bne(2026, 11, 6, 12), 2),
  shift("J1005", CLIENTS.ccc, CL.kitchenHand, bne(2026, 11, 6, 8), bne(2026, 11, 6, 14)),
  shift("J1006", CLIENTS.pullman, CL.bartender, bne(2026, 11, 6, 17), bne(2026, 11, 6, 23)),
  shift("J1007", CLIENTS.rainforestation, CL.cook, bne(2026, 11, 6, 11), bne(2026, 11, 6, 20, 45)),
  shift("J1008", CLIENTS.builder, CL.labourer, bne(2026, 11, 5, 6), bne(2026, 11, 5, 14), 3),
  shift("J1009", CLIENTS.hilton, CL.kitchenHand, bne(2026, 11, 6, 6), bne(2026, 11, 6, 14)),
  // Fill rescue merge (tests 17–22)
  shift("J1010", CLIENTS.sheraton, CL.cdp, bne(2026, 11, 7, 7), bne(2026, 11, 7, 15)), // Stacey's chef case
  shift("J1012", CLIENTS.hilton, CL.kitchenHand, bne(2026, 11, 6, 6), bne(2026, 11, 6, 14)), // identical to J1009 → short 2
  shift("J1013", CLIENTS.pullman, CL.kitchenHand, bne(2026, 11, 4, 10), bne(2026, 11, 4, 16)), // already started at demo now
  shift("J1014", CLIENTS.popup, CL.kitchenHand, bne(2026, 11, 7, 10), bne(2026, 11, 7, 14)), // venue region unknown
];

/** Demo clock: Wed 4 Nov 2026, 12:00pm Brisbane. Demo mode always runs at this time. */
export const DEMO_NOW = bne(2026, 11, 4, 12);

export interface SeedWorker {
  id: string;
  firstName: string;
  lastName: string;
  status: string;
  phone: string;
  postcode?: string;
  suburb?: string;
  classificationIds: string[];
  rating?: number;
  favouriteClients?: string[];
  onboardingPercentage?: number;
  blockers?: { pageKey: string; questionKey?: string; questionTitle: string }[];
}

let n = 0;
const phone = () => `0400 000 ${String(++n).padStart(3, "0")}`;
const PD = { postcode: "4877", suburb: "Port Douglas" };
const CNS = { postcode: "4870", suburb: "Cairns City" };
const TSV = { postcode: "4810", suburb: "Townsville" };

export const DEMO_WORKERS: SeedWorker[] = [
  // Audit-flagged (tests 1–3)
  { id: "W-ALICE", firstName: "Alice", lastName: "Fairweather", status: "ACTIVE", phone: phone(), ...PD, classificationIds: [CL.housekeeper.id, CL.steward.id], rating: 4.5 },
  { id: "W-BIANCA", firstName: "Bianca", lastName: "Holloway", status: "ACTIVE", phone: phone(), ...PD, classificationIds: [CL.housekeeper.id, CL.steward.id], rating: 4.4 },
  { id: "W-CORA", firstName: "Cora", lastName: "Pennington", status: "ACTIVE", phone: phone(), ...PD, classificationIds: [CL.housekeeper.id, CL.bartender.id], rating: 4.6 },
  // Townsville chefs (tests 4–5)
  { id: "W-MILO", firstName: "Milo", lastName: "Hartigan", status: "ACTIVE", phone: phone(), ...TSV, classificationIds: [CL.cdp.id, CL.cook.id], rating: 4.8 },
  { id: "W-ARLO", firstName: "Arlo", lastName: "Kettering", status: "ACTIVE", phone: phone(), ...TSV, classificationIds: [CL.cdp.id], rating: 4.5 },
  { id: "W-JUNO", firstName: "Juno", lastName: "Calloway", status: "ACTIVE", phone: phone(), postcode: "4819", suburb: "Nelly Bay", classificationIds: [CL.cdp.id], rating: 4.2 },
  { id: "W-LENNY", firstName: "Lenny", lastName: "Forsythe", status: "ACTIVE", phone: phone(), ...TSV, classificationIds: [CL.cdp.id], rating: 3 },
  { id: "W-SADIE", firstName: "Sadie", lastName: "Quinlan", status: "ACTIVE", phone: phone(), ...CNS, classificationIds: [CL.cdp.id, CL.cook.id], rating: 5 },
  { id: "W-LUCA", firstName: "Luca", lastName: "Ravensworth", status: "ACTIVE", phone: phone(), ...PD, classificationIds: [CL.cdp.id], rating: 4.9 },
  // Oaks housekeeping (tests 6, 7, 9)
  { id: "W-OTIS", firstName: "Otis", lastName: "Blackwood", status: "ACTIVE", phone: phone(), ...PD, classificationIds: [CL.housekeeper.id], rating: 4.7, favouriteClients: [CLIENTS.oaks.clientId] },
  { id: "W-JASPER", firstName: "Jasper", lastName: "Thorne", status: "ACTIVE", phone: phone(), postcode: "4873", suburb: "Mossman", classificationIds: [CL.housekeeper.id], rating: 4.5 },
  { id: "W-MAISIE", firstName: "Maisie", lastName: "Lockhart", status: "ACTIVE", phone: phone(), ...PD, classificationIds: [CL.housekeeper.id], rating: 4 },
  { id: "W-IRIS", firstName: "Iris", lastName: "Montgomery", status: "ACTIVE", phone: phone(), ...PD, classificationIds: [CL.housekeeper.id], rating: 3.5 },
  { id: "W-JEMIMA", firstName: "Jemima", lastName: "Ashdown", status: "ACTIVE", phone: phone(), ...CNS, classificationIds: [CL.housekeeper.id], rating: 4.9 },
  // Sheraton stewards (tests 10, 13, 14)
  { id: "W-KIT", firstName: "Kit", lastName: "Wexley", status: "ACTIVE", phone: phone(), ...PD, classificationIds: [CL.steward.id, CL.kitchenHand.id], rating: 4.6, favouriteClients: [CLIENTS.sheraton.clientId] },
  { id: "W-ADA", firstName: "Ada", lastName: "Pemberton", status: "ACTIVE", phone: phone(), ...PD, classificationIds: [CL.steward.id], rating: 4.3 },
  { id: "W-SOL", firstName: "Sol", lastName: "Everly", status: "ACTIVE", phone: phone(), classificationIds: [CL.steward.id], rating: 4 },
  { id: "W-DEX", firstName: "Dex", lastName: "Harrow", status: "ON_HOLD", phone: phone(), ...PD, classificationIds: [CL.steward.id], rating: 3.8 },
  {
    id: "W-RORY", firstName: "Rory", lastName: "Castellan", status: "PENDING", phone: phone(), ...PD, classificationIds: [CL.steward.id],
    onboardingPercentage: 64,
    blockers: [
      { pageKey: "documents", questionKey: "foodSafetyCertificate", questionTitle: "Food Safety Certificate" },
      { pageKey: "personal", questionKey: "middleName", questionTitle: "Middle name" },
    ],
  },
  // Cairns kitchen hands (tests 8, 11)
  { id: "W-NICO", firstName: "Nico", lastName: "Brightwater", status: "ACTIVE", phone: phone(), ...CNS, classificationIds: [CL.kitchenHand.id], rating: 4.4 },
  { id: "W-ELSIE", firstName: "Elsie", lastName: "Fenwick", status: "ACTIVE", phone: phone(), postcode: "4878", suburb: "Smithfield", classificationIds: [CL.kitchenHand.id], rating: 4.1 },
  { id: "W-TEDDY", firstName: "Teddy", lastName: "Marlowe", status: "ACTIVE", phone: phone(), ...CNS, classificationIds: [CL.kitchenHand.id], rating: 4.2 },
  // Pullman bar (test 12)
  { id: "W-CLEM", firstName: "Clem", lastName: "Ashby", status: "ACTIVE", phone: phone(), ...CNS, classificationIds: [CL.bartender.id], rating: 4.5 },
  { id: "W-BRAM", firstName: "Bram", lastName: "Ellison", status: "ACTIVE", phone: phone(), ...CNS, classificationIds: [CL.bartender.id], rating: 4 },
  { id: "W-GRETA", firstName: "Greta", lastName: "Vance", status: "ACTIVE", phone: phone(), postcode: "4879", suburb: "Palm Cove", classificationIds: [CL.bartender.id], rating: 4.3 },
  // Rainforestation cook
  { id: "W-HUXLEY", firstName: "Huxley", lastName: "Ashby", status: "ACTIVE", phone: phone(), suburb: "Kuranda", classificationIds: [CL.cook.id], rating: 4.4 },

  // ---- Fill rescue merge (tests 17–22). Made-up people only. ----
  // Test 17: twelve more Port Douglas chefs de partie (with Luca = 13 local, plus Sadie from Cairns = 14).
  ...[
    ["Ari", "Kowalczyk"], ["Bea", "Lindqvist"], ["Cal", "Okafor"], ["Dani", "Petrov"], ["Eli", "Sandoval"], ["Fen", "Tanaka"],
    ["Gus", "Varga"], ["Hana", "Whitlock"], ["Ivo", "Yilmaz"], ["Jo", "Zielinski"], ["Kai", "Abernathy"], ["Lux", "Brennan"],
  ].map(([f, l], i): SeedWorker => ({
    id: `W-PDCDP-${i + 1}`, firstName: f!, lastName: l!, status: "ACTIVE", phone: phone(), ...(i % 3 === 2 ? { postcode: "4873", suburb: "Mossman" } : PD),
    classificationIds: [CL.cdp.id], rating: 3 + (i % 5) * 0.4,
  })),
  // Placeholder / test records — never listed. "Testa" is a real-looking surname and must stay.
  { id: "W-PLACEHOLDER", firstName: "Placeholder", lastName: "Steward", status: "ACTIVE", phone: phone(), ...PD, classificationIds: [CL.steward.id], rating: 5 },
  { id: "W-TESTACCT", firstName: "Test", lastName: "Account", status: "ACTIVE", phone: phone(), ...PD, classificationIds: [CL.housekeeper.id], rating: 5 },
  { id: "W-TESTA", firstName: "Marco", lastName: "Testa", status: "ACTIVE", phone: phone(), ...CNS, classificationIds: [CL.kitchenHand.id], rating: 3.9 },
  // Chef who is also a kitchen steward: listed on steward shifts, after the non-chefs, "Also a chef".
  { id: "W-REMY", firstName: "Remy", lastName: "Chevalier", status: "ACTIVE", phone: phone(), ...PD, classificationIds: [CL.cook.id, CL.steward.id], rating: 5 },
  // Test 18: Townsville housekeeper — never on a Port Douglas shift.
  { id: "W-AVA", firstName: "Ava", lastName: "Thompson", status: "ACTIVE", phone: phone(), ...TSV, classificationIds: [CL.housekeeper.id], rating: 4.8 },
  // Test 19: pending at 100% with contract and RSA blockers; another pending at 80%.
  {
    id: "W-PRIYA", firstName: "Priya", lastName: "Shah", status: "PENDING", phone: phone(), ...CNS, classificationIds: [CL.bartender.id],
    onboardingPercentage: 100,
    blockers: [
      { pageKey: "contract", questionKey: "contractSigned", questionTitle: "Contract not signed" },
      { pageKey: "documents", questionKey: "rsa", questionTitle: "RSA" },
    ],
  },
  {
    id: "W-LEO", firstName: "Leo", lastName: "Park", status: "PENDING_REVIEW", phone: phone(), ...CNS, classificationIds: [CL.bartender.id],
    onboardingPercentage: 80,
    blockers: [{ pageKey: "bank", questionKey: "bankDetails", questionTitle: "Bank details" }],
  },
  // Cairns shift travel without a client charge: a Tablelands bartender.
  { id: "W-ZOE", firstName: "Zoe", lastName: "Clarke", status: "ACTIVE", phone: phone(), postcode: "4883", suburb: "Atherton", classificationIds: [CL.bartender.id], rating: 4.1 },
  // Preview: a Cairns steward, shown on the Sheraton steward shift under "Cairns, client pays 2hr travel".
  { id: "W-WREN", firstName: "Wren", lastName: "Ashcombe", status: "ACTIVE", phone: phone(), postcode: "4870", suburb: "Manunda", classificationIds: [CL.steward.id], rating: 4.2 },
  // Preview: a pending chef de partie, shown on the Sheraton chef shift under Needs onboarding.
  {
    id: "W-EZRA", firstName: "Ezra", lastName: "Penhallow", status: "PENDING", phone: phone(), ...PD, classificationIds: [CL.cdp.id],
    onboardingPercentage: 100,
    blockers: [{ pageKey: "documents", questionKey: "foodSafetyCertificate", questionTitle: "Food Safety Certificate" }],
  },
];

export interface SeedBooking {
  workerId: string;
  jobId: string;
  clientId: string;
  clientName: string;
  siteId: string;
  siteName: string;
  classificationId: string;
  classificationName: string;
  startDate: string;
  endDate: string;
}

const CL_NAME: Record<string, string> = Object.fromEntries(Object.values(CL).map((c) => [c.id, c.name]));

// History is laid out relative to Wed 4 Nov 2026 (the demo "today").
const DEMO_TODAY = bne(2026, 11, 4);
let bk = 0;
function booking(workerId: string, c: Client, clId: string, start: number, end: number): SeedBooking {
  return {
    workerId,
    jobId: `H${String(++bk).padStart(4, "0")}`,
    ...c,
    classificationId: clId,
    classificationName: CL_NAME[clId] ?? "",
    startDate: String(start),
    endDate: String(end),
  };
}
function history(workerId: string, c: Client, clId: string, daysAgo: number[], startH = 9, len = 6): SeedBooking[] {
  return daysAgo.map((d) => {
    const s = DEMO_TODAY - d * DAY + startH * 3_600_000;
    return booking(workerId, c, clId, s, s + len * 3_600_000);
  });
}

export const DEMO_BOOKINGS: SeedBooking[] = [
  ...history("W-MILO", CLIENTS.arcadia, CL.cdp.id, [5, 9, 16, 23, 37, 51]),
  ...history("W-ARLO", CLIENTS.arcadia, CL.cdp.id, [8, 20, 33, 47]),
  ...history("W-JUNO", CLIENTS.arcadia, CL.cdp.id, [14, 40]),
  ...history("W-SADIE", CLIENTS.pullman, CL.cdp.id, [3, 6, 10, 13, 17, 20, 24, 27, 31, 34]),
  ...history("W-LUCA", CLIENTS.sheraton, CL.cdp.id, [2, 4, 8, 12]),
  ...history("W-OTIS", CLIENTS.oaks, CL.housekeeper.id, [3, 7, 11, 18, 25, 32]),
  ...history("W-JASPER", CLIENTS.oaks, CL.housekeeper.id, [6, 15, 28, 44]),
  ...history("W-MAISIE", CLIENTS.oaks, CL.housekeeper.id, [10]),
  ...history("W-IRIS", CLIENTS.oaks, CL.housekeeper.id, [20, 60]),
  ...history("W-JEMIMA", CLIENTS.oaks, CL.housekeeper.id, [2, 5, 9, 12, 16, 19, 23, 26]),
  ...history("W-KIT", CLIENTS.sheraton, CL.steward.id, [12, 19, 26, 33, 40, 47]),
  ...history("W-ADA", CLIENTS.sheraton, CL.steward.id, [4, 18, 39]),
  ...history("W-SOL", CLIENTS.hilton, CL.steward.id, [22]),
  ...history("W-NICO", CLIENTS.ccc, CL.kitchenHand.id, [7, 21]),
  ...history("W-ELSIE", CLIENTS.hilton, CL.kitchenHand.id, [9]),
  ...history("W-TEDDY", CLIENTS.hilton, CL.kitchenHand.id, [5, 30]),
  ...history("W-BRAM", CLIENTS.pullman, CL.bartender.id, [11]),
  ...history("W-GRETA", CLIENTS.pullman, CL.bartender.id, [3, 17]),
  ...history("W-HUXLEY", CLIENTS.rainforestation, CL.cook.id, [6, 13, 27]),
  ...history("W-PDCDP-1", CLIENTS.sheraton, CL.cdp.id, [3, 9]),
  ...history("W-PDCDP-2", CLIENTS.oaks, CL.cdp.id, [15]),
  ...history("W-PDCDP-5", CLIENTS.pullman, CL.cdp.id, [40]),
  ...history("W-REMY", CLIENTS.sheraton, CL.steward.id, [5, 11, 19, 26, 33, 41, 48]),
  ...history("W-WREN", CLIENTS.sheraton, CL.steward.id, [9, 23]),
  // Upcoming filled bookings
  booking("W-IRIS", CLIENTS.sheraton, CL.housekeeper.id, bne(2026, 11, 6, 13, 30), bne(2026, 11, 6, 21, 30)),
  booking("W-TEDDY", CLIENTS.hilton, CL.kitchenHand.id, bne(2026, 11, 5, 16), bne(2026, 11, 5, 23)),
];

export const DEMO_AUDIT_FLAGS = [
  { worker_id: "W-ALICE", issue: "NSW competency card", note: "Card is NSW-only; needs Queensland RSA", flagged_by: "Recruit Assist" },
  { worker_id: "W-BIANCA", issue: "NSW competency card", note: "Card is NSW-only; needs Queensland RSA", flagged_by: "Recruit Assist" },
  { worker_id: "W-CORA", issue: "Victorian RSA", note: "Victorian RSA not valid in Queensland", flagged_by: "Recruit Assist" },
];

export const DEMO_CLEARANCES = [
  { worker_id: "W-NICO", ccc_cleared: true, rsa_or_rmlv_expiry: null as string | null, note: "All documents checked", updated_by: "Recruit Assist" },
  { worker_id: "W-CLEM", ccc_cleared: false, rsa_or_rmlv_expiry: "2026-10-03", note: null as string | null, updated_by: "Recruit Assist" },
  { worker_id: "W-GRETA", ccc_cleared: false, rsa_or_rmlv_expiry: "2027-05-01", note: null as string | null, updated_by: "Recruit Assist" },
];

export const DEMO_JOBADDER = [
  { candidateId: "88231", firstName: "Mabel", lastName: "Quill", phone: "0400 000 901", postcode: "4877", suburb: "Port Douglas", roleInterests: ["Housekeeper"] },
];
