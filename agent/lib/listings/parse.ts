// What an ad says, read from its plain text. German rental ads name the same few numbers in the
// same few ways on every site, so this works on text and labels, never on a site's markup.
import type { Feature } from "../core/settings";
import { norm, squash } from "../core/text";

export interface Facts {
  size_sqm?: number;
  rooms?: number;
  /** The headline price, when the ad does not say what it includes. */
  price?: number;
  cold_rent?: number; // Kaltmiete
  extra_costs?: number; // Nebenkosten
  heating_costs?: number;
  warm_rent?: number; // Warmmiete
  deposit?: number;
  postal_code?: string;
  place?: string;
  street?: string;
  distance_km?: number;
  available_from?: string; // YYYY-MM-DD, or "now"
  posted_at?: string;
  floor?: number;
  furnished?: boolean;
  swap?: boolean;
  temporary?: boolean;
  wbs?: boolean;
  wanted?: boolean;
  room_only?: boolean;
  restricted?: string;
  features?: Partial<Record<Feature, boolean>>;
  contact_name?: string;
  contact_kind?: "company" | "person";
  warnings?: string[];
}

/** "1.250,50" -> 1250.5, "73,34" -> 73.34, "1,250" -> 1250 */
export function germanNumber(raw: string): number | undefined {
  let s = raw.trim();
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, "");
  else s = s.replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
}

const NUM = String.raw`\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?`;
const EUR = String.raw`(?:€|EUR\b|Euro\b)`;
const MONTHS = ["januar", "februar", "maerz", "april", "mai", "juni", "juli", "august", "september", "oktober", "november", "dezember"];
const MONTH = "Januar|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember";
const DATE = String.raw`\d{1,2}\.\d{1,2}\.(?:\d{4}|\d{2})`;

/** The amount belonging to a label, written either way: "Warmmiete: 1.040 €", "Warmmiete\n1.040 €", "1.040 € warm". */
function amount(text: string, labels: string, min: number, max: number): number | undefined {
  const patterns = [
    new RegExp(String.raw`(?:^|[^\p{L}])(?:${labels})[ \t:=(.*-]{0,12}\n?\s*(?:ca\.?|mtl\.?|monatlich)?\s*${EUR}?\s*(${NUM})(?:,-+)?\s*${EUR}`, "giu"),
    new RegExp(String.raw`(?:^|\D)(${NUM})(?:,-+)?\s*${EUR}[ \t]*(?:/[ \t]*Monat[ \t]*)?\(?(?:${labels})(?!\p{L})`, "giu"),
  ];
  for (const pattern of patterns) {
    for (const m of text.matchAll(pattern)) {
      const n = germanNumber(m[1]);
      if (n != null && n >= min && n <= max) return n;
    }
  }
  return undefined;
}

export function germanDate(raw: string, fallbackYear?: number): string | undefined {
  const d = raw.match(/(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})/);
  if (d) {
    const [day, month, year] = [Number(d[1]), Number(d[2]), Number(d[3].length === 2 ? `20${d[3]}` : d[3])];
    return day >= 1 && day <= 31 && month >= 1 && month <= 12 ? `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}` : undefined;
  }
  const m = raw.match(new RegExp(`(${MONTH})\\s*(\\d{4})?`, "i"));
  if (!m) return undefined;
  const year = m[2] ?? fallbackYear;
  return year ? `${year}-${String(MONTHS.indexOf(norm(m[1])) + 1).padStart(2, "0")}-01` : undefined;
}

