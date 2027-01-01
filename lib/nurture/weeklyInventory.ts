import "server-only";
import { targetedStock } from "./targetedStock";
import { PrimaryUnavailable, withWeeklySource, type SearchSource } from "./weeklySources";

import {
  fetchJapanStockInventory,
  WEEKLY_STOCK_AGE,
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
import { approvedPhoto, registerGalleryPhoto } from "./weeklyPhotos";
import { paintLabel, trimLabel, transmissionCode } from "./listingLabels";
import { matchesModel, matchesTransmission } from "./rank";
import type { Listing, Search } from "@/lib/nurture/weeklyTypes";

// ── Eligibility ───────────────────────────────────────────────────────────────
// Quebec: 25 full calendar years. All other Canadian destinations: 15 years.
// "Full years" means the vehicle's model year must be < (current year - offset).

function eligibilityCutoff(dest: DestinationCity): number {
  const offset = dest === "montreal-qc" ? 25 : 15;
  const year = new Intl.DateTimeFormat("en", { timeZone: "America/Winnipeg", year: "numeric" }).format();
  return Number(year) - offset;
}

function checkEligible(year: number, dest: DestinationCity): boolean {
  // A model year alone cannot establish the month of manufacture.
  return Number.isInteger(year) && year >= 1900 && year < eligibilityCutoff(dest);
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
  return Math.ceil(bd.totalDeliveredCAD);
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
    if (trans && !matchesTransmission(search.transmission, trans)) {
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
    const url = obj.src ?? obj.card ?? obj.url ?? obj.href;
    if (typeof url === "string" && url.trim().length > 0) return url.trim();
  }
  return undefined;
}

function gradeToNumber(raw: string | null): number | undefined {
  if (!raw) return undefined;
  const n = Number(raw.trim());
  return n > 0 && n <= 10 ? n : undefined;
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
    drivetrain: row.drivetrain ?? undefined,
    engine: typeof specs.engine === "string" ? specs.engine : undefined,
    trim: typeof specs.trim === "string" ? trimLabel(specs.trim) : undefined,
    chassis: typeof specs.chassis === "string" ? specs.chassis : undefined,
    source: "japan_stock",
    ref: row.ref,
    year: row.year,
    make: row.make,
    model: row.model,
    transmission: row.transmission ?? undefined,
    colour: paintLabel(row.ext_color ?? undefined),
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
  strict: boolean,
  targeted: boolean,
  recheck: boolean,
): Promise<Listing[]> {
  const rows = targeted
    ? await targetedStock(search, eligibilityCutoff(dest), recheck)
    : await fetchJapanStockInventory(strict, WEEKLY_STOCK_AGE);
  return rows
    .filter((row) => row.jpy_fob_price > 0 && (targeted
      ? matchesModel(search, row) && (!search.transmission || matchesTransmission(search.transmission, row.transmission ?? undefined))
      : matchesSearch(row, search)))
    .map((row) => {
      const listing = japanStockToListing(row, dest, exchangeRate, fxDate, search);
      const alternates = row.images.slice(1, 3)
        .map(image => photoFromJapanStockRow({ ...row, images: [image] }))
        .filter((url): url is string => !!url);
      registerGalleryPhoto(listing, photoFromJapanStockRow(row), alternates);
      return listing;
    });
}

// ── ASNET source ──────────────────────────────────────────────────────────────
// The ASNET bot exposes POST {base}/search with X-API-Key auth.
// Payload fields: make, model, year_max, listing_type, max_pages.
// Results: corner_id, auction_count, exhibition_number, year (era or 4-digit),
//          maker (make\nmodel\nnotes), model_code, mileage, color, transmission,
//          rating, start_price (thousands of yen), deadline, thumb.

// Explicit dropdown labels from asnet-research-bot/src/asnet.py. Match the
// returned row, never assume it is the requested model just because the bot
// selected a similar dropdown option. Preserve body variants (Sambar vs Truck).
const makers: Record<string, string> = {
  "TOYOTA": "トヨタ", "NISSAN": "日産", "HONDA": "ホンダ", "MAZDA": "マツダ", "MITSUBISHI": "三菱",
  "SUBARU": "スバル", "SUZUKI": "スズキ", "DAIHATSU": "ダイハツ", "ISUZU": "いすゞ", "LEXUS": "レクサス",
  "MITSUOKA": "ミツオカ", "HINO": "日野", "EUNOS": "ユーノス", "UD": "日産ディーゼル", "NISSAN DIESEL": "日産ディーゼル",
  "FUSO": "三菱ふそう", "MITSUBISHI FUSO": "三菱ふそう", "AUDI": "アウディ", "BMW": "ＢＭＷ", "ALPINA": "ＢＭＷアルピナ",
  "BMW ALPINA": "ＢＭＷアルピナ", "MERCEDES-BENZ": "メルセデス・ベンツ", "MERCEDES BENZ": "メルセデス・ベンツ",
  "MERCEDES": "メルセデス・ベンツ", "BENZ": "メルセデス・ベンツ", "MERCEDES-AMG": "メルセデスＡＭＧ",
  "MERCEDES AMG": "メルセデスＡＭＧ", "AMG": "ＡＭＧ", "MAYBACH": "マイバッハ", "SMART": "スマート",
  "VOLKSWAGEN": "フォルクスワーゲン", "VW": "フォルクスワーゲン", "PORSCHE": "ポルシェ", "RUF": "ルーフ", "OPEL": "オペル",
  "MINI": "ＭＩＮＩ", "VOLVO": "ボルボ", "SAAB": "サーブ", "LAND ROVER": "ランドローバー", "LANDROVER": "ランドローバー",
  "RANGE ROVER": "ランドローバー", "JAGUAR": "ジャガー", "DAIMLER": "デイムラー", "BENTLEY": "ベントレー",
  "ROLLS-ROYCE": "ロールスロイス", "ROLLS ROYCE": "ロールスロイス", "ASTON MARTIN": "アストンマーティン", "LOTUS": "ロータス",
  "MCLAREN": "マクラーレン", "ROVER": "ローバー", "MG": "ＭＧ", "TVR": "ＴＶＲ", "CATERHAM": "ケータハム",
  "MORGAN": "モーガン", "TRIUMPH": "トライアンフ", "AUSTIN": "オースチン", "FERRARI": "フェラーリ",
  "LAMBORGHINI": "ランボルギーニ", "MASERATI": "マセラティ", "ALFA ROMEO": "アルファロメオ", "ALFAROMEO": "アルファロメオ",
  "FIAT": "フィアット", "ABARTH": "フィアット", "LANCIA": "ランチア", "PEUGEOT": "プジョー", "CITROEN": "シトロエン",
  "RENAULT": "ルノー", "DS": "ＤＳオートモービル", "FORD": "フォード", "CHEVROLET": "シボレー", "CHEVY": "シボレー",
  "CADILLAC": "キャデラック", "CHRYSLER": "クライスラー", "JEEP": "クライスラー・ジープ", "DODGE": "ダッジ", "GMC": "ＧＭＣ",
  "HUMMER": "ハマー", "LINCOLN": "リンカーン", "BUICK": "ビュイック", "PONTIAC": "ポンテアック", "TESLA": "テスラ",
  "HYUNDAI": "ヒュンダイ", "KIA": "起亜",
};
const models: Record<string, string> = {
  "HONDA ACTY": "アクティ", "HONDA VAMOS": "バモス", "HONDA N-VAN": "N-VAN", "HONDA N-BOX": "N-BOX",
  "HONDA BEAT": "ビート", "HONDA S660": "S660", "HONDA CIVIC": "シビック", "HONDA INTEGRA": "インテグラ",
  "HONDA NSX": "NSX", "HONDA S2000": "S2000", "HONDA FIT": "フィット", "HONDA STEPWGN": "ステップワゴン",
  "HONDA ODYSSEY": "オデッセイ", "SUZUKI EVERY": "エブリイ", "SUZUKI CARRY": "キャリイ", "SUZUKI JIMNY": "ジムニー",
  "SUZUKI ALTO": "アルト", "SUZUKI WAGON R": "ワゴンR", "SUZUKI CAPPUCCINO": "カプチーノ",
  "SUZUKI SWIFT": "スイフト", "SUZUKI HUSTLER": "ハスラー", "SUZUKI SPACIA": "スペーシア",
  "DAIHATSU HIJET": "ハイゼット", "DAIHATSU ATRAI": "アトレー", "DAIHATSU COPEN": "コペン",
  "DAIHATSU MIRA": "ミラ", "DAIHATSU MOVE": "ムーヴ", "DAIHATSU TANTO": "タント", "SUBARU SAMBAR": "サンバー",
  "SUBARU IMPREZA": "インプレッサ", "SUBARU WRX": "WRX", "SUBARU LEGACY": "レガシィ",
  "SUBARU FORESTER": "フォレスター", "SUBARU BRZ": "BRZ", "MITSUBISHI MINICAB": "ミニキャブ",
  "MITSUBISHI PAJERO": "パジェロ", "MITSUBISHI PAJERO MINI": "パジェロミニ", "MITSUBISHI DELICA": "デリカ",
  "MITSUBISHI LANCER": "ランサー", "MITSUBISHI GTO": "GTO", "MITSUBISHI EK WAGON": "eKワゴン",
  "TOYOTA HIACE": "ハイエース", "TOYOTA SUPRA": "スープラ", "TOYOTA LAND CRUISER": "ランドクルーザー",
  "TOYOTA LAND CRUISER PRADO": "ランドクルーザープラド", "TOYOTA CROWN": "クラウン", "TOYOTA CHASER": "チェイサー",
  "TOYOTA MARK II": "マークII", "TOYOTA ARISTO": "アリスト", "TOYOTA SOARER": "ソアラ",
  "TOYOTA CELICA": "セリカ", "TOYOTA MR2": "MR2", "TOYOTA 86": "86", "TOYOTA COROLLA": "カローラ",
  "TOYOTA ALPHARD": "アルファード", "TOYOTA PRIUS": "プリウス", "TOYOTA TOWN ACE": "タウンエース",
  "TOYOTA LITE ACE": "ライトエース", "NISSAN SKYLINE": "スカイライン", "NISSAN GT-R": "GT-R",
  "NISSAN SILVIA": "シルビア", "NISSAN FAIRLADY Z": "フェアレディZ", "NISSAN 180SX": "180SX",
  "NISSAN MARCH": "マーチ", "NISSAN CLIPPER": "クリッパー", "NISSAN ELGRAND": "エルグランド",
  "NISSAN LAUREL": "ローレル", "NISSAN CEDRIC": "セドリック", "NISSAN STAGEA": "ステージア",
  "NISSAN CUBE": "キューブ", "NISSAN PAO": "パオ", "NISSAN FIGARO": "フィガロ", "MAZDA RX-7": "RX-7",
  "MAZDA RX-8": "RX-8", "MAZDA ROADSTER": "ロードスター", "MAZDA MX-5": "ロードスター", "MAZDA SCRUM": "スクラム",
  "MAZDA BONGO": "ボンゴ", "MAZDA DEMIO": "デミオ",
};
const bodies: Record<string, string> = {
  "VAN": "バン", "TRUCK": "トラック", "TRUCKS": "トラック", "WAGON": "ワゴン", "DIAS": "ディアス", "TRY": "トライ",
  "CARGO": "カーゴ", "PICKUP": "ピックアップ", "COUPE": "クーペ", "SEDAN": "セダン", "TOURING": "ツーリング",
  "SPORT": "スポーツ", "SPORTS": "スポーツ", "HYBRID": "ハイブリッド", "CUSTOM": "カスタム",
};

function verifiedLabel(search: Search, make: string, model: string): boolean {
  const normalize = (v: string) => v.normalize("NFKC").toUpperCase().replace(/[\s_-]+/g, "");
  const matches = (actual: string, requested: string, translated?: string) =>
    normalize(actual) === normalize(requested) || (!!translated && normalize(actual) === normalize(translated));
  const brand = search.make.trim().toUpperCase();
  if (!matches(make, brand, makers[brand])) return false;
  const requested = search.model.trim().toUpperCase().replace(/\s+/g, " ");
  const key = brand + " " + requested;
  if (matches(model, requested, models[key])) return true;
  const base = Object.keys(models).filter(name => key.startsWith(name + " ")).sort((a,b) => b.length - a.length)[0];
  if (!base) return false;
  const suffix = key.slice(base.length + 1).split(" ").map(word => bodies[word]);
  return suffix.every(Boolean) && normalize(model) === normalize(models[base] + suffix.join(""));
}

const ERA_BASES: Record<string, number> = { S: 1925, H: 1988, R: 2018 };

function parseAsnetYear(raw: string | undefined): number | null {
  if (!raw) return null;
  const s = raw.trim();
  const first = s[0]?.toUpperCase() ?? "";
  const rest = s.slice(1).trim();
  if (first in ERA_BASES && /^\d+$/.test(rest)) {
    return ERA_BASES[first] + parseInt(rest, 10);
  }
  if (!/^\d{4}$/.test(s)) return null;
  const n = Number(s);
  return n > 1900 && n < 2200 ? n : null;
}

// start_price is in thousands of yen (千円): "1,500" → 1,500,000 yen.
function parseAsnetPrice(raw: string | undefined): number | null {
  if (!raw) return null;
  const lines = raw.split("\n").map((l) => l.trim()).filter(Boolean);
  const first = lines[0] ?? "";
  if (!/^[¥￥]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:千円)?$/.test(first)) return null;
  const digits = first.replace(/[^\d]/g, "");
  if (!digits) return null;
  return parseInt(digits, 10) * 1000;
}

