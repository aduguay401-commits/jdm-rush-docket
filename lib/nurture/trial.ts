import { pilotAddress } from "./pilot";
import { weeklyEnabled } from "./preferences";

export function trialEnabled() {
  return !!pilotAddress() || (weeklyEnabled() && process.env.WEEKLY_TRIALS_ENABLED === "true");
}

// Match finish_free_trial's 09:00 Winnipeg wall time across DST changes.
export function nextFriday(now: Date) {
  const clock = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Winnipeg",
    weekday: "short",
    hour: "2-digit",
    hourCycle: "h23",
  });
  const candidate = new Date(now.getTime() + 72 * 3600000);
  candidate.setUTCMinutes(0, 0, 0);
  if (candidate.getTime() < now.getTime() + 72 * 3600000)
    candidate.setUTCHours(candidate.getUTCHours() + 1);
  for (
    let i = 0;
    i < 192;
    i++, candidate.setUTCHours(candidate.getUTCHours() + 1)
  ) {
    const parts = clock.formatToParts(candidate);
    if (
      parts.some((p) => p.type === "weekday" && p.value === "Fri") &&
      parts.some((p) => p.type === "hour" && p.value === "09")
    )
      return candidate;
  }
  throw Error("No eligible Friday");
}
