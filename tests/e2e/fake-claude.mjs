#!/usr/bin/env node
// Stands in for the `claude` program in the end-to-end run. It takes the same arguments, talks to
// the same tool server and prints the same kind of lines, but follows the daily skill's steps
// blindly. That tests everything around the model, for free and the same way every time.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const args = process.argv.slice(2);
if (args.join(" ") === "auth status") {
  console.log(JSON.stringify({ loggedIn: true }));
  process.exit(0);
}
const require = createRequire(pathToFileURL(`${process.env.E2E_ROOT}/package.json`));
const load = (name) => import(pathToFileURL(require.resolve(`@modelcontextprotocol/sdk/client/${name}.js`)));
const { Client } = await load("index");
const { StreamableHTTPClientTransport } = await load("streamableHttp");

const print = (o) => console.log(JSON.stringify(o));
const say = (text) => print({ type: "assistant", message: { content: [{ type: "text", text }] } });
const prompt = readFileSync(0, "utf8");
const { url, headers } = JSON.parse(args[args.indexOf("--mcp-config") + 1]).mcpServers.apartment;
const Authorization = headers.Authorization.replace(/\$\{(\w+)\}/, (_, name) => process.env[name]);
const mcp = new Client({ name: "fake-claude", version: "1" });
await mcp.connect(new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers: { Authorization } } }));
print({ type: "system", subtype: "init", session_id: "11111111-1111-4111-8111-111111111111" });

const call = async (name, input = {}) => {
  print({ type: "assistant", message: { content: [{ type: "tool_use", name: `mcp__apartment__${name}`, input }] } });
  const r = await mcp.callTool({ name, arguments: input }, undefined, { timeout: 120_000 });
  const out = r.content.map((c) => c.text ?? "").join("\n");
  if (r.isError) say(`${name}: ${out.slice(0, 200)}`);
  let data = {};
  try {
    data = JSON.parse(out);
  } catch {}
  return { ...data, refused: Boolean(r.isError), out };
};
const uid = (snapshot, pattern) => snapshot.out.split("\n").find((l) => pattern.test(l))?.match(/uid=(\S+)/)?.[1] ?? "none";

if (prompt.includes("daily apartment run")) {
  const tools = (await mcp.listTools()).tools.map((t) => t.name);
  const secrets = ["ANTHROPIC_API_KEY", "APARTMENT_PASSWORD"].filter((k) => process.env[k]);
  say(`Tools only the person may use: ${tools.filter((t) => /^(save_|decide_|answer_)/.test(t)).length}. Secrets seen: ${secrets.length}.`);
  await call("load_skill", { name: "apartment-daily" });
  await call("apartment_context");
  await call("save_settings", { policy: { mode: "off" } }); // nobody is there to confirm it
  await call("scan_site", { site: "test-site" });
  await call("read_listings", { limit: 10 });
  const [judge] = (await call("list_queue", { stage: "judge" })).listings;
  if (judge) await call("assess_listing", { id: judge.id, recommendation: "write", summary: "Bright and quiet, within every limit.", personal_line: "Der ruhige Schnitt gefällt mir besonders." });
  const [flat] = (await call("list_queue", { stage: "send" })).listings;
  if (flat) {
    const pageId = Number((await call("browser_new_page", { url: flat.url })).out.match(/(\d+): .*\[selected\]/)?.[1]);
    const form = await call("browser_take_snapshot", { pageId });
    const early = await call("browser_fill", { pageId, uid: uid(form, /textbox/), value: "Typed before anything was claimed" });
    say(`Typing before the claim: ${early.refused ? "refused" : "ALLOWED"}.`);
    const claim = await call("begin_application", { id: flat.id });
    await call("browser_fill", { pageId, uid: uid(form, /textbox/), value: claim.message });
    await call("browser_upload_file", { pageId, uid: uid(form, /Anhang|Choose File|Datei/), filePaths: [claim.attachments[0].path] });
    await call("browser_click", { pageId, uid: uid(await call("browser_take_snapshot", { pageId }), /button.*Nachricht senden/) });
    const after = await call("browser_take_snapshot", { pageId });
    await call("finish_application", { id: flat.id, outcome: after.out.includes("wurde gesendet") ? "sent" : "unclear", evidence: "Deine Nachricht wurde gesendet" });
    await call("browser_close_page", { pageId });
  }
  say(`Done: ${(await call("write_report")).headline}`);
} else if (prompt.includes("pressed Approve") || prompt.includes("pressed Deny")) {
  say(args.includes("--resume") ? "Thank you, I remember what we talked about." : "Who are you?");
} else {
  const { filters } = await call("apartment_context");
  await call("save_settings", { filters: { ...filters, size_sqm: { min: 55, max: null } } });
  say("Please confirm this below.");
}
await mcp.close();
print({ type: "result", subtype: "success", is_error: false, result: "" });
