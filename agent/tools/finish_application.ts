import { defineTool } from "../lib/tool";
import { z } from "zod";
import { finish, OUTCOMES } from "../lib/applications";
import { change } from "../lib/core/context";

export default defineTool({
  description: "Record how a message ended. sent: the site confirmed it. not_sent: you are certain nothing was submitted. already_contacted: the site shows an earlier message to this landlord. unclear: anything else, above all when you pressed send and saw no confirmation. Never guess 'not_sent': it leads to a second attempt. Three outcomes also work before begin_application: already_contacted; ad_gone; needs_person, when only the person can write (email or phone only, registration, paid membership).",
  inputSchema: z.object({
    id: z.string(),
    outcome: z.enum(OUTCOMES),
    evidence: z.string().min(5).describe("What the page said, word for word."),
    attached: z.array(z.string()).optional().describe("Paths of the files that were really attached."),
  }),
  execute: ({ id, outcome, evidence, attached }) => change((ctx) => ({ id, status: finish(ctx, id, outcome, evidence, attached).status })),
});
