// The sites this project knows. A site is a pattern for its ad links, what its headline price
// means, and (where verified) how to turn the filters into its search address. Anything else is
// a "custom" site: the person pastes the address of a result page and the generic pattern applies.
import type { Filters, SiteSettings } from "../core/settings";
import { hostOf, norm } from "../core/text";

export interface Site {
  key: string;
  name: string;
  hosts: string[];
  /** An ad's own address; the first group identifies the ad. */
  ad: RegExp;
  price?: "cold" | "warm";
  /** Everything after this on an ad page is about other ads. */
  end?: RegExp;
  /** Boilerplate inside an ad page that would be mistaken for the ad's own words. */
  cut?: [RegExp, RegExp];
  build?: (filters: Filters) => { city: string; url: string }[];
  page?: (url: string, n: number) => string;
  /** Whether the search addresses were tried against the live site. */
  verified: boolean;
  note: string;
}

const slug = (s: string) => norm(s).replace(/ /g, "-");
const n = (v: number | null) => (v == null ? "" : String(v));

// Location ids, read from the sites themselves on 2026-12-25. Other cities: paste a search address.
const KLEINANZEIGEN: Record<string, number> = {
  hamburg: 9409, berlin: 3331, muenchen: 6411, koeln: 945, "frankfurt am main": 4292, frankfurt: 4292, stuttgart: 9280, duesseldorf: 2068, leipzig: 4233, dortmund: 1085, essen: 2027,
  bremen: 1, dresden: 3820, hannover: 3155, nuernberg: 6810, bonn: 1038, muenster: 929, karlsruhe: 9186, mannheim: 7971, "freiburg im breisgau": 9354, freiburg: 9354, potsdam: 7958,
};
const WG_GESUCHT: Record<string, [string, number]> = {
  hamburg: ["Hamburg", 55], berlin: ["Berlin", 8], muenchen: ["Muenchen", 90], koeln: ["Koeln", 73], "frankfurt am main": ["Frankfurt-am-Main", 41], frankfurt: ["Frankfurt-am-Main", 41], stuttgart: ["Stuttgart", 124],
  duesseldorf: ["Duesseldorf", 30], leipzig: ["Leipzig", 77], dortmund: ["Dortmund", 26], essen: ["Essen", 35], bremen: ["Bremen", 17], dresden: ["Dresden", 27], hannover: ["Hannover", 57], nuernberg: ["Nuernberg", 96],
  bonn: ["Bonn", 13], muenster: ["Muenster", 91], karlsruhe: ["Karlsruhe", 68], potsdam: ["Potsdam", 107],
};
const IS24: Record<string, string> = {
  hamburg: "hamburg/hamburg", berlin: "berlin/berlin", muenchen: "bayern/muenchen", koeln: "nordrhein-westfalen/koeln", "frankfurt am main": "hessen/frankfurt-am-main", frankfurt: "hessen/frankfurt-am-main",
  stuttgart: "baden-wuerttemberg/stuttgart", duesseldorf: "nordrhein-westfalen/duesseldorf", leipzig: "sachsen/leipzig", dortmund: "nordrhein-westfalen/dortmund", essen: "nordrhein-westfalen/essen", bremen: "bremen/bremen",
  dresden: "sachsen/dresden", hannover: "niedersachsen/hannover", nuernberg: "bayern/nuernberg", bonn: "nordrhein-westfalen/bonn", muenster: "nordrhein-westfalen/muenster", karlsruhe: "baden-wuerttemberg/karlsruhe",
  mannheim: "baden-wuerttemberg/mannheim", freiburg: "baden-wuerttemberg/freiburg-im-breisgau", "freiburg im breisgau": "baden-wuerttemberg/freiburg-im-breisgau", potsdam: "brandenburg/potsdam",
};

/** The sites filter on cold rent; a warm limit is an upper bound for it. The real check is ours. */
const coldCap = (f: Filters) => f.cold_rent.max ?? f.warm_rent.max;

