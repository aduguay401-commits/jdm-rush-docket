import { weeklyDestination } from "@/lib/nurture/weeklyInventory";
import { containsPrivate } from "@/lib/pipeline/sourcePrivacy";
import type { Search } from "@/lib/nurture/weeklyTypes";

export function parseSearch(
  input: unknown,
): (Search & { notes?: string }) | null {
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    containsPrivate(input)
  )
    return null;
  const values: Record<string, number | string> = {};
  for (const [key, v] of Object.entries(input)) {
    if (
      [
        "make",
        "model",
        "destination",
        "trim",
        "colour",
        "engine",
        "drivetrain",
        "transmission",
        "notes",
      ].includes(key)
    ) {
      if (
        typeof v !== "string" ||
        !v.trim() ||
        v.length > (key === "notes" ? 500 : 90) ||
        /[\p{Cc}<>]/u.test(v)
      )
        return null;
      values[key] = v.trim();
    } else if (
      [
        "minYear",
        "maxYear",
        "preferredYear",
        "maxKm",
        "minGrade",
        "maxCad",
        "targetCad",
      ].includes(key)
    ) {
      if (
        typeof v !== "number" ||
        !Number.isFinite(v) ||
        v <= 0 ||
        v > 10000000
      )
        return null;
      if (
        key.endsWith("Year") &&
        (!Number.isInteger(v) || v < 1900 || v > new Date().getFullYear())
      )
        return null;
      if (key === "minGrade" && (v > 6 || !Number.isInteger(v * 2)))
        return null;
      values[key] = v;
    } else return null;
  }
  const { make, model, destination } = values;
  if (
    typeof make !== "string" ||
    typeof model !== "string" ||
    typeof destination !== "string" ||
    !weeklyDestination(destination) ||
    values.minYear > values.maxYear ||
    values.targetCad > values.maxCad
  )
    return null;
  return { ...values, make, model, destination };
}
