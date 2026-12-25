import { defineTool } from "../lib/tool";
import { z } from "zod";
import { readListings } from "../lib/browser/scan";

export default defineTool({
  description: "Open the shortlisted ads nobody has read yet, best first, and check them against the filters with their full text. Call again while `left` is above 0 and the last call read something, up to policy.limits.ads_read_per_run ads in one run.",
  inputSchema: z.object({ limit: z.number().int().min(1).max(15).default(10) }),
  execute: ({ limit }) => readListings(limit),
});