// Mileage may be "138千km" (thousands) or "96,000 km" (direct) or just digits.
function parseAsnetMileage(raw: string | undefined): number | null {
  if (!raw) return null;
  const lines = raw.split("\n").map((l) => l.trim()).filter(Boolean);
  const last = lines[lines.length - 1] ?? "";

  const senMatch = last.match(/^(\d[\d,]*)\s*千\s*km$/i);
  if (senMatch) {
    const n = parseInt(senMatch[1].replace(/,/g, ""), 10);
    return Number.isFinite(n) ? n * 1000 : null;
  }

  const kmMatch = last.match(/^(\d[\d,]*)\s*km$/i);
  if (kmMatch) {
    const n = parseInt(kmMatch[1].replace(/,/g, ""), 10);
    return n <= 1_500_000 ? n : null;
  }

  // Fallback: digits only, assume thousands (ASNET grid displays 千km).
  if (!/^\d+$/.test(last)) return null;
  const val = parseInt(last, 10) * 1000;
  return val <= 1_500_000 ? val : null;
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
  strict: boolean,
): Listing | null {
  function incomplete(): null {
    if (strict) throw new PrimaryUnavailable();
    return null;
  }
  const keys = [car.corner_id,car.auction_count,car.exhibition_number];
  if (keys.some(k => !["string","number"].includes(typeof k) || !String(k).trim())) return incomplete();
  const ref = keys.join(":");
  if (car.final_price && /[1-9]/.test(String(car.final_price))) return null;
  if (car.final_price && !/^(?:-|0+)?$/.test(String(car.final_price).trim())) return incomplete();
  // ASNET also puts a negotiation status in the date column.
  if (String(car.deadline).trim() === "商談中") return null;
  if (car.deadline && String(car.deadline).trim() !== "-") {
    const date = String(car.deadline).trim().replaceAll("/", "-");
    if (!/^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:?\d{2})?)?$/.test(date))
      return incomplete();
    const day = new Date(date.slice(0, 10));
    if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== date.slice(0, 10)) return incomplete();
    const deadline = Date.parse(date.length === 10 ? date + "T00:00:00+09:00"
      : /(?:Z|[+-]\d{2}:?\d{2})$/.test(date) ? date : date + "+09:00");
    if (!Number.isFinite(deadline)) return incomplete();
    if (deadline <= Date.now()) return null;
  } else if (String(car.auction_count) !== "0") return incomplete();
  const priceJpy = parseAsnetPrice(car.start_price);
  if (!priceJpy || !Number.isSafeInteger(priceJpy)) return incomplete();

  const year = parseAsnetYear(car.year);
  if (year == null) return incomplete();

  const makerLines = (car.maker ?? "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const makeTxt = makerLines[0];
  const modelTxt = makerLines[1];
  if (!makeTxt || !modelTxt) return incomplete();
  // A Hiace family query returns three distinct catalogue labels. Keep the
  // body style on the listing and never infer one from a generic label.
  let model = search.model;
  if (search.make.trim().toUpperCase() === "TOYOTA" && /^hiace(?: van| wagon)?$/i.test(search.model.trim())) {
    // The Commuter minibus needs its own eligibility and shipping review.
    const label = modelTxt.normalize("NFKC").toUpperCase().replace(/[\s_-]+/g, "");
    if ((label === "ハイエースコミューター" || label === "HIACECOMMUTER") &&
        ["トヨタ", "TOYOTA"].includes(makeTxt.normalize("NFKC").toUpperCase())) return null;
    const variant = ["Hiace", "Hiace Van", "Hiace Wagon"].find(name =>
      verifiedLabel({ ...search, model: name }, makeTxt, modelTxt));
    if (!variant) return incomplete();
    if (search.model.trim().toLowerCase() !== "hiace" &&
        search.model.trim().toLowerCase() !== variant.toLowerCase()) return null;
    model = variant;
  } else if (!verifiedLabel(search, makeTxt, modelTxt)) return incomplete();

  if (search.transmission) {
    const trans = transmissionCode(car.transmission);
    if (trans && !matchesTransmission(search.transmission, trans)) {
      return null;
    }
  }

  const photoUrl = approvedPhoto(car.thumb);
  return {
    source: "asnet",
    ref,
    trim: trimLabel(makerLines[2]),
    engine: typeof car.engine === "string" ? car.engine : undefined,
    drivetrain: typeof car.drivetrain === "string" ? car.drivetrain : undefined,
    chassis: typeof car.chassis === "string" ? car.chassis : undefined,
    year,
    make: search.make,
    model,
    transmission: transmissionCode(car.transmission),
    colour: paintLabel(car.color),
    km: parseAsnetMileage(car.mileage) ?? undefined,
    condition: gradeToNumber(car.rating ?? null),
    available: true,
    eligible: checkEligible(year, dest),
    destination: search.destination,
    deliveredCad: computeDelivered(
      priceJpy,
      "full-duty",
      model,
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
  strict: boolean,
): Promise<Listing[]> {
  const baseUrl = (process.env.WEEKLY_ASNET_URL ?? "").trim();
  const apiKey = (process.env.WEEKLY_ASNET_KEY ?? "").trim();

  if (!baseUrl || !apiKey) throw new Error("Missing ASNET configuration");

  const endpoint = new URL(baseUrl);
  if (endpoint.username || endpoint.password || endpoint.search || endpoint.hash ||
      (process.env.DEV_MODE === "false" && endpoint.protocol !== "https:"))
    throw new Error("Weekly inventory requires a secure relay");
  const payload: Record<string, unknown> = {
    make: search.make.toUpperCase(),
    model: search.model.toUpperCase(),
    year_max: eligibilityCutoff(dest),
    listing_type: "as_one_price",
    // The relay forces a fresh search for the two-page availability check.
    max_pages: recheck ? 2 : 1,
  };

  const resp = await fetch(`${baseUrl.replace(/\/$/, "")}/search`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-API-Key": apiKey },
    body: JSON.stringify(payload),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(recheck ? 90000 : 75000),
  }).catch(() => { throw new PrimaryUnavailable(); });
  if (resp.status === 206 || resp.status === 408 || resp.status === 429 || resp.status >= 500)
    throw new PrimaryUnavailable();
  if (!resp.ok) throw new Error("Inventory request refused");

  const body = await resp.json().catch(() => { throw new PrimaryUnavailable(); });
  const raw: unknown = body?.results;
  if (!Array.isArray(raw) || body.error || body.partial || body.skipped_filters?.length ||
      (strict && (body.count !== raw.length || raw.length > (recheck ? 100 : 50) || !Array.isArray(body.skipped_filters)))) {
    throw new PrimaryUnavailable();
  }

  const listings: Listing[] = [];
  const seen = new Set<string>();
  for (const car of raw) {
    if (typeof car !== "object" || !car || Array.isArray(car) ||
        typeof car.maker !== "string" || !car.maker.trim() || car.exhibition_number == null) {
      if (strict) throw new PrimaryUnavailable();
      continue;
    }
    const id = [car.corner_id,car.auction_count,car.exhibition_number].join(":");
    if (seen.has(id)) {
      if (strict) throw new PrimaryUnavailable();
      continue;
    }
    seen.add(id);
    const listing = asnetCarToListing(
      car as AsnetCar,
      dest,
      exchangeRate,
      fxDate,
      search,
      strict,
    );
    if (listing) {
      registerGalleryPhoto(listing,(car as AsnetCar).thumb);
      listings.push(listing);
    }
  }
  return listings;
}

// Respect the existing delivery calculator. Unsupported destinations need a human estimate.
export function weeklyDestination(destination: string): DestinationCity | null {
  const city = destination.normalize("NFD").replace(/\p{M}/gu, "");
  const dest = normalizeDestinationCity(city);
  // The calculator accepts a broad Halifax alias and strips mismatched province
  // suffixes. Hold those addresses instead of promising a price to a different province.
  const suffix = /(?:[ ,\-]+)(bc|british columbia|ab|alberta|sk|saskatchewan|mb|manitoba|on|ontario|qc|quebec|ns|nova scotia)$/i.exec(city.trim())?.[1].toLowerCase();
  const provinces: Record<string,string> = { "british columbia":"bc", alberta:"ab", saskatchewan:"sk", manitoba:"mb", ontario:"on", quebec:"qc", "nova scotia":"ns" };
  if (!dest || /^halifax\b/i.test(city.trim()) || (suffix && !dest.endsWith("-" + (provinces[suffix] ?? suffix)))) {
    return null;
  }
  return dest;
}

export async function inventory(
  search: Search, recheck = false, strict = false, source?: SearchSource,
): Promise<Listing[]> {
  if (!source) return withWeeklySource(mode => inventory(search, recheck, strict, mode));
  const dest = weeklyDestination(search.destination);
  if (!dest) {
    throw new Error(
      `weeklyInventory: unrecognized destination "${search.destination}"`,
    );
  }

  const { rate: exchangeRate, date: fxDate } = await fetchJPYtoCAD(true);

  if (!Number.isFinite(exchangeRate) || exchangeRate <= 0 || !Number.isFinite(Date.parse(fxDate))) {
    throw new Error("Invalid exchange rate");
  }
  // Daily Bank of Canada observations can lag over weekends and holidays.
  const age = Date.now() - Date.parse(fxDate);
  if (strict && (age < 0 || age > 7 * 86400000)) throw new Error("Stale exchange rate");
  const stock = () => measureLookup("secondary", recheck, () =>
    fetchJapanStockListings(search, dest, exchangeRate, fxDate, strict, source !== "catalog", recheck));
  const primary = () => measureLookup("primary", recheck, () =>
    fetchAsnetListings(search, recheck, dest, exchangeRate, fxDate, strict));
  if (source === "asnet") return primary();
  if (source === "beforward") return stock();
  const [jsResult, asnetResult] = await Promise.allSettled([stock(), primary()]);

  // An outage cannot consume a free search. Reply lookups can still use one source.
  if (strict && (jsResult.status === "rejected" || asnetResult.status === "rejected")) {
    throw new Error("Weekly inventory incomplete");
  }
  const jsListings =
    jsResult.status === "fulfilled" ? jsResult.value : [];
  const asnetListings =
    asnetResult.status === "fulfilled" ? asnetResult.value : [];

  return [...jsListings, ...asnetListings];
}

async function measureLookup(provider: "primary" | "secondary", recheck: boolean, lookup: () => Promise<Listing[]>) {
  if (process.env.WEEKLY_SEARCH_METRICS_ENABLED !== "true") return lookup();
  const started = Date.now();
  let count: number | null = null;
  try {
    const listings = await lookup();
    count = listings.length;
    return listings;
  } finally {
    console.info("Weekly inventory lookup", {
      provider, recheck, elapsedMs: Date.now() - started, count,
      outcome: count === null ? "failed" : count === 0 ? "empty" : "results",
    });
  }
}
