import type { SiteRow } from "./types";
import { UNKNOWN, regionFor, regionFromText, type Region } from "./regions";

/**
 * Venues whose region is already known, from the Fill-rate rescue venue list
 * (business addresses only; postcode kept, street dropped). Seeds the sites table.
 */
export const KNOWN_SITES: SiteRow[] = [
  { site_id: "a1c082fc-2d60-494f-874e-a89645af6976", name: "Eureka Holdings – Townsville Lakes Holiday Park", postcode: "4812", region: "Townsville", region_set_by: "seed" },
  { site_id: "f104e547-35e3-4744-ad43-8c0ac8575ab3", name: "Arcadia Village Hotel", postcode: "4819", region: "Townsville", region_set_by: "seed" },
  { site_id: "5167cd93-638d-49a0-b3c7-361c205fb137", name: "Sheraton Grand Mirage Port Douglas – Kitchen", postcode: "4877", region: "Port Douglas", region_set_by: "seed" },
  { site_id: "a0d2a7bd-aa78-43cc-b4ed-374dc18248b7", name: "Pullman Cairns International – Kitchen", postcode: "4870", region: "Cairns", region_set_by: "seed" },
  { site_id: "d11bab13-17d3-436b-960e-e310faaea7af", name: "NQ Exhibitions – 40th Birthday", postcode: "4870", region: "Cairns", region_set_by: "seed" },
  { site_id: "a29c168a-e67c-4a59-9b51-06c4cb80ce0d", name: "Private bond clean – Oaks Resort Port Douglas", postcode: "4877", region: "Port Douglas", region_set_by: "seed" },
];

export interface VenueRegion {
  region: Region;
  /** Where the region came from; "unknown" means an admin should set it. */
  from: "sites" | "address" | "name" | "unknown";
}

/**
 * Venue region: the sites table first, then the site's postcode or suburb,
 * then a guess from the client and site name. Unknown → "Location unknown".
 */
export function venueRegion(input: {
  siteId: string;
  sites: SiteRow[];
  postcode?: string | null;
  suburb?: string | null;
  clientName?: string;
  siteName?: string;
}): VenueRegion {
  const known = input.sites.find((s) => s.site_id === input.siteId);
  if (known && known.region && known.region !== UNKNOWN) return { region: known.region as Region, from: "sites" };
  const fromAddress = regionFor(input.postcode, input.suburb);
  if (fromAddress !== UNKNOWN) return { region: fromAddress, from: "address" };
  const guess = regionFromText(`${input.clientName ?? ""} ${input.siteName ?? ""}`);
  if (guess) return { region: guess, from: "name" };
  return { region: UNKNOWN, from: "unknown" };
}
