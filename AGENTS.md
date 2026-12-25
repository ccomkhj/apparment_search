# AGENTS.md

Finds flats for one person and writes to each landlord once. A Next.js dashboard that starts the person's own Claude Code as its agent, on their computer and their Claude subscription. This file is for coding agents changing this repository.

## Layout

| Path | What it is |
|---|---|
| `agent/lib/core/` | Settings schemas, storage with a cross-process lock, the listing store, `view`/`change` |
| `agent/lib/sites/catalog.ts` | The sites: ad address pattern, search address, what the price means |
| `agent/lib/browser/` | `reader.ts` reads pages over CDP, `scan.ts` is the search, `policy.ts` decides what the agent may do in the browser |
| `agent/lib/listings/` | Parse an ad, match it against the filters, recognise the same flat, `assess` |
| `agent/lib/messages/`, `applications/`, `report/` | Fill the template; gate, claim, outcome, questions, replies; the day's report |
| `agent/lib/claude/` | `cli.ts` starts `claude -p`, `runs.ts` is one run at a time (daily, send, chat) and the person's clicks, `schedule.ts` when a run is due, `server.ts` the MCP server that is Claude's only door to the app |
| `agent/tools/`, `agent/skills/`, `agent/instructions.md` | Thin tools over `lib/`, listed in `index.ts`; the procedures the agent loads with `load_skill`; its system prompt |
| `app/` | The dashboard. `actions.ts` calls the same functions as the tools |
| `scripts/` | `start.mjs` builds and keeps everything up, `browser.mjs` runs Chrome and the shared MCP server |
| `workspace/` | One real person's data. Git-ignored |

A listing's status: `shortlisted` → `matched` / `maybe` / `passed` → (`approved`) → `sending` → `applied` → `replied`, `viewing`, `offer`, `rejected`. Plus `filtered`, `duplicate`, `closed`, `skipped`, `blocked` (needs an answer) and `unclear` (did it arrive?).

## Rules

- **This repository is public.** Never put anything from `workspace/`, or a real ad with names or addresses, into code, tests, docs or commit messages. Fixtures are made up.
- **At most one message per flat.** `begin` saves `sending` before anything is typed; only `finish` or the person moves on from there. A crash becomes `unclear`, never a retry. `application.sent_at` blocks for good, whatever the status says. If you touch this, `tests/applications.test.ts` and `npm run test:e2e` must still pass.
- **Rules are code, skills explain them.** Limits, approval, allowed text and files, duplicates: enforce in `agent/lib/`.
- **Human decisions need a human.** Tools that change settings, approve a flat or answer a question have `confirm`: in the chat they only put a question on the dashboard, and the click runs the stored input. In a scheduled run they do not exist. Keep it that way: it stops the agent from raising its own autonomy.
- **All changes go through `change()`**, which holds the lock. Clicks, the agent's tools and the clock run at the same time, sometimes in several processes.
- **The subscription stays the person's.** Start the unmodified `claude` program, nothing else. Never read, store or pass on a login or token, never offer a claude.ai login in the app, never fall back to an API key. That is what Anthropic's terms allow.
- **Claude gets only our tools.** Keep `--tools=`, `--strict-mcp-config`, `--setting-sources=` and `dontAsk` in `cli.ts`. Every browser call passes `checkBrowserCall` in `server.ts`.
- **Reading is code.** Searching and reading ads costs no model calls.
- **An unknown is not a no.** What an ad does not say becomes `unknown` and goes to the person instead of being filtered.
- **No walls climbed.** Nothing that gets around a CAPTCHA, a login or a rate limit.
- **The person knows nothing about files.** Whatever needs setup is done by the agent or the dashboard.

Flags and output of `claude -p`: https://code.claude.com/docs/en/headless and `/cli-reference`. Do not use `--bare`, it ignores the subscription login.

## Commands

```bash
npm run typecheck && npm test
npm run test:e2e                                                 # needs Chrome, about 3 minutes
npm run browser & npm run dev                                    # dashboard and agent with reload
# The clock only ticks under `npm start`. In dev, use "Do the daily run now" on the dashboard.
```

`tests/e2e/fake-claude.mjs` stands in for the `claude` program with fixed steps, so the end-to-end run is free and always the same.

## Adding a site

An entry in `KNOWN` in `catalog.ts` with a test in `tests/match.test.ts`, and `agent/skills/site-<name>.md` describing the contact form in words, never CSS selectors. Set `verified` only after trying the search address on the live site.
