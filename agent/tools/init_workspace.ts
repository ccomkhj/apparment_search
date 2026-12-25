import { defineTool } from "../lib/tool";
import { z } from "zod";
import { initWorkspace } from "../lib/core/init";

export default defineTool({
  description: "Create the person's private workspace with empty settings. Never overwrites anything. Call it when apartment_context says there is none.",
  inputSchema: z.object({}),
  execute: async () => ({ created: await initWorkspace() }),
});
