// Shapes for the agent: small enough for a model, complete enough to decide.
import type { Context } from "./core/context";
import type { Listing } from "./core/store";
import { scoreOf } from "./listings";
import { gate } from "./applications";
import { factsLine } from "./report";

export const brief = (ctx: Context, l: Listing) => ({ id: l.id, title: l.title, site: l.site, url: l.url, status: l.status, score: scoreOf(l), facts: factsLine(ctx, l), unknown: l.match?.unknown ?? [], flags: l.match?.flags ?? [] });

export const STAGES = ["judge", "send", "waiting", "contacted"] as const;
export type Stage = (typeof STAGES)[number];

/** The agent's work lists, best first. */
export function queue(ctx: Context, stage: Stage): Listing[] {
  const best = (a: Listing, b: Listing) => scoreOf(b) - scoreOf(a);
  const { store, policy } = ctx;
  if (stage === "judge") return store.byStatus("shortlisted").filter((l) => l.read_at).sort(best);
  if (stage === "send") {
    const ready = [...store.byStatus("approved").sort(best), ...(policy.mode === "auto" ? store.byStatus("matched").sort(best) : [])];
    return ready.filter((l) => gate(ctx, l.id).allow);
  }
  if (stage === "waiting") return [...store.byStatus("unclear", "blocked", "maybe"), ...(policy.mode === "approve" ? store.byStatus("matched") : [])];
  return store.byStatus("applied", "replied", "viewing", "offer");
}
