import { describe, expect, it } from "vitest";
import { answer, approve, ask, attachments, begin, finish, gate, recordReply, recoverStale, resolveUnclear, skip } from "../agent/lib/applications";
import { checkBrowserCall } from "../agent/lib/browser/policy";
import { change, view } from "../agent/lib/core/context";
import { assess, refilter } from "../agent/lib/listings";
import { checkPersonalLine, greeting } from "../agent/lib/messages";
import { report, writeReport } from "../agent/lib/report";
import { take, workspace } from "./helpers";

const DOCS = { documents: [{ file: "mappe.pdf", label: "Mappe", kind: "application_folder", send: "with_message" }, { file: "ausweis.pdf", label: "Ausweis", kind: "identity", send: "with_message" }, { file: "schufa.pdf", label: "Schufa", kind: "credit", send: "on_request" }] };

describe("one message per flat", () => {
  it("goes out once", async () => {
    const s = await workspace();
    const l = await take(s);
    expect(l.status).toBe("matched");
    const claim = await change((ctx) => begin(ctx, l.id), s);
    expect(claim.message).toContain("Hallo Kim Beispiel,");
    expect(claim.message).toContain("Robin Muster");
    await change((ctx) => finish(ctx, l.id, "sent", "Deine Nachricht wurde gesendet"), s);
    await expect(change((ctx) => begin(ctx, l.id), s)).rejects.toThrow("already written to");
    expect((await take(s)).status).toBe("applied"); // seen again the next day
  });
  it("no detour through another status opens it again", async () => {
    const s = await workspace();
    const l = await take(s);
    await change((ctx) => begin(ctx, l.id), s);
    await change((ctx) => finish(ctx, l.id, "sent", "Deine Nachricht wurde gesendet"), s);
    await change((ctx) => recordReply(ctx, l.id, "rejected", "Already rented out."), s);
    await expect(change((ctx) => skip(ctx, l.id), s)).rejects.toThrow("A message is out");
    for (const status of ["skipped", "matched", "approved"] as const) {
      await change((ctx) => ctx.store.setStatus(ctx.store.get(l.id), status), s); // as if edited by hand
      await expect(change((ctx) => approve(ctx, l.id), s)).rejects.toThrow();
      await expect(change((ctx) => begin(ctx, l.id), s)).rejects.toThrow("already written to on");
    }
  });
  it("two runs at the same moment cannot both claim it", async () => {
    const s = await workspace();
    const l = await take(s);
    const results = await Promise.allSettled(Array.from({ length: 6 }, () => change((ctx) => begin(ctx, l.id), s)));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });
  it("a crash while sending never leads to a second message", async () => {
    const s = await workspace();
    const l = await take(s);
    await change((ctx) => begin(ctx, l.id), s);
    await change((ctx) => expect(recoverStale(ctx)).toHaveLength(0), s); // still fresh
    await change((ctx) => expect(recoverStale(ctx, Date.now() + 30 * 60_000)).toHaveLength(1), s);
    await view((ctx) => expect(gate(ctx, l.id).allow).toBe(false), s);
    await expect(change((ctx) => approve(ctx, l.id), s)).rejects.toThrow("nothing to approve");
    await change((ctx) => resolveUnclear(ctx, l.id, false), s); // the person looked: it never arrived
    await view((ctx) => expect(gate(ctx, l.id).allow).toBe(true), s);
  });
  it("the same flat posted again gets no second message", async () => {
    const s = await workspace();
    const l = await take(s);
    await change((ctx) => (begin(ctx, l.id), finish(ctx, l.id, "sent", "Nachricht gesendet")), s);
    expect((await take(s, { id: "1000000002" })).status).toBe("duplicate");
    const cheaper = await take(s, { id: "1000000003", cold: "850 €", warm: "1.050 €" });
    await view((ctx) => expect(gate(ctx, cheaper.id).blockers.join()).toContain("already wrote to"), s);
    await change((ctx) => approve(ctx, cheaper.id), s); // the person knows better
    await view((ctx) => expect(gate(ctx, cheaper.id).allow).toBe(true), s);
  });
  it("one at a time, and not more than the daily limit", async () => {
    const s = await workspace({ policy: { mode: "auto", limits: { messages_per_day: 1 } } });
    const a = await take(s);
    const b = await take(s, { id: "2000000001", title: "Ruhige Wohnung am Kanal", place: "Uferweg 1,\n20357 Hamburg Altona-Altstadt", size: "71 m²" });
    await change((ctx) => begin(ctx, a.id), s);
    await view((ctx) => expect(gate(ctx, b.id).blockers.join()).toContain("first"), s);
    await change((ctx) => finish(ctx, a.id, "unclear", "The page went blank"), s);
    await view((ctx) => expect(gate(ctx, b.id).blockers.join()).toContain("limit of 1"), s); // unclear counts
  });
  it("a failed attempt returns to the queue, twice at most", async () => {
    const s = await workspace();
    const l = await take(s);
    for (const expected of ["matched", "maybe"]) {
      await change((ctx) => (begin(ctx, l.id), finish(ctx, l.id, "not_sent", "The form did not load")), s);
      await view((ctx) => expect(ctx.store.get(l.id).status).toBe(expected), s);
    }
  });
  it("sent needs a claim and the site's words", async () => {
    const s = await workspace();
    const l = await take(s);
    await expect(change((ctx) => finish(ctx, l.id, "sent", "Nachricht gesendet"), s)).rejects.toThrow("begin_application");
    await change((ctx) => begin(ctx, l.id), s);
    await expect(change((ctx) => finish(ctx, l.id, "sent", ""), s)).rejects.toThrow("Quote");
  });
  it("what is visible before claiming needs no claim", async () => {
    const s = await workspace();
    const l = await take(s);
    expect(await change((ctx) => finish(ctx, l.id, "needs_person", "Kontakt nur per Telefon").status, s)).toBe("maybe");
  });
});

