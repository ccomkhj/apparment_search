// Stands in for agent/agent.ts in the end-to-end run: a "model" that follows the daily skill's
// steps blindly. It tests everything around the model, for free and the same way every time.
import { defineAgent } from "eve";
import { mockModel, type MockModelToolCall, type MockModelToolResult } from "eve/evals";

const browser = (name: string, input: object): MockModelToolCall => ({ name: "eve__tool", input: { name: `browser__${name}`, input } });
const json = (r?: MockModelToolResult): any => {
  let v = r?.output as any;
  if (typeof v === "string") try { v = JSON.parse(v); } catch {}
  return v;
};
const uid = (snapshot: MockModelToolResult | undefined, pattern: RegExp) => JSON.stringify(snapshot?.output ?? "").replace(/\\n/g, "\n").split("\n").find((l) => pattern.test(l))?.match(/uid=(\S+)/)?.[1] ?? "none";

const page = (r: readonly MockModelToolResult[]) => Number(JSON.stringify(r[7]?.output ?? "").match(/(\d+): [^\\]*\[selected\]/)?.[1] ?? 0);

const STEPS: ((r: readonly MockModelToolResult[]) => MockModelToolCall)[] = [
  () => ({ name: "apartment_context" }),
  () => ({ name: "scan_site", input: { site: "test-site" } }),
  () => ({ name: "read_listings", input: { limit: 10 } }),
  () => ({ name: "list_queue", input: { stage: "judge" } }),
  (r) => ({ name: "assess_listing", input: { id: json(r[3])?.listings?.[0]?.id ?? "none", recommendation: "write", summary: "Bright and quiet, within every limit.", personal_line: "Der ruhige Schnitt gefällt mir besonders." } }),
  () => ({ name: "list_queue", input: { stage: "send" } }),
  () => ({ name: "eve__search", input: { query: "browser snapshot fill click upload" } }),
  (r) => browser("new_page", { url: json(r[5])?.listings?.[0]?.url ?? "about:blank" }),
  (r) => browser("take_snapshot", { pageId: page(r) }),
  (r) => browser("fill", { pageId: page(r), uid: uid(r[8], /textbox/), value: "Typed before anything was claimed" }), // must be refused
  (r) => ({ name: "begin_application", input: { id: json(r[5])?.listings?.[0]?.id ?? "none" } }),
  (r) => browser("fill", { pageId: page(r), uid: uid(r[8], /textbox/), value: json(r[10])?.message ?? "" }),
  (r) => browser("upload_file", { pageId: page(r), uid: uid(r[8], /Anhang|Choose File|Datei/), filePaths: [json(r[10])?.attachments?.[0]?.path ?? "none"] }),
  (r) => browser("take_snapshot", { pageId: page(r) }),
  (r) => browser("click", { pageId: page(r), uid: uid(r[13], /button.*Nachricht senden/) }),
  (r) => browser("take_snapshot", { pageId: page(r) }),
  (r) => ({ name: "finish_application", input: { id: json(r[5])?.listings?.[0]?.id ?? "none", outcome: JSON.stringify(r[15]?.output).includes("wurde gesendet") ? "sent" : "unclear", evidence: "Deine Nachricht wurde gesendet" } }),
  () => ({ name: "write_report" }),
];

export default defineAgent({
  model: mockModel(({ toolResults }) => {
    const step = STEPS[toolResults.length];
    if (process.env.E2E_TRACE && toolResults.length) console.log(`[step ${toolResults.length}]`, toolResults.at(-1)!.name, toolResults.at(-1)!.isError ? "REFUSED" : "ok", JSON.stringify(toolResults.at(-1)!.output)?.slice(0, 400));
    return step ? { toolCalls: [step(toolResults)] } : "Done.";
  }),
  defaultTools: false,
});
