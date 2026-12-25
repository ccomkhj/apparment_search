// Everything between "this one is good" and "the landlord has your message", exactly once.
//
//   gate    may a message go out now? every "no" with its reason
//   begin   claim the flat, saved before anything is typed; hands out the message and files
//   finish  what the site said afterwards
//
// The claim is the point. If the agent, the browser or the computer dies between typing and
// recording, the flat is left as "sending", becomes "unclear", and is never written to again
// until the person has said whether the message arrived.
import { RuleError, type Context } from "../core/context";
import type { Doc } from "../core/settings";
import type { Listing } from "../core/store";
import { nowIso, today } from "../core/text";
import { rematch } from "../listings";
import { alreadyContacted } from "../listings/dedupe";
import { render } from "../messages";

const SENDING_TIMEOUT_MIN = 20;
const MAX_ATTEMPTS = 2;

export function sentToday(ctx: Context): number {
  const ids = new Set(ctx.store.events(today(), "status").filter((e) => ["applied", "unclear", "sending"].includes(e.data?.to) && !e.data?.manual).map((e) => e.listing));
  return [...ids].filter((id) => ["applied", "unclear", "sending", "replied", "viewing", "offer", "rejected", "withdrawn"].includes(ctx.store.listings.get(id!)?.status ?? "")).length;
}

/** Files for this message. Whatever is held back comes with the reason. */
export function attachments(ctx: Context, l: Listing): { attach: Doc[]; held_back: { label: string; why: string }[] } {
  const attach: Doc[] = [];
  const held: { label: string; why: string }[] = [];
  for (const doc of ctx.documents) {
    if (doc.send !== "with_message") held.push({ label: doc.label, why: "you send this one yourself, on request" });
    else if (doc.kind === "identity" && !l.application?.approved_at) held.push({ label: doc.label, why: "ID papers only go out when you approve that flat yourself" });
    else if (l.match?.flags.length && !l.application?.approved_at) held.push({ label: doc.label, why: "something about this ad is odd" });
    else attach.push(doc);
  }
  return { attach, held_back: held };
}

export interface Gate {
  allow: boolean;
  blockers: string[];
  sent_today: number;
  limit: number;
}

export function gate(ctx: Context, id: string): Gate {
  const l = ctx.store.get(id);
  const { mode, limits } = ctx.policy;
  const blockers: string[] = [];
  const approved = l.status === "approved";

  // Whatever happened to its status since: one message per flat, ever.
  if (l.application?.sent_at) blockers.push(`already written to on ${l.application.sent_at.slice(0, 10)}`);
  if (mode === "off") blockers.push("sending is switched off");
  else if (l.status === "sending" || l.status === "unclear") blockers.push("a message may already have gone out: only the person can say");
  else if (["applied", "replied", "viewing", "offer", "rejected", "withdrawn"].includes(l.status)) blockers.push("already written to");
  else if (l.status === "blocked") blockers.push(`waiting for your answer: ${(l.application?.open_questions ?? []).join(", ")}`);
  else if (mode === "approve" && !approved) blockers.push("waiting for your approval");
  else if (!approved && l.status !== "matched") blockers.push(`it is '${l.status}', not a match`);

  const m = rematch(ctx, l);
  if (!approved && m.rejects.length) blockers.push(...m.rejects.map((r) => `filter: ${r}`));
  if (!approved && (m.flags.length || m.unknown.length)) blockers.push(...m.flags, ...m.unknown.map((u) => `not confirmed: ${u}`));

  const twin = alreadyContacted(l, ctx.store.all());
  if (twin && l.application?.approved_despite !== twin.id) blockers.push(`looks like the flat you already wrote to on ${(twin.application?.sent_at ?? twin.status_at).slice(0, 10)}: "${twin.title}" (${twin.id})`);

  if (ctx.sites[l.site]?.apply === false) blockers.push(`sending through ${l.site} is switched off`);
  if (!l.read_at) blockers.push("the ad has not been read");
  if ((l.application?.attempts ?? 0) >= MAX_ATTEMPTS && !approved) blockers.push(`${MAX_ATTEMPTS} attempts failed: approve it to try again, or write to them yourself`);
  blockers.push(...render(ctx, l, l.assessment?.template, l.assessment?.personal_line).problems.map((p) => `message: ${p}`));

  const count = sentToday(ctx);
  if (count >= limits.messages_per_day) blockers.push(`today's limit of ${limits.messages_per_day} messages is reached`);
  const busy = ctx.store.byStatus("sending").find((o) => o.id !== l.id);
  if (busy) blockers.push(`finish the message to "${busy.title}" (${busy.id}) first`);
  return { allow: !blockers.length, blockers, sent_today: count, limit: limits.messages_per_day };
}

