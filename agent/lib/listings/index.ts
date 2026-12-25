// From an ad on a page to a record in the history: ingest, read, judge.
import { RuleError, type Context } from "../core/context";
import type { Listing } from "../core/store";
import { canonicalUrl, nowIso, shortHash, squash } from "../core/text";
import { adKey, type Site } from "../sites/catalog";
import { sameFlat } from "./dedupe";
import { match, usualRentPerSqm } from "./match";
import { mergeFacts, parse } from "./parse";

export interface Card {
  url: string;
  title: string;
  text: string;
}

/** The ad's own words from a whole page: from its title on, without menus and other people's ads. */
export function adText(site: Site, title: string, page: string): string {
  let text = page;
  const start = title ? text.indexOf(title) : -1;
  if (start >= 0) text = text.slice(start);
  const end = site.end?.exec(text);
  if (end) text = text.slice(0, end.index);
  if (site.cut) {
    const from = site.cut[0].exec(text);
    const to = site.cut[1].exec(text);
    if (from && to && to.index > from.index) text = text.slice(0, from.index) + text.slice(to.index);
  }
  return text.replace(/\n\s*\n+/g, "\n").trim().slice(0, 12000);
}

export const rematch = (ctx: Context, l: Listing) => (l.match = match(l, ctx.filters, ctx.policy, usualRentPerSqm(ctx.store.all())));

function applyFilters(ctx: Context, l: Listing) {
  rematch(ctx, l);
  if (l.match!.rejects.length) {
    if (l.status !== "filtered") ctx.store.setStatus(l, "filtered", { reasons: l.match!.rejects });
  } else if (l.status === "filtered") ctx.store.setStatus(l, "shortlisted");
}

/** Fold a record into the one that was there first. A contacted record always stays the main one. */
function foldInto(ctx: Context, extra: Listing, main: Listing) {
  main.urls = [...new Set([...main.urls, ...extra.urls])];
  main.seen_at = nowIso();
  extra.duplicate_of = main.id;
  ctx.store.setStatus(extra, "duplicate", { of: main.id });
}

const OPEN = ["shortlisted", "filtered"];
const findTwin = (ctx: Context, l: Listing) => ctx.store.all().find((o) => o.id !== l.id && o.status !== "duplicate" && o.status !== "closed" && sameFlat(o, l));

/** Take in the cards of a result page. */
export function ingest(ctx: Context, site: Site, cards: Card[], city?: string) {
  const result = { seen: 0, new: 0, shortlisted: 0, known: 0 };
  const handled = new Set<string>();
  for (const card of cards) {
    const url = canonicalUrl(card.url);
    const key = adKey(site, url);
    if (!url || !key || handled.has(key)) continue; // "Top" ads appear twice on one page
    handled.add(key);
    result.seen++;
    const id = shortHash(key);
    const known = ctx.store.listings.get(id);
    if (known) {
      known.seen_at = nowIso();
      result.known++;
      continue;
    }
    const title = squash(card.title);
    const at = nowIso();
    const listing: Listing = { id, site: site.key, url, urls: [url], title, status: "shortlisted", status_at: at, found_at: at, seen_at: at, ...(city ? { search_city: city } : {}), card: card.text.slice(0, 1500), facts: parse(title, card.text, { price: site.price }) };
    ctx.store.listings.set(id, listing);
    ctx.store.log("found", id, { site: site.key });
    result.new++;
    const twin = findTwin(ctx, listing);
    if (twin) {
      foldInto(ctx, listing, twin);
      continue;
    }
    applyFilters(ctx, listing);
    if ((listing.status as string) === "shortlisted") result.shortlisted++;
  }
  return result;
}

/** Take in the ad's own page. */
export function readAd(ctx: Context, id: string, site: Site, page: { title?: string; text: string }): Listing {
  const l = ctx.store.get(id);
  if (page.title && !l.title) l.title = squash(page.title);
  l.text = adText(site, l.title, page.text);
  l.facts = mergeFacts(l.facts, parse(l.title, l.text, { price: site.price }));
  l.read_at = nowIso();
  if (!OPEN.includes(l.status)) {
    rematch(ctx, l);
    return l;
  }
  const twin = findTwin(ctx, l);
  if (twin) foldInto(ctx, l, twin);
  else applyFilters(ctx, l);
  return l;
}

