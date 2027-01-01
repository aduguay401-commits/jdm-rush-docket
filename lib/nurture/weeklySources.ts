import "server-only";
import { inventoryMode } from "./deliveryConfig.mjs";

export type SearchSource = "asnet" | "beforward" | "combined" | "catalog";

// Only the primary inventory adapter can mark an upstream outage. Local pricing,
// consent, photo policy and transport errors must never start another search.
export class PrimaryUnavailable extends Error {
  constructor() { super("Primary inventory unavailable"); }
}

export async function withWeeklySource<T>(
  run: (source: SearchSource, fallback: boolean) => Promise<T>,
): Promise<T> {
  const mode = inventoryMode(process.env);
  if (!mode) throw new Error("Invalid inventory mode");
  if (mode !== "automatic") return run(mode, false);
  try {
    return await run("asnet", false);
  } catch (error) {
    if (!(error instanceof PrimaryUnavailable)) throw error;
    // Repeat the entire lookup, including any availability recheck. Never
    // substitute a different source between passes or retry mail dispatch.
    console.warn("Weekly search switching to backup after primary outage");
    return run("beforward", true);
  }
}
