import { z } from "zod";
import { approve, skip } from "../lib/applications";
import { change, view } from "../lib/core/context";
import { defineTool } from "../lib/tool";

export default defineTool({
  description: "Carry out the person's decision about a listing when they tell you in the chat. They confirm it on the dashboard, so it does not exist in a scheduled run.",
  inputSchema: z.object({ id: z.string(), decision: z.enum(["write", "skip"]) }),
  // The title comes from the record, so the person confirms the flat that is really meant.
  confirm: ({ input }) => view((ctx) => (input.decision === "write" ? `Write to the landlord of "${ctx.store.get(input.id).title}"?` : `Skip "${ctx.store.get(input.id).title}"?`)),
  execute: ({ id, decision }) => change((ctx) => ({ id, status: (decision === "write" ? approve(ctx, id) : skip(ctx, id)).status })),
});