const FEATURE_WORDS: Record<Exclude<Feature, "not_ground_floor">, string> = {
  balcony: "balkon|terrasse|loggia|dachterrasse|balcony|terrace",
  kitchen: String.raw`einbauküche|ebk|küchenzeile|fitted kitchen|pantryküche`,
  elevator: "aufzug|fahrstuhl|lift|elevator",
  cellar: "keller|kellerabteil|kellerraum|cellar",
  bathtub: "badewanne|wannenbad|(?:bad|tageslichtbad) mit wanne|bathtub",
  parking: String.raw`stellplatz|tiefgarage|garage|parkplatz`,
  garden: "garten|gartenanteil|gartennutzung|garden",
  barrier_free: "barrierefrei|stufenlos|rollstuhlgerecht|step-free",
  pets: "haustiere (?:sind )?(?:erlaubt|willkommen|gestattet)|haustiere: ?ja|pets allowed",
};
const NO_PETS = /keine (?:haus)?tiere|haustiere (?:sind )?(?:nicht|leider)|haustiere: ?nein|no pets/i;

function features(text: string, floor?: number): Facts["features"] {
  const found: Partial<Record<Feature, boolean>> = {};
  for (const [key, words] of Object.entries(FEATURE_WORDS)) {
    const has = new RegExp(`(?<!\\p{L})(?:${words})`, "giu");
    const without = new RegExp(`(?<!\\p{L})(?:keine?n?|ohne|no|without)\\s+(?:\\p{L}+\\s+)?(?:${words})|(?<!\\p{L})(?:${words})\\p{L}*\\s*:\\s*(?:nein|no)(?!\\p{L})`, "giu");
    const denied = [...text.matchAll(without)].length;
    const named = [...text.matchAll(has)].length;
    if (named > denied) found[key as Feature] = true;
    else if (denied) found[key as Feature] = false;
  }
  if (NO_PETS.test(text)) found.pets = false;
  if (floor != null) found.not_ground_floor = floor > 0;
  return found;
}

// Patterns the well-known rental frauds share. Each is a reason to stop and let the person look.
const SCAMS: [RegExp, string][] = [
  [/western union|moneygram|paysafe|bitcoin|geschenkkarte|gift card/i, "asks for an untraceable payment method"],
  [/schlüssel\s+(?:\p{L}+\s+){0,4}(?:per post|zuschicken|zusenden|zugeschickt|versend)|send (?:you )?the keys|keys (?:by|via) (?:mail|post|dhl)/iu, "offers to send the keys by post"],
  [/(?:airbnb|booking\.com|tripadvisor|treuhand\p{L}*|escrow)[^.\n]{0,80}(?:abwick|zahlung|kaution|payment|deposit|überweis)|(?:abwick\p{L}*|zahlung|payment)[^.\n]{0,40}(?:über|via|through) (?:airbnb|booking)/iu, "wants the deal handled through Airbnb, Booking or an escrow service"],
  [/(?:kaution|miete|anzahlung|deposit|rent)[^.\n]{0,60}(?:vor der besichtigung|vor besichtigung|im voraus|vorab überweis|before (?:the )?viewing|in advance)|vorkasse/iu, "wants money before a viewing"],
  [/(?:bin|wohne|lebe|arbeite|befinde mich|i am|i live|i work|currently)[^.\n]{0,40}(?:im ausland|abroad|in (?:england|london|spanien|spain|norwegen|norway|usa|the uk|großbritannien))[^.]{0,160}(?:besichtig|schlüssel|viewing|keys|show)/iu, "the landlord says they are abroad and cannot show the flat"],
  [/(?:kopie|foto|scan|copy|photo|picture)\s+(?:\p{L}+\s+){0,3}(?:personalausweis\p{L}*|ausweis\p{L}*|reisepass\p{L}*|passport|id card)[^.\n]{0,60}(?:vorab|zuerst|bevor|vor der|first|before)/iu, "wants a copy of your ID up front"],
];

const has = (text: string, yes: RegExp, no?: RegExp) => yes.test(no ? text.replace(new RegExp(no.source, `${no.flags.replace("g", "")}g`), " ") : text);