export function begin(ctx: Context, id: string) {
  const decision = gate(ctx, id);
  if (!decision.allow) throw new RuleError(`Not now:\n- ${decision.blockers.join("\n- ")}`);
  const l = ctx.store.get(id);
  const { text } = render(ctx, l, l.assessment?.template, l.assessment?.personal_line);
  const files = attachments(ctx, l);
  l.application = {
    ...l.application,
    from: l.status,
    attempts: (l.application?.attempts ?? 0) + 1,
    began_at: nowIso(),
    message: text,
    attached: files.attach.map((d) => d.file),
  };
  ctx.store.setStatus(l, "sending");
  return {
    id: l.id,
    url: l.url,
    message: text,
    attachments: files.attach.map((d) => ({ label: d.label, path: ctx.storage.path(`documents/${d.file}`) })),
    held_back: files.held_back,
    renter: ctx.renter,
    answers: Object.fromEntries(Object.entries(ctx.answers).filter(([, a]) => a.answer).map(([k, a]) => [k, a.answer])),
  };
}

export const OUTCOMES = ["sent", "not_sent", "unclear", "already_contacted", "ad_gone", "needs_person"] as const;
export type Outcome = (typeof OUTCOMES)[number];
/** What can already be seen on the ad, before anything is claimed. */
const BEFORE_CLAIM: Outcome[] = ["already_contacted", "ad_gone", "needs_person"];

export function finish(ctx: Context, id: string, outcome: Outcome, evidence: string, attached?: string[]): Listing {
  const l = ctx.store.get(id);
  const early = BEFORE_CLAIM.includes(outcome) && ["matched", "approved"].includes(l.status);
  if (l.status !== "sending" && !early) throw new RuleError(`This listing is '${l.status}', not being sent. Call begin_application first.`);
  if (evidence.trim().length < 5) throw new RuleError("Quote what the site showed. Without that the outcome is 'unclear'.");
  const app = (l.application ??= {});
  app.evidence = evidence.slice(0, 500);
  const toPerson = (why: string) => {
    l.assessment = { ...l.assessment, open: [...(l.assessment?.open ?? []), why] };
    ctx.store.setStatus(l, "maybe", { why });
  };
  if (outcome === "sent") {
    app.sent_at = nowIso();
    if (attached) app.attached = app.attached.filter((f: string) => attached.some((p) => p.endsWith(f)));
    ctx.store.setStatus(l, "applied");
  } else if (outcome === "already_contacted") {
    app.sent_at ??= nowIso();
    app.message = undefined;
    ctx.store.setStatus(l, "applied", { manual: true, note: "the site showed an earlier message" });
  } else if (outcome === "not_sent") {
    // Back in the queue, but an approval is used up only by a message that went out.
    if (app.attempts >= MAX_ATTEMPTS) toPerson(`sending failed ${app.attempts} times: ${evidence.slice(0, 200)}`);
    else ctx.store.setStatus(l, app.from, { why: evidence.slice(0, 200) });
  } else if (outcome === "ad_gone") ctx.store.setStatus(l, "closed");
  else if (outcome === "needs_person") toPerson(evidence.slice(0, 300));
  else ctx.store.setStatus(l, "unclear");
  return l;
}

/** A run that died while sending: nobody knows whether the message left. */
export function recoverStale(ctx: Context, now = Date.now()): Listing[] {
  const stale = ctx.store.byStatus("sending").filter((l) => now - Date.parse(l.application?.began_at ?? l.status_at) > SENDING_TIMEOUT_MIN * 60_000);
  for (const l of stale) {
    l.application = { ...l.application, evidence: "The run stopped while this message was being sent." };
    ctx.store.setStatus(l, "unclear");
  }
  return stale;
}

// --- The person's decisions -----------------------------------------------------------------

