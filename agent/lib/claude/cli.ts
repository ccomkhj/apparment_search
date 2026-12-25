// The person's own Claude Code, started as it is, signed in the way they signed it in. This app
// never sees, stores or passes on a login: it only starts the program and reads what it prints.
import { execFile, spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

const native = path.join(homedir(), ".local", "bin", process.platform === "win32" ? "claude.exe" : "claude");
const onPath = () => (process.env.PATH ?? "").split(path.delimiter).some((d) => existsSync(path.join(/* turbopackIgnore: true */ d, process.platform === "win32" ? "claude.exe" : "claude")));
const program = () => process.env.APARTMENT_CLAUDE || (!onPath() && existsSync(native) ? native : "claude");

// An API key in the environment would win over the subscription and be billed. Our own secrets are none of its business.
const DROP = /^(ANTHROPIC_API_KEY|ANTHROPIC_AUTH_TOKEN|CLAUDE_CODE_USE_\w+|APARTMENT_PASSWORD|BROWSER_MCP_TOKEN)$/;
const environment = (extra: Record<string, string> = {}): NodeJS.ProcessEnv => ({
  ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !DROP.test(k))),
  NODE_ENV: "production",
  ENABLE_CLAUDEAI_MCP_SERVERS: "false", // not their mail or calendar connectors
  ENABLE_TOOL_SEARCH: "false", // our few tools are simply all there
  CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1",
  MAX_MCP_OUTPUT_TOKENS: "60000", // a snapshot of a long page
  ...extra,
});

export interface ClaudeStatus {
  ready: boolean;
  /** What the person has to do when it is not ready. */
  problem?: string;
}
let known: { at: number; status: ClaudeStatus } | undefined;

export async function claudeStatus(): Promise<ClaudeStatus> {
  if (known && Date.now() - known.at < (known.status.ready ? 60_000 : 5000)) return known.status;
  const status = await new Promise<ClaudeStatus>((resolve) =>
    execFile(program(), ["auth", "status"], { env: environment(), timeout: 10_000 }, (error, stdout) => {
      if ((error as NodeJS.ErrnoException | null)?.code === "ENOENT") return resolve({ ready: false, problem: "Claude Code is not installed. Get it at https://claude.com/claude-code, then run `claude auth login` in a terminal." });
      let signedIn = !error;
      try {
        const answer = JSON.parse(stdout);
        signedIn = answer.loggedIn === true;
        if (signedIn && /api_?key/i.test(answer.authMethod ?? "")) return resolve({ ready: false, problem: "Claude Code is signed in with an API key, which is billed per use. Run `claude auth login` in a terminal and choose your Claude subscription." });
      } catch {}
      resolve(signedIn ? { ready: true } : { ready: false, problem: "Claude Code is not signed in. Run `claude auth login` in a terminal and choose your Claude subscription." });
    }),
  );
  known = { at: Date.now(), status };
  return status;
}

/** No files, no shell, no web, none of the person's own Claude settings: only this app's tools. */
export function startClaude({ prompt, token, resume, keep }: { prompt: string; token: string; resume?: string; keep?: boolean }) {
  const url = `http://127.0.0.1:${process.env.PORT || 3000}/api/mcp`;
  const servers = { mcpServers: { apartment: { type: "http", url, headers: { Authorization: "Bearer ${APARTMENT_RUN_TOKEN}" }, timeout: 15 * 60_000 } } };
  const cwd = path.join(homedir(), ".apartment-search", "agent"); // away from this repository's CLAUDE.md
  mkdirSync(cwd, { recursive: true, mode: 0o700 });
  const child = spawn(program(), [
    "-p", "--output-format", "stream-json", "--verbose",
    "--system-prompt-file", path.join(/* turbopackIgnore: true */ process.cwd(), "agent", "instructions.md"),
    "--mcp-config", JSON.stringify(servers), "--strict-mcp-config",
    "--tools=", "--allowedTools", "mcp__apartment", "--permission-mode", "dontAsk",
    "--setting-sources=", "--disable-slash-commands", "--no-chrome", "--max-turns", "500",
    ...(process.env.APARTMENT_MODEL ? ["--model", process.env.APARTMENT_MODEL] : []),
    ...(resume ? ["--resume", resume] : keep ? [] : ["--no-session-persistence"]),
  ], { cwd, env: environment({ APARTMENT_RUN_TOKEN: token }), stdio: ["pipe", "pipe", "pipe"] });
  child.stdin.on("error", () => {}); // it may be gone before it has read the prompt
  child.stdin.end(prompt);
  return child;
}
