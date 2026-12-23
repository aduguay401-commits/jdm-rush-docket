import "server-only";

import {
  fetchJapanStockInventory,
  type JapanStockInventoryRow,
} from "@/lib/inventory/japanStock";
import {
  calculateImportCost,
  classifyVehicleType,
  normalizeDestinationCity,
  type DestinationCity,
  type DutyType,
} from "@/lib/importCalculator";
import { fetchJPYtoCAD } from "@/lib/exchangeRate";
import type { Listing, Search } from "@/lib/nurture/weeklyTypes";

// ── Eligibility ───────────────────────────────────────────────────────────────
// Quebec: 25 full calendar years. All other Canadian destinations: 15 years.
// "Full years" means the vehicle's model year must be <= (current year - offset).

function eligibilityCutoff(dest: DestinationCity): number {
  const offset = dest === "montreal-qc" ? 25 : 15;
  return new Date().getFullYear() - offset;
}

function checkEligible(year: number, dest: DestinationCity): boolean {
  // A model year alone cannot establish the month of manufacture.
  return Number.isInteger(year) && year >= 1900 && year < eligibilityCutoff(dest);
}

// Only customer-safe, explicitly approved CDN origins can appear in mail.
function approvedPhoto(value?: string) {
  if (!value || !URL.canParse(value)) return undefined;
  const u = new URL(value);
  return u.protocol === "https:" && !u.username && !u.password && !u.search &&
    !/(^|\.)asnet2?\.com$/i.test(u.hostname) &&
    process.env.WEEKLY_PHOTO_ORIGINS?.split(",").map(s=>s.trim()).includes(u.origin)
    ? value : undefined;
}

function transmission(value: string) {
  const key = value.trim().toLowerCase();
  return key === "manual" ? "mt" : key === "automatic" ? "at" : key;
}

// ── Shared estimate helper ────────────────────────────────────────────────────

function computeDelivered(
  priceJpy: number,
  dutyType: DutyType,
  model: string,
  dest: DestinationCity,
  exchangeRate: number,
): number {
  const bd = calculateImportCost({
    vehiclePriceJPY: priceJpy,
    destinationCity: dest,
    vehicleType: classifyVehicleType(model),
    dutyType,
    exchangeRate,
  });
  return Math.round(bd.totalDeliveredCAD);
}

// ── JapanStock source ─────────────────────────────────────────────────────────

function matchesSearch(
  row: JapanStockInventoryRow,
  search: Search,
): boolean {
  const makeLow = row.make.trim().toLowerCase();
  const searchMakeLow = search.make.trim().toLowerCase();
  if (makeLow !== searchMakeLow) return false;

  const modelLow = row.model.trim().toLowerCase();
  const searchModelLow = search.model.trim().toLowerCase();
  if (
    !modelLow.includes(searchModelLow) &&
    !searchModelLow.includes(modelLow)
  ) {
    return false;
  }

  if (search.transmission) {
    const trans = (row.transmission ?? "").toLowerCase();
    if (trans && transmission(trans) !== transmission(search.transmission)) {
      return false;
    }
  }

  return true;
}

function photoFromJapanStockRow(row: JapanStockInventoryRow): string | undefined {

  const images = row.images as unknown[];
  if (!Array.isArray(images) || images.length === 0) return undefined;
  const first = images[0];
  if (typeof first === "string" && first.trim().length > 0) return first.trim();
  if (typeof first === "object" && first !== null) {
    const obj = first as Record<string, unknown>;
    const url = obj.card ?? obj.url ?? obj.src ?? obj.href;
    if (typeof url === "string" && url.trim().length > 0) return url.trim();
  }
  return undefined;
}

function gradeToNumber(raw: string | null): number | undefined {
  if (!raw) return undefined;
  const n = parseFloat(raw.trim());
  return Number.isFinite(n) ? n : undefined;
}

