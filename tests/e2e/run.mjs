// npm run test:e2e
// Builds the real app in a temporary copy, starts it exactly like `npm start` with a stand-in for the
// `claude` program, lets the daily run come up every minute, and checks what a fake rental site received.
import { spawn } from "node:child_process";
import { cpSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { startSite } from "./site.mjs";

const root = path.resolve(import.meta.dirname, "../..");
const dir = mkdtempSync(path.join(tmpdir(), "apartment-e2e-"));
const [SITE, CHROME, MCP, APP] = [18080, 19222, 18931, 13000];

const copyLinked = (from, to) => {
  mkdirSync(to, { recursive: true });
  for (const e of readdirSync(from, { withFileTypes: true })) {
    const [a, b] = [path.join(from, e.name), path.join(to, e.name)];
    if (e.isDirectory()) copyLinked(a, b);
    else if (e.isSymbolicLink()) cpSync(a, b, { verbatimSymlinks: true });
    else try { linkSync(a, b); } catch { cpSync(a, b); }
  }
};
for (const f of ["agent", "app", "scripts", "package.json", "next.config.ts", "proxy.ts", "instrumentation.ts", "tsconfig.json"]) cpSync(path.join(root, f), path.join(dir, f), { recursive: true });
copyLinked(path.join(root, "node_modules"), path.join(dir, "node_modules"));

const ws = path.join(dir, "workspace");
mkdirSync(path.join(ws, "messages"), { recursive: true });
mkdirSync(path.join(ws, "documents"), { recursive: true });
const put = (f, data) => writeFileSync(path.join(ws, f), typeof data === "string" ? data : JSON.stringify(data)); // JSON is YAML
put("filters.yaml", { cities: [{ name: "Hamburg" }], size_sqm: { min: 50 }, warm_rent: { max: 1300 } });
put("renter.yaml", { name: "Robin Muster", email: "robin@example.org", phone: "0170 0000000", occupation: "Optikerin", move_in: "ab dem 1. März" });
put("sites.yaml", { sites: { "test-site": { search: true, apply: true, urls: [`http://127.0.0.1:${SITE}/flats`] } } });
put("policy.yaml", { mode: "auto", limits: { seconds_between_pages: 2 } });
put("documents.yaml", { documents: [{ file: "mappe.pdf", label: "Mappe", kind: "application_folder", send: "with_message" }] });
put("documents/mappe.pdf", "%PDF-1.4 test");
put("messages/default.md", "{{greeting}}\n\nIhre Wohnung \"{{title}}\" gefällt mir. {{personal_line}}\n\nViele Grüße\n{{name}}, {{phone}}");

const site = await startSite(SITE);
const everyMinute = Array.from({ length: 15 }, (_, i) => new Date(Date.now() + i * 60_000)).map((d) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`).join(",");
const env = {
  ...process.env, PORT: String(APP), APARTMENT_RUN_AT: everyMinute, APARTMENT_CLOCK_MS: "3000", APARTMENT_CLAUDE: path.join(import.meta.dirname, "fake-claude.mjs"), ANTHROPIC_API_KEY: "must-not-reach-claude", APARTMENT_PASSWORD: "e2e", APARTMENT_HOME: ws, APARTMENT_CHROME_PROFILE: path.join(dir, "chrome"), APARTMENT_CHROME_URL: `http://127.0.0.1:${CHROME}`,
  BROWSER_MCP_URL: `http://127.0.0.1:${MCP}/mcp`, APARTMENT_CHROME_ARGS: "--headless=new --no-sandbox", E2E_ROOT: root, NEXT_TELEMETRY_DISABLED: "1",
};
const app = spawn(process.execPath, ["scripts/start.mjs"], { cwd: dir, env, stdio: ["ignore", "pipe", "pipe"], detached: true });
let log = "";
for (const s of [app.stdout, app.stderr]) s.on("data", (d) => { log += d; if (process.env.VERBOSE) process.stdout.write(d); });

let stop = false;
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => (stop = true));
app.on("exit", () => (stop = true));

const closeChrome = () =>
  fetch(`http://127.0.0.1:${CHROME}/json/version`).then((r) => r.json()).then(async ({ webSocketDebuggerUrl }) => {
    const socket = new WebSocket(webSocketDebuggerUrl);
    await new Promise((r) => socket.addEventListener("open", r));
    socket.send(JSON.stringify({ id: 1, method: "Browser.close" }));
    await new Promise((r) => setTimeout(r, 1000));
  }).catch(() => {});

