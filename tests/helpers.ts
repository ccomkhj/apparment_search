import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { PageText, Reader } from "../agent/lib/browser/reader";
import { change, writeSettings } from "../agent/lib/core/context";
import { initWorkspace } from "../agent/lib/core/init";
import type { SettingsName } from "../agent/lib/core/settings";
import { FsStorage } from "../agent/lib/core/storage";
import { assess, ingest, readAd, type Card } from "../agent/lib/listings";
import { siteFor } from "../agent/lib/sites/catalog";

process.env.APARTMENT_TODAY = "2026-12-20";

/** A workspace in a temporary folder, for a person who does not exist. */
export async function workspace(settings: Partial<Record<SettingsName, unknown>> = {}) {
  const storage = new FsStorage(mkdtempSync(path.join(tmpdir(), "apartment-")));
  await initWorkspace(storage);
  await writeSettings(storage, "renter", { name: "Robin Muster", email: "robin@example.org", phone: "0170 0000000", occupation: "Optikerin", move_in: "ab dem 1. März", net_household_income: 3900 });
  await writeSettings(storage, "filters", { cities: [{ name: "Hamburg" }], size_sqm: { min: 50 }, rooms: { min: 2 }, warm_rent: { max: 1300 } });
  await writeSettings(storage, "policy", { mode: "auto" });
  for (const [name, data] of Object.entries(settings)) await writeSettings(storage, name as SettingsName, data);
  return storage;
}

export const ad = (over: Partial<Record<"id" | "title" | "place" | "size" | "rooms" | "cold" | "warm" | "extra" | "poster", string>> = {}) => {
  const a = { id: "1000000001", title: "Helle Wohnung am Park", place: "Beispielweg 4,\n22765 Hamburg Ottensen", size: "62 m²", rooms: "2", cold: "900 €", warm: "1.100 €", extra: "Balkon\nEinbauküche", poster: "Kim Beispiel\nPrivater Nutzer", ...over };
  return {
    card: { url: `https://www.kleinanzeigen.de/s-anzeige/wohnung/${a.id}-203-9409`, title: a.title, text: `${a.place.split("\n").at(-1)}\n${a.title}\n\nSchöne Wohnung in ruhiger Lage...\n\n${a.size} · ${a.rooms} Zi.\n\n${a.cold}` } satisfies Card,
    page: `Kleinanzeigen Verschenken & Tauschen\n${a.title}\n${a.cold}\n${a.place}\n18.12.2026\nWohnfläche\n${a.size}\nZimmer\n${a.rooms}\n${a.warm ? `Warmmiete\n${a.warm}\n` : ""}${a.extra}\nBeschreibung\nSchöne Wohnung in ruhiger Lage mit viel Licht.\nNachricht schreiben\n${a.poster}\nAndere Anzeigen des Anbieters\nTAUSCHWOHNUNG 3 Zimmer\n`,
  };
};

const KA = siteFor("kleinanzeigen");

/** Bring one ad all the way to a decision. */
export const take = (storage: FsStorage, over: Parameters<typeof ad>[0] = {}, judgement: object = {}) =>
  change((ctx) => {
    const a = ad(over);
    ingest(ctx, KA, [a.card], "Hamburg");
    const l = ctx.store.all().find((x) => x.url === a.card.url)!;
    if (l.status === "shortlisted") readAd(ctx, l.id, KA, { text: a.page });
    if ((l.status as string) === "shortlisted") assess(ctx, l.id, { recommendation: "write", summary: "Quiet, bright, affordable.", ...judgement });
    return structuredClone(l);
  }, storage);

export function fakeReader(pages: Record<string, Partial<PageText> & { cards?: Card[] }>): Reader & { opened: string[] } {
  const opened: string[] = [];
  const get = (url: string) => {
    opened.push(url);
    const page = pages[url] ?? { status: 404, text: "Not found" };
    return { status: 200, url, title: "", text: "", cards: [], ...page };
  };
  return { opened, read: async (url) => get(url), cards: async (url) => get(url), close: async () => {} };
}
