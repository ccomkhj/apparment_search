import { describe, expect, it } from "vitest";
import { adText } from "../agent/lib/listings";
import { germanNumber, parse } from "../agent/lib/listings/parse";
import { siteFor } from "../agent/lib/sites/catalog";
import { ad } from "./helpers";

describe("numbers", () => {
  it.each([["1.250", 1250], ["1.250,50", 1250.5], ["73,34", 73.34], ["1,250", 1250], ["960", 960], ["12.500,00", 12500]])("reads %s", (raw, n) => expect(germanNumber(raw)).toBe(n));
});

describe("rent", () => {
  const rent = (body: string, price?: "cold" | "warm") => {
    const f = parse("Wohnung", body, { price });
    return [f.cold_rent, f.warm_rent];
  };
  it("tells cold from warm on a page with labels", () => expect(rent("1.250 €\nNebenkosten\n210 €\nHeizkosten\n150 €\nWarmmiete\n1.610 €", "cold")).toEqual([1250, 1610]));
  it("tells them apart in one line", () => {
    expect(rent("Miete: 808 € kalt / 1.040 € warm")).toEqual([808, 1040]);
    expect(rent("Kaltmiete: 808 €, Warmmiete: 1.040 €")).toEqual([808, 1040]);
    expect(rent("1.040 € Warmmiete")).toEqual([undefined, 1040]);
  });
  it("reads a cost table with a plain 'Miete'", () => expect(rent("Gesamtmiete : 1040€\nMiete:\n808€\nNebenkosten: \n232€", "warm")).toEqual([808, 1040]));
  it("adds up what is stated", () => {
    expect(rent("900 €\nNebenkosten 150 €\nHeizkosten 80 €", "cold")).toEqual([900, 1130]);
    expect(rent("900 €\nNebenkosten 150 €\nHeizkosten in Nebenkosten enthalten", "cold")).toEqual([900, 1050]);
  });
  it("does not pretend to know the warm rent when heating is missing", () => expect(rent("900 €\nNebenkosten 150 €", "cold")).toEqual([900, undefined]));
  it("does not take the deposit for the rent", () => {
    const f = parse("Wohnung", "900 €\nKaution\n2.700 €", { price: "cold" });
    expect([f.cold_rent, f.deposit]).toEqual([900, 2700]);
    expect(parse("Wohnung", "900 €\nKaution: 3 Kaltmieten", { price: "cold" }).deposit).toBe(2700);
  });
});

describe("kind of offer", () => {
  const f = (title: string, body = "60 m² · 2 Zi.\n900 €") => parse(title, body);
  it.each(["TAUSCHWOHNUNG 2 Zimmer", "Wohnungsswap - 3 Zimmer, 68 m²", "SAGA-Wohnungstausch 2 gegen 3"])("swap: %s", (t) => expect(f(t).swap).toBe(true));
  it("knows 'kein Tausch'", () => expect(f("Schöne Wohnung", "Kein Tausch bitte\n60 m²").swap).toBeUndefined());
  it.each(["Zwischenmiete Januar", "Möbliert, Januar - April 2027", "Untermiete 3 Zimmer", "Wohnung 29.12.2026 - 03.01.2027"])("temporary: %s", (t) => expect(f(t).temporary).toBe(true));
  it("knows 'unbefristet'", () => expect(f("Unbefristeter Mietvertrag").temporary).toBeUndefined());
  it("furnished or not", () => expect([f("Möblierte Wohnung").furnished, f("Unmöblierte Wohnung").furnished]).toEqual([true, undefined]));
  it("housing permit", () => expect([f("Geförderte 2-Zimmer-Wohnung").wbs, f("2 Zimmer mit WBS").wbs, f("2 Zimmer, kein WBS nötig").wbs]).toEqual([true, true, undefined]));
  it("someone looking for a flat", () => {
    expect(f("Suche 2-Zimmer-Wohnung").wanted).toBe(true);
    expect(f("Mietwohnung", "22761 Hamburg\nMietwohnung\nsuche schnellstmöglich bitte\n59 m²").wanted).toBe(true);
    expect(f("Nachmieter gesucht für 2 Zimmer").wanted).toBeUndefined();
    expect(f("Wir suchen neue Mieter").wanted).toBeUndefined();
  });
  it("a room in a shared flat", () => expect([f("WG - Einzelzimmer ab sofort").room_only, f("WG-Zimmer in Altona").room_only, f("2-Zimmer-Wohnung, WG-geeignet").room_only]).toEqual([true, true, undefined]));
});

describe("features and fraud", () => {
  it("separates yes, no and silence", () => {
    const { features } = parse("Wohnung", "Balkon, Einbauküche\nkein Aufzug\nKeine Haustiere\n3. OG");
    expect(features).toMatchObject({ balcony: true, kitchen: true, elevator: false, pets: false, not_ground_floor: true });
    expect(features?.garden).toBeUndefined();
  });
  it.each(["Ich bin derzeit in London und kann die Wohnung nicht zeigen, die Schlüssel schicke ich", "Die Schlüssel werden Ihnen per Post zugeschickt", "Bitte die Kaution vor der Besichtigung überweisen", "The payment is handled through Airbnb", "Bitte zuerst eine Kopie vom Personalausweis senden, bevor wir einen Termin machen"])("warns: %s", (t) => expect(parse("Wohnung", t).warnings?.length).toBeGreaterThan(0));
  it("does not warn about ordinary ads", () => expect(parse("Wohnung", "Kaution 2.700 €. Besichtigung nach Absprache. Bitte zum Termin SCHUFA und Ausweis mitbringen. Die Schlüsselübergabe ist am 1.3.").warnings).toBeUndefined());
});

it("reads only the ad itself, not the menu or other people's ads", () => {
  const a = ad();
  const text = adText(siteFor("kleinanzeigen"), a.card.title, a.page);
  expect(text).not.toMatch(/Tausch/i);
  expect(parse(a.card.title, text, { price: "cold" })).toMatchObject({ size_sqm: 62, rooms: 2, cold_rent: 900, warm_rent: 1100, postal_code: "22765", place: "Hamburg Ottensen", street: "Beispielweg 4", posted_at: "2026-12-18", contact_name: "Kim Beispiel", contact_kind: "person" });
});