/** After the filters changed: look again at everything nobody has decided on yet. */
export function refilter(ctx: Context): number {
  let changed = 0;
  for (const l of ctx.store.all()) {
    if (!["shortlisted", "filtered", "matched", "maybe"].includes(l.status)) continue;
    const before = l.status;
    rematch(ctx, l);
    if (l.match!.rejects.length) applyFilters(ctx, l);
    else if (l.status === "filtered") ctx.store.setStatus(l, "shortlisted", { refiltered: true });
    if (l.status !== before) changed++;
  }
  return changed;
}

export interface Assessment {
  commutes?: { to: string; minutes: number | null; how: string }[];
  wishes?: { wish: string; met: "yes" | "no" | "unknown"; why: string }[];
  dealbreakers?: { dealbreaker: string; why: string }[];
  concerns?: string[];
  recommendation: "write" | "ask" | "skip";
  summary: string;
  contact_name?: string;
  contact_kind?: "company" | "person";
  personal_line?: string;
  template?: string;
}

/** The agent's judgement of an ad it has read, turned into a decision by fixed rules. */
export function assess(ctx: Context, id: string, a: Assessment): Listing {
  const l = ctx.store.get(id);
  if (!["shortlisted", "matched", "maybe"].includes(l.status)) throw new RuleError(`This listing is '${l.status}'; only shortlisted ones are judged.`);
  if (!l.read_at) throw new RuleError("Read the ad first (read_listings): a result card is not enough to judge it.");
  const missing = [
    ...ctx.filters.commutes.filter((c) => !a.commutes?.some((x) => x.to === c.to)).map((c) => `commute to "${c.to}"`),
    ...ctx.filters.wishes.filter((w) => !a.wishes?.some((x) => x.wish === w)).map((w) => `wish "${w}"`),
  ];
  if (missing.length) throw new RuleError(`Give an answer for each of these (null or "unknown" is an answer): ${missing.join(", ")}`);
  const strange = (a.dealbreakers ?? []).filter((d) => !ctx.filters.dealbreakers.includes(d.dealbreaker));
  if (strange.length) throw new RuleError(`Not one of the person's dealbreakers: ${strange.map((d) => d.dealbreaker).join(", ")}. Put it under concerns.`);

  if (a.contact_name) l.facts.contact_name = squash(a.contact_name).slice(0, 80);
  if (a.contact_kind) l.facts.contact_kind = a.contact_kind;
  const m = rematch(ctx, l);
  const no: string[] = [...m.rejects, ...(a.dealbreakers ?? []).map((d) => `${d.dealbreaker}: ${d.why}`)];
  const open: string[] = [...m.unknown.map((u) => `not confirmed: ${u}`), ...m.flags, ...(a.concerns ?? [])];
  for (const c of ctx.filters.commutes) {
    const found = a.commutes!.find((x) => x.to === c.to)!;
    if (found.minutes == null) open.push(`commute to ${c.to} not known`);
    else if (found.minutes > c.max_minutes) no.push(`${found.minutes} min to ${c.to}, your limit is ${c.max_minutes}`);
  }
  if (a.recommendation === "ask" && !open.length) open.push(a.summary);
  if (a.recommendation === "skip" && !no.length) no.push(a.summary);

  const wishes = a.wishes ?? [];
  const met = wishes.filter((w) => w.met === "yes").length;
  const score = wishes.length ? Math.round(m.score * 0.6 + (met / wishes.length) * 40) : m.score;
  l.assessment = { ...a, score, no, open, at: nowIso() };
  ctx.store.setStatus(l, no.length ? "passed" : open.length ? "maybe" : "matched", { score });
  return l;
}

export const scoreOf = (l: Listing): number => l.assessment?.score ?? l.match?.score ?? 0;
