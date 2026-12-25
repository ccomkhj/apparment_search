// What happened on a day and what needs the person. The dashboard and the daily file show the same.
import type { Context } from "../core/context";
import type { Listing } from "../core/store";
import { euro, today } from "../core/text";
import { gate, sentToday } from "../applications";
import { scoreOf } from "../listings";
import { warmRent } from "../listings/match";

/** One flat in one line: "62 m² · 2 rooms · €960 cold (€1,158 warm, estimated) · 20259 Hamburg Eimsbüttel" */
export function factsLine(ctx: Context, l: Listing): string {
  const f = l.facts;
  const warm = warmRent(l, ctx.policy);
  const warmText = warm.value ? `${euro(warm.value)} warm${warm.estimated ? ", estimated" : ""}` : "";
  const rent = f.cold_rent ? `${euro(f.cold_rent)} cold${warmText ? ` (${warmText})` : ""}` : warmText;
  return [f.size_sqm && `${f.size_sqm} m²`, f.rooms && `${f.rooms} room${f.rooms === 1 ? "" : "s"}`, rent, [f.postal_code, f.place].filter(Boolean).join(" ")].filter(Boolean).join(" · ");
}

export function report(ctx: Context, day = today()) {
  const { store, policy } = ctx;
  const byScore = (a: Listing, b: Listing) => scoreOf(b) - scoreOf(a);
  const statusEvents = store.events(day, "status");
  const became = (status: string) => [...new Set(statusEvents.filter((e) => e.data?.to === status).map((e) => e.listing!))].map((id) => store.listings.get(id)!).filter(Boolean);
  const scans = store.events(day, "scan").map((e) => e.data as { site: string; seen: number; new: number; shortlisted: number; problem?: string });
  const reasons = new Map<string, number>();
  for (const l of became("filtered")) for (const r of l.match?.rejects ?? []) {
    const label = r.split(/[:,(]/)[0].replace(/ ?€?[\d.,]+.*/, "").trim();
    reasons.set(label, (reasons.get(label) ?? 0) + 1);
  }
  return {
    day,
    mode: policy.mode,
    found: store.events(day, "found").length,
    sent: became("applied").filter((l) => l.application?.sent_at?.slice(0, 10) && !statusEvents.some((e) => e.listing === l.id && e.data?.manual)),
    sent_today: sentToday(ctx),
    replies: store.events(day, "reply").map((e) => store.listings.get(e.listing!)!).filter((l, i, all) => l && all.indexOf(l) === i),
    unclear: store.byStatus("unclear"),
    questions: Object.entries(ctx.answers).filter(([, a]) => !a.answer).map(([key, a]) => ({ key, question: a.question, listings: store.byStatus("blocked").filter((l) => l.application?.open_questions?.includes(key)).length })).filter((q) => q.listings > 0),
    waiting: policy.mode === "approve" ? store.byStatus("matched").sort(byScore) : [],
    maybe: store.byStatus("maybe").sort(byScore),
    queued: [...store.byStatus("approved"), ...(policy.mode === "auto" ? store.byStatus("matched") : [])].sort(byScore).map((listing) => ({ listing, blockers: gate(ctx, listing.id).blockers })),
    scans,
    filter_reasons: [...reasons].sort((a, b) => b[1] - a[1]).slice(0, 8),
    notes: store.events(day, "note").map((e) => String(e.data?.text)),
  };
}

export async function writeReport(ctx: Context, day = today()): Promise<string> {
  const r = report(ctx, day);
  const row = (l: Listing) => `- **${l.title}** · ${factsLine(ctx, l)}\n  ${l.url}`;
  const section = (title: string, items: string[]) => (items.length ? `## ${title}\n\n${items.join("\n")}\n` : "");
  const headline = `${r.sent.length} message${r.sent.length === 1 ? "" : "s"} sent · ${r.replies.length} repl${r.replies.length === 1 ? "y" : "ies"} · ${r.waiting.length + r.maybe.length + r.unclear.length + r.questions.length} waiting for you · ${r.found} new ads`;
  const text = [
    `# Apartments, ${day}\n\n${headline}\n`,
    section("Replies", r.replies.map((l) => `${row(l)}\n  ${l.status}: ${l.replies?.at(-1)?.summary ?? ""}`)),
    section("Did this message arrive?", r.unclear.map(row)),
    section("Questions for you", r.questions.map((q) => `- ${q.question}`)),
    section("Waiting for your approval", r.waiting.map(row)),
    section("Your call", r.maybe.map((l) => `${row(l)}\n  ${(l.assessment?.open ?? l.match?.unknown ?? []).join("; ")}`)),
    section("Sent", r.sent.map(row)),
    section("Sites", r.scans.map((s) => `- ${s.site}: ${s.seen} seen, ${s.new} new, ${s.shortlisted} passed the filters${s.problem ? `. Problem: ${s.problem}` : ""}`)),
    section("Filtered out", r.filter_reasons.map(([why, count]) => `- ${why}: ${count}`)),
    section("Notes", r.notes.map((n) => `- ${n}`)),
  ].filter(Boolean).join("\n");
  await ctx.storage.write(`reports/${day}.md`, text);
  return headline;
}
