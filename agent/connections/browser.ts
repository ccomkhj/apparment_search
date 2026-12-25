import { defineMcpClientConnection } from "eve/connections";
import { view } from "../lib/core/context";
import { BROWSER_TOOLS, checkBrowserCall } from "../lib/browser/policy";

// The person's own Chrome through the Chrome DevTools MCP server (scripts/browser.mjs starts both).
// Every call passes lib/browser/policy.ts, which refuses typing unless a listing is claimed.
const token = process.env.BROWSER_MCP_TOKEN;

export default defineMcpClientConnection({
  url: process.env.BROWSER_MCP_URL || "http://127.0.0.1:8931/mcp",
  description: "The person's own Chrome, logged in to their apartment sites: open pages, take snapshots, click, fill forms, upload. Use it to send a claimed message, to look for replies and to look up commute times. Searching sites and reading ads is done by scan_site and read_listings instead.",
  ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
  tools: { allow: BROWSER_TOOLS },
  approval: async ({ toolName, toolInput }) => {
    const tool = toolName.replace(/^browser__/, "");
    const verdict = await view((ctx) => checkBrowserCall(ctx, tool, toolInput as Record<string, unknown> | undefined));
    return verdict.ok ? "not-applicable" : { type: "denied", reason: verdict.why };
  },
});
