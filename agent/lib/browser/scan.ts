// The daily look around: result pages of every site, then the ads worth opening. No model involved.
import { change, view, type Context } from "../core/context";
import type { Policy } from "../core/settings";
import { getStorage, type Storage } from "../core/storage";
import type { Listing } from "../core/store";
import { ingest, readAd, scoreOf } from "../listings";
import { adKey, searchesFor, siteFor, siteOfUrl } from "../sites/catalog";
import { canonicalUrl, shortHash } from "../core/text";
import { RuleError } from "../core/context";
import { connectReader, wall, type Reader } from "./reader";

export interface ScanResult {
  site: string;
  seen: number;
  new: number;
  shortlisted: number;
  problem?: string;
}
interface Options {
  storage?: Storage;
  reader?: Reader;
  /** Tests run without waiting. */
  wait?: (seconds: number) => Promise<void>;
}

const pause = (seconds: number) => new Promise<void>((r) => setTimeout(r, seconds * 1000 * (0.7 + Math.random() * 0.9)));
const short = (error: unknown) => (error instanceof Error ? error.message : String(error)).split("\n")[0].slice(0, 200);

async function withReader<T>(given: Reader | undefined, fn: (reader: Reader) => Promise<T>): Promise<T> {
  const reader = given ?? (await connectReader());
  try {
    return await fn(reader);
  } finally {
    if (!given) await reader.close();
  }
}

/** Search one site. Stops at the first wall; a problem is reported, not thrown. */
export async function scanSite(key: string, { storage = getStorage(), reader: given, wait = pause }: Options = {}): Promise<ScanResult> {
  const total: ScanResult = { site: key, seen: 0, new: 0, shortlisted: 0 };
  const { settings, filters, policy } = await view((ctx) => ({ settings: ctx.sites[key], filters: ctx.filters, policy: ctx.policy }), storage);
  const site = siteFor(key, settings);
  if (!settings?.search) throw new RuleError(`${site.name} is not switched on for searching.`);
  const { searches, problem } = searchesFor(site, settings, filters);
  if (problem) total.problem = problem;
  try {
    if (searches.length) await withReader(given, async (reader) => {
      for (const search of searches) {
        for (let n = 1; n <= (site.page ? policy.limits.result_pages : 1); n++) {
          const page = await reader.cards(n === 1 ? search.url : site.page!(search.url, n), site.ad);
          const blocked = wall(page, page.cards.length > 0);
          if (blocked) {
            total.problem = blocked;
            return;
          }
          const r = await change((ctx) => ingest(ctx, site, page.cards, search.city), storage);
          total.seen += r.seen;
          total.new += r.new;
          total.shortlisted += r.shortlisted;
          await wait(policy.limits.seconds_between_pages);
          // Newest first: a page with nothing new means the rest is known too.
          if (!r.new) break;
        }
      }
      if (!total.seen) total.problem ??= "no ads found on the result page: check the search address";
    });
  } catch (error) {
    total.problem = short(error);
  }
  await change((ctx) => ctx.store.log("scan", undefined, { ...total }), storage);
  return total;
}

const gone = (l: Listing, page: { status: number; url: string; text: string }, ctx: Context) => {
  const site = siteFor(l.site, ctx.sites[l.site]);
  // Kleinanzeigen sends a deleted ad's address to a result page.
  return page.status === 404 || page.status === 410 || adKey(site, page.url) !== adKey(site, l.url) || /(?:anzeige|angebot|inserat|objekt)[^.\n]{0,40}(?:nicht mehr verfügbar|gelöscht|deaktiviert|nicht mehr aktiv)|bereits vermietet/i.test(page.text.slice(0, 6000));
};

export const unread = (ctx: Context) =>
  [...ctx.store.byStatus("approved"), ...ctx.store.byStatus("shortlisted").sort((a, b) => scoreOf(b) - scoreOf(a))].filter((l) => !l.read_at);

/** Open the shortlisted ads nobody has read yet, best first. Sites take turns; a wall ends one site only. */
export async function readListings(limit: number, { storage = getStorage(), reader: given, wait = pause }: Options = {}) {
  const { queue, policy } = await view((ctx) => ({ queue: unread(ctx), policy: ctx.policy as Policy }), storage);
  const out = { read: 0, still_shortlisted: 0, filtered: 0, duplicates: 0, closed: 0, left: 0, problems: {} as Record<string, string> };
  const todo = queue.slice(0, Math.min(limit, policy.limits.ads_read_per_run));
  if (!todo.length) return out;
  await withReader(given, async (reader) => {
    for (const { id, site: key, url } of todo) {
      if (out.problems[key]) continue;
      try {
        const page = await reader.read(url);
        const blocked = wall(page, page.text.length > 3000);
        if (blocked) {
          out.problems[key] = blocked;
          continue;
        }
        const status = await change((ctx) => {
          const l = ctx.store.get(id);
          if (gone(l, page, ctx)) ctx.store.setStatus(l, "closed");
          else readAd(ctx, id, siteFor(key, ctx.sites[key]), { text: page.text });
          return l.status;
        }, storage);
        out.read++;
        if (status === "closed") out.closed++;
        else if (status === "duplicate") out.duplicates++;
        else if (status === "filtered") out.filtered++;
        else out.still_shortlisted++;
      } catch (error) {
        out.problems[key] = short(error);
      }
      await wait(policy.limits.seconds_between_pages);
    }
  });
  out.left = await view((ctx) => unread(ctx).length, storage);
  const problems = Object.entries(out.problems);
  if (problems.length) await change((ctx) => problems.forEach(([site, problem]) => ctx.store.log("scan", undefined, { site, seen: 0, new: 0, shortlisted: 0, problem })), storage);
  return out;
}

/** One ad the person found themselves. */
export async function addByUrl(raw: string, { storage = getStorage(), reader: given }: Options = {}): Promise<Listing> {
  const url = canonicalUrl(raw);
  const site = await view((ctx) => siteOfUrl(url, ctx.sites), storage);
  if (!site) throw new RuleError("I do not know this site yet. Add it on the Search page first.");
  const key = adKey(site, url);
  if (!key) throw new RuleError("That is not the address of a single ad.");
  const id = shortHash(key);
  return withReader(given, async (reader) => {
    const page = await reader.read(url);
    const blocked = wall(page, page.text.length > 3000);
    if (blocked) throw new RuleError(`Could not read it: ${blocked}.`);
    return change((ctx) => {
      if (!ctx.store.listings.has(id)) ingest(ctx, site, [{ url, title: page.title.replace(/\s*[|–-]\s*[^|–-]*(?:kleinanzeigen|gesucht|scout|immowelt)[^|]*$/i, ""), text: "" }]);
      const l = ctx.store.get(id);
      return l.status === "duplicate" ? ctx.store.get(l.duplicate_of!) : readAd(ctx, id, site, { text: page.text });
    }, storage);
  });
}
