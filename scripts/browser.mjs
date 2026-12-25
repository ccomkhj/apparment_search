// Starts the agent's Chrome and puts the Chrome DevTools MCP server in front of it over HTTP.
//
// Two things a stdio bridge from the shelf does not do, and this needs:
//   - one MCP server for everybody. A page snapshot's element ids live inside the server process,
//     so a fresh process per request could never click what the last request saw.
//   - uploads limited to one folder. The server only reads files under the "roots" its client
//     declares, and this client declares workspace/documents and nothing else.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { CallToolRequestSchema, ListRootsRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";

const chromeUrl = process.env.APARTMENT_CHROME_URL || "http://127.0.0.1:9222";
const mcpUrl = new URL(process.env.BROWSER_MCP_URL || "http://127.0.0.1:8931/mcp");
const token = process.env.BROWSER_MCP_TOKEN;
const documents = path.resolve(process.env.APARTMENT_HOME || "workspace", "documents");
const profile = process.env.APARTMENT_CHROME_PROFILE || path.join(homedir(), ".apartment-search", "chrome");

const running = () => fetch(`${chromeUrl}/json/version`, { signal: AbortSignal.timeout(1000) }).then((r) => r.ok, () => false);

function findChrome() {
  if (process.env.APARTMENT_CHROME) return process.env.APARTMENT_CHROME;
  const { ProgramFiles: pf = "C:\\Program Files", "ProgramFiles(x86)": pf86 = "C:\\Program Files (x86)", LOCALAPPDATA: local = "" } = process.env;
  return [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    path.join(homedir(), "Applications/Google Chrome.app/Contents/MacOS/Google Chrome"),
    `${pf}\\Google\\Chrome\\Application\\chrome.exe`, `${pf86}\\Google\\Chrome\\Application\\chrome.exe`, `${local}\\Google\\Chrome\\Application\\chrome.exe`,
    "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/snap/bin/chromium",
  ].find((p) => existsSync(p));
}

let starting;
/** Also called later: whoever closes the window should not lose the night's run. */
const ensureChrome = () => (starting ??= startChrome().finally(() => (starting = undefined)));

async function startChrome() {
  if (await running()) return;
  const chrome = findChrome();
  if (!chrome) throw new Error("Google Chrome was not found. Install it, or set APARTMENT_CHROME to its path.");
  mkdirSync(profile, { recursive: true, mode: 0o700 });
  // Its own profile: your everyday Chrome stays untouched, and Chrome only allows this with a separate one.
  const extra = (process.env.APARTMENT_CHROME_ARGS || "").split(" ").filter(Boolean);
  spawn(chrome, [`--remote-debugging-port=${new URL(chromeUrl).port}`, "--remote-debugging-address=127.0.0.1", `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", ...extra, "about:blank"], { detached: true, stdio: "ignore" }).unref();
  for (let i = 0; i < 40; i++) {
    if (await running()) return console.log(`Chrome started (profile: ${profile})`);
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("Chrome did not start within 20 seconds.");
}

let backend;
function connectBackend() {
  return (backend ??= (async () => {
    const root = path.dirname(createRequire(import.meta.url).resolve("chrome-devtools-mcp/package.json"));
    const bin = createRequire(import.meta.url)("chrome-devtools-mcp/package.json").bin["chrome-devtools-mcp"];
    mkdirSync(documents, { recursive: true, mode: 0o700 });
    const client = new Client({ name: "apartment-search", version: "1" }, { capabilities: { roots: {} } });
    client.setRequestHandler(ListRootsRequestSchema, () => ({ roots: [{ uri: pathToFileURL(documents).href, name: "documents" }] }));
    client.onclose = () => (backend = undefined); // reconnect on the next call
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [path.join(root, bin), "--browserUrl", chromeUrl, "--no-usage-statistics", "--no-performance-crux", "--no-javascript-evaluation", "--no-category-performance", "--no-category-emulation", "--no-category-network"], stderr: "ignore" }));
    return client;
  })().catch((error) => {
    backend = undefined;
    throw error;
  }));
}

function serve() {
  const http = createServer(async (req, res) => {
    // Only this machine, and not a web page that found the port.
    const local = ["127.0.0.1", "localhost"].includes((req.headers.host ?? "").split(":")[0]);
    if (!local || req.headers.origin || (token && req.headers.authorization !== `Bearer ${token}`)) return res.writeHead(403).end();
    if (new URL(req.url, mcpUrl).pathname === "/chrome") {
      return req.method === "POST" ? ensureChrome().then(() => res.writeHead(204).end(), (error) => res.writeHead(500).end(error.message)) : res.writeHead(204).end();
    }
    if (new URL(req.url, mcpUrl).pathname !== mcpUrl.pathname) return res.writeHead(404).end();
    if (req.method !== "POST") return res.writeHead(405).end();
    const server = new Server({ name: "apartment-browser", version: "1" }, { capabilities: { tools: {} } });
    server.setRequestHandler(ListToolsRequestSchema, async () => (await connectBackend()).listTools());
    server.setRequestHandler(CallToolRequestSchema, async ({ params }) => (await ensureChrome(), await connectBackend()).callTool(params, undefined, { timeout: 90_000 }));
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on("close", () => {
      void transport.close();
      void server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req, res);
  });
  return new Promise((resolve, reject) => http.once("error", reject).listen(Number(mcpUrl.port), "127.0.0.1", resolve));
}

await ensureChrome();
await connectBackend();
await serve();
console.log(`Browser connection ready at ${mcpUrl.href}`);
