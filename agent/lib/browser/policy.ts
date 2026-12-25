// What the agent's hands may do in the browser. The model decides where to click; this decides
// what can be typed, uploaded and opened at all, on every single call.
import path from "node:path";
import type { Context } from "../core/context";
import { hostOf } from "../core/text";
import { sameText } from "../messages";
import { KNOWN, siteFor } from "../sites/catalog";

/** The Chrome DevTools MCP tools the agent gets. No script evaluation, no network, no dev tools. */
export const BROWSER_TOOLS = ["list_pages", "new_page", "select_page", "close_page", "navigate_page", "take_snapshot", "take_screenshot", "wait_for", "click", "hover", "fill", "fill_form", "press_key", "upload_file", "handle_dialog"];

const TYPING = ["fill", "fill_form", "press_key", "upload_file", "type_text"];
const LONG_TEXT = 160;

export type Verdict = { ok: true } | { ok: false; why: string };
const no = (why: string): Verdict => ({ ok: false, why });

export function checkBrowserCall(ctx: Context, tool: string, input: Record<string, unknown> = {}): Verdict {
  if (!BROWSER_TOOLS.includes(tool)) return no(`${tool} is not available`);
  const sending = ctx.store.byStatus("sending")[0];

  if (typeof input.url === "string" && input.url !== "about:blank") {
    const host = hostOf(input.url);
    const maps = /^https:\/\/www\.google\.(?:com|de)\/maps\//.test(input.url); // commute times
    const hosts = [...KNOWN.map((s) => s.key), ...Object.keys(ctx.sites)].flatMap((k) => siteFor(k, ctx.sites[k]).hosts);
    if (!maps && !hosts.some((h) => host === h || host.endsWith(`.${h}`))) return no(`${host || "this address"} is not one of the person's sites`);
  }

  // On every other tool a file path means "save it there", which could replace one of the person's documents.
  if (tool !== "upload_file" && (input.filePath !== undefined || input.filePaths !== undefined)) return no("nothing is saved to disk from the browser: leave filePath out");

  if (TYPING.includes(tool)) {
    if (!sending) return no("nothing may be typed or uploaded before begin_application has claimed a listing");
    const app = sending.application!;
    if (tool === "upload_file") {
      const files = [input.filePaths, input.filePath].flat().filter((f) => f !== undefined).map((f) => path.resolve(String(f)));
      const allowed = (app.attached as string[]).map((f) => ctx.storage.path(`documents/${f}`));
      if (!files.length || !files.every((f) => allowed.includes(f))) return no("only the attachments begin_application returned may be uploaded");
    }
    const values = [input.value, input.text, ...(Array.isArray(input.elements) ? input.elements.map((e: any) => e?.value) : [])].filter((v): v is string => typeof v === "string");
    for (const value of values) {
      const known = [app.message, ctx.renter.about, ...Object.values(ctx.answers).map((a) => a.answer ?? "")];
      if (value.length > LONG_TEXT && !known.some((t: string) => sameText(t, value))) return no("this is not the message begin_application returned: use that text word for word");
    }
  }
  return { ok: true };
}
