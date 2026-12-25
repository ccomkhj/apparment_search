// The person's filters against one ad. Pure code, with a reason for every answer:
//   rejects  a filter says no
//   unknown  a filter could not be checked: the ad does not say
//   flags    nobody asked, but the person should look before anything is sent
import { FEATURES, type Filters, type Policy } from "../core/settings";
import type { Listing } from "../core/store";
import { daysBetween, euro, mentions, today } from "../core/text";

export interface Match {
  score: number;
  rejects: string[];
  unknown: string[];
  flags: string[];
  reasons: string[];
}

export function warmRent(listing: Listing, policy: Policy): { value?: number; estimated: boolean } {
  const f = listing.facts;
  if (f.warm_rent != null) return { value: f.warm_rent, estimated: false };
  if (f.cold_rent == null) return { estimated: false };
  const extra = Math.max(f.extra_costs ?? 0, (f.size_sqm ?? 0) * policy.estimated_extra_costs_per_sqm);
  return extra ? { value: Math.round(f.cold_rent + extra), estimated: true } : { estimated: false };
}

/** Cold rent per m² that is normal among the ads seen so far, once there are enough of them. */
export function usualRentPerSqm(listings: Listing[]): number | undefined {
  const values = listings
    .filter((l) => l.facts.cold_rent && l.facts.size_sqm && !l.facts.swap && !l.facts.wanted && !l.facts.temporary)
    .map((l) => l.facts.cold_rent! / l.facts.size_sqm!)
    .sort((a, b) => a - b);
  return values.length >= 20 ? values[Math.floor(values.length / 2)] : undefined;
}

