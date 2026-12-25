import { defineTool } from "eve/tools";
import { always } from "eve/tools/approval";
import { z } from "zod";
import { approve, skip } from "../lib/applications";
import { change } from "../lib/core/context";

export default defineTool({
  description: "Carry out the person's decision about a listing when they tell you in the chat. Needs their confirmation, so it does not work in a scheduled run.",
  inputSchema: z.object({ id: z.string(), title: z.string(), decision: z.enum(["write", "skip"]) }),
  approval: { request: always(), prompt: ({ input }) => (input.decision === "write" ? `Write to the landlord of "${input.title}"?` : `Skip "${input.title}"?`) },
  execute: ({ id, decision }) => change((ctx) => ({ id, status: (decision === "write" ? approve(ctx, id) : skip(ctx, id)).status })),
});
