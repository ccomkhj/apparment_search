import { defineTool } from "eve/tools";
import { always } from "eve/tools/approval";
import { z } from "zod";
import { answer } from "../lib/applications";
import { change } from "../lib/core/context";

export default defineTool({
  description: "Save the person's own answer to a standing question. Needs their confirmation.",
  inputSchema: z.object({ key: z.string(), answer: z.string() }),
  approval: { request: always(), prompt: ({ input }) => `Use "${input.answer}" as your answer for ${input.key} in every form?` },
  execute: ({ key, answer: value }) => change((ctx) => ({ freed: answer(ctx, key, value) })),
});