/** Read an ad. `price` is what the headline amount means on the site it came from. */
export function parse(title: string, body: string, opts: { price?: "cold" | "warm" } = {}): Facts {
  const text = `${title}\n${body}`.replace(/[\u00a0\u202f]/g, " ").replace(/\t/g, " ");
  const facts: Facts = {};
  const set = <K extends keyof Facts>(key: K, value: Facts[K] | undefined) => {
    if (value !== undefined) facts[key] = value;
  };

  const SQM = String.raw`(?:m²|m2\b|qm\b|quadratmeter|sqm\b)`;
  const size = text.match(new RegExp(String.raw`(?:wohnfläche|größe|gesamtfläche)\s*:?\s*\n?\s*(?:ca\.?\s*)?(${NUM})\s*${SQM}`, "i")) ?? body.match(new RegExp(String.raw`(?:^|[^\d.,])(${NUM})\s*${SQM}`, "i")) ?? text.match(new RegExp(String.raw`(?:^|[^\d.,])(${NUM})\s*${SQM}`, "i"));
  const sqm = size && germanNumber(size[1]);
  if (sqm && sqm >= 6 && sqm <= 1000) facts.size_sqm = sqm;

  const rooms = text.match(/(?:^|\n)\s*(?:zimmer|zimmeranzahl)\s*:?\s*\n?\s*(\d{1,2}(?:[.,]5)?)(?![\d.,]*\s*(?:€|m²))/i) ?? body.match(/(?:^|[^\d.,])(\d{1,2}(?:[.,]\d)?)\s*[- ]?\s*(?:zi\b|zi\.|zimmer|raum-?wohnung|rooms?\b)/i) ?? title.match(/(?:^|[^\d.,])(\d{1,2}(?:[.,]\d)?)\s*[- ]?\s*(?:zi\b|zi\.|zimmer|raum|rooms?\b)/i);
  const roomCount = rooms && germanNumber(rooms[1]);
  if (roomCount && roomCount >= 1 && roomCount <= 20) facts.rooms = roomCount;

  set("warm_rent", amount(text, String.raw`warmmiete|gesamtmiete|miete warm|bruttowarmmiete|warm`, 100, 20000));
  set("cold_rent", amount(text, String.raw`kaltmiete|nettokaltmiete|grundmiete|miete kalt|nettomiete|kalt`, 80, 20000));
  // WG-Gesucht: "Gesamtmiete: 1.040 €" on top, plain "Miete: 808 €" in the cost table.
  if (facts.cold_rent == null && facts.warm_rent != null) {
    const plain = amount(text, "miete", 80, 20000);
    if (plain != null && plain < facts.warm_rent) facts.cold_rent = plain;
  }
  set("extra_costs", amount(text, String.raw`nebenkosten|betriebskosten|nk`, 10, 3000));
  set("heating_costs", amount(text, String.raw`heizkosten`, 10, 2000));
  const price = [...body.matchAll(new RegExp(String.raw`(?:^|[\s(])(${NUM})\s*${EUR}`, "gi"))].map((m) => germanNumber(m[1])!).find((n) => n >= 100 && n <= 20000);
  set("price", price);
  if (facts.price != null) {
    if (opts.price === "warm") facts.warm_rent ??= facts.price;
    // A private poster often types the warm rent into the cold rent field. Then the page repeats it as warm.
    else if (opts.price === "cold" && facts.price !== facts.warm_rent) facts.cold_rent ??= facts.price;
  }
  if (facts.cold_rent == null && facts.warm_rent != null && facts.extra_costs != null) facts.cold_rent = facts.warm_rent - facts.extra_costs - (facts.heating_costs ?? 0);
  if (facts.warm_rent == null && facts.cold_rent != null && facts.extra_costs != null) {
    const included = /heizkosten\s*(?:sind\s*)?(?:\n\s*)?(?:in (?:den )?nebenkosten enthalten|inklusive|inkl)/i.test(text);
    if (facts.heating_costs != null || included) facts.warm_rent = facts.cold_rent + facts.extra_costs + (included ? 0 : facts.heating_costs!);
  }
  // Labelled the wrong way round: trust neither to be the lower one.
  if (facts.warm_rent != null && facts.cold_rent != null && facts.warm_rent < facts.cold_rent) facts.warm_rent = facts.cold_rent + (facts.extra_costs ?? 0) + (facts.heating_costs ?? 0);

  const deposit = amount(text, String.raw`kaution(?:\s*/\s*genoss\.-anteile)?|mietkaution|deposit`, 50, 60000);
  const months = text.match(/(\d(?:[.,]\d)?|zwei|drei)\s*(?:netto)?(?:monats)?(?:netto)?\s*kaltmieten/i);
  if (deposit != null) facts.deposit = deposit;
  else if (months && facts.cold_rent) facts.deposit = Math.round((({ zwei: 2, drei: 3 } as Record<string, number>)[months[1].toLowerCase()] ?? germanNumber(months[1]) ?? 0) * facts.cold_rent) || undefined;

  const place = body.match(/(?:^|[\s,])(\d{5})[ \t]+(\p{Lu}[^\n,|()]{1,70})/u);
  if (place) {
    facts.postal_code = place[1];
    facts.place = squash(place[2]);
  } else {
    // WG-Gesucht result cards: "map Hamburg Hohenfelde location_on Ackermannstraße"
    const icons = body.match(/\bmap\s+([^\n]+?)\s+location_on\s+([^\n]+)/);
    if (icons) {
      facts.place = squash(icons[1]);
      facts.street = squash(icons[2]);
    }
  }
  const street = body.match(/(?:^|[\n,:])\s*((?:\p{Lu}[\p{L}.-]*[ -]){0,4}\p{Lu}?[\p{L}.-]*(?:straße|strasse|str\.|weg|platz|allee|damm|ring|ufer|chaussee|gasse|stieg|brook|kamp|twiete)[ ]?(?:\d{1,4}\s?[a-z]?(?![\p{L}\d]))?)\s*(?=[,\n]|$)/u);
  if (street && street[1].trim().length > 4 && street[1].length < 60) facts.street = squash(street[1]);
  const distance = body.match(/\((\d{1,3})\s*km\)/);
  if (distance) facts.distance_km = Number(distance[1]);

  const posted = body.match(new RegExp(`(?:^|\\n)\\s*(?:online(?: seit)?\\s*:?\\s*\\n?\\s*)?(${DATE})\\s*(?:\\n|$)`, "i"));
  if (posted) set("posted_at", germanDate(posted[1]));
  const from = text.match(new RegExp(String.raw`(?:verfügbar ab|frei ab|bezugsfrei ab|bezugsfertig ab|einzug ab|zu vermieten ab|available from|verfügbarkeit)\s*:?\s*\n?\s*(?:dem |zum )?(sofort|${DATE}|(?:${MONTH})(?:\s*\d{4})?)`, "i")) ?? text.match(/\b(ab sofort|sofort frei|sofort verfügbar)\b/i);
  if (from) set("available_from", /sofort/i.test(from[1]) ? "now" : germanDate(from[1], facts.posted_at ? Number(facts.posted_at.slice(0, 4)) : undefined));

  const level = text.match(/(?:^|\n)\s*(?:etage|stockwerk)\s*:?\s*\n?\s*(\d{1,2}|erdgeschoss|eg)\b/i) ?? text.match(/\b(\d{1,2})\.\s*(?:og|obergeschoss|stock|etage)\b/i) ?? text.match(/\b(erdgeschoss|hochparterre|souterrain|eg)\b(?!\s*wohnung gesucht)/i);
  if (level) facts.floor = /^\d+$/.test(level[1]) ? Number(level[1]) : 0;

  facts.swap = has(text, /tauschwohnung|wohnungstausch|wohnungsswap|tauschangebot|zum tausch|swap only|apartment swap|(?:^|\n)\s*tausch\b/i, /kein(?:e|en)? (?:wohnungs)?tausch\p{L}*|(?:^|\n)\s*tausch\s*:?\s*\n?\s*(?:kein tausch|nein)/iu);
  const range_ = new RegExp(String.raw`${DATE}\s*(?:-|–|bis)\s*(?:zum\s*)?\d{1,2}\.\d{1,2}\.|(?:${MONTH})\s*(?:\d{4})?\s*(?:-|–|bis)\s*(?:ende |anfang |mitte )?(?:${MONTH})\s*\d{4}|frei bis\s*:?\s*\n?\s*${DATE}`, "i");
  facts.temporary = has(text, /befristet|zwischenmiete|untermiete|untervermiet|(?:wohnen|mieten|miete) auf zeit|temporary|sublet|monatsweise|(?:für|for) \d{1,2} (?:monate|months)/i, /unbefristet\p{L}*|nicht befristet|keine (?:zwischen|unter)miete|unter(?:miete|vermietung) (?:ist )?(?:nicht|verboten|erlaubt|möglich)/iu) || range_.test(text);
  facts.furnished = has(text, /möbliert|moebliert|furnished/i, /unmöbliert\p{L}*|un-?furnished|teil-?möbliert\p{L}*|nicht möbliert/iu);
  facts.wbs = has(text, /\bwbs\b|wohnberechtigungsschein|geförderte?r?s? (?:\p{L}+ )?(?:\d[^\n]{0,12})?wohn|öffentlich gefördert|§\s?5[- ]?schein/iu, /(?:kein|ohne|nicht)\s+(?:einen?\s+)?(?:wbs|wohnberechtigungsschein)\p{L}*|(?:wbs|wohnberechtigungsschein)\s*(?:ist )?(?:nicht|:\s*nein)[^\n]{0,20}/iu);
  const notWanted = /(?:nach)?mieter|mitbewohner|tenant/i;
  const description = body.split("\n").map((l) => l.trim()).filter((l) => l.length > 15 && !/^\d/.test(l) && l !== title.trim());
  facts.wanted = !facts.swap && [title, description[0] ?? ""].some((l) => /^(?:ich |wir |familie |paar |junge\p{L}* \p{L}+ )?(?:suchen?|gesucht)(?!\p{L})|(?:wohnung|zimmer)\s+gesucht|^gesuch(?!\p{L})/iu.test(l.trim()) && !notWanted.test(l));
  facts.room_only = has(title, /wg-zimmer|einzelzimmer|mitbewohner|^wg\s*[-:]|zimmer in (?:\p{L}+ )?(?:\d\p{L}* ?-?)?wg|privatzimmer|zimmer (?:frei|zu vermieten)|room in/iu) && !/\d\s*[- ]?zimmer[- ]?wohnung/i.test(title.replace(/mitbewohner.*/i, ""));
  const group = /senioren(?:wohnung|wohnanlage|residenz)|betreutes wohnen|ab 60 jahren?/i.test(text) ? "seniors" : /studentenwohnheim|studierendenwohnheim|nur (?:für |an )?(?:student|studierende)|students only/i.test(text) ? "students" : undefined;
  set("restricted", group);
  facts.features = features(text, facts.floor);

  const poster = body.match(/(?:^|\n)\s*([^\n]{2,80})\n\s*(Gewerblicher|Privater) Nutzer/);
  if (poster) {
    facts.contact_name = squash(poster[1]);
    facts.contact_kind = poster[2] === "Gewerblicher" ? "company" : "person";
  }
  const warnings = SCAMS.filter(([pattern]) => pattern.test(text)).map(([, why]) => why);
  if (warnings.length) facts.warnings = warnings;

  for (const key of ["swap", "temporary", "furnished", "wbs", "wanted", "room_only"] as const) if (!facts[key]) delete facts[key];
  return facts;
}

/** A later, fuller reading wins; what only the first one knew stays. */
export function mergeFacts(old: Facts, next: Facts): Facts {
  return { ...old, ...next, features: { ...old.features, ...next.features } };
}
