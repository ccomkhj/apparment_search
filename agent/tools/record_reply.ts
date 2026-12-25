import { defineTool } from "../lib/tool";
import { z } from "zod";
import { recordReply } from "../lib/applications";
import { change } from "../lib/core/context";

export default defineTool({
  description: "Record that a landlord wrote back. viewing: they offer or confirm a viewing. offer: they offer the flat. rejected: it is gone or a no. replied: anything else. You never answer them; the person does.",
  inputSchema: z.object({ id: z.string(), kind: z.enum(["replied", "viewing", "offer", "rejected"]), summary: z.string().min(5).describe("What they said and what they want, with dates and times word for word.") }),
  execute: ({ id, kind, summary }) => change((ctx) => ({ id, status: recordReply(ctx, id, kind, summary).status })),
});
