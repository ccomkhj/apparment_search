// Is this the same flat? Landlords post one flat on several sites, and post it again when it
// does not go. Whoever answers twice looks careless, so both cases must end up in one record.
import { CONTACTED, type Listing } from "../core/store";
import { norm } from "../core/text";

const close = (a: number | undefined, b: number | undefined, tolerance: number) => a != null && b != null && Math.abs(a - b) <= tolerance;
const rent = (l: Listing) => l.facts.cold_rent ?? l.facts.warm_rent;
const houseNumber = (street?: string) => street?.match(/\d+\s?[a-z]?$/i)?.[0].replace(/\s/g, "").toLowerCase();
const streetName = (street?: string) => norm(street).replace(/\b(\w+?)(?:strasse|str)\b/g, "$1str").replace(/\s*\d+\s?[a-z]?$/, "");

function samePlace(a: Listing, b: Listing): boolean | undefined {
  const [x, y] = [a.facts, b.facts];
  if (x.postal_code && y.postal_code) return x.postal_code === y.postal_code;
  if (!x.place || !y.place) return undefined;
  const [p, q] = [norm(x.place), norm(y.place)];
  return p === q || p.includes(q) || q.includes(p);
}

/** Different house numbers in the same or another street are different flats, whatever else matches. */
function differentAddress(a: Listing, b: Listing): boolean {
  const [x, y] = [a.facts.street, b.facts.street];
  if (!x || !y) return false;
  if (streetName(x) !== streetName(y)) return true;
  const [n, m] = [houseNumber(x), houseNumber(y)];
  return Boolean(n && m && n !== m);
}

const sameWords = (a: Listing, b: Listing) => norm(a.title) === norm(b.title) && norm(a.title).split(" ").length >= 3;

/** Same flat for certain: place, size, rooms and rent all agree and nothing contradicts. */
export function sameFlat(a: Listing, b: Listing): boolean {
  if (samePlace(a, b) !== true || differentAddress(a, b)) return false;
  const measures = close(a.facts.size_sqm, b.facts.size_sqm, 0.6) && a.facts.rooms != null && a.facts.rooms === b.facts.rooms;
  if (!measures || !close(rent(a), rent(b), 1)) return false;
  // Two different ads on one site for look-alike flats: only the wording or the address can tell.
  return a.site !== b.site || sameWords(a, b) || Boolean(a.facts.street && b.facts.street && houseNumber(a.facts.street));
}

/** Probably the same flat: reposted at another price, or described a little differently. */
export function similarFlat(a: Listing, b: Listing): boolean {
  if (sameFlat(a, b)) return true;
  if (samePlace(a, b) === false || differentAddress(a, b)) return false;
  const size = close(a.facts.size_sqm, b.facts.size_sqm, 1.1);
  const address = Boolean(houseNumber(a.facts.street) && houseNumber(a.facts.street) === houseNumber(b.facts.street) && streetName(a.facts.street) === streetName(b.facts.street));
  return size && (sameWords(a, b) || address);
}

/** A flat this person has already written to that looks like this one. */
export const alreadyContacted = (listing: Listing, all: Listing[]) => all.find((o) => o.id !== listing.id && CONTACTED.includes(o.status) && similarFlat(listing, o));