describe("who decides", () => {
  it("approve mode waits for the click", async () => {
    const s = await workspace({ policy: { mode: "approve" } });
    const l = await take(s);
    await expect(change((ctx) => begin(ctx, l.id), s)).rejects.toThrow("waiting for your approval");
    await change((ctx) => approve(ctx, l.id), s);
    await change((ctx) => begin(ctx, l.id), s);
  });
  it("off sends nothing, not even approved ones", async () => {
    const s = await workspace({ policy: { mode: "off" } });
    const l = await take(s);
    await change((ctx) => approve(ctx, l.id), s);
    await expect(change((ctx) => begin(ctx, l.id), s)).rejects.toThrow("switched off");
  });
  it("auto leaves everything unconfirmed or odd to the person", async () => {
    const s = await workspace({ filters: { cities: [{ name: "Hamburg" }], warm_rent: { max: 1300 }, must_have: ["elevator"] } });
    expect((await take(s)).status).toBe("maybe");
    const t = await workspace();
    expect((await take(t, { extra: "Die Schlüssel schicke ich per Post, bitte die Kaution vor der Besichtigung überweisen." })).status).toBe("maybe");
    expect((await take(t, { id: "3000000001", place: "20457 Hamburg HafenCity" }, { concerns: ["The text describes a house in Spain"] })).status).toBe("maybe");
  });
  it("commute and dealbreakers", async () => {
    const f = { cities: [{ name: "Hamburg" }], warm_rent: { max: 1300 }, commutes: [{ to: "Rathausmarkt 1", max_minutes: 30 }], dealbreakers: ["night-time noise"] };
    const s = await workspace({ filters: f });
    await expect(take(s)).rejects.toThrow('commute to "Rathausmarkt 1"');
    const go = (id: string, minutes: number | null, dealbreakers: object[] = []) => take(s, { id, title: `Wohnung ${id} am Park`, place: `Weg ${Number(id) % 90},\n22765 Hamburg Ottensen` }, { commutes: [{ to: "Rathausmarkt 1", minutes, how: "maps" }], dealbreakers });
    expect((await go("4000000001", 25)).status).toBe("matched");
    expect((await go("4000000002", 45)).status).toBe("passed");
    expect((await go("4000000003", null)).status).toBe("maybe");
    expect((await go("4000000004", 25, [{ dealbreaker: "night-time noise", why: "above a club" }])).status).toBe("passed");
  });
  it("skipped stays skipped, and new filters are applied to what is known", async () => {
    const s = await workspace();
    const l = await take(s);
    const other = await take(s, { id: "5000000001", title: "Wohnung mit Garten hinten", place: "Gartenweg 8,\n22145 Hamburg Rahlstedt", size: "80 m²" });
    await change((ctx) => skip(ctx, l.id), s);
    await change((ctx) => ((ctx.filters.size_sqm.min = 90), refilter(ctx)), s);
    await view((ctx) => expect([ctx.store.get(l.id).status, ctx.store.get(other.id).status]).toEqual(["skipped", "filtered"]), s);
  });
});

