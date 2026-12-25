import { defineTool } from "../lib/tool";
import { z } from "zod";
import { gate } from "../lib/applications";
import { change } from "../lib/core/context";
import { assess } from "../lib/listings";
import { render } from "../lib/messages";

export default defineTool({
  description: "Record your judgement of an ad you read with get_listing. Answer every configured commute and wish. Fixed rules turn it into matched, maybe (the person decides) or passed. Returns the message as it would go out.",
  inputSchema: z.object({
    id: z.string(),
    commutes: z.array(z.object({ to: z.string(), minutes: z.number().nullable(), how: z.string().describe("Where the number comes from.") })).optional(),
    wishes: z.array(z.object({ wish: z.string(), met: z.enum(["yes", "no", "unknown"]), why: z.string() })).optional(),
    dealbreakers: z.array(z.object({ dealbreaker: z.string().describe("Word for word from filters.dealbreakers."), why: z.string() })).optional().describe("Only those the ad really shows."),
    concerns: z.array(z.string()).optional().describe("Anything odd or contradictory that the person should see before a message goes out. Leave empty when nothing is."),
    recommendation: z.enum(["write", "ask", "skip"]),
    summary: z.string().min(10).max(300).describe("One sentence for the person: why yes, why no, or what to decide."),
    contact_name: z.string().optional().describe("The name the ad gives, unchanged. Leave out when there is none."),
    contact_kind: z.enum(["company", "person"]).optional(),
    personal_line: z.string().max(300).optional().describe("One sentence in the message's language about what fits in this flat. Only what the ad or the profile says."),
    template: z.string().optional().describe("A message name from apartment_context, when not default."),
  }),
  execute: ({ id, ...input }) =>
    change((ctx) => {
      const l = assess(ctx, id, input);
      const message = render(ctx, l, input.template, input.personal_line);
      return { id, status: l.status, score: l.assessment!.score, no: l.assessment!.no, open: l.assessment!.open, message: message.text, message_problems: message.problems, may_send: l.status === "matched" && gate(ctx, id).allow };
    }),
});
