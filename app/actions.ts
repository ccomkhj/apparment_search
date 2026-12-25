"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { answer, approve, markContactedByHand, PERSON_STATUSES, resolveUnclear, skip } from "../agent/lib/applications";
import { decide as decidePending, newChat, say, startUnattended, stop } from "../agent/lib/claude/runs";
import { readListings, scanSite, addByUrl } from "../agent/lib/browser/scan";
import { change, view, writeSettings, type Context } from "../agent/lib/core/context";
import { initWorkspace } from "../agent/lib/core/init";
import { DOCUMENT_KINDS, FEATURES } from "../agent/lib/core/settings";
import { refilter } from "../agent/lib/listings";
import { messageFile } from "../agent/lib/messages";
import { writeReport } from "../agent/lib/report";

// The person's own decisions and settings. Same functions and same checks as the agent's tools.
const text = (f: FormData, key: string) => String(f.get(key) ?? "").trim();
const num = (f: FormData, key: string) => (text(f, key) === "" ? null : Number(text(f, key).replace(",", ".")));
const list = (f: FormData, key: string) => text(f, key).split(/[\n,]/).map((s) => s.trim()).filter(Boolean);
const rows = (f: FormData, key: string) => text(f, key).split("\n").map((s) => s.trim()).filter(Boolean);

/** Run it, then show the page again with what happened. */
async function run(back: string, fn: () => Promise<string | void>) {
  let query: string;
  try {
    query = `?ok=${encodeURIComponent((await fn()) || "Saved.")}`;
  } catch (error) {
    query = `?error=${encodeURIComponent(error instanceof Error ? error.message : String(error))}`;
  }
  revalidatePath("/", "layout");
  redirect(back + query);
}
const decide = (f: FormData, fn: (ctx: Context, id: string) => unknown, done: string) => run(text(f, "back") || "/", async () => (await change((ctx) => void fn(ctx, text(f, "id"))), done));

export const start = async () => run("/", async () => (await initWorkspace(), "Your private workspace is ready."));
export const approveFlat = async (f: FormData) => decide(f, approve, "The agent will write to them on its next run.");
export const skipFlat = async (f: FormData) => decide(f, skip, "Skipped.");
export const wroteMyself = async (f: FormData) => decide(f, markContactedByHand, "Noted. The agent will not write to them.");
export const wasSent = async (f: FormData) => decide(f, (ctx, id) => resolveUnclear(ctx, id, true), "Noted as sent.");
export const wasNotSent = async (f: FormData) => decide(f, (ctx, id) => resolveUnclear(ctx, id, false), "The agent will try once more.");
export const setStatus = async (f: FormData) =>
  decide(f, (ctx, id) => {
    const status = PERSON_STATUSES.find((s) => s === text(f, "status"));
    const l = ctx.store.get(id);
    if (!status || !["applied", ...PERSON_STATUSES].includes(l.status)) throw new Error("That status does not fit.");
    ctx.store.setStatus(l, status, { by: "person" });
  }, "Saved.");
export const answerQuestion = async (f: FormData) => run("/", async () => void (await change((ctx) => answer(ctx, text(f, "key"), text(f, "value")))));

export const runDaily = async () => run("/chat", async () => (await startUnattended("daily"), "The daily run has started."));
export const sendNow = async () => run("/chat", async () => (await startUnattended("send"), "The agent is writing to the flats you approved."));

