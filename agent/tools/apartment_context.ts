import { defineTool } from "../lib/tool";
import { z } from "zod";
import { recoverStale, sentToday } from "../lib/applications";
import { change, exists } from "../lib/core/context";
import { health } from "../lib/core/health";
import { today } from "../lib/core/text";
import { queue, STAGES } from "../lib/tooling";

export default defineTool({
  description: "Start here. The person's filters, profile, sites, policy, message, documents, standing answers, what is missing, and how much work waits in each queue.",
  inputSchema: z.object({}),
  async execute() {
    if (!(await exists())) return { today: today(), workspace: false, next: "Call init_workspace, then follow the apartment-interview skill." };
    return change(async (ctx) => {
      const stale = recoverStale(ctx);
      return {
        today: today(),
        workspace: true,
        health: await health(ctx),
        policy: ctx.policy,
        filters: ctx.filters,
        renter: ctx.renter,
        sites: ctx.sites,
        messages: ctx.messages,
        documents: ctx.documents,
        answers: ctx.answers,
        queues: Object.fromEntries(STAGES.map((s) => [s, queue(ctx, s).length])),
        sent_today: sentToday(ctx),
        ...(stale.length ? { now_unclear: stale.map((l) => l.title) } : {}),
      };
    });
  },
});
