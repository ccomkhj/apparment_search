// The only door between Claude Code and this app: our tools, plus the browser with every call
// checked against lib/browser/policy.ts. A scheduled run does not even see the tools that need the person.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { CallToolRequestSchema, ListToolsRequestSchema, type CallToolResult, type Tool as McpTool } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { TOOLS } from "../../tools";
import { BROWSER_TOOLS, checkBrowserCall } from "../browser/policy";
import { exists, view } from "../core/context";
import { askPerson, runForToken, type Kind } from "./runs";

const PREFIX = "browser_";
const text = (value: unknown, isError = false): CallToolResult => ({ content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value) }], ...(isError ? { isError } : {}) });

async function browser<T>(fn: (client: Client) => Promise<T>): Promise<T> {
  const { BROWSER_MCP_URL: url, BROWSER_MCP_TOKEN: token } = process.env;
  const client = new Client({ name: "apartment-search", version: "1" });
  await client.connect(new StreamableHTTPClientTransport(new URL(url || "http://127.0.0.1:8931/mcp"), { requestInit: { headers: token ? { Authorization: `Bearer ${token}` } : {} } }));
  try {
    return await fn(client);
  } finally {
    await client.close().catch(() => {});
  }
}

export async function listTools(kind: Kind): Promise<McpTool[]> {
  const own = Object.entries(TOOLS).filter(([, t]) => kind === "chat" || !t.confirm).map(([name, t]): McpTool => ({
    name,
    description: t.description,
    inputSchema: z.toJSONSchema(t.inputSchema, { io: "input", unrepresentable: "any" }) as McpTool["inputSchema"],
  }));
  // Without the browser the interview still works, and everything else says what is wrong.
  const hands = await browser((c) => c.listTools()).then((r) => r.tools.filter((t) => BROWSER_TOOLS.includes(t.name)), () => []);
  return [...own, ...hands.map(({ name, description, inputSchema }) => ({ name: PREFIX + name, description, inputSchema }))];
}

export async function callTool(kind: Kind, name: string, args: Record<string, unknown> = {}): Promise<CallToolResult> {
  try {
    if (name.startsWith(PREFIX)) {
      const tool = name.slice(PREFIX.length);
      if (!(await exists())) return text("There is no workspace yet.", true);
      const verdict = await view((ctx) => checkBrowserCall(ctx, tool, args));
      if (!verdict.ok) return text(`Refused: ${verdict.why}`, true);
      return (await browser((c) => c.callTool({ name: tool, arguments: args }, undefined, { timeout: 90_000 }))) as CallToolResult;
    }
    const tool = Object.hasOwn(TOOLS, name) ? TOOLS[name] : undefined;
    if (!tool || (tool.confirm && kind !== "chat")) return text(`There is no tool called ${name} in this run.`, true);
    const input = tool.inputSchema.safeParse(args);
    if (!input.success) return text(`Wrong input: ${input.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`, true);
    // The person is shown, and later gets, the checked input.
    if (tool.confirm) return text(await askPerson(name, input.data, await tool.confirm({ input: input.data })));
    return text(await tool.execute(input.data));
  } catch (error) {
    return text(error instanceof Error ? error.message : String(error), true);
  }
}

export async function handleMcp(request: Request): Promise<Response> {
  const run = runForToken(request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "");
  if (!run) return new Response("This run is over.", { status: 401 });
  if (request.method !== "POST") return new Response(null, { status: 405 });
  const server = new Server({ name: "apartment", version: "1" }, { capabilities: { tools: {} } });
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: await listTools(run.kind) }));
  server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
    if (runForToken(run.token) !== run || run.stopped) return text("This run was stopped.", true);
    return callTool(run.kind, params.name, params.arguments);
  });
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  await server.connect(transport);
  return transport.handleRequest(request);
}
