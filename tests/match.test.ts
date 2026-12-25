import { describe, expect, it } from "vitest";
import { filtersSchema, policySchema } from "../agent/lib/core/settings";
import type { Listing } from "../agent/lib/core/store";
import { sameFlat, similarFlat } from "../agent/lib/listings/dedupe";
import { match } from "../agent/lib/listings/match";
import type { Facts } from "../agent/lib/listings/parse";
import { adKey, KNOWN, searchesFor, siteFor, siteOfUrl } from "../agent/lib/sites/catalog";
import "./helpers";

const flat = (facts: Facts, over: Partial<Listing> = {}) => ({ id: "a", site: "kleinanzeigen", title: "Helle Wohnung am Park", search_city: "Hamburg", facts: { size_sqm: 60, rooms: 2, cold_rent: 900, warm_rent: 1100, place: "Hamburg Ottensen", postal_code: "22765", ...facts }, ...over }) as Listing;
const policy = policySchema.parse({});
const run = (f: unknown, facts: Facts = {}, over: Partial<Listing> = {}) => match(flat(facts, over), filtersSchema.parse({ cities: [{ name: "Hamburg" }], ...(f as object) }), policy);

describe("filters", () => {
  it("lets a good flat through", () => expect(run({ size_sqm: { min: 50 }, rooms: { min: 2 }, warm_rent: { max: 1300 } })).toMatchObject({ rejects: [], unknown: [], flags: [] }));
  it("compares the warm rent, not the headline price", () => expect(run({ warm_rent: { max: 1300 } }, { cold_rent: 1250, warm_rent: 1610 }).rejects[0]).toContain("warm rent €1,610"));
  it("compares the cold rent when asked to", () => expect(run({ cold_rent: { max: 800 } }).rejects[0]).toContain("cold rent €900"));
  it("asks instead of guessing when only the cold rent is known and the estimate is too high", () => {
    const m = run({ warm_rent: { max: 1000 } }, { warm_rent: undefined });
    expect(m.rejects).toEqual([]);
    expect(m.unknown[0]).toContain("probably about");
  });
  it("size, rooms and missing numbers", () => {
    expect(run({ size_sqm: { min: 70 } }).rejects).toHaveLength(1);
    expect(run({ rooms: { min: 3 } }).rejects).toHaveLength(1);
    expect(run({ size_sqm: { min: 50 } }, { size_sqm: undefined }).unknown).toEqual(["size"]);
  });
  it("hides swaps, temporary lets, rooms and permits unless allowed", () => {
    expect(run({}, { swap: true, temporary: true, wbs: true, room_only: true }).rejects).toHaveLength(4);
    expect(run({ kinds: ["room"], allow: { swap: true, temporary: true, wbs: true } }, { swap: true, temporary: true, wbs: true, room_only: true }).rejects).toEqual([]);
  });
  it("must-haves: no is no, silence is a question", () => {
    expect(run({ must_have: ["balcony"] }, { features: { balcony: false } }).rejects).toHaveLength(1);
    expect(run({ must_have: ["balcony"] }).unknown).toEqual(["balcony or terrace"]);
  });
  it("availability and age", () => {
    expect(run({ needed_by: "2027-02-01" }, { available_from: "2027-04-01" }).rejects).toHaveLength(1);
    expect(run({}, { posted_at: "2026-10-01" }).rejects).toHaveLength(1);
  });
  it("flags a price far below what is usual", () => expect(match(flat({ cold_rent: 300 }), filtersSchema.parse({}), policy, 14).flags[0]).toContain("possible scam"));
});

describe("location", () => {
  it("accepts a borough the site names without the city", () => expect(run({}, { place: "Bergedorf", postal_code: "21031" }).rejects).toEqual([]));
  it("rejects another city", () => expect(run({}, { place: "Lübeck", postal_code: "23552" }, { search_city: undefined }).rejects[0]).toContain("outside your cities"));
  it("respects the radius", () => {
    const f = { cities: [{ name: "Hamburg", radius_km: 10 }] };
    expect(run(f, { place: "Norderstedt", postal_code: "22844", distance_km: 9 }).rejects).toEqual([]);
    expect(run(f, { place: "Lübeck", postal_code: "23552", distance_km: 55 }).rejects).toHaveLength(1);
  });
  it("districts: only, never, preferred", () => {
    expect(run({ districts: { include: ["Ottensen"] } }).rejects).toEqual([]);
    expect(run({ districts: { include: ["Eimsbüttel"] } }).rejects).toHaveLength(1);
    expect(run({ districts: { include: ["Eimsbuettel"] } }, { place: "Hamburg Eimsbüttel" }).rejects).toEqual([]);
    expect(run({ districts: { exclude: ["Ottensen"] } }).rejects).toHaveLength(1);
    expect(run({ districts: { prefer: ["Ottensen"] } }).score).toBeGreaterThan(run({}).score);
    expect(run({ districts: { include: ["Ottensen"] } }, { place: "Hamburg", postal_code: undefined }).unknown).toEqual(["district"]);
  });
  it("postal codes by prefix", () => expect([run({ postal_codes: { include: ["227"] } }).rejects.length, run({ postal_codes: { include: ["203"] } }).rejects.length, run({ postal_codes: { exclude: ["22765"] } }).rejects.length]).toEqual([0, 1, 1]));
});

