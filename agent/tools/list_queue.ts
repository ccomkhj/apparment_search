import { defineTool } from "../lib/tool";
import { z } from "zod";
import { view } from "../lib/core/context";
import { brief, queue, STAGES } from "../lib/tooling";

export default defineTool({
  description: "Work lists, best first. judge: ads read and waiting for your judgement. send: messages that may go out right now. waiting: things only the person can decide. contacted: landlords who have a message.",
  inputSchema: z.object({ stage: z.enum(STAGES), limit: z.number().int().min(1).max(50).default(20) }),
  execute: ({ stage, limit }) => view((ctx) => ({ stage, listings: queue(ctx, stage).slice(0, limit).map((l) => brief(ctx, l)) })),
});
