import YAML from "yaml";
import { overview } from "../../../agent/lib/claude/runs";

export const dynamic = "force-dynamic";

/** What the Agent page shows. Reading only: clicks go through server actions. */
export async function GET() {
  const o = await overview();
  return Response.json({ ...o, pending: o.pending.map(({ input, ...p }) => ({ ...p, details: YAML.stringify(input) })) });
}