/** For the Agent page, which stays where it is: returns what went wrong, if anything. */
const quietly = async (fn: () => unknown) => {
  try {
    await fn();
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
};
export const sayToAgent = async (message: string) => quietly(() => (typeof message === "string" && message.trim() ? say(message.trim().slice(0, 8000)) : undefined));
export const answerPending = async (id: string, yes: boolean) => quietly(() => decidePending(id, yes === true));
export const stopAgent = async () => quietly(stop);
export const startNewChat = async () => quietly(newChat);

export const searchNow = async () =>
  run("/", async () => {
    const sites = await view((ctx) => Object.entries(ctx.sites).filter(([, s]) => s.search).map(([k]) => k));
    let found = 0;
    for (const site of sites) found += (await scanSite(site)).new;
    const read = await readListings(15);
    await change((ctx) => writeReport(ctx));
    return `${found} new ads, ${read.read} read, ${read.still_shortlisted} still good${read.left ? `, ${read.left} left to read` : ""}.`;
  });
export const addFlat = async (f: FormData) => run("/flats", async () => `Added: ${(await addByUrl(text(f, "url"))).title}`);

export const saveFilters = async (f: FormData) =>
  run("/search", async () => {
    const data = {
      kinds: f.getAll("kinds"),
      cities: [0, 1, 2].map((i) => ({ name: text(f, `city${i}`), radius_km: num(f, `radius${i}`) ?? 0 })).filter((c) => c.name),
      districts: { include: list(f, "include"), prefer: list(f, "prefer"), exclude: list(f, "exclude") },
      postal_codes: { include: list(f, "plz_include"), exclude: list(f, "plz_exclude") },
      size_sqm: { min: num(f, "size_min"), max: num(f, "size_max") },
      rooms: { min: num(f, "rooms_min"), max: num(f, "rooms_max") },
      cold_rent: { max: num(f, "cold_max") },
      warm_rent: { max: num(f, "warm_max") },
      deposit: { max: num(f, "deposit_max") },
      needed_by: text(f, "needed_by") || null,
      commutes: [0, 1, 2].map((i) => ({ to: text(f, `to${i}`), max_minutes: num(f, `minutes${i}`) ?? 45, by: text(f, `by${i}`) || "transit" })).filter((c) => c.to),
      furnished: text(f, "furnished"),
      allow: { swap: f.has("allow_swap"), temporary: f.has("allow_temporary"), wbs: f.has("allow_wbs") },
      must_have: Object.keys(FEATURES).filter((k) => f.getAll("must_have").includes(k)),
      wishes: rows(f, "wishes"),
      dealbreakers: rows(f, "dealbreakers"),
    };
    await change((ctx) => writeSettings(ctx.storage, "filters", data));
    const changed = await change((ctx) => refilter(ctx));
    return `Filters saved.${changed ? ` ${changed} known flats changed sides.` : ""}`;
  });

export const saveSites = async (f: FormData) =>
  run("/search", async () => {
    await change(async (ctx) => {
      const sites = Object.fromEntries(Object.keys(ctx.sites).filter((k) => !f.has(`${k}:remove`)).map((k) => [k, { search: f.has(`${k}:search`), apply: f.has(`${k}:apply`), urls: rows(f, `${k}:urls`) }]));
      const name = text(f, "new_name").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      const url = text(f, "new_url");
      if (name || url) {
        if (!name || !url) throw new Error("A new site needs a name and the address of a result page.");
        if (sites[name]) throw new Error(`${name} is on the list already.`);
        sites[name] = { search: true, apply: true, urls: [url] };
      }
      await writeSettings(ctx.storage, "sites", { sites });
    });
    return "Sites saved.";
  });

export const savePolicy = async (f: FormData) =>
  run("/search", async () => {
    await change((ctx) => writeSettings(ctx.storage, "policy", { ...ctx.policy, mode: text(f, "mode"), limits: { ...ctx.policy.limits, messages_per_day: num(f, "messages_per_day") ?? 0 } }));
    return "Saved.";
  });

export const saveRenter = async (f: FormData) =>
  run("/message", async () => {
    const yes = text(f, "smoker");
    await change((ctx) => writeSettings(ctx.storage, "renter", {
      name: text(f, "name"), email: text(f, "email"), phone: text(f, "phone"), address: text(f, "address"), occupation: text(f, "occupation"), move_in: text(f, "move_in"), about: text(f, "about"),
      net_household_income: num(f, "income"), adults: num(f, "adults"), children: num(f, "children"), pets: text(f, "pets") || null, smoker: yes ? yes === "yes" : null,
    }));
  });

export const saveMessage = async (f: FormData) =>
  run("/message", async () => {
    const body = text(f, "text").replace(/\r\n/g, "\n");
    if (body.length < 40) throw new Error("That is very short for a first message.");
    await change((ctx) => ctx.storage.write(messageFile(text(f, "name")), `${body}\n`));
    return "Message saved.";
  });

const TYPES: Record<string, string> = { pdf: "%PDF", png: "\x89PNG", jpg: "\xff\xd8\xff", jpeg: "\xff\xd8\xff" };

export const uploadDocument = async (f: FormData) =>
  run("/message", async () => {
    const file = f.get("file");
    if (!(file instanceof File) || !file.size) throw new Error("Choose a file first.");
    if (file.size > 20_000_000) throw new Error("The file is larger than 20 MB; most sites refuse that.");
    const bytes = new Uint8Array(await file.arrayBuffer());
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    if (!TYPES[ext] || !Buffer.from(bytes.slice(0, 8)).toString("latin1").startsWith(TYPES[ext])) throw new Error("Only PDF, PNG and JPG files.");
    const name = `${file.name.slice(0, -ext.length - 1).normalize("NFC").replace(/[^\p{L}\p{N} _-]+/gu, "_").slice(0, 80) || "document"}.${ext}`;
    const kind = DOCUMENT_KINDS.find((k) => k === text(f, "kind")) ?? "other";
    await change(async (ctx) => {
      await ctx.storage.write(`documents/${name}`, bytes);
      await writeSettings(ctx.storage, "documents", { documents: [...ctx.documents.filter((d) => d.file !== name), { file: name, label: text(f, "label") || name, kind, send: f.has("with_message") ? "with_message" : "on_request" }] });
    });
    return `${name} added.`;
  });
export const changeDocument = async (f: FormData) =>
  run("/message", async () => {
    const name = text(f, "file");
    await change(async (ctx) => {
      if (!ctx.documents.some((d) => d.file === name)) throw new Error("That document is not on the list.");
      if (text(f, "do") === "remove") {
        await ctx.storage.remove(`documents/${name}`);
        await writeSettings(ctx.storage, "documents", { documents: ctx.documents.filter((d) => d.file !== name) });
      } else await writeSettings(ctx.storage, "documents", { documents: ctx.documents.map((d) => (d.file === name ? { ...d, send: d.send === "with_message" ? "on_request" : "with_message" } : d)) });
    });
  });
