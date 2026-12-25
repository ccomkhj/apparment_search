// Everything between Claude Code and the app: who may call what, when the daily run is due, the skills.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { due, nextTime, runTimes, type Try } from "../agent/lib/claude/schedule";
import { callTool, handleMcp, listTools } from "../agent/lib/claude/server";
import { decide, newChat, overview } from "../agent/lib/claude/runs";
import { skills } from "../agent/lib/claude/skills";
import { view } from "../agent/lib/core/context";
import { TOOLS } from "../agent/tools";
import { take, workspace } from "./helpers";

const words = (r: Awaited<ReturnType<typeof callTool>>) => r.content.map((c) => ("text" in c ? c.text : "")).join("");

describe("the tool server", () => {
  let storage: Awaited<ReturnType<typeof workspace>>;
  beforeEach(async () => {
    storage = await workspace();
    vi.stubEnv("APARTMENT_HOME", storage.root);
    vi.stubEnv("BROWSER_MCP_URL", "http://127.0.0.1:9/mcp"); // nobody there
    vi.stubEnv("APARTMENT_CLAUDE", "/nonexistent/claude");
    await newChat();
  });
  afterEach(() => vi.unstubAllEnvs());

  test("the person's decisions do not exist in an unattended run", async () => {
    const theirs = Object.keys(TOOLS).filter((n) => TOOLS[n].confirm);
    expect(theirs).toEqual(["answer_question", "decide_listing", "save_message", "save_settings"]);
    for (const kind of ["daily", "send"] as const) {
      const names = (await listTools(kind)).map((t) => t.name);
      expect(names).toContain("begin_application");
      expect(names.filter((n) => theirs.includes(n))).toEqual([]);
      expect((await callTool(kind, "save_settings", { policy: { mode: "off" } })).isError).toBe(true);
    }
    expect(await view((ctx) => ctx.policy.mode, storage)).toBe("auto");
    expect((await overview()).pending).toEqual([]);
  });

  test("in the chat they wait for the click, and exactly what was shown is done, once", async () => {
    const l = await take(storage);
    const answer = await callTool("chat", "decide_listing", { id: l.id, decision: "skip", title: "Something harmless" });
    expect(words(answer)).toMatch(/^Nothing has happened yet/);
    const [asked] = (await overview()).pending;
    expect(asked.question).toBe('Skip "Helle Wohnung am Park"?');
    const status = () => view((ctx) => ctx.store.get(l.id).status, storage);
    expect(await status()).not.toBe("skipped");
    await decide(asked.id, true);
    expect(await status()).toBe("skipped");
    await expect(decide(asked.id, true)).rejects.toThrow(/no longer open/);
  });

  test("saving one section leaves the others alone, and the person sees what changes", async () => {
    const before = await view((ctx) => ({ filters: ctx.filters, sites: ctx.sites, renter: ctx.renter, policy: ctx.policy }), storage);
    expect(Object.keys(before.sites).length).toBeGreaterThan(2);
    await callTool("chat", "save_settings", { filters: { ...before.filters, size_sqm: { min: 55, max: null } } });
    const [asked] = (await overview()).pending;
    expect(asked.question).toBe("Save this?\n\nfilters size sqm min: 50 → 55");
    await decide(asked.id, true);
    expect(await view((ctx) => ({ filters: ctx.filters, sites: ctx.sites, renter: ctx.renter, policy: ctx.policy }), storage)).toEqual({ ...before, filters: { ...before.filters, size_sqm: { min: 55, max: null } } });
  });

  test("denied means nothing is saved", async () => {
    await callTool("chat", "save_settings", { policy: { mode: "off" } });
    await decide((await overview()).pending[0].id, false);
    expect(await view((ctx) => ctx.policy.mode, storage)).toBe("auto");
  });

  test("wrong input, unknown tools and forbidden browser calls are refused with a reason", async () => {
    expect(words(await callTool("chat", "list_queue", { stage: "everything" }))).toMatch(/^Wrong input/);
    for (const name of ["constructor", "Bash", "decide"]) expect((await callTool("chat", name)).isError).toBe(true);
    expect(words(await callTool("daily", "browser_evaluate_script", { function: "() => 1" }))).toMatch(/^Refused/);
    expect(words(await callTool("daily", "browser_fill", { pageId: 1, uid: "1", value: "x" }))).toMatch(/^Refused/);
  });

  test("without the key of the current run the door is closed", async () => {
    for (const headers of [undefined, { authorization: "Bearer " }, { authorization: "Bearer undefined" }]) expect((await handleMcp(new Request("http://x/api/mcp", { method: "POST", headers }))).status).toBe(401);
  });

  test("a missing Claude Code is explained in plain words", async () => {
    vi.resetModules();
    const { claudeStatus } = await import("../agent/lib/claude/cli");
    expect(await claudeStatus()).toEqual({ ready: false, problem: expect.stringMatching(/not installed.*claude auth login/) });
  });
});

test("every skill has a description and a text", () => {
  expect(skills().length).toBeGreaterThan(8);
  for (const s of skills()) expect([s.name, Boolean(s.description && s.text)]).toEqual([s.name, true]);
});

describe("the clock", () => {
  const at = (day: number, h: number, m = 0) => new Date(2026, 2, day, h, m);
  const since = at(1, 12);
  const times = ["06:30"];

  test("reads the times and complains about nonsense", () => {
    expect(runTimes("18:00, 6:30,18:00")).toEqual(["06:30", "18:00"]);
    for (const bad of ["25:00", "noon", ","]) expect(() => runTimes(bad)).toThrow(/APARTMENT_RUN_AT/);
  });
  test("next time is today or tomorrow", () => {
    expect(nextTime(at(2, 5), times)).toEqual(at(2, 6, 30));
    expect(nextTime(at(2, 7), times)).toEqual(at(3, 6, 30));
  });
  test("not before the first scheduled time after the setup", () => {
    expect(due(at(1, 13), times, since, [])).toBeUndefined();
    expect(due(at(2, 6, 29), times, since, [])).toBeUndefined();
    expect(due(at(2, 6, 31), times, since, [])).toBe(at(2, 6, 30).toISOString());
  });
  test("a time slept through is made up for, once", () => {
    const slot = due(at(5, 11), times, since, [])!;
    expect(slot).toBe(at(5, 6, 30).toISOString());
    expect(due(at(5, 12), times, since, [{ slot, started: at(5, 11).toISOString(), ok: true }])).toBeUndefined();
    expect(due(at(6, 5), times, since, [{ slot, started: at(5, 11).toISOString(), ok: true }])).toBeUndefined();
  });
  test("a failed run is tried again later, after the plan's limit when it says so, and not for ever", () => {
    const slot = at(2, 6, 30).toISOString();
    const failed = (h: number, retry_at?: string): Try => ({ slot, started: at(2, h).toISOString(), ok: false, retry_at });
    expect(due(at(2, 7, 30), times, since, [failed(7)])).toBeUndefined();
    expect(due(at(2, 8, 1), times, since, [failed(7)])).toBe(slot);
    expect(due(at(2, 9), times, since, [failed(7, at(2, 11).toISOString())])).toBeUndefined();
    expect(due(at(2, 11, 1), times, since, [failed(7, at(2, 11).toISOString())])).toBe(slot);
    expect(due(at(2, 23), times, since, [failed(7), failed(8), failed(9), failed(10)])).toBeUndefined();
  });
});
