import { defineTool } from "../lib/tool";
import { z } from "zod";
import { scanSite } from "../lib/browser/scan";

export default defineTool({
  description: "Search one site for new ads with the person's filters, in their Chrome. Known ads and repeats are recognised. A `problem` (bot check, login, wrong address) ends the use of that site for this run: note it, do not retry.",
  inputSchema: z.object({ site: z.string().describe("A key from `sites` in apartment_context.") }),
  execute: ({ site }) => scanSite(site),
});
