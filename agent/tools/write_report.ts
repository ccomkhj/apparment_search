import { defineTool } from "../lib/tool";
import { z } from "zod";
import { change } from "../lib/core/context";
import { writeReport } from "../lib/report";

export default defineTool({
  description: "Write today's report. The last step of a daily run. Returns the headline.",
  inputSchema: z.object({}),
  execute: () => change(async (ctx) => ({ headline: await writeReport(ctx) })),
});