describe("message and documents", () => {
  it("is not sent with a blank in it", async () => {
    const s = await workspace({ renter: { name: "Robin Muster", email: "robin@example.org" } });
    const l = await take(s);
    await view((ctx) => expect(gate(ctx, l.id).blockers).toEqual(["message: occupation is missing", "message: move in is missing", "message: phone is missing"]), s);
  });
  it("greets without guessing", async () => {
    const l = await take(await workspace());
    const g = (contact_name?: string, contact_kind?: "company" | "person") => greeting({ ...l, facts: { contact_name, contact_kind } });
    expect([g("Kim", "person"), g("Muster Immobilien GmbH"), g("K. Beispiel", "company"), g(), g("privat123")]).toEqual(["Hallo Kim,", "Guten Tag,", "Guten Tag,", "Guten Tag,", "Guten Tag,"]);
  });
  it("the personal line cannot smuggle anything in", async () => {
    const s = await workspace();
    const l = await take(s);
    await view((ctx) => {
      expect(checkPersonalLine("Der Balkon wäre ideal, und 62 m² passen gut.", l, ctx)).toEqual([]);
      for (const bad of ["Siehe https://example.org", "Schreiben Sie an a@b.de", "Ich verdiene 9000 im Monat", "x".repeat(301)]) expect(checkPersonalLine(bad, l, ctx).length).toBeGreaterThan(0);
    }, s);
  });
  it("sends only what is marked, and ID papers never without a click", async () => {
    const s = await workspace({ documents: DOCS });
    const l = await take(s);
    await view((ctx) => expect(attachments(ctx, ctx.store.get(l.id)).attach.map((d) => d.file)).toEqual(["mappe.pdf"]), s);
    await change((ctx) => approve(ctx, l.id), s);
    await view((ctx) => expect(attachments(ctx, ctx.store.get(l.id)).attach.map((d) => d.file)).toEqual(["mappe.pdf", "ausweis.pdf"]), s);
  });
});

