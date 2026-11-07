export type Region =
  | "Port Douglas"
  | "Cairns"
  | "Tablelands"
  | "Cassowary Coast"
  | "Cooktown"
  | "Townsville"
  | "Elsewhere"
  | "Location unknown";

export const UNKNOWN: Region = "Location unknown";

/** Regions an admin can pick for a venue on Data status. */
export const VENUE_REGIONS: Region[] = [
  "Port Douglas",
  "Cairns",
  "Tablelands",
  "Cassowary Coast",
  "Cooktown",
  "Townsville",
  "Elsewhere",
];

/** Spec postcode table (approved 5 Nov 2026). */
export function regionForPostcode(postcode: string): Region {
  const n = Number(String(postcode).trim().slice(0, 4));
  if (!Number.isFinite(n) || n === 0) return "Elsewhere";
  if (n === 4873 || n === 4877) return "Port Douglas";
  if (n === 4861 || n === 4865 || (n >= 4868 && n <= 4870) || n === 4878 || n === 4879 || n === 4881) return "Cairns";
  if (n === 4872 || n === 4880 || (n >= 4882 && n <= 4888)) return "Tablelands";
  if (n >= 4849 && n <= 4860) return "Cassowary Coast";
  if (n === 4871 || n === 4895) return "Cooktown";
  if (n >= 4810 && n <= 4819) return "Townsville";
  return "Elsewhere";
}

// Suburb and place names, ported from the Fill-rate rescue region helper and
// aligned with the postcode table (Kuranda and Babinda are Cairns).
const TEXT_PATTERNS: [Region, RegExp][] = [
  [
    "Townsville",
    /\b(townsville|magnetic island|arcadia|nelly bay|horseshoe bay|picnic bay|aitkenvale|kirwan|annandale|thuringowa|condon|deeragun|bushland beach|north ward|south townsville|hyde park|mundingburra|garbutt|vincent|cranbrook|currajong|belgian gardens|rowes bay|pimlico|gulliver|heatley|idalia|oonoonba|railway estate|hermit park|wulguru|kelso|rasmussen|mount louisa|bohle|burdell)\b/i,
  ],
  [
    "Port Douglas",
    /\b(port douglas|craiglie|mossman|daintree|cow bay|wonga beach|wonga|newell|oak beach|cooya|julatten|miallo|diwan)\b/i,
  ],
  ["Cooktown", /\b(cooktown|wujal|lakeland|hope vale)\b/i],
  [
    "Tablelands",
    /\b(atherton|mareeba|tolga|malanda|yungaburra|ravenshoe|herberton|tablelands|dimbulah|walkamin|kairi|tinaroo)\b/i,
  ],
  ["Cassowary Coast", /\b(innisfail|tully|mission beach|cardwell|el arish|silkwood|mena creek|south johnstone)\b/i],
  [
    "Cairns",
    /\b(cairns|smithfield|redlynch|edmonton|gordonvale|palm cove|trinity beach|trinity park|yorkeys knob|clifton beach|kewarra beach|holloways beach|machans beach|manunda|manoora|earlville|whitfield|edge hill|aeroglen|westcourt|bungalow|parramatta park|portsmith|woree|white rock|mount sheridan|bentley park|bayview heights|brinsmead|freshwater|stratford|caravonica|kamerunga|mooroobool|ellis beach|green island|fitzroy island|kanimbla|goldsborough|fishery falls|babinda|kuranda|rainforestation)\b/i,
  ],
  [
    "Elsewhere",
    /\b(mackay|eimeo|bowen|ayr|ingham|charters towers|brisbane|gold coast|sunshine coast|toowoomba|rockhampton|weipa|thursday island|bamaga)\b/i,
  ],
];

/** Region from free text (suburb, venue or client name). A 4-digit QLD postcode wins. */
export function regionFromText(text: string | null | undefined): Region | null {
  const t = String(text ?? "");
  const pc = /\b(4\d{3})\b/.exec(t);
  if (pc?.[1]) return regionForPostcode(pc[1]);
  for (const [region, rx] of TEXT_PATTERNS) if (rx.test(t)) return region;
  return null;
}

/**
 * A person's home region: postcode first, then suburb. No postcode and an
 * unrecognised or missing suburb means "Location unknown", so nobody is dropped
 * because of a suburb the list doesn't know.
 */
export function regionFor(postcode?: string | null, suburb?: string | null): Region {
  if (postcode && postcode.trim()) return regionForPostcode(postcode);
  if (suburb && suburb.trim()) return regionFromText(suburb) ?? UNKNOWN;
  return UNKNOWN;
}

export type Travel = { tier: 0 | 1; travelCharge: boolean } | "unknown" | null;

const TRAVEL_FROM: Record<string, { from: Region[]; charge: Region[] }> = {
  "Port Douglas": { from: ["Cairns"], charge: ["Cairns"] },
  Cairns: { from: ["Port Douglas", "Tablelands", "Cassowary Coast"], charge: [] },
  Cooktown: { from: ["Cairns", "Port Douglas", "Tablelands", "Cassowary Coast"], charge: [] },
  Tablelands: { from: ["Cairns"], charge: [] },
  "Cassowary Coast": { from: ["Cairns"], charge: [] },
  Townsville: { from: [], charge: [] },
  Elsewhere: { from: [], charge: [] },
};

/**
 * Where a worker sits for a shift: tier 0 = local, tier 1 = travel,
 * "unknown" = Location unknown group, null = left out entirely.
 * A venue with no known region puts everyone under Location unknown.
 */
export function travelFor(shiftRegion: string, workerRegion: string): Travel {
  if (shiftRegion === UNKNOWN || workerRegion === UNKNOWN) return "unknown";
  if (shiftRegion === workerRegion) return { tier: 0, travelCharge: false };
  const rule = TRAVEL_FROM[shiftRegion];
  if (!rule || !rule.from.includes(workerRegion as Region)) return null;
  return { tier: 1, travelCharge: rule.charge.includes(workerRegion as Region) };
}