export function match(listing: Listing, filters: Filters, policy: Policy, usual?: number): Match {
  const f = listing.facts;
  const rejects: string[] = [];
  const unknown: string[] = [];
  const flags: string[] = [];
  const reasons: string[] = [];
  let score = 40;

  // What kind of ad is it?
  if (f.wanted) rejects.push("someone looking for a flat, not offering one");
  if (f.room_only && !filters.kinds.includes("room")) rejects.push("a room, not a flat");
  if (f.swap && !filters.allow.swap) rejects.push("swap only");
  if (f.temporary && !filters.allow.temporary) rejects.push("temporary");
  if (f.wbs && !filters.allow.wbs) rejects.push("needs a housing permit (WBS)");
  if (f.furnished && filters.furnished === "no") rejects.push("furnished");
  if (!f.furnished && filters.furnished === "only") unknown.push("furnished");
  if (f.restricted) flags.push(`only for ${f.restricted}`);

  // Size and rooms
  const inRange = (name: string, value: number | undefined, { min, max }: { min: number | null; max: number | null }, unit: string) => {
    if (min == null && max == null) return;
    if (value == null) unknown.push(name);
    else if (min != null && value < min) rejects.push(`${name}: ${value}${unit}, you want at least ${min}${unit}`);
    else if (max != null && value > max) rejects.push(`${name}: ${value}${unit}, you want at most ${max}${unit}`);
    else {
      score += 5;
      if (min) score += Math.min(10, Math.round(((value - min) / min) * 25));
    }
  };
  inRange("size", f.size_sqm, filters.size_sqm, " m²");
  inRange("rooms", f.rooms, filters.rooms, "");

  // Rent
  const cold = f.cold_rent;
  const warm = warmRent(listing, policy);
  const maxCold = filters.cold_rent.max;
  const maxWarm = filters.warm_rent.max;
  if (maxCold != null) {
    if (cold != null && cold > maxCold) rejects.push(`cold rent ${euro(cold)}, your limit is ${euro(maxCold)}`);
    else if (cold == null && !(f.warm_rent != null && f.warm_rent <= maxCold)) unknown.push("cold rent");
  }
  if (maxWarm != null) {
    if (warm.value == null) unknown.push("warm rent");
    else if (!warm.estimated && warm.value > maxWarm) rejects.push(`warm rent ${euro(warm.value)}, your limit is ${euro(maxWarm)}`);
    else if (cold != null && cold > maxWarm) rejects.push(`cold rent ${euro(cold)} is already above your warm limit of ${euro(maxWarm)}`);
    else if (warm.estimated && warm.value > maxWarm) unknown.push(`warm rent (cold ${euro(cold)}, probably about ${euro(warm.value)} warm, above your ${euro(maxWarm)})`);
    else if (warm.estimated) reasons.push(`warm rent not stated, estimated at ${euro(warm.value)}`);
  }
  if (cold == null && f.warm_rent == null) unknown.push("rent");
  const ratio = maxWarm != null && warm.value != null ? warm.value / maxWarm : maxCold != null && cold != null ? cold / maxCold : undefined;
  if (ratio != null && ratio <= 1) score += Math.min(20, Math.round((1 - ratio) * 60));
  if (filters.deposit.max != null && f.deposit != null && f.deposit > filters.deposit.max) rejects.push(`deposit ${euro(f.deposit)}, your limit is ${euro(filters.deposit.max)}`);

  // Where
  const where = `${f.postal_code ?? ""} ${f.place ?? ""}`;
  if (filters.cities.length) {
    // Sites often name only the borough ("21031 Bergedorf"). Their search was already limited to the
    // city, so an ad found there counts, unless it shows a distance beyond the radius.
    const near = filters.cities.some((c) => mentions(where, c.name) || (mentions(listing.search_city, c.name) && (f.distance_km == null || f.distance_km <= Math.max(c.radius_km, 1))));
    if (!near) f.place ? rejects.push(`in ${f.place}, outside your cities`) : unknown.push("place");
  }
  const { include, prefer, exclude } = filters.districts;
  const inAny = (list: string[]) => list.find((d) => mentions(where, d));
  if (inAny(exclude)) rejects.push(`in ${inAny(exclude)}, which you excluded`);
  if (f.postal_code && filters.postal_codes.exclude.some((p) => f.postal_code!.startsWith(p))) rejects.push(`postal code ${f.postal_code}, which you excluded`);
  if (include.length || filters.postal_codes.include.length) {
    const byDistrict = inAny(include);
    const byCode = f.postal_code && filters.postal_codes.include.some((p) => f.postal_code!.startsWith(p));
    if (!byDistrict && !byCode) {
      // A place that names only the city says nothing about the district.
      const vague = !f.place || (!f.postal_code && filters.cities.some((c) => c.name.toLowerCase() === f.place!.toLowerCase()));
      if (vague) unknown.push("district");
      else rejects.push(`in ${where.trim()}, not one of your districts`);
    }
  }
  if (inAny(prefer)) {
    score += 15;
    reasons.push(`in ${inAny(prefer)}, a district you prefer`);
  }

  // When
  if (f.available_from && f.available_from !== "now" && filters.needed_by && f.available_from > filters.needed_by) rejects.push(`free from ${f.available_from}, you need it by ${filters.needed_by}`);
  if (f.posted_at && daysBetween(f.posted_at, today()) > policy.limits.max_age_days) rejects.push(`posted ${f.posted_at}, older than ${policy.limits.max_age_days} days`);

  // Must-haves: an explicit "no" rejects, silence is unknown.
  for (const key of filters.must_have) {
    const value = f.features?.[key];
    if (value === false) rejects.push(`no: ${FEATURES[key].toLowerCase()}`);
    else if (value == null) unknown.push(FEATURES[key].toLowerCase());
    else score += 3;
  }

  // Fraud
  for (const w of f.warnings ?? []) flags.push(`possible scam: ${w}`);
  if (usual && cold && f.size_sqm && cold / f.size_sqm < usual * 0.5) flags.push(`possible scam: ${euro(cold / f.size_sqm)}/m² where ${euro(usual)}/m² is usual`);

  return { score: rejects.length ? 0 : Math.max(0, Math.min(100, score)), rejects, unknown, flags, reasons };
}
