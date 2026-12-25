import { defineTool } from "eve/tools";
import { always } from "eve/tools/approval";
import { z } from "zod";
import { change } from "../lib/core/context";
import { messageFile, PLACEHOLDERS } from "../lib/messages";

export default defineTool({
  description: `Save the message that goes to landlords, exactly as the person agreed to it. Placeholders: ${Object.entries(PLACEHOLDERS).map(([k, v]) => `{{${k}}} (${v})`).join(", ")}. The person confirms every call.`,
  inputSchema: z.object({ name: z.string().default("default").describe("default, or a name for a variant such as english."), text: z.string().min(40).max(4000) }),
  approval: { request: always(), prompt: ({ input }) => `Save this as your "${input.name}" message?\n\n${input.text}` },
  async execute({ name, text }) {
    await change((ctx) => ctx.storage.write(messageFile(name), `${text.trim()}\n`));
    return { saved: messageFile(name) };
  },
});
