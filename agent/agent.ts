import { defineAgent } from "eve";

export default defineAgent({
  // An AI Gateway model id. Change it with `npx eve set model <id>`.
  model: "anthropic/claude-opus-5.5",
  reasoning: "medium",
  modelContextWindowTokens: 200_000,
  // No shell and no file tools: the agent acts through ./tools and the browser connection only.
  defaultTools: false,
});