function japanStockToListing(
  row: JapanStockInventoryRow,
  dest: DestinationCity,
  exchangeRate: number,
  fxDate: string,
  search: Search,
): Listing {
  const dutyType: DutyType =
    row.duty_type === "duty-free" ? "duty-free" : "full-duty";
  const photoUrl = approvedPhoto(photoFromJapanStockRow(row));
  const specs = row.specs && typeof row.specs === "object" ? row.specs as Record<string,unknown> : {};
  return {
    trim: typeof specs.trim === "string" ? specs.trim : undefined,
    chassis: typeof specs.chassis === "string" ? specs.chassis : undefined,
    source: "japan_stock",
    ref: row.ref,
    year: row.year,
    make: row.make,
    model: row.model,
    transmission: row.transmission ?? undefined,
    colour: row.ext_color ?? undefined,
    km: row.mileage_km ?? undefined,
    condition: gradeToNumber(row.auction_grade),
    available: true,
    eligible: checkEligible(row.year, dest),
    destination: search.destination,
    deliveredCad: computeDelivered(
      row.jpy_fob_price,
      dutyType,
      row.model,
      dest,
      exchangeRate,
    ),
    basis: `Vehicle, freight, import fees, GST and delivery · JPY/CAD ${exchangeRate.toFixed(6)} (${fxDate})`,
    photoUrl,
    photoAllowed: !!photoUrl,
  };
}

async function fetchJapanStockListings(
  search: Search,
  dest: DestinationCity,
  exchangeRate: number,
  fxDate: string,
): Promise<Listing[]> {
  const rows = await fetchJapanStockInventory();
  return rows
    .filter((row) => row.jpy_fob_price > 0 && matchesSearch(row, search))
    .map((row) => japanStockToListing(row, dest, exchangeRate, fxDate, search));
}

// ── ASNET source ──────────────────────────────────────────────────────────────
// The ASNET bot exposes POST {base}/search with X-API-Key auth.
// Payload fields: make, model, year_max, listing_type, max_pages.
// Results: corner_id, auction_count, exhibition_number, year (era or 4-digit),
//          maker (make\nmodel\nnotes), model_code, mileage, color, transmission,
//          rating, start_price (thousands of yen), deadline, thumb.

const ERA_BASES: Record<string, number> = { S: 1925, H: 1988, R: 2018 };

function parseAsnetYear(raw: string | undefined): number | null {
  if (!raw) return null;
  const s = raw.trim();
  const first = s[0]?.toUpperCase() ?? "";
  const rest = s.slice(1).trim();
  if (first in ERA_BASES && /^\d+$/.test(rest)) {
    return ERA_BASES[first] + parseInt(rest, 10);
  }
  const n = parseInt(s, 10);
  return n > 1900 && n < 2200 ? n : null;
}

// start_price is in thousands of yen (千円): "1,500" → 1,500,000 yen.
function parseAsnetPrice(raw: string | undefined): number | null {
  if (!raw) return null;
  const lines = raw.split("\n").map((l) => l.trim()).filter(Boolean);
  const first = lines[0] ?? "";
  if (!/^[¥￥]?[\d,]+(?:千円)?$/.test(first)) return null;
  const digits = first.replace(/[^\d]/g, "");
  if (!digits) return null;
  return parseInt(digits, 10) * 1000;
}

// Mileage may be "138千km" (thousands) or "96,000 km" (direct) or just digits.
function parseAsnetMileage(raw: string | undefined): number | null {
  if (!raw) return null;
  const lines = raw.split("\n").map((l) => l.trim()).filter(Boolean);
  const last = lines[lines.length - 1] ?? "";

  const senMatch = last.match(/(\d[\d,]*)\s*千\s*km/i);
  if (senMatch) {
    const n = parseInt(senMatch[1].replace(/,/g, ""), 10);
    return Number.isFinite(n) ? n * 1000 : null;
  }

  const kmMatch = last.match(/(\d[\d,]*)\s*km/i);
  if (kmMatch) {
    const n = parseInt(kmMatch[1].replace(/,/g, ""), 10);
    return n <= 1_500_000 ? n : null;
  }

  // Fallback: digits only, assume thousands (ASNET grid displays 千km).
  const digits = last.replace(/[^\d]/g, "");
  if (!digits) return null;
  const val = parseInt(digits, 10) * 1000;
  return val <= 1_500_000 ? val : null;
}

function parseAsnetGrade(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const n = parseFloat(raw.trim());
  return Number.isFinite(n) ? n : undefined;
}

interface AsnetCar {
  exhibition_number?: string | number;
  year?: string;
  maker?: string;
  model_code?: string;
  mileage?: string;
  color?: string;
  transmission?: string;
  rating?: string;
  start_price?: string;
  thumb?: string;
  [key: string]: unknown;
}

