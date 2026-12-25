import { defineTool } from "../lib/tool";
import { z } from "zod";
import { begin } from "../lib/applications";
import { change } from "../lib/core/context";

export default defineTool({
  description: "Claim a listing before you write to the landlord. Checks every rule and returns the exact message, the files to attach and the answers for form fields. Typing in the browser only works while a listing is claimed. A refusal is final for this run. Always follow with finish_application or ask_human.",
  inputSchema: z.object({ id: z.string() }),
  execute: ({ id }) => change((ctx) => begin(ctx, id)),
});
