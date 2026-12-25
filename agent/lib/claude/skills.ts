import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const dir = path.join(/* turbopackIgnore: true */ process.cwd(), "agent", "skills");

/** agent/skills/<name>.md: a description in the front matter, the procedure below it. */
export const skills = () =>
  readdirSync(dir).filter((f) => f.endsWith(".md")).sort().map((file) => {
    const [, head = "", text = ""] = readFileSync(path.join(dir, file), "utf8").match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/) ?? [];
    return { name: file.slice(0, -3), description: head.match(/^description:\s*(.*)$/m)?.[1] ?? "", text: text.trim() };
  });
