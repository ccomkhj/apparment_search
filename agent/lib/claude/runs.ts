// One agent at a time, whoever started it: the clock, a button or the chat. A run is one start of
// Claude Code with its own key to our tools; when it ends, the key is worthless.
import { randomBytes } from "node:crypto";
import type { ChildProcess } from "node:child_process";
import { change, exists, RuleError, view } from "../core/context";
import { health } from "../core/health";
import { getStorage } from "../core/storage";
import { nowIso } from "../core/text";
import { TOOLS } from "../../tools";
import { claudeStatus, startClaude } from "./cli";
import { due, runTimes, type Try } from "./schedule";

export type Kind = "daily" | "send" | "chat";
export interface Line {
  who: "person" | "agent" | "step" | "problem";
  text: string;
}
export interface Pending {
  id: string;
  tool: string;
  input: unknown;
  question: string;
}
interface Run {
  id: string;
  token: string;
  kind: Kind;
  started: string;
  child?: ChildProcess;
  stopped?: boolean;
}
interface Talk {
  session?: string;
  lines: Line[];
  pending: Pending[];
  /** What the person clicked since the agent last listened. */
  decided: string[];
}
interface State {
  run?: Run;
  chat?: Promise<Talk>;
  last?: { kind: Kind; started: string; lines: Line[] };
  clock?: NodeJS.Timeout;
}

// Pages, actions, routes and the clock are bundled apart but live in one process.
const state: State = ((globalThis as any).__apartment ??= {});

const CHAT = "data/chat.json";
const LAST = "data/last-run.json";
const LONGEST_RUN = 2 * 3_600_000;

const PROMPTS: Record<Exclude<Kind, "chat">, string> = {
  daily: "Run the daily apartment run now: load the apartment-daily skill and follow it from start to finish. Nobody is watching, so do not ask questions.",
  send: "The person has just approved flats and wants the messages out now. Call apartment_context, then follow the apartment-apply skill for everything in the send queue, then write_report. Do not search. Nobody is watching, so do not ask questions.",
};

const read = async <T>(file: string, fallback: T): Promise<T> => JSON.parse((await getStorage().read(file)) ?? "null") ?? fallback;
// The promise is kept, not the result, so that everybody gets the same conversation.
const chat = (): Promise<Talk> => (state.chat ??= read<Talk>(CHAT, { lines: [], pending: [], decided: [] }));
const saveChat = async () => {
  const talk = await chat();
  await getStorage().write(CHAT, JSON.stringify({ ...talk, lines: talk.lines.slice(-300) }));
};

export const runForToken = (token: string) => (state.run && token === state.run.token ? state.run : undefined);

export async function overview() {
  const talk = await chat();
  state.last ??= await read<State["last"] | undefined>(LAST, undefined);
  return {
    running: state.run ? { kind: state.run.kind, started: state.run.started } : null,
    lines: talk.lines,
    pending: talk.pending.map(({ id, question, input }) => ({ id, question, input })),
    last: state.last ?? null,
  };
}
export type Overview = Awaited<ReturnType<typeof overview>>;

// --- Starting and stopping --------------------------------------------------------------------

interface Outcome {
  ok: boolean;
  problem?: string;
  retry_at?: string;
}
/** `outcome` settles when the agent is done; having a Started means it is on its way. */
interface Started {
  at: string;
  outcome: Promise<Outcome>;
}
const BUSY = { daily: "The daily run is going on right now. Wait until it is done, or stop it.", send: "The agent is writing to landlords right now. Wait until it is done, or stop it.", chat: "The agent is still answering." };

async function start(kind: Kind, prompt: string, lines: Line[], resume?: string, onSession?: (id: string) => void): Promise<Started> {
  if (state.run) throw new RuleError(BUSY[state.run.kind]);
  const run: Run = { id: randomBytes(4).toString("hex"), token: randomBytes(24).toString("base64url"), kind, started: nowIso() };
  state.run = run; // before the first await: two clicks must not start two agents
  try {
    const claude = await claudeStatus();
    if (!claude.ready) throw new RuleError(claude.problem!);
    run.child = startClaude({ prompt, token: run.token, resume, keep: kind === "chat" });
  } catch (error) {
    state.run = undefined;
    throw error;
  }
  const outcome = listen(run, lines, onSession).finally(() => {
    if (state.run === run) state.run = undefined;
  });
  return { at: run.started, outcome };
}

