import "server-only";

export const JAPAN_STOCK_INVENTORY_URL =
  process.env.NEXT_PUBLIC_INVENTORY_JSON_URL ??
  "https://pub-bdd20802389040418fff72581ee2390d.r2.dev/inventory.json";

export interface JapanStockInventoryRow {
  ref: string;
  url: string;
  year: number;
  make: string;
  model: string;
  transmission: string | null;
  drivetrain: string | null;
  fuel: string | null;
  images: unknown[];
  jpy_fob_price: number;
  engine_size_cc: string | null;
  steering: string | null;
  ext_color: string | null;
  auction_grade: string | null;
  registration_year_month: string | null;
  manufacture_year_month: string | null;
  duty_type: string;
  priority: number | null;
  mileage_km: number | null;
  score: number | null;
  specs?: unknown;
}

export type JapanStockInventory = JapanStockInventoryRow[];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : null;
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function asNullableString(value: unknown): string | null {
  if (value == null) return null;
  return asString(value);
}

function asNullableNumber(value: unknown): number | null {
  if (value == null) return null;
  return asNumber(value);
}

export function isJapanStockInventoryRow(
  value: unknown,
): value is JapanStockInventoryRow {
  if (!isRecord(value)) return false;

  return (
    asString(value.ref) != null &&
    asString(value.url) != null &&
    asNumber(value.year) != null &&
    asString(value.make) != null &&
    asString(value.model) != null &&
    asNumber(value.jpy_fob_price) != null &&
    asString(value.duty_type) != null
  );
}

export function normalizeJapanStockInventoryRow(
  value: Record<string, unknown>,
): JapanStockInventoryRow | null {
  if (!isJapanStockInventoryRow(value)) return null;

  const images = Array.isArray(value.images) ? value.images : [];

  return {
    ref: value.ref,
    url: value.url,
    year: value.year,
    make: value.make,
    model: value.model,
    transmission: asNullableString(value.transmission),
    drivetrain: asNullableString(value.drivetrain),
    fuel: asNullableString(value.fuel),
    images,
    jpy_fob_price: value.jpy_fob_price,
    engine_size_cc: asNullableString(value.engine_size_cc),
    steering: asNullableString(value.steering),
    ext_color: asNullableString(value.ext_color),
    auction_grade: asNullableString(value.auction_grade),
    registration_year_month: asNullableString(value.registration_year_month),
    manufacture_year_month: asNullableString(value.manufacture_year_month),
    duty_type: value.duty_type,
    priority: asNullableNumber(value.priority),
    mileage_km: asNullableNumber(value.mileage_km),
    score: asNullableNumber(value.score),
    ...(Object.prototype.hasOwnProperty.call(value, "specs")
      ? { specs: value.specs }
      : {}),
  };
}

export const WEEKLY_STOCK_AGE = 72 * 3600000;

async function readStock(strict: boolean, weekly: boolean) {
  const url = !weekly ? JAPAN_STOCK_INVENTORY_URL :
    process.env.WEEKLY_STOCK_URL || JAPAN_STOCK_INVENTORY_URL;
  const dedicated = weekly && !!process.env.WEEKLY_STOCK_URL;
  if (dedicated) {
    const source = new URL(url);
    const fixture = process.env.DEV_MODE === "true" && source.hostname === "127.0.0.1";
    if ((!fixture && source.protocol !== "https:") || source.username || source.password ||
        source.search || source.hash || source.pathname !== "/weekly/inventory.json" ||
        url === JAPAN_STOCK_INVENTORY_URL)
      throw new Error("Invalid weekly stock configuration");
  }
  const res = await fetch(url, {
    cache: "no-store",
    ...(strict ? { signal: AbortSignal.timeout(30000), redirect: "error" as const } : {}),
  });

  if (!res.ok || (strict && res.status === 206)) {
    throw new Error(
      `Failed to fetch Japan Stock inventory: ${res.status} ${res.statusText}`,
    );
  }

  const data: unknown = await res.json();
  if (!Array.isArray(data)) {
    throw new Error("Japan Stock inventory is not an array");
  }

  // Republishing an old or merged catalog must never renew its listings.
  let oldest = Infinity;
  if (weekly) {
    const now = Date.now();
    const modified = Date.parse(res.headers.get("last-modified") ?? "");
    if (!Number.isFinite(modified) || modified > now)
      throw new Error("Japan Stock freshness unverified");
    oldest = modified;
    const seenRefs = new Set<string>();
    // The publisher refuses to replace the last successful export below 500.
    if (dedicated && data.length < 500) throw new Error("Partial weekly stock feed");
    for (const item of data) {
      const ref = isRecord(item) ? asString(item.ref)?.toUpperCase() : null;
      if (strict && (!ref || seenRefs.has(ref))) throw new Error("Unverified stock reference");
      if (ref) seenRefs.add(ref);
      const photo = isRecord(item) && Array.isArray(item.images) ? item.images[0] : null;
      if (dedicated && (!isRecord(item) || !Number.isInteger(item.year) ||
          !Number.isInteger(item.jpy_fob_price) || Number(item.jpy_fob_price) <= 0 ||
          !asString(isRecord(photo) ? photo.src : photo)))
        throw new Error("Incomplete weekly stock row");
      const seen = isRecord(item) && typeof item.verified_at === "string" ? Date.parse(item.verified_at) : NaN;
      if (!Number.isFinite(seen) || seen > now)
        throw new Error("Listing freshness unverified");
      oldest = Math.min(oldest, seen);
    }
  }
  const rows = data
    .filter(isRecord)
    .map((row) => normalizeJapanStockInventoryRow(row))
    .filter((row): row is JapanStockInventoryRow => row != null);
  if (strict && rows.length !== data.length) throw new Error("Incomplete Japan Stock inventory");
  return { rows, oldest };
}

export async function fetchJapanStockInventory(strict = false, maxAgeMs?: number): Promise<JapanStockInventory> {
  const { rows, oldest } = await readStock(strict, maxAgeMs !== undefined);
  if (maxAgeMs !== undefined && Date.now() - oldest > maxAgeMs)
    throw new Error("Listing freshness unverified");
  return rows;
}

export type StockHealth =
  | { state: "fresh" | "stale"; count: number; verifiedAt: number; expiresAt: number }
  | { state: "unavailable" | "unconfigured" };

// Only return aggregate information. Never expose the feed URL or listing data.
export async function weeklyStockHealth(): Promise<StockHealth> {
  if (!process.env.WEEKLY_STOCK_URL) return { state: "unconfigured" };
  try {
    const { rows, oldest } = await readStock(true, true);
    const expiresAt = oldest + WEEKLY_STOCK_AGE;
    return { state: Date.now() > expiresAt ? "stale" : "fresh",
      count: rows.length, verifiedAt: oldest, expiresAt };
  } catch {
    return { state: "unavailable" };
  }
}