describe("the same flat", () => {
  const a = flat({ street: "Beispielweg 4" });
  it("on two sites", () => {
    expect(sameFlat(a, flat({ street: undefined, size_sqm: 60.4 }, { site: "wg-gesucht", title: "2 Zimmer Altbau" }))).toBe(true);
    expect(sameFlat(a, flat({ street: "Beispielweg 9" }, { site: "wg-gesucht" }))).toBe(false);
    expect(sameFlat(a, flat({ cold_rent: 950, warm_rent: 1150 }, { site: "wg-gesucht" }))).toBe(false);
    expect(sameFlat(a, flat({ postal_code: "20099" }, { site: "wg-gesucht" }))).toBe(false);
  });
  it("two look-alike flats on one site are two flats", () => expect(sameFlat(a, flat({}, { title: "Wohnung im Neubau, zweiter Stock" }))).toBe(false));
  it("posted again at another price is similar", () => expect(similarFlat(a, flat({ cold_rent: 850, warm_rent: 1050 }))).toBe(true));
  it("writes the street any way", () => expect(similarFlat(flat({ street: "Musterstraße 12" }), flat({ street: "Musterstr. 12", cold_rent: 990 }, { title: "Ganz anderer Titel hier" }))).toBe(true));
});

describe("sites", () => {
  const f = filtersSchema.parse({ cities: [{ name: "Hamburg" }], size_sqm: { min: 50 }, rooms: { min: 2, max: 3 }, warm_rent: { max: 1300 } });
  it("builds the Kleinanzeigen search that was tried on the live site", () => {
    const { searches } = searchesFor(siteFor("kleinanzeigen"), { search: true, apply: true, urls: [] }, f);
    expect(searches).toEqual([{ city: "Hamburg", url: "https://www.kleinanzeigen.de/s-wohnung-mieten/hamburg/sortierung:neuste/anzeige:angebote/preis::1300/c203l9409+wohnung_mieten.qm_d:50%2C+wohnung_mieten.zimmer_d:2%2C3" }]);
    expect(siteFor("kleinanzeigen").page!(searches[0].url, 2)).toContain("/preis::1300/seite:2/c203l9409+");
  });
  it("the person's own address wins", () => expect(searchesFor(siteFor("kleinanzeigen"), { search: true, apply: true, urls: ["https://www.kleinanzeigen.de/s-mein/c203"] }, f).searches.map((s) => s.url)).toEqual(["https://www.kleinanzeigen.de/s-mein/c203"]));
  it("says what to do for a city it does not know", () => expect(searchesFor(siteFor("wg-gesucht"), undefined, { ...f, cities: [{ name: "Buxtehude", radius_km: 0 }] }).problem).toContain("paste a search address"));
  it("one ad keeps its identity", () => {
    const site = KNOWN[0];
    expect(adKey(site, "https://www.kleinanzeigen.de/s-anzeige/neuer-titel/3605003629-203-15765?x=1")).toBe(adKey(site, "https://www.kleinanzeigen.de/s-anzeige/alter-titel/3605003629-203-15765"));
    expect(adKey(site, "https://www.kleinanzeigen.de/s-anzeige/sofa/3605003629-88-15765")).toBeUndefined();
  });
  it("tells ads of an unknown site apart by their number, not by port, host or postcode", () => {
    const site = siteFor("hausverwaltung", { search: true, apply: true, urls: ["http://immo12345.example:18080/flats"] });
    const id = (p: string) => adKey(site, `http://immo12345.example:18080${p}`)?.split(":")[1];
    expect(id("/ad/100001")).toBe("100001");
    expect(id("/mieten/22765-hamburg/wohnung-481516")).toBe("481516");
    expect(id("/481516/wohnung-22765-hamburg")).toBe("481516");
    expect(id("/angebot/48151")).toBe("48151");
    expect(id("/expose/0f8b2c1d-1111-4222-8333-123456789abc")).toBe("0f8b2c1d-1111-4222-8333-123456789abc");
    expect(id("/flats?page=1234567")).toBeUndefined();
  });
  it("recognises a site by its real host only", () => {
    expect(siteOfUrl("https://m.immobilienscout24.de/expose/1", {})?.key).toBe("immobilienscout24");
    expect(siteOfUrl("https://kleinanzeigen.de.evil.example/s-anzeige/x/1-203-1", {})).toBeUndefined();
  });
});
