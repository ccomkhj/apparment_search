// `npm start`: everything in one go. First start creates a password; the app is rebuilt when the
// code or the schedule changed; the agent's Chrome, the dashboard and the daily run stay up until
// this is stopped.
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { appendFileSync, chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { loadEnvFile } from "node:process";

if (Number(process.versions.node.split(".")[0]) < 24) {
  console.error(`Node.js 24 or newer is needed (this is ${process.version}): https://nodejs.org`);
  process.exit(1);
}
const root = path.resolve(import.meta.dirname, "..");
process.chdir(root);
const envFile = path.join(root, ".env.local");
if (existsSync(envFile)) loadEnvFile(envFile);
if (!process.env.APARTMENT_PASSWORD) {
  const password = randomBytes(9).toString("base64url");
  appendFileSync(envFile, `${existsSync(envFile) ? "\n" : ""}APARTMENT_PASSWORD=${password}\n`);
  chmodSync(envFile, 0o600);
  process.env.APARTMENT_PASSWORD = password;
}
const port = process.env.PORT || "3000";
const node = (script, args) => [process.execPath, [path.join(root, "node_modules", script), ...args]];

const newest = (dir) => (existsSync(dir) ? Math.max(0, ...readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => statSync(path.join(e.parentPath, e.name)).mtimeMs)) : 0);
const files = ["package.json", "package-lock.json", "next.config.ts", "proxy.ts"].filter(existsSync).map((f) => statSync(f).mtimeMs);
const want = JSON.stringify({ code: Math.max(newest("agent"), newest("app"), ...files), cron: process.env.APARTMENT_CRON ?? "", zone: process.env.APARTMENT_TIMEZONE ?? "" });
const stamp = path.join(root, ".next", "apartment-build.json");
if (!existsSync(stamp) || readFileSync(stamp, "utf8") !== want) {
  console.log("Building the app (about a minute, only after changes) ...");
  for (const [cmd, args] of [node("eve/bin/eve.js", ["build"]), node("next/dist/bin/next", ["build"])]) {
    const r = spawnSync(cmd, args, { stdio: ["ignore", "inherit", "inherit"] });
    if (r.status !== 0) process.exit(r.status ?? 1);
  }
  mkdirSync(path.dirname(stamp), { recursive: true });
  writeFileSync(stamp, want);
}

let stopping = false;
const children = new Set();
function keep(name, cmd, args) {
  const started = Date.now();
  const child = spawn(cmd, args, { stdio: "inherit" });
  children.add(child);
  child.on("exit", (code) => {
    children.delete(child);
    if (stopping) return;
    console.error(`${name} stopped (${code}). Starting it again.`);
    setTimeout(() => !stopping && keep(name, cmd, args), Date.now() - started < 10_000 ? 15_000 : 1000);
  });
}
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => {
  stopping = true;
  for (const c of children) c.kill("SIGTERM");
  setTimeout(() => process.exit(0), 1500);
});

keep("The browser connection", process.execPath, [path.join(root, "scripts", "browser.mjs")]);
const [cmd, args] = node("next/dist/bin/next", ["start", "-H", "127.0.0.1", "-p", port]);
keep("The app", cmd, args);
if (!process.env.AI_GATEWAY_API_KEY) console.log("\nNo AI_GATEWAY_API_KEY in .env.local: searching and filtering work, but the agent (interview, judging, sending) needs a model.");
console.log(`\nDashboard: http://localhost:${port}\nUser:      ${process.env.APARTMENT_USER || "me"}\nPassword:  ${process.env.APARTMENT_PASSWORD}\n\nLog in to your apartment sites once, in the Chrome window that just opened.\n`);