const label = (tool: string) => tool.replace(/^mcp__apartment__/, "").replace(/^browser_/, "browser: ").replace(/_/g, " ");

/** Turns what Claude Code prints into lines for the person, and its end into an outcome. */
function listen(run: Run, lines: Line[], onSession?: (id: string) => void): Promise<Outcome> {
  const child = run.child!;
  let rest = "", errors = "", limitedUntil: number | undefined;
  let result: { is_error?: boolean; result?: string; subtype?: string; errors?: string[] } | undefined;
  const take = (text: string) => {
    let e: any;
    try {
      e = JSON.parse(text);
    } catch {
      return;
    }
    if (e.type === "system" && e.subtype === "init") onSession?.(e.session_id);
    else if (e.type === "assistant" && !e.parent_tool_use_id && !e.error) {
      for (const part of e.message?.content ?? []) {
        if (part.type === "text" && part.text.trim()) lines.push({ who: "agent", text: part.text.trim() });
        if (part.type === "tool_use") lines.push({ who: "step", text: label(part.name) });
      }
    } else if (e.type === "rate_limit_event" && e.rate_limit_info?.status === "rejected") limitedUntil = e.rate_limit_info.resetsAt * 1000;
    else if (e.type === "result") result = e;
  };
  child.stdout!.setEncoding("utf8").on("data", (d: string) => {
    const parts = (rest + d).split("\n");
    rest = parts.pop()!;
    parts.forEach(take);
  });
  child.stderr!.setEncoding("utf8").on("data", (d: string) => (errors = (errors + d).slice(-2000)));
  const watchdog = setTimeout(() => child.kill("SIGTERM"), LONGEST_RUN);
  return new Promise<Outcome>((resolve) => {
    let over = false;
    const end = (code: number | null, failure?: string) => {
      if (over) return;
      over = true;
      clearTimeout(watchdog);
      if (rest) take(rest);
      if (run.stopped) return resolve({ ok: false, problem: "Stopped by you." });
      if (code === 0 && result && !result.is_error && result.subtype === "success") return resolve({ ok: true });
      const why = failure ?? (result?.result || result?.errors?.join("; ") || errors.trim() || `Claude Code ended without an answer (${code})`);
      resolve({ ok: false, problem: why.slice(0, 400), ...(limitedUntil ? { retry_at: new Date(limitedUntil + 60_000).toISOString() } : {}) });
    };
    child.on("error", (error) => end(null, error.message));
    child.on("close", (code) => end(code));
  });
}

export function stop() {
  if (!state.run) return;
  state.run.stopped = true;
  state.run.child?.kill("SIGTERM");
}

// --- The daily run ------------------------------------------------------------------------------

/** Resolves as soon as it is running. `slot` is the scheduled time it stands for. */
export async function startUnattended(kind: "daily" | "send", slot?: string) {
  if (!(await exists())) throw new RuleError("Create your workspace first.");
  const lines: Line[] = [];
  const { at: started, outcome: end } = await start(kind, PROMPTS[kind], lines);
  state.last = { kind, started, lines };
  const logged = change((ctx) => ctx.store.log("run", undefined, { kind, started, slot, phase: "start" }));
  void end.then(async (outcome) => {
    await logged.catch(() => {});
    if (!outcome.ok) lines.push({ who: "problem", text: outcome.problem! });
    await getStorage().write(LAST, JSON.stringify({ kind, started, lines }));
    await change((ctx) => {
      ctx.store.log("run", undefined, { kind, started, slot, phase: "end", ...outcome });
      if (!outcome.ok) ctx.store.log("note", undefined, { text: `The ${kind === "daily" ? "daily run" : "sending"} did not finish: ${outcome.problem}` });
    });
    await tell(); // they may have pressed Approve in the chat meanwhile
  }).catch((error) => console.error("[agent]", error));
  await logged;
}

