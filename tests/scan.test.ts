import { expect, it } from "vitest";
import { addByUrl, readListings, scanSite } from "../agent/lib/browser/scan";
import { view } from "../agent/lib/core/context";
import { ad, fakeReader, workspace } from "./helpers";

const wait = async () => {};
const SEARCH = "https://www.kleinanzeigen.de/s-wohnung-mieten/hamburg/sortierung:neuste/anzeige:angebote/preis::1300/c203l9409+wohnung_mieten.qm_d:50%2C+wohnung_mieten.zimmer_d:2%2C";
const PAGE2 = SEARCH.replace("/c203", "/seite:2/c203");
const good = ad();
const swap = ad({ id: "1000000002", title: "TAUSCHWOHNUNG 2 Zimmer", place: "22301 Hamburg Winterhude" });
const dear = ad({ id: "1000000003", title: "Wohnung mit Alsterblick oben", place: "Seeweg 2,\n22087 Hamburg Hohenfelde", cold: "1.250 €", warm: "1.610 €" });
const gone = ad({ id: "1000000004", title: "Kleine Wohnung mit Hof", place: "20535 Hamburg Hamm", size: "55 m²" });

it("searches, reads and filters", async () => {
  const storage = await workspace();
  const reader = fakeReader({
    [SEARCH]: { cards: [good.card, good.card, swap.card] },
    [PAGE2]: { cards: [good.card, dear.card, gone.card] },
    [good.card.url]: { text: good.page.padEnd(3100) },
    [dear.card.url]: { text: dear.page.padEnd(3100) },
    [gone.card.url]: { url: "https://www.kleinanzeigen.de/s-wohnung-mieten/hamburg/c203l9409", text: "270 Mietwohnungen".padEnd(3100) },
  });
  expect(await scanSite("kleinanzeigen", { storage, reader, wait })).toEqual({ site: "kleinanzeigen", seen: 5, new: 4, shortlisted: 3 });
  expect(await readListings(10, { storage, reader, wait })).toMatchObject({ read: 3, still_shortlisted: 1, filtered: 1, closed: 1, left: 0 });
  await view((ctx) => expect(Object.fromEntries(ctx.store.all().map((l) => [l.title, l.status]))).toEqual({ [good.card.title]: "shortlisted", [swap.card.title]: "filtered", [dear.card.title]: "filtered", [gone.card.title]: "closed" }), storage);

  // The next day: nothing new, so one page is enough.
  const again = fakeReader({ [SEARCH]: { cards: [good.card, swap.card] } });
  expect(await scanSite("kleinanzeigen", { storage, reader: again, wait })).toMatchObject({ seen: 2, new: 0 });
  expect(again.opened).toEqual([SEARCH]);
});

it("stops at a bot check and says so", async () => {
  const storage = await workspace();
  for (const page of [{ status: 401 }, { status: 200, text: "Ich bin kein Roboter" }]) {
    const reader = fakeReader({ [SEARCH]: page });
    expect((await scanSite("kleinanzeigen", { storage, reader, wait })).problem).toMatch(/bot check/);
    expect(reader.opened).toHaveLength(1);
  }
});

it("takes in a link from the person", async () => {
  const storage = await workspace();
  const reader = fakeReader({ [good.card.url]: { title: "Helle Wohnung am Park | Mietwohnung | kleinanzeigen.de", text: good.page.padEnd(3100) } });
  expect(await addByUrl(good.card.url, { storage, reader })).toMatchObject({ status: "shortlisted", facts: { warm_rent: 1100 } });
  await expect(addByUrl("https://unknown.example/1234567", { storage, reader })).rejects.toThrow("do not know this site");
});