function asnetCarToListing(
  car: AsnetCar,
  dest: DestinationCity,
  exchangeRate: number,
  fxDate: string,
  search: Search,
): Listing | null {
  const keys = [car.corner_id,car.auction_count,car.exhibition_number];
  if (keys.some(k => !["string","number"].includes(typeof k) || !String(k).trim())) return null;
  const ref = keys.join(":");
  if (typeof car.deadline === "string" && /^\d{4}-\d{2}-\d{2}/.test(car.deadline) &&
      Date.parse(car.deadline) <= Date.now()) return null;
  if (car.final_price && /[1-9]/.test(String(car.final_price))) return null;
  const priceJpy = parseAsnetPrice(car.start_price);
  if (!priceJpy || !Number.isSafeInteger(priceJpy)) return null;

  const year = parseAsnetYear(car.year);
  if (year == null) return null;

  const makerLines = (car.maker ?? "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const makeTxt = makerLines[0];
  const modelTxt = makerLines[1];
  if (!makeTxt || !modelTxt) return null;

  if (search.transmission) {
    const trans = (car.transmission ?? "").toLowerCase();
    if (trans && transmission(trans) !== transmission(search.transmission)) {
      return null;
    }
  }

  const photoUrl = approvedPhoto(car.thumb);
  return {
    source: "asnet",
    ref,
    trim: makerLines[2],
    chassis: typeof car.chassis === "string" ? car.chassis : undefined,
    year,
    make: makeTxt,
    model: modelTxt,
    transmission: car.transmission || undefined,
    colour: car.color || undefined,
    km: parseAsnetMileage(car.mileage) ?? undefined,
    condition: parseAsnetGrade(car.rating),
    available: true,
    eligible: checkEligible(year, dest),
    destination: search.destination,
    deliveredCad: computeDelivered(
      priceJpy,
      "full-duty",
      modelTxt,
      dest,
      exchangeRate,
    ),
    basis: `Vehicle, freight, import fees, GST and delivery · JPY/CAD ${exchangeRate.toFixed(6)} (${fxDate})`,
    photoUrl,
    photoAllowed: !!photoUrl,
  };
}

async function fetchAsnetListings(
  search: Search,
  recheck: boolean,
  dest: DestinationCity,
  exchangeRate: number,
  fxDate: string,
): Promise<Listing[]> {
  const baseUrl = (process.env.WEEKLY_ASNET_URL ?? "").trim();
  const apiKey = (process.env.WEEKLY_ASNET_KEY ?? "").trim();

  // Fail closed: no credentials → no ASNET results, no error propagated.
  if (!baseUrl || !apiKey) return [];

  const payload: Record<string, unknown> = {
    make: search.make.toUpperCase(),
    model: search.model.toUpperCase(),
    year_max: eligibilityCutoff(dest),
    listing_type: "as_one_price",
    // The bot caches its last query for 10 min. Expand the second pass so
    // it refreshes the original page as well as checking another page.
    max_pages: recheck ? 2 : 1,
  };

  let resp: Response;
  try {
    resp = await fetch(`${baseUrl.replace(/\/$/, "")}/search`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-Key": apiKey,
      },
      body: JSON.stringify(payload),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(45000),
    });
  } catch {
    // Network outage: fail closed.
    return [];
  }

  if (!resp.ok) return [];

  let body: unknown;
  try {
    body = await resp.json();
  } catch {
    return [];
  }

  if (typeof body !== "object" || body === null) return [];
  const skipped = (body as Record<string, unknown>).skipped_filters;
  if (Array.isArray(skipped) && skipped.length) return [];
  const raw = (body as Record<string, unknown>).results;
  if (!Array.isArray(raw)) return [];

  const listings: Listing[] = [];
  for (const car of raw) {
    if (typeof car !== "object" || car === null) continue;
    const listing = asnetCarToListing(
      car as AsnetCar,
      dest,
      exchangeRate,
      fxDate,
      search,
    );
    if (listing) listings.push(listing);
  }
  return listings;
}

// Respect the existing delivery calculator. Unsupported destinations need a human estimate.
export async function inventory(search: Search, recheck = false): Promise<Listing[]> {
  const dest = normalizeDestinationCity(search.destination);
  if (!dest) {
    throw new Error(
      `weeklyInventory: unrecognized destination "${search.destination}"`,
    );
  }

  const { rate: exchangeRate, date: fxDate } = await fetchJPYtoCAD(true);

  const [jsResult, asnetResult] = await Promise.allSettled([
    fetchJapanStockListings(search, dest, exchangeRate, fxDate),
    fetchAsnetListings(search, recheck, dest, exchangeRate, fxDate),
  ]);

  const jsListings =
    jsResult.status === "fulfilled" ? jsResult.value : [];
  const asnetListings =
    asnetResult.status === "fulfilled" ? asnetResult.value : [];

  return [...jsListings, ...asnetListings];
}