/** Every half minute: is a scheduled time open that has no run yet? */
async function tick() {
  if (state.run || !(await exists())) return;
  const times = runTimes();
  const events = await view((ctx) => ctx.store.events(undefined, "run").map((e) => e.data!));
  const ready = async () => (await claudeStatus()).ready && (await view(async (ctx) => (await health(ctx)).can_search));
  const since = events.find((e) => e.phase === "ready");
  if (!since) {
    // The first run comes at the next scheduled time after the setup, not in the middle of it.
    if (await ready()) await change((ctx) => ctx.store.log("run", undefined, { phase: "ready", at: nowIso() }));
    return;
  }
  const tries: Try[] = events.filter((e) => e.phase === "start" && e.slot).map((e) => ({ slot: e.slot, started: e.started, ...pick(events.find((x) => x.phase === "end" && x.started === e.started)) }));
  const slot = due(new Date(), times, new Date(since.at), tries);
  if (slot && (await ready())) await startUnattended("daily", slot);
}
const pick = (end?: Record<string, any>) => (end ? { ok: end.ok as boolean, retry_at: end.retry_at as string | undefined } : {});

export function startClock() {
  runTimes(); // complain at the start, not at night
  const safely = () => void tick().catch((error) => console.error("[clock]", error instanceof Error ? error.message : error));
  state.clock ??= setInterval(safely, Number(process.env.APARTMENT_CLOCK_MS) || 30_000);
  process.once("exit", () => state.run?.child?.kill("SIGTERM"));
}

// --- The chat -------------------------------------------------------------------------------------

export async function say(text: string) {
  const talk = await chat();
  if (state.run) throw new RuleError(BUSY[state.run.kind]);
  talk.lines.push({ who: "person", text });
  await answer(text);
}

async function answer(text: string) {
  const talk = await chat();
  const news = talk.decided.splice(0);
  const prompt = [...news, text].filter(Boolean).join("\n\n");
  const turn = (resume?: string) => start("chat", prompt, talk.lines, resume, (id) => (talk.session = id));
  let started: Started;
  try {
    started = await turn(talk.session);
  } catch (error) {
    talk.decided.unshift(...news);
    talk.lines.push({ who: "problem", text: error instanceof Error ? error.message : String(error) });
    return saveChat();
  }
  await saveChat();
  void started.outcome.then(async (outcome) => {
    // Claude Code tidies up old conversations. Then this one goes on without its memory.
    if (!outcome.ok && talk.session && /no conversation found/i.test(outcome.problem ?? "")) {
      talk.session = undefined;
      outcome = await (await turn()).outcome;
    }
    if (!outcome.ok) talk.lines.push({ who: "problem", text: outcome.problem! });
    await saveChat();
    await tell();
  }).catch((error) => console.error("[chat]", error));
}

/** Once every open question is answered, the agent hears what the person decided. */
async function tell() {
  const talk = await chat();
  if (!state.run && talk.decided.length && !talk.pending.length) await answer("");
}

export async function newChat() {
  if (state.run?.kind === "chat") throw new RuleError(BUSY.chat);
  state.chat = Promise.resolve({ lines: [], pending: [], decided: [] });
  await saveChat();
}

/** Called by the tool server: the agent wants something only the person may decide. */
export async function askPerson(tool: string, input: unknown, question: string) {
  const talk = await chat();
  talk.pending.push({ id: randomBytes(6).toString("hex"), tool, input, question });
  await saveChat();
  return "Nothing has happened yet. The person now sees this with an Approve and a Deny button. End your turn; you will be told what they chose.";
}

/** The person's click. What runs is the stored input they were shown, not anything said since. */
export async function decide(id: string, yes: boolean) {
  const talk = await chat();
  const at = talk.pending.findIndex((p) => p.id === id);
  if (at < 0) throw new RuleError("That question is no longer open.");
  const [asked] = talk.pending.splice(at, 1);
  let note = `The person pressed Deny. Not done: ${asked.question}`;
  if (yes) {
    const tool = TOOLS[asked.tool];
    try {
      note = `The person pressed Approve. Done: ${asked.question}\nResult: ${JSON.stringify(await tool.execute(tool.inputSchema.parse(asked.input)))}`;
    } catch (error) {
      note = `The person pressed Approve, but it failed: ${error instanceof Error ? error.message : error}`;
      talk.lines.push({ who: "problem", text: error instanceof Error ? error.message : String(error) });
    }
  }
  talk.lines.push({ who: "step", text: `${yes ? "Approved" : "Denied"}: ${asked.question.replace(/\n+/g, " ").slice(0, 200)}` });
  talk.decided.push(note);
  await saveChat();
  await tell();
}
