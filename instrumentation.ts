/** The clock of the daily run ticks inside the running app (npm start), not while developing. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV !== "production") return;
  (await import("./agent/lib/claude/runs")).startClock();
}