const build = <T>(filters: Filters, table: Record<string, T>, url: (city: Filters["cities"][number], entry: T, kind: "apartment" | "room" | "house") => string | undefined) =>
  filters.cities.flatMap((city) => {
    const entry = table[norm(city.name)];
    return entry === undefined ? [] : filters.kinds.flatMap((kind) => (url(city, entry, kind) ? [{ city: city.name, url: url(city, entry, kind)! }] : []));
  });

export const KNOWN: Site[] = [
  {
    key: "kleinanzeigen",
    name: "Kleinanzeigen",
    hosts: ["kleinanzeigen.de"],
    ad: /\/s-anzeige\/[^/?#]+\/(\d+)-(?:199|203|205)-\d+/,
    price: "cold",
    end: /\n\s*(?:Andere Anzeigen des Anbieters|Alle Anzeigen dieses Anbieters|Das könnte dich auch interessieren|Ähnliche Anzeigen)\s*\n/,
    build: (f) =>
      build(f, KLEINANZEIGEN, (city, id, kind) => {
        const cap = coldCap(f);
        const near = `l${id}${city.radius_km ? `r${city.radius_km}` : ""}`;
        const price = cap ? `preis::${cap}/` : "";
        if (kind === "room") return `https://www.kleinanzeigen.de/s-auf-zeit-wg/${slug(city.name)}/sortierung:neuste/anzeige:angebote/${price}c199${near}`;
        const [path, code, attr] = kind === "house" ? ["s-haus-mieten", 205, "haus_mieten"] : ["s-wohnung-mieten", 203, "wohnung_mieten"];
        const ranges = [[`${attr}.qm_d`, f.size_sqm], [`${attr}.zimmer_d`, f.rooms]] as const;
        const attrs = ranges.filter(([, r]) => r.min != null || r.max != null).map(([k, r]) => `+${k}:${n(r.min)}%2C${n(r.max)}`).join("");
        return `https://www.kleinanzeigen.de/${path}/${slug(city.name)}/sortierung:neuste/anzeige:angebote/${price}c${code}${near}${attrs}`;
      }),
    page: (url, i) => url.replace(/\/(c\d+(?:l|\+|$))/, `/seite:${i}/$1`),
    verified: true,
    note: "Largest mix of private landlords. Replies need an account.",
  },
  {
    key: "wg-gesucht",
    name: "WG-Gesucht",
    hosts: ["wg-gesucht.de"],
    ad: /\/(?:wg-zimmer|1-zimmer-wohnungen|wohnungen|haeuser)-in-[^/?#]+?\.(\d{5,})\.html/,
    price: "warm",
    end: /\n\s*(?:Ähnliche Anzeigen|Beliebte Stadtteile)/,
    cut: [/Benötigte Unterlagen/, /Angaben zum Objekt/],
    build: (f) =>
      build(f, WG_GESUCHT, (_city, [name, id], kind) => {
        if (kind !== "apartment") return kind === "room" ? `https://www.wg-gesucht.de/wg-zimmer-in-${name}.${id}.0.1.0.html` : undefined;
        const q = new URLSearchParams({ offer_filter: "1", city_id: String(id), sort_column: "0", sort_order: "0" });
        q.append("categories[]", "2");
        if ((f.rooms.min ?? 1) <= 1.5) q.append("categories[]", "1");
        if (!f.allow.temporary) q.append("rent_types[]", "2");
        if (f.size_sqm.min) q.set("sMin", String(Math.floor(f.size_sqm.min)));
        const cap = f.warm_rent.max ?? (f.cold_rent.max ? Math.round(f.cold_rent.max * 1.4) : null);
        if (cap) q.set("rMax", String(cap));
        if (f.rooms.min) q.set("rmMin", String(f.rooms.min));
        return `https://www.wg-gesucht.de/wohnungen-in-${name}.${id}.2.1.0.html?${q}`;
      }),
    page: (url, i) => url.replace(/\.(\d+)\.html/, `.${i - 1}.html`),
    verified: true,
    note: "Rooms and whole flats, many private and temporary offers.",
  },
  {
    key: "immobilienscout24",
    name: "ImmoScout24",
    hosts: ["immobilienscout24.de"],
    ad: /\/expose\/(\d+)/,
    price: "cold",
    end: /\n\s*(?:Ähnliche Objekte|Ähnliche Immobilien|Das könnte Ihnen auch gefallen)/,
    build: (f) =>
      build(f, IS24, (_city, path, kind) => {
        if (kind === "room") return undefined;
        const q = new URLSearchParams();
        if (f.rooms.min != null || f.rooms.max != null) q.set("numberofrooms", `${f.rooms.min?.toFixed(1) ?? ""}-${f.rooms.max?.toFixed(1) ?? ""}`);
        const cap = coldCap(f);
        if (cap) q.set("price", `-${cap.toFixed(1)}`);
        if (f.size_sqm.min != null || f.size_sqm.max != null) q.set("livingspace", `${f.size_sqm.min?.toFixed(1) ?? ""}-${f.size_sqm.max?.toFixed(1) ?? ""}`);
        q.set("pricetype", "rentpermonth");
        q.set("sorting", "2");
        return `https://www.immobilienscout24.de/Suche/de/${path}/${kind === "house" ? "haus-mieten" : "wohnung-mieten"}?${q}`;
      }),
    page: (url, i) => `${url}${url.includes("?") ? "&" : "?"}pagenumber=${i}`,
    verified: false,
    note: "Largest professional portal. Shows a bot check now and then; solve it yourself in the agent's Chrome.",
  },
  {
    key: "immowelt",
    name: "Immowelt",
    hosts: ["immowelt.de", "immonet.de"],
    ad: /\/expose\/([a-z0-9-]{6,})/i,
    price: "cold",
    end: /\n\s*(?:Ähnliche Immobilien|Weitere Immobilien)/,
    verified: false,
    note: "Set your search up on the site once and paste its address here.",
  },
];

// The first long number or UUID in the path. Six digits win over five: five is usually a postcode,
// and taking that would make one ad out of every flat in the area.
const GENERIC_AD = /^https?:\/\/[^/?#]+\/(?:[^?#]*?(?=\d{6}|[a-f0-9]{8}-[a-f0-9]{4}-)|(?![^?#]*\d{6})[^?#]*?)([a-f0-9]{8}-[a-f0-9-]{27}|\d{5,})/i;

export function siteFor(key: string, settings?: SiteSettings): Site {
  const known = KNOWN.find((s) => s.key === key);
  if (known) return known;
  const hosts = [...new Set((settings?.urls ?? []).map(hostOf).filter(Boolean))];
  return { key, name: key, hosts, ad: GENERIC_AD, verified: false, note: "Added by you." };
}

const within = (host: string, hosts: string[]) => hosts.some((h) => host === h || host.endsWith(`.${h}`));

/** Which configured site an address belongs to. */
export function siteOfUrl(url: string, sites: Record<string, SiteSettings>): Site | undefined {
  const host = hostOf(url);
  if (!host) return undefined;
  return [...KNOWN, ...Object.entries(sites).map(([k, s]) => siteFor(k, s))].find((s) => within(host, s.hosts));
}

/** The ad's identity on its site: the same ad keeps it when its title or address text changes. */
export function adKey(site: Site, url: string): string | undefined {
  const id = url.match(site.ad)?.[1];
  return id && `${site.key}:${id}`;
}

export interface Search {
  city?: string;
  url: string;
}

/** What to open for a site. The person's own addresses win over generated ones. */
export function searchesFor(site: Site, settings: SiteSettings | undefined, filters: Filters): { searches: Search[]; problem?: string } {
  const own = settings?.urls ?? [];
  if (own.length) return { searches: own.map((url) => ({ url, city: filters.cities.length === 1 ? filters.cities[0].name : filters.cities.find((c) => norm(decodeURIComponent(url)).includes(norm(c.name)))?.name })) };
  const searches = site.build?.(filters) ?? [];
  if (!filters.cities.length) return { searches: [], problem: "no city in your filters" };
  if (!site.build) return { searches, problem: `${site.name} needs a search address: search there once with your filters and paste the address on the Search page` };
  const missing = filters.cities.filter((c) => !searches.some((s) => s.city === c.name)).map((c) => c.name);
  return { searches, ...(missing.length ? { problem: `${site.name}: no ready-made search for ${missing.join(", ")}; paste a search address on the Search page` } : {}) };
}
