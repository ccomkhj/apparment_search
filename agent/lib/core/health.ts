// What is still missing before a search, and before a message, can work.
import { browserAvailable } from "../browser/reader";
import { claudeStatus } from "../claude/cli";
import { render } from "../messages";
import { searchesFor, siteFor } from "../sites/catalog";
import type { Context } from "./context";
import type { Listing } from "./store";

export interface Health {
  can_search: boolean;
  can_send: boolean;
  browser: boolean;
  /** Claude Code is installed and signed in: judging, sending and the chat work. */
  agent: boolean;
  todo: string[];
}

const SAMPLE = { id: "sample", title: "Helle 2-Zimmer-Wohnung", facts: { size_sqm: 58, rooms: 2, place: "Hamburg Altona" }, status: "matched" } as unknown as Listing;

export async function health(ctx: Context): Promise<Health> {
  const search: string[] = [];
  const f = ctx.filters;
  if (!f.cities.length) search.push("Say in which city you are looking (Search).");
  if (f.cold_rent.max == null && f.warm_rent.max == null) search.push("Set a maximum rent (Search).");
  const active = Object.entries(ctx.sites).filter(([, s]) => s.search);
  const problems = active.map(([key, s]) => searchesFor(siteFor(key, s), s, f)).filter((r) => r.problem && f.cities.length).map((r) => r.problem!);
  if (!active.some(([key, s]) => searchesFor(siteFor(key, s), s, f).searches.length) && f.cities.length) search.push("Switch on at least one site that can be searched (Search).");
  const send: string[] = [];
  const inMessage = render(ctx, SAMPLE).problems;
  const blanks = [...new Set([...(["name", "email"] as const).filter((k) => !ctx.renter[k]), ...inMessage.filter((p) => p.endsWith(" is missing")).map((p) => p.replace(/ is missing$/, ""))])];
  if (blanks.length) send.push(`Fill in what landlords need from you: ${blanks.join(", ")} (Message).`);
  send.push(...inMessage.filter((p) => !p.endsWith(" is missing")).map((p) => `The message: ${p} (Message).`));
  const [browser, claude] = await Promise.all([browserAvailable(), claudeStatus()]);
  return {
    can_search: !search.length && browser,
    can_send: !send.length && !search.length && browser && ctx.policy.mode !== "off",
    browser,
    agent: claude.ready,
    todo: [...(claude.ready ? [] : [claude.problem!]), ...(browser ? [] : ["The agent's Chrome is not running: start the app with `npm start`."]), ...search, ...problems, ...send],
  };
}
