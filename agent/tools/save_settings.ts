import { defineTool } from "eve/tools";
import { always } from "eve/tools/approval";
import { z } from "zod";
import { change, writeSettings } from "../lib/core/context";
import { filtersSchema, policySchema, renterSchema, sitesSchema } from "../lib/core/settings";
import { refilter } from "../lib/listings";

const input = z.object({
  filters: filtersSchema.optional(),
  renter: renterSchema.optional(),
  sites: sitesSchema.shape.sites.optional(),
  policy: policySchema.optional(),
});

export default defineTool({
  description: "Save what the person decided in the interview. Pass each changed section complete, as apartment_context returned it plus the changes: a section replaces the old one. The person confirms every call, so it cannot be used in a scheduled run.",
  inputSchema: input,
  approval: { request: always(), prompt: ({ input }) => `Save your ${Object.keys(input).join(", ")}?${input.policy ? ` Sending will be set to "${input.policy.mode}".` : ""}` },
  async execute({ filters, renter, sites, policy }) {
    await change(async (ctx) => {
      if (filters) await writeSettings(ctx.storage, "filters", filters);
      if (renter) await writeSettings(ctx.storage, "renter", renter);
      if (sites) await writeSettings(ctx.storage, "sites", { sites });
      if (policy) await writeSettings(ctx.storage, "policy", policy);
    });
    // Look at the known ads again with the new filters.
    const changed = await change((ctx) => refilter(ctx));
    return { saved: Object.keys({ ...(filters && { filters }), ...(renter && { renter }), ...(sites && { sites }), ...(policy && { policy }) }), listings_changed: changed };
  },
});