const read = (f) => (existsSync(path.join(ws, f)) ? readFileSync(path.join(ws, f), "utf8") : "");
const events = () => read("data/events.jsonl").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const said = (text) => spoken.has(text);
const spoken = new Set();
const listen = () => { try { for (const l of JSON.parse(read("data/last-run.json") || "{}").lines ?? []) spoken.add(l.text); } catch {} };
/** The person changes a filter in the chat, between two scheduled runs. */
const talk = async () => {
  const { chromium } = await import("playwright-core");
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${CHROME}`);
  try {
    const page = await (await browser.newContext({ httpCredentials: { username: "me", password: "e2e" } })).newPage();
    await page.goto(`http://127.0.0.1:${APP}/chat`);
    const free = async () => !(await (await page.request.get(`http://127.0.0.1:${APP}/api/agent`)).json()).running && new Date().getSeconds() > 5 && new Date().getSeconds() < 40;
    for (let i = 0; i < 90 && !(await free()); i++) await page.waitForTimeout(1000);
    await page.getByLabel("Message the agent").fill("At least 55 m² please.");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await page.getByRole("button", { name: "Approve" }).waitFor({ timeout: 20_000 });
    await page.getByText("Please confirm this below.").waitFor();
    const before = read("filters.yaml").includes("55");
    await page.getByRole("button", { name: "Approve" }).click();
    await page.getByText("Thank you, I remember").waitFor({ timeout: 20_000 });
    return { before, after: read("filters.yaml").includes("55") };
  } finally {
    await browser.close().catch(() => {});
  }
};
const problems = [];
const check = (what, ok) => { console.log(`${ok ? "ok  " : "FAIL"} ${what}`); if (!ok) problems.push(what); };
try {
  // Two runs: the first writes, the second must find nothing left to do.
  const deadline = Date.now() + 5 * 60_000;
  const scans = () => events().filter((e) => e.type === "scan").length;
  let closed = false;
  while (!stop && Date.now() < deadline && !(scans() >= 2 && site.received.length)) {
    await new Promise((r) => setTimeout(r, 1000));
    listen();
    if (!closed && existsSync(path.join(ws, "reports"))) {
      closed = true;
      await new Promise((r) => setTimeout(r, 3000));
      await closeChrome(); // somebody closes the window between two nights
    }
  }
  await new Promise((r) => setTimeout(r, 15_000));
  listen();
  const talked = await talk();
  const flats = read("data/listings.jsonl").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  check("the schedule fired at least twice", scans() >= 2);
  check("the second run found Chrome closed and started it again", closed && events().filter((e) => e.type === "scan").at(-1)?.data.seen === 2);
  check("exactly one message arrived", site.received.length === 1);
  check("it is the person's message, word for word", site.received[0]?.message === "Guten Tag,\n\nIhre Wohnung \"Helle Wohnung am Park\" gefällt mir. Der ruhige Schnitt gefällt mir besonders.\n\nViele Grüße\nRobin Muster, 0170 0000000");
  check("with the one document marked for it", site.received[0]?.file === "mappe.pdf");
  check("the swap ad was filtered out", flats.find((l) => l.title.startsWith("TAUSCH"))?.status === "filtered");
  check("the flat is recorded as written to", flats.find((l) => l.title.startsWith("Helle"))?.status === "applied");
  check("typing before the claim was refused", said("Typing before the claim: refused."));
  check("in the chat a filter changes only after the click on Approve", !talked.before && talked.after);
  check("and the list of sites is still there", read("sites.yaml").includes("test-site"));
  check("the report was written", readdirSync(path.join(ws, "reports")).length > 0);
  const page = await fetch(`http://127.0.0.1:${APP}/`, { headers: { authorization: `Basic ${btoa("me:e2e")}` } });
  check("the dashboard shows it", page.ok && (await page.text()).includes("Helle Wohnung am Park"));
  check("the dashboard is closed without the password", (await fetch(`http://127.0.0.1:${APP}/`)).status === 401);
  check("so is the agent", (await fetch(`http://127.0.0.1:${APP}/api/agent`)).status === 401);
  check("and its tools", (await fetch(`http://127.0.0.1:${APP}/api/mcp`, { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer wrong" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) })).status === 401);
  check("a scheduled run has no tools for the person's decisions, and Claude sees no key of ours", said("Tools only the person may use: 0. Secrets seen: 0."));
  check("changing the settings in a scheduled run did nothing", read("policy.yaml").includes('"mode":"auto"'));
} catch (error) {
  problems.push(String(error));
  console.error(error);
} finally {
  if (problems.length) console.log(`\n--- log ---\n${log.slice(-9000)}`);
  try { process.kill(-app.pid, "SIGTERM"); } catch {}
  await closeChrome();
  site.close();
  if (!process.env.KEEP) rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  else console.log(`kept ${dir}`);
}
console.log(problems.length ? `\n${problems.length} problem(s)` : "\nAll good");
process.exit(problems.length ? 1 : 0);
