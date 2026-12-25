// When the daily run is due. A time that passed while the computer slept is made up for later.
const HOUR = 3_600_000;
export const MAX_TRIES = 4;

/** "06:30" or "06:30, 12:00, 18:00", in the computer's own time zone. */
export function runTimes(text = process.env.APARTMENT_RUN_AT || "06:30"): string[] {
  const times = text.split(",").map((t) => t.trim()).filter(Boolean).map((t) => t.padStart(5, "0"));
  const wrong = times.filter((t) => !/^([01]\d|2[0-3]):[0-5]\d$/.test(t));
  if (wrong.length || !times.length) throw new Error(`APARTMENT_RUN_AT must look like 06:30 or 06:30,18:00, not "${text}".`);
  return [...new Set(times)].sort();
}

const at = (day: Date, time: string, plusDays = 0) => new Date(day.getFullYear(), day.getMonth(), day.getDate() + plusDays, Number(time.slice(0, 2)), Number(time.slice(3)));

export const nextTime = (now: Date, times: string[]): Date => [0, 1].flatMap((d) => times.map((t) => at(now, t, d))).find((s) => s > now)!;

export interface Try {
  slot: string;
  started: string;
  ok?: boolean;
  retry_at?: string;
}

/** The scheduled time that still needs a run, or nothing. `since`: when the search was first ready to run. */
export function due(now: Date, times: string[], since: Date, tries: Try[]): string | undefined {
  const slot = [-1, 0].flatMap((d) => times.map((t) => at(now, t, d))).filter((s) => s <= now).at(-1);
  if (!slot || slot <= since) return undefined;
  const id = slot.toISOString();
  const mine = tries.filter((t) => t.slot === id);
  if (mine.some((t) => t.ok) || mine.length >= MAX_TRIES) return undefined;
  const last = mine.at(-1);
  if (last && now < new Date(last.retry_at ?? new Date(last.started).getTime() + HOUR)) return undefined;
  return id;
}