export function approve(ctx: Context, id: string): Listing {
  const l = ctx.store.get(id);
  if (!["matched", "maybe", "passed", "filtered", "shortlisted", "skipped"].includes(l.status)) throw new RuleError(`This listing is '${l.status}'; there is nothing to approve.`);
  if (l.application?.sent_at) throw new RuleError(`You already wrote to them on ${l.application.sent_at.slice(0, 10)}.`);
  const twin = alreadyContacted(l, ctx.store.all());
  l.application = { ...l.application, approved_at: nowIso(), attempts: 0, ...(twin ? { approved_despite: twin.id } : {}) };
  ctx.store.setStatus(l, "approved", { by: "person" });
  return l;
}

export function skip(ctx: Context, id: string): Listing {
  const l = ctx.store.get(id);
  if (l.status === "sending" || l.status === "unclear" || l.application?.sent_at) throw new RuleError("A message is out or on its way; use the status buttons instead.");
  ctx.store.setStatus(l, "skipped", { by: "person" });
  return l;
}

/** "Did it arrive?" answered by the person. */
export function resolveUnclear(ctx: Context, id: string, wasSent: boolean): Listing {
  const l = ctx.store.get(id);
  if (l.status !== "unclear") throw new RuleError(`This listing is '${l.status}'.`);
  if (wasSent) {
    l.application = { ...l.application, sent_at: l.application?.began_at ?? nowIso() };
    ctx.store.setStatus(l, "applied", { by: "person" });
  } else {
    l.application = { ...l.application, attempts: 0, approved_at: nowIso() };
    ctx.store.setStatus(l, "approved", { by: "person" });
  }
  return l;
}

export function markContactedByHand(ctx: Context, id: string): Listing {
  const l = ctx.store.get(id);
  if (l.status === "sending") throw new RuleError("The agent is writing to them right now.");
  l.application = { ...l.application, sent_at: nowIso() };
  ctx.store.setStatus(l, "applied", { manual: true });
  return l;
}

export const PERSON_STATUSES = ["replied", "viewing", "offer", "rejected", "withdrawn"] as const;
export type ReplyKind = "replied" | "viewing" | "offer" | "rejected";

/** A landlord wrote back. The agent records it; answering is for the person. */
export function recordReply(ctx: Context, id: string, kind: ReplyKind, summary: string): Listing {
  const l = ctx.store.get(id);
  if (!["unclear", "applied", "replied", "viewing", "offer", "rejected"].includes(l.status)) throw new RuleError(`This listing is '${l.status}'; there is no message a landlord could answer.`);
  if (l.replies?.some((r) => r.kind === kind && r.summary === summary)) return l;
  (l.replies ??= []).push({ at: nowIso(), kind, summary: summary.slice(0, 600) });
  ctx.store.log("reply", id, { kind });
  ctx.store.setStatus(l, kind);
  return l;
}

// --- Questions only the person can answer: asked once, reused on every later form -----------

const keyOf = (raw: string) => raw.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");

/** Park a flat on a question. The form must be closed without sending first. */
export function ask(ctx: Context, id: string, rawKey: string, question: string) {
  const l = ctx.store.get(id);
  const key = keyOf(rawKey);
  if (!key) throw new RuleError("Give the question a short key.");
  const known = ctx.answers[key];
  if (known?.answer) return { key, answer: known.answer, already_answered: true };
  ctx.answers[key] = { question, answer: null };
  const app = (l.application ??= {});
  app.open_questions = [...new Set([...(app.open_questions ?? []), key])];
  if (l.status !== "blocked") {
    app.blocked_from = l.status === "sending" ? app.from : l.status;
    if (l.status === "sending") app.attempts = Math.max(0, app.attempts - 1);
    ctx.store.setStatus(l, "blocked", { question: key });
  }
  return { key, answer: null, already_answered: false };
}

export function answer(ctx: Context, key: string, value: string): string[] {
  if (!value.trim()) throw new RuleError("The answer is empty.");
  ctx.answers[key] = { question: ctx.answers[key]?.question ?? key, answer: value.trim(), answered_at: today() };
  const freed: string[] = [];
  for (const l of ctx.store.byStatus("blocked")) {
    const app = l.application!;
    app.open_questions = (app.open_questions ?? []).filter((q: string) => q !== key);
    if (app.open_questions.length) continue;
    ctx.store.setStatus(l, app.blocked_from ?? "maybe", { answered: key });
    freed.push(l.id);
  }
  return freed;
}