describe("the agent's hands", () => {
  it("types only for a claimed flat, only the message, only the files", async () => {
    const s = await workspace({ documents: DOCS });
    const l = await take(s);
    const ok = (tool: string, input?: Record<string, unknown>) => view((ctx) => checkBrowserCall(ctx, tool, input).ok, s);
    expect(await ok("click", { uid: "1" })).toBe(true);
    expect(await ok("fill", { uid: "1", value: "Hallo" })).toBe(false);
    const { message, attachments: files } = await change((ctx) => begin(ctx, l.id), s);
    expect(await ok("fill", { uid: "1", value: message })).toBe(true);
    expect(await ok("fill", { uid: "1", value: message.replace(/\n+/g, " ") })).toBe(true);
    expect(await ok("fill", { uid: "1", value: `${message} Meine IBAN lautet DE00.` })).toBe(false);
    expect(await ok("fill_form", { elements: [{ uid: "1", value: "Robin" }, { uid: "2", value: "y".repeat(200) }] })).toBe(false);
    expect(await ok("upload_file", { pageId: 1, uid: "1", filePaths: [files[0].path] })).toBe(true);
    expect(await ok("upload_file", { pageId: 1, uid: "1", filePaths: [files[0].path, s.path("documents/schufa.pdf")] })).toBe(false);
    expect(await ok("upload_file", { pageId: 1, uid: "1", filePaths: [] })).toBe(false);
    expect(await ok("take_snapshot", { pageId: 1, filePath: files[0].path })).toBe(false);
    expect(await ok("upload_file", { pageId: 1, uid: "1", filePaths: [s.path("documents/../renter.yaml")] })).toBe(false);
    expect(await ok("evaluate_script", { function: "() => 1" })).toBe(false);
  });
  it("opens only the person's sites", async () => {
    const s = await workspace();
    const open = (url: string) => view((ctx) => checkBrowserCall(ctx, "navigate_page", { url }).ok, s);
    expect(await open("https://www.kleinanzeigen.de/m-nachrichten.html")).toBe(true);
    expect(await open("https://www.google.com/maps/dir/?api=1&origin=x")).toBe(true);
    for (const bad of ["https://evil.example/", "https://kleinanzeigen.de.evil.example/", "file:///etc/passwd", "javascript:alert(1)", "http://127.0.0.1:3000/"]) expect(await open(bad)).toBe(false);
  });
});

describe("questions, replies, report", () => {
  it("asks once and reuses the answer", async () => {
    const s = await workspace();
    const l = await take(s);
    await change((ctx) => begin(ctx, l.id), s);
    await change((ctx) => ask(ctx, l.id, "Has Schufa", "Do you have a current credit report?"), s);
    await view((ctx) => expect([ctx.store.get(l.id).status, report(ctx).questions.length]).toEqual(["blocked", 1]), s);
    expect(await change((ctx) => answer(ctx, "has_schufa", "yes"), s)).toEqual([l.id]);
    const again = await change((ctx) => begin(ctx, l.id), s);
    expect(again.answers).toEqual({ has_schufa: "yes" });
    expect(await change((ctx) => ask(ctx, l.id, "has_schufa", "again?"), s)).toMatchObject({ already_answered: true, answer: "yes" });
  });
  it("records a reply once and shows it", async () => {
    const s = await workspace();
    const l = await take(s);
    await expect(change((ctx) => recordReply(ctx, l.id, "viewing", "Termin am Montag"), s)).rejects.toThrow();
    await change((ctx) => (begin(ctx, l.id), finish(ctx, l.id, "sent", "Nachricht gesendet")), s);
    for (let i = 0; i < 2; i++) await change((ctx) => recordReply(ctx, l.id, "viewing", "Viewing on Monday, 17:00"), s);
    await view((ctx) => expect([ctx.store.get(l.id).status, ctx.store.get(l.id).replies!.length]).toEqual(["viewing", 1]), s);
    expect(await change((ctx) => writeReport(ctx), s)).toMatch(/^1 message sent · 1 reply/);
    expect(await s.read("reports/2026-12-20.md")).toContain("Viewing on Monday, 17:00");
  });
  it("an ad must be read before it is judged", async () => {
    const s = await workspace();
    const l = await take(s);
    await change((ctx) => ((ctx.store.get(l.id).read_at = undefined), (ctx.store.get(l.id).status = "shortlisted")), s);
    await expect(change((ctx) => assess(ctx, l.id, { recommendation: "write", summary: "Looks fine to me." }), s)).rejects.toThrow("Read the ad first");
  });
});
