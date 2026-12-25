import { defineTool } from "../lib/tool";
import { z } from "zod";
import { answer } from "../lib/applications";
import { change } from "../lib/core/context";

export default defineTool({
  description: "Save the person's own answer to a standing question. Needs their confirmation.",
  inputSchema: z.object({ key: z.string(), answer: z.string() }),
  confirm: ({ input }) => `Use "${input.answer}" as your answer for ${input.key} in every form?`,
  execute: ({ key, answer: value }) => change((ctx) => ({ freed: answer(ctx, key, value) })),
});
