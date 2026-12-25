import { defineSchedule } from "eve/schedules";

// Nobody watches this session. Tools that need the person's confirmation fail in it, on purpose.
// Both values are read when the app is built (npm start rebuilds when they change).
export default defineSchedule({
  cron: process.env.APARTMENT_CRON || "30 6 * * *",
  timezone: process.env.APARTMENT_TIMEZONE || "Europe/Berlin",
  content: "Run the daily apartment run now: load the apartment-daily skill and follow it from start to finish. Nobody is watching this session, so do not ask questions.",
});
