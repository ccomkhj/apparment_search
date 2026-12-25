// A run that Claude Code cannot finish: the plan's limit is reached.
import { chmodSync, writeFileSync } from "node:fs";
import { afterEach, expect, test, vi } from "vitest";
import { overview, startUnattended } from "../agent/lib/claude/runs";
import { view } from "../agent/lib/core/context";
import { report } from "../agent/lib/report";
import { workspace } from "./helpers";

afterEach(() => vi.unstubAllEnvs());

test("a reached limit is reported to the person, and the next try waits for the reset", async () => {
  const storage = await workspace();
  const resetsAt = Math.round(Date.now() / 1000) + 7200;
  const program = storage.path("claude");
  const lines = [
    { type: "system", subtype: "init", session_id: "x" },
    { type: "rate_limit_event", rate_limit_info: { status: "rejected", resetsAt } },
    { type: "assistant", error: "rate_limit", message: { content: [{ type: "text", text: "You've hit your session limit" }] } },
    { type: "result", subtype: "success", is_error: true, result: "You've hit your session limit" },
  ];
  writeFileSync(program, `#!/usr/bin/env node\nif (process.argv[2] === "auth") console.log('{"loggedIn":true}');\nelse setTimeout(() => { console.log(${JSON.stringify(lines.map((l) => JSON.stringify(l)).join("\n"))}); process.exitCode = 1; }, 1000);\n`);
  chmodSync(program, 0o755);
  vi.stubEnv("APARTMENT_HOME", storage.root);
  vi.stubEnv("APARTMENT_CLAUDE", program);

  await startUnattended("daily", "2026-12-20T05:30:00.000Z");
  await expect(startUnattended("send")).rejects.toThrow(/daily run is going on/);
  const end = await vi.waitFor(async () => {
    const e = await view((ctx) => ctx.store.events(undefined, "run").find((x) => x.data?.phase === "end"), storage);
    expect(e).toBeTruthy();
    return e!.data!;
  }, 5000);
  expect(end).toMatchObject({ ok: false, slot: "2026-12-20T05:30:00.000Z", retry_at: new Date((resetsAt + 60) * 1000).toISOString() });
  expect(await view((ctx) => report(ctx).notes, storage)).toEqual(["The daily run did not finish: You've hit your session limit"]);
  const now = await overview();
  expect(now.running).toBeNull();
  expect(now.last?.lines).toEqual([{ who: "problem", text: "You've hit your session limit" }]);
});
