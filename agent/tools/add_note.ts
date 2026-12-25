import { defineTool } from "../lib/tool";
import { z } from "zod";
import { change } from "../lib/core/context";

export default defineTool({
  description: "A line for today's report: something went wrong, was skipped, or is worth knowing.",
  inputSchema: z.object({ text: z.string().min(3).max(400) }),
  execute: ({ text }) => change((ctx) => (ctx.store.log("note", undefined, { text }), { noted: true })),
});
