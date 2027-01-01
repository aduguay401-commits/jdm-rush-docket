import "server-only";
import { normalizeJapanStockInventoryRow, type JapanStockInventoryRow } from "@/lib/inventory/japanStock";
import { mentionsSource } from "@/lib/pipeline/sourcePrivacy";
import { stockPhotoRef } from "./weeklyPhotos";
import { matchesModel } from "./rank";
import type { Search } from "./weeklyTypes";

// Only these fields cross the boundary. The collector accepts no customer data,
// destination, price ceiling, free text, remote URLs or arbitrary search filters.
export async function targetedStock(search: Search, yearMax: number, refresh: boolean) {
  const url = new URL(process.env.WEEKLY_TARGET_URL ?? "");
  const key = process.env.WEEKLY_TARGET_KEY?.trim();
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash ||
      url.pathname !== "/weekly/targeted-search" || !key || key.length < 32 ||
      key === process.env.WEEKLY_ASNET_KEY?.trim())
    throw new Error("Targeted search unavailable");
  const query = {
    make: search.make.trim().toUpperCase(), model: search.model.trim().toUpperCase(),
    year_max: yearMax, refresh,
  };
  const started = Date.now();
  const res = await fetch(url.href, {
    method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(90000),
    headers: { "Content-Type": "application/json", "X-API-Key": key },
    body: JSON.stringify(query),
  });
  if (res.status !== 200) throw new Error("Targeted search unavailable");
  const data = await res.json();
  const verified = Date.parse(data?.verified_at);
  // The initial pass may share a recent identical search. Rechecks must be live.
  if (!data || data.complete !== true || data.error || data.partial ||
      !Number.isFinite(verified) || verified > Date.now() + 5000 ||
      verified < started - (refresh ? 5000 : 300000) ||
      data.query?.make !== query.make || data.query?.model !== query.model ||
      data.query?.refresh !== refresh || data.query?.year_max !== yearMax ||
      !Array.isArray(data.results) || data.count !== data.results.length || data.count > 10)
    throw new Error("Incomplete targeted search");
  const seen = new Set<string>();
  const rows: JapanStockInventoryRow[] = [];
  for (const item of data.results) {
    const extra = item?.alternates ?? [];
    if (!item?.ref || stockPhotoRef(item.photo) !== item.ref || seen.has(item.ref) ||
        !Array.isArray(extra) || extra.length > 2 ||
        extra.some(url => stockPhotoRef(url) !== item.ref) ||
        new Set([item.photo, ...extra]).size !== extra.length + 1 ||
        typeof item.make !== "string" || typeof item.model !== "string" || !matchesModel(query, item) ||
        !Number.isSafeInteger(item.year) || item.year < 1900 || item.year >= yearMax ||
        !Number.isSafeInteger(item.jpy_fob_price) || item.jpy_fob_price <= 0 ||
        !["full-duty", "duty-free"].includes(item.duty_type) ||
        [item.make, item.model, item.transmission, item.drivetrain, item.ext_color, item.auction_grade]
          .some(v => v != null && (typeof v !== "string" || mentionsSource(v))))
      throw new Error("Unverified targeted listing");
    seen.add(item.ref);
    const row = normalizeJapanStockInventoryRow({
      ref: item.ref, make: item.make, model: item.model, year: item.year,
      url: "private", images: [item.photo, ...extra], duty_type: item.duty_type,
      jpy_fob_price: item.jpy_fob_price, mileage_km: item.mileage_km,
      transmission: item.transmission, drivetrain: item.drivetrain,
      ext_color: item.ext_color, auction_grade: item.auction_grade,
    });
    if (!row) throw new Error("Incomplete targeted listing");
    rows.push(row);
  }
  return rows;
}
