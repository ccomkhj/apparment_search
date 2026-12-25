import { defineTool } from "../lib/tool";
import { z } from "zod";
import { addByUrl } from "../lib/browser/scan";
import { view } from "../lib/core/context";
import { brief } from "../lib/tooling";

export default defineTool({
  description: "Take in one ad whose link the person gave you: opens it, reads it and checks it against the filters.",
  inputSchema: z.object({ url: z.string() }),
  async execute({ url }) {
    const listing = await addByUrl(url);
    return view((ctx) => ({ ...brief(ctx, ctx.store.get(listing.id)), rejects: listing.match?.rejects ?? [] }));
  },
});
