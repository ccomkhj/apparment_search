import { z } from "zod";
import { change, view, writeSettings, type Context } from "../lib/core/context";
import { filtersSchema, policySchema, renterSchema, sitesSchema } from "../lib/core/settings";
import { refilter } from "../lib/listings";
import { defineTool } from "../lib/tool";

const input = z.object({
  filters: filtersSchema.optional(),
  renter: renterSchema.optional(),
  // unwrap: with its default, a section nobody mentioned would arrive as an empty list and wipe the sites.
  sites: sitesSchema.shape.sites.unwrap().optional(),
  policy: policySchema.optional(),
});

const shown = (v: unknown): string => (v == null || v === "" || (Array.isArray(v) && !v.length) ? "nothing" : typeof v === "object" ? JSON.stringify(v) : String(v));
/** "size_sqm min: 50 → 55", one line for everything that will be different. */
function differences(before: any, after: any, name = ""): string[] {
  if (JSON.stringify(before) === JSON.stringify(after)) return [];
  const plain = (v: unknown) => typeof v === "object" && v !== null && !Array.isArray(v);
  if (plain(before) && plain(after)) return [...new Set([...Object.keys(before), ...Object.keys(after)])].flatMap((k) => differences(before[k], after[k], `${name} ${k}`.trim()));
  return shown(before) === shown(after) ? [] : [`${name.replace(/_/g, " ")}: ${shown(before)} → ${shown(after)}`];
}
const current = (ctx: Context) => ({ filters: ctx.filters, renter: ctx.renter, sites: ctx.sites, policy: ctx.policy });

export default defineTool({
  description: "Save what the person decided in the interview. Pass each changed section complete, as apartment_context returned it plus the changes: a section replaces the old one. Leave out sections that stay as they are. The person confirms every call, so it does not exist in a scheduled run.",
  inputSchema: input,
  confirm: ({ input }) =>
    view((ctx) => {
      const before = current(ctx);
      const lines = (Object.keys(input) as (keyof typeof before)[]).filter((k) => input[k]).flatMap((k) => differences(before[k], input[k], k));
      return lines.length ? `Save this?\n\n${lines.join("\n")}` : "Save the settings again? Nothing changes.";
    }),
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
