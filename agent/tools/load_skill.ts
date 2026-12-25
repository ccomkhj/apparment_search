import { z } from "zod";
import { skills } from "../lib/claude/skills";
import { defineTool } from "../lib/tool";

export default defineTool({
  description: `The instructions for a task. Load the fitting one before you start:\n${skills().map((s) => `- ${s.name}: ${s.description}`).join("\n")}`,
  inputSchema: z.object({ name: z.string() }),
  async execute({ name }) {
    const skill = skills().find((s) => s.name === name);
    if (!skill) throw new Error(`There is no skill called "${name}".`);
    return skill.text;
  },
});
