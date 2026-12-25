import { defineTool } from "../lib/tool";
import { z } from "zod";
import { ask } from "../lib/applications";
import { change } from "../lib/core/context";

export default defineTool({
  description: "Park a listing on a fact only the person knows, such as a required form field. Close the form without sending first. They answer once on the dashboard and every later form reuses it. Returns the answer straight away when it is already known.",
  inputSchema: z.object({ id: z.string(), key: z.string().describe("Short and reusable: has_schufa, not altona_flat_schufa."), question: z.string() }),
  execute: ({ id, key, question }) => change((ctx) => ask(ctx, id, key, question)),
});
