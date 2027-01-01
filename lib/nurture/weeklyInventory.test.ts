import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/nurture/weeklyPhotoReview", async (original) => ({
  ...await original<typeof import("@/lib/nurture/weeklyPhotoReview")>(),
  detectRegions: async () => [],
}));
vi.mock("server-only", () => ({}));

// Fake exchange rate: stable across tests.
vi.mock("@/lib/exchangeRate", () => ({
  fetchJPYtoCAD: vi.fn().mockResolvedValue({ rate: 0.0092, date: new Date().toISOString().slice(0,10) }),
}));

import { fetchJPYtoCAD } from "@/lib/exchangeRate";
import { rank } from "./rank";
import sharp from "sharp";
import { shortlist } from "./weekly";
import { renderJapanMatches } from "../emails/weeklyMatches";
import { inventory } from "./weeklyInventory";
import type { Search } from "./weeklyTypes";

// ── Fixtures ──────────────────────────────────────────────────────────────────

const CURRENT_YEAR = new Date().getFullYear();
// A year that is eligible for all Canadian provinces (> 25 years old).
const ALWAYS_ELIGIBLE = CURRENT_YEAR - 26;
// A year eligible for most provinces but NOT Quebec (between 15 and 24 years).
const NON_QC_ELIGIBLE = CURRENT_YEAR - 16;
// A year that is too recent for any Canadian province.
const NEVER_ELIGIBLE = CURRENT_YEAR - 5;

function makeJapanStockRow(overrides: Record<string, unknown> = {}) {
  return {
    verified_at: new Date().toISOString(),
    ref: "JS-001",
    url: "https://example.com/js-001",
    year: ALWAYS_ELIGIBLE,
    make: "TOYOTA",
    model: "CHASER",
    transmission: "AT",
    drivetrain: null,
    fuel: null,
    images: [],
    jpy_fob_price: 1_200_000,
    engine_size_cc: null,
    steering: null,
    ext_color: "White",
    auction_grade: "4",
    registration_year_month: null,
    manufacture_year_month: null,
    duty_type: "full-duty",
    priority: null,
    mileage_km: 96_000,
    score: null,
    ...overrides,
  };
}

const freshHeaders = () => new Headers({"last-modified":new Date().toUTCString()});
const JS_INVENTORY_URL_PATTERN = /r2\.dev\/inventory\.json/;
const ASNET_SEARCH_URL_PATTERN = /test-asnet-url.*\/search/;

function makeAsnetResult(overrides: Record<string, unknown> = {}) {
  return {
    exhibition_number: "EX-999",
    year: `H${ALWAYS_ELIGIBLE - 1988}`,
    maker: `TOYOTA\nCHASER\nTourer V`,
    model_code: "JZX100",
    mileage: "96千km",
    color: "White",
    transmission: "AT",
    rating: "4",
    start_price: "1,500",
    thumb: "https://asnet2.com/M/abc123.jpg",
    corner_id: "C1",
    auction_count: "2",
    deadline: "2099-02-01",
    ...overrides,
  };
}

function asnetResponse(results: unknown[]) {
  return {
    results,
    count: results.length,
    skipped_filters: [],
  };
}

// ── Fetch mock helpers ────────────────────────────────────────────────────────

function buildFetchMock(
  japanStockRows: unknown[],
  asnetResults: unknown[],
  opts: { asnetUrl?: string; asnetKey?: string; asnetStatus?: number } = {},
) {
  const asnetUrl = opts.asnetUrl ?? "http://test-asnet-url:8765";
  return vi.fn().mockImplementation(async (url: string) => {
    const urlStr = String(url);

    if (JS_INVENTORY_URL_PATTERN.test(urlStr)) {
      return {
        ok: true,
        headers: freshHeaders(), json: async () => japanStockRows,
      };
    }

    if (ASNET_SEARCH_URL_PATTERN.test(urlStr) || urlStr.includes(asnetUrl)) {
      const status = opts.asnetStatus ?? 200;
      if (status !== 200) {
        return { ok: false, status, statusText: "Error" };
      }
      return {
        ok: true,
        json: async () => asnetResponse(asnetResults),
      };
    }

    // Block any other network calls (e.g. Bank of Canada — we mock fetchJPYtoCAD).
    throw new Error(`Unexpected fetch: ${urlStr}`);
  });
}

// ── Test setup ────────────────────────────────────────────────────────────────

function setEnv(vars: Record<string, string | undefined>) {
  for (const [k, v] of Object.entries(vars)) {
    if (v === undefined) {
      delete process.env[k];
    } else {
      process.env[k] = v;
    }
  }
}

const BASE_SEARCH: Search = {
  make: "Toyota",
  model: "Chaser",
  destination: "Winnipeg, MB",
};

beforeEach(() => { vi.stubEnv("WEEKLY_INVENTORY_MODE", "catalog"); });
afterEach(() => { vi.unstubAllEnvs(); });

describe("inventory()", () => {
  beforeEach(() => {
    setEnv({
      WEEKLY_ASNET_URL: "http://test-asnet-url:8765",
      WEEKLY_ASNET_KEY: "test-key",
      WEEKLY_PHOTO_ORIGINS: undefined,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    setEnv({
      WEEKLY_ASNET_URL: undefined,
      WEEKLY_ASNET_KEY: undefined,
      WEEKLY_PHOTO_ORIGINS: undefined,
    });
  });

  // ── JapanStock filtering ────────────────────────────────────────────────────

  it("includes a JapanStock row that matches make and model", async () => {
    const fetchMock = buildFetchMock([makeJapanStockRow()], []);
    vi.stubGlobal("fetch", fetchMock);

    const results = await inventory(BASE_SEARCH);
    const js = results.filter((l) => l.source === "japan_stock");
    expect(js).toHaveLength(1);
    expect(js[0].ref).toBe("JS-001");
    expect(js[0].make).toBe("TOYOTA");
    expect(js[0].model).toBe("CHASER");
  });

  it("excludes a JapanStock row with a different make", async () => {
    const fetchMock = buildFetchMock(
      [makeJapanStockRow({ make: "HONDA", model: "ACCORD" })],
      [],
    );
    vi.stubGlobal("fetch", fetchMock);

    const results = await inventory(BASE_SEARCH);
    expect(results.filter((l) => l.source === "japan_stock")).toHaveLength(0);
  });

  it("matches when search model is a substring of inventory model", async () => {
    const fetchMock = buildFetchMock(
      [makeJapanStockRow({ model: "CHASER TOURER V" })],
      [],
    );
    vi.stubGlobal("fetch", fetchMock);

    const results = await inventory({ ...BASE_SEARCH, model: "Chaser" });
    expect(results.filter((l) => l.source === "japan_stock")).toHaveLength(1);
  });

  it("matches when inventory model is a substring of search model", async () => {
    const fetchMock = buildFetchMock([makeJapanStockRow({ model: "CHASER" })], []);
    vi.stubGlobal("fetch", fetchMock);

    const results = await inventory({
      ...BASE_SEARCH,
      model: "Chaser Tourer V",
    });
    expect(results.filter((l) => l.source === "japan_stock")).toHaveLength(1);
  });

  it("filters out JapanStock rows where transmission does not match", async () => {
    const fetchMock = buildFetchMock(
      [makeJapanStockRow({ transmission: "AT" })],
      [],
    );
    vi.stubGlobal("fetch", fetchMock);

    const results = await inventory({ ...BASE_SEARCH, transmission: "MT" });
    expect(results.filter((l) => l.source === "japan_stock")).toHaveLength(0);
  });

  it("includes a row when transmission matches case-insensitively", async () => {
    const fetchMock = buildFetchMock(
      [makeJapanStockRow({ transmission: "mt" })],
      [],
    );
    vi.stubGlobal("fetch", fetchMock);

    const results = await inventory({ ...BASE_SEARCH, transmission: "MT" });
    expect(results.filter((l) => l.source === "japan_stock")).toHaveLength(1);
  });

  // ── Eligibility ─────────────────────────────────────────────────────────────

  it("marks an old vehicle as eligible for a non-Quebec destination", async () => {
    const fetchMock = buildFetchMock(
      [makeJapanStockRow({ year: ALWAYS_ELIGIBLE })],
      [],
    );
    vi.stubGlobal("fetch", fetchMock);

    const results = await inventory(BASE_SEARCH);
    expect(results[0].eligible).toBe(true);
  });

  it("marks a too-recent vehicle as ineligible", async () => {
    const fetchMock = buildFetchMock(
      [makeJapanStockRow({ year: NEVER_ELIGIBLE })],
      [],
    );
    vi.stubGlobal("fetch", fetchMock);

    const results = await inventory(BASE_SEARCH);
    expect(results[0].eligible).toBe(false);
  });

  it("applies the 25-year Quebec rule: eligible year is ineligible for Montreal", async () => {
    const fetchMock = buildFetchMock(
      [makeJapanStockRow({ year: NON_QC_ELIGIBLE })],
      [],
    );
    vi.stubGlobal("fetch", fetchMock);

    // Non-Quebec destination: eligible (15-year rule).
    const nonQcResults = await inventory({
      ...BASE_SEARCH,
      destination: "Winnipeg, MB",
    });
    expect(nonQcResults[0].eligible).toBe(true);

    // Quebec destination: ineligible (25-year rule).
    const qcResults = await inventory({
      ...BASE_SEARCH,
      destination: "Montreal, QC",
    });
    expect(qcResults[0].eligible).toBe(false);
  });

  it("marks a vehicle eligible for Quebec when it meets the 25-year rule", async () => {
    const fetchMock = buildFetchMock(
      [makeJapanStockRow({ year: ALWAYS_ELIGIBLE })],
      [],
    );
    vi.stubGlobal("fetch", fetchMock);

    const results = await inventory({
      ...BASE_SEARCH,
      destination: "Montreal, QC",
    });
    expect(results[0].eligible).toBe(true);
  });

  // ── Delivered estimate ──────────────────────────────────────────────────────

  it("returns a positive deliveredCad for a JapanStock listing", async () => {
    const fetchMock = buildFetchMock([makeJapanStockRow()], []);
    vi.stubGlobal("fetch", fetchMock);

    const results = await inventory(BASE_SEARCH);
    expect(results[0].deliveredCad).toBeGreaterThan(0);
  });

  it("sets destination verbatim from search", async () => {
    const fetchMock = buildFetchMock([makeJapanStockRow()], []);
    vi.stubGlobal("fetch", fetchMock);

    const destination = "Winnipeg, MB";
    const results = await inventory({ ...BASE_SEARCH, destination });
    expect(results[0].destination).toBe(destination);
  });

  // ── Photo policy ─────────────────────────────────────────────────────────────

  it("excludes photos when WEEKLY_PHOTO_ORIGINS is not set", async () => {
    const fetchMock = buildFetchMock(
      [makeJapanStockRow({ images: ["https://cdn.example.com/photo.jpg"] })],
      [makeAsnetResult()],
    );
    vi.stubGlobal("fetch", fetchMock);

    const results = await inventory(BASE_SEARCH);
    for (const l of results) {
      expect(l.photoUrl).toBeUndefined();
      expect(l.photoAllowed).toBe(false);
    }
  });

  it("allows only approved CDN photos and excludes private ASNET URLs", async () => {
    setEnv({ WEEKLY_PHOTO_ORIGINS: "https://cdn.example.com" });
    const fetchMock = buildFetchMock(
      [makeJapanStockRow({ images: ["https://cdn.example.com/photo.jpg"] })],
      [makeAsnetResult()],
    );
    vi.stubGlobal("fetch", fetchMock);

    const results = await inventory(BASE_SEARCH);
    const withPhoto = results.filter((l) => l.photoUrl != null);
    expect(withPhoto.length).toBeGreaterThan(0);
    for (const l of results) {
      expect(l.photoAllowed).toBe(l.source === "japan_stock");
    }
  });

  // ── ASNET source ─────────────────────────────────────────────────────────────

  it("includes ASNET results when config is present", async () => {
    const fetchMock = buildFetchMock([], [makeAsnetResult()]);
    vi.stubGlobal("fetch", fetchMock);

    const results = await inventory(BASE_SEARCH);
    const asnet = results.filter((l) => l.source === "asnet");
    expect(asnet).toHaveLength(1);
    expect(asnet[0].ref).toBe("C1:2:EX-999");
    expect(asnet[0].chassis).toBeUndefined();
    expect(asnet[0].trim).toBe("Tourer V");
    expect(asnet[0].km).toBe(96_000);
  });

  it("parses era-format year from ASNET", async () => {
    const eraYear = `H${ALWAYS_ELIGIBLE - 1988}`;
    const fetchMock = buildFetchMock(
      [],
      [makeAsnetResult({ year: eraYear })],
    );
    vi.stubGlobal("fetch", fetchMock);

    const results = await inventory(BASE_SEARCH);
    const asnet = results.filter((l) => l.source === "asnet");
    expect(asnet[0].year).toBe(ALWAYS_ELIGIBLE);
  });

  it("parses 4-digit year from ASNET", async () => {
    const fetchMock = buildFetchMock(
      [],
      [makeAsnetResult({ year: String(ALWAYS_ELIGIBLE) })],
    );
    vi.stubGlobal("fetch", fetchMock);

    const results = await inventory(BASE_SEARCH);
    expect(results.filter((l) => l.source === "asnet")[0].year).toBe(
      ALWAYS_ELIGIBLE,
    );
  });

  it("parses 千km mileage from ASNET", async () => {
    const fetchMock = buildFetchMock(
      [],
      [makeAsnetResult({ mileage: "138千km" })],
    );
    vi.stubGlobal("fetch", fetchMock);

    const results = await inventory(BASE_SEARCH);
    expect(results.filter((l) => l.source === "asnet")[0].km).toBe(138_000);
  });

  it("parses thousands-of-yen start_price from ASNET", async () => {
    // "1,500" means 1,500,000 yen; at 0.0092 rate that gives a positive delivered CAD.
    const fetchMock = buildFetchMock(
      [],
      [makeAsnetResult({ start_price: "1,500" })],
    );
    vi.stubGlobal("fetch", fetchMock);

    const results = await inventory(BASE_SEARCH);
    expect(results.filter((l) => l.source === "asnet")[0].deliveredCad).toBeGreaterThan(0);
  });

  it("filters ASNET result by transmission when specified", async () => {
    const fetchMock = buildFetchMock(
      [],
      [makeAsnetResult({ transmission: "AT" })],
    );
    vi.stubGlobal("fetch", fetchMock);

    const results = await inventory({ ...BASE_SEARCH, transmission: "MT" });
    expect(results.filter((l) => l.source === "asnet")).toHaveLength(0);
  });

  // ── Missing / outage resilience ───────────────────────────────────────────────

  it("returns no ASNET results when WEEKLY_ASNET_URL is missing", async () => {
    setEnv({ WEEKLY_ASNET_URL: undefined });
    const fetchMock = buildFetchMock([makeJapanStockRow()], []);
    vi.stubGlobal("fetch", fetchMock);

    const results = await inventory(BASE_SEARCH);
    expect(results.filter((l) => l.source === "asnet")).toHaveLength(0);
    expect(results.filter((l) => l.source === "japan_stock")).toHaveLength(1);
  });

  it("returns no ASNET results when WEEKLY_ASNET_KEY is missing", async () => {
    setEnv({ WEEKLY_ASNET_KEY: undefined });
    const fetchMock = buildFetchMock([makeJapanStockRow()], []);
    vi.stubGlobal("fetch", fetchMock);

    const results = await inventory(BASE_SEARCH);
    expect(results.filter((l) => l.source === "asnet")).toHaveLength(0);
  });

  it("returns no ASNET results on ASNET HTTP error", async () => {
    const fetchMock = buildFetchMock([makeJapanStockRow()], [], {
      asnetStatus: 500,
    });
    vi.stubGlobal("fetch", fetchMock);

    const results = await inventory(BASE_SEARCH);
    expect(results.filter((l) => l.source === "asnet")).toHaveLength(0);
    expect(results.filter((l) => l.source === "japan_stock")).toHaveLength(1);
  });

  it("returns no ASNET results on network error but still returns JapanStock", async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation(async (url: string) => {
        if (JS_INVENTORY_URL_PATTERN.test(String(url))) {
          return { ok: true, headers:freshHeaders(), json: async () => [makeJapanStockRow()] };
        }
        throw new Error("Network error");
      });
    vi.stubGlobal("fetch", fetchMock);

    const results = await inventory(BASE_SEARCH);
    expect(results.filter((l) => l.source === "asnet")).toHaveLength(0);
    expect(results.filter((l) => l.source === "japan_stock")).toHaveLength(1);
  });

  // ── Combined sources ──────────────────────────────────────────────────────────

  it("combines JapanStock and ASNET results", async () => {
    const fetchMock = buildFetchMock(
      [makeJapanStockRow()],
      [makeAsnetResult()],
    );
    vi.stubGlobal("fetch", fetchMock);

    const results = await inventory(BASE_SEARCH);
    expect(results.filter((l) => l.source === "japan_stock")).toHaveLength(1);
    expect(results.filter((l) => l.source === "asnet")).toHaveLength(1);
  });

  it("throws when destination is unrecognized", async () => {
    const fetchMock = buildFetchMock([], []);
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      inventory({ ...BASE_SEARCH, destination: "Wakanda, WK" }),
    ).rejects.toThrow(/unrecognized destination/i);
  });

  // ── Basis ─────────────────────────────────────────────────────────────────────

  it("embeds verified stock and Japan photos without publishing either source", async () => {
    const origin = "https://stock.example.test";
    const local = origin + "/inventory/CE574016/0.jpg";
    const gallery = "https://imgl.asnet2.com/ASDATA/F6/L/detail/123.jpg";
    const getInventory = buildFetchMock(
      [makeJapanStockRow({ref:"CE574016", ext_color:"Blue", mileage_km:42000, images:[{src:local}]})],
      [makeAsnetResult({color:"Red", thumb:gallery.replace("imgl.", "imgm.").replace("/L/", "/M/")})],
    );
    setEnv({WEEKLY_PHOTO_ORIGINS:origin});
    const get = vi.fn(async (url: string) => {
      if (url !== local && url !== gallery) return getInventory(url);
      const content = await sharp({create:{width:480,height:320,channels:3,
        background:url === local ? "blue" : "red"}}).withExif({IFD0:{Artist:"Private source"}}).jpeg().toBuffer();
      return new Response(new Uint8Array(content));
    });
    vi.stubGlobal("fetch", get);
    const results = await shortlist(BASE_SEARCH, []);
    expect(results.map(x => x.snapshot.source).sort()).toEqual(["asnet","japan_stock"]);
    expect(results.every(x => x.snapshot.deliveredCad > 0)).toBe(true);
    const mail = renderJapanMatches({firstName:"Sam", matches:results.map(x => x.snapshot),
      photoIds:results.map(x => x.photo.cid), unsubscribeUrl:"https://example.test/unsubscribe"});
    for (const {photo} of results) {
      expect(mail.html).toContain("cid:" + photo.cid);
      expect((await sharp(photo.content).metadata()).exif).toBeUndefined();
    }
    expect(JSON.stringify(mail)).not.toMatch(/stock\.example|CE574016|asnet|EX-999|beforward/i);
    expect(await shortlist(BASE_SEARCH,results.map(x => x.snapshot))).toEqual([]);
  });

  it("sets basis with exchange rate and date", async () => {
    const fetchMock = buildFetchMock([makeJapanStockRow()], []);
    vi.stubGlobal("fetch", fetchMock);

    const results = await inventory(BASE_SEARCH);
    expect(results[0].basis).toContain("0.009200");
    expect(results[0].basis).toContain(new Date().toISOString().slice(0,10));
  });

  it("accepts a complete empty search but fails the trial for either unavailable source", async () => {
    vi.stubGlobal("fetch", buildFetchMock([], []));
    expect(await inventory(BASE_SEARCH, true, true)).toEqual([]);
    vi.stubGlobal("fetch", buildFetchMock([makeJapanStockRow()], [], {asnetStatus: 503}));
    await expect(inventory(BASE_SEARCH, false, true)).rejects.toThrow("incomplete");
    vi.stubGlobal("fetch", buildFetchMock([{}], [makeAsnetResult()]));
    await expect(inventory(BASE_SEARCH, true, true)).rejects.toThrow("incomplete");
    setEnv({ WEEKLY_ASNET_KEY: undefined });
    vi.stubGlobal("fetch", buildFetchMock([makeJapanStockRow()], []));
    await expect(inventory(BASE_SEARCH, true, true)).rejects.toThrow("incomplete");
  });

  it("rejects skipped filters, truncated and malformed ASNET responses", async () => {
    for (const body of [
      { ...asnetResponse([]), skipped_filters:["year"] },
      { ...asnetResponse([]), count:1 },
      { ...asnetResponse([]), partial:true },
      asnetResponse([{}]), asnetResponse([null]), null,
    ]) {
      vi.stubGlobal("fetch", async (url:string) => ({
        ok:true, headers:freshHeaders(), json: async () => JS_INVENTORY_URL_PATTERN.test(url) ? [] : body,
      }));
      await expect(inventory(BASE_SEARCH, false, true)).rejects.toThrow("incomplete");
    }
  });

  it("holds unsupported routes and uses the Quebec screen for Montréal", async () => {
    vi.stubGlobal("fetch", buildFetchMock([makeJapanStockRow({ year: NON_QC_ELIGIBLE })], []));
    for (const destination of ["Winnipeg, QC", "Montreal, Ontario", "Halifax"]) {
      await expect(inventory({...BASE_SEARCH,destination}, true, true)).rejects.toThrow("destination");
    }
    const [car] = await inventory({...BASE_SEARCH,destination:"Montréal, Québec"}, true, true);
    expect(car.eligible).toBe(false);
  });

  it("verifies a Japanese ASNET truck label and ranks MT5 for a manual search", async () => {
    const query = { ...BASE_SEARCH, make: "Subaru", model: "Sambar Truck", transmission: "Manual" };
    vi.stubGlobal("fetch", buildFetchMock([], [makeAsnetResult({
      maker: "スバル\nサンバートラック\nTB", transmission: "MT5", mileage: "R8/01\n110千km",
      auction_count: "0", deadline: "", model_code: "EBD-TT2",
    })]));
    const vehicles = await inventory(query, true, true);
    expect(rank(query, vehicles, [])).toMatchObject([{
      make: "Subaru", model: "Sambar Truck", transmission: "MT5", trim: "TB", km: 110000,
    }]);
    expect(rank({ ...query, transmission: "5MT" }, vehicles, [])).toHaveLength(1);
    expect(rank({ ...query, transmission: "6MT" }, vehicles, [])).toHaveLength(0);
    await expect(inventory({ ...query, model: "Sambar Dias" }, true, true)).rejects.toThrow("incomplete");
  });

  it("accepts exact Japanese aliases, without inferring missing trim, grade or mileage", async () => {
    const query = { ...BASE_SEARCH, transmission: "automatic" };
    vi.stubGlobal("fetch", buildFetchMock([], [makeAsnetResult({
      maker: "トヨタ\nチェイサー", transmission: "AT4", rating: "4R", mileage: "100?km",
    })]));
    const vehicles = await inventory(query, true, true);
    expect(rank(query, vehicles, [])).toHaveLength(1);
    for (const extra of [{minGrade:3}, {maxKm:150000}, {trim:"Tourer V"}])
      expect(rank({...query, ...extra},vehicles,[])).toHaveLength(0);
  });

  it("keeps Hiace Van and Wagon distinct and preserves specific body requests", async () => {
    const query = { ...BASE_SEARCH, model: "Hiace" };
    const results = ["ハイエース", "ハイエース　バン", "ハイエースワゴン", "ハイエースコミューター"].map((label, i) =>
      makeAsnetResult({ maker: "トヨタ\n" + label, exhibition_number: "EX-" + i, mileage: (90 + 20 * i) + "千km" }));
    vi.stubGlobal("fetch", buildFetchMock([], results));
    const all = await inventory(query, false, true);
    expect(rank(query, all, []).map(m => m.model).sort()).toEqual(["Hiace", "Hiace Van", "Hiace Wagon"]);
    const narrow = { ...query, model: "Hiace Van" };
    expect(rank(narrow, all, []).map(m => m.model)).toEqual(["Hiace Van"]);
    expect((await inventory(narrow, true, true)).map(m => m.model)).toEqual(["Hiace Van"]);
    vi.stubGlobal("fetch", buildFetchMock([], [makeAsnetResult({ maker: "トヨタ\nハイエース不明" })]));
    await expect(inventory(query, true, true)).rejects.toThrow("incomplete");
  });

  it("holds unverified labels and malformed required fields instead of charging a trial search", async () => {
    for (const fields of [{ maker: "トヨタ\n未確認" }, { maker: "日産\nチェイサー" },
      { start_price: "tbc" }, { start_price: "1,20" }, { deadline: "2099-02-30" },
      { final_price: "unknown" }, { year: "2000?" }, { deadline: "soon" }, {corner_id: ""}]) {
      vi.stubGlobal("fetch", buildFetchMock([], [makeAsnetResult(fields)]));
      await expect(inventory(BASE_SEARCH, false, true)).rejects.toThrow("incomplete");
    }
  });

  it("skips cars under negotiation without rejecting available cars", async () => {
    vi.stubGlobal("fetch",buildFetchMock([],[
      makeAsnetResult({deadline:"商談中"}),makeAsnetResult({exhibition_number:"OTHER"}),
    ]));
    const results = await inventory(BASE_SEARCH,true,true);
    expect(results).toHaveLength(1);
    expect(results[0].ref).toContain("OTHER");
  });

  it.each(["", "Sun, 06 Dec 2009 16:04:34 GMT"])("holds campaigns with unverified stock freshness %s", async lastModified => {
    const mock=buildFetchMock([makeJapanStockRow()],[makeAsnetResult()]);
    vi.stubGlobal("fetch",async (url:string)=>{
      const result=await mock(url);
      if (JS_INVENTORY_URL_PATTERN.test(url)) result.headers=new Headers({"last-modified":lastModified});
      return result;
    });
    await expect(inventory(BASE_SEARCH,false,true)).rejects.toThrow("incomplete");
    expect((await inventory(BASE_SEARCH)).map(x=>x.source)).toEqual(["asnet"]);
  });

  it("refuses to treat duplicate stock entries as distinct options",async()=>{
    vi.stubGlobal("fetch",buildFetchMock([makeJapanStockRow(),makeJapanStockRow()],[]));
    await expect(inventory(BASE_SEARCH,true,true)).rejects.toThrow("incomplete");
  });

  it("rejects repeated pages even if the reported row count matches", async () => {
    vi.stubGlobal("fetch",buildFetchMock([], [makeAsnetResult(),makeAsnetResult()]));
    await expect(inventory(BASE_SEARCH,true,true)).rejects.toThrow("incomplete");
    expect(await inventory(BASE_SEARCH,true)).toHaveLength(1);
  });

  it("requires per-car verification even after a recent file upload", async () => {
    for (const verified_at of [undefined,"2001-01-01","2100-01-01","invalid"]) {
      vi.stubGlobal("fetch",buildFetchMock([makeJapanStockRow({verified_at})],[]));
      await expect(inventory(BASE_SEARCH,true,true)).rejects.toThrow("incomplete");
    }
  });

  it("normalizes Japanese trim and paint labels without guessing seller notes",async()=>{
    vi.stubGlobal("fetch",buildFetchMock([], [makeAsnetResult({
      maker:"トヨタ\nチェイサー\nツアラーＶ、純正リアスポイラー",color:"ブラック 色替有",transmission:"FAT"
    })]));
    const rows=await inventory({...BASE_SEARCH,transmission:"Automatic"},true,true);
    expect(rows[0]).toMatchObject({trim:"Tourer V",colour:"Black (colour changed)",transmission:"AT"});
    expect(rank({...BASE_SEARCH,trim:"Tourer V"},rows,[])).toHaveLength(1);
  });

  it("holds stale rates and excludes sold and expired units", async () => {
    vi.stubGlobal("fetch", buildFetchMock([], [makeAsnetResult({final_price:"1,750"}),
      makeAsnetResult({exhibition_number:"EX-EXPIRED",deadline:"2020/01/02 09:00"})]));
    vi.mocked(fetchJPYtoCAD).mockResolvedValueOnce({ date:"2000-01-01", rate:0.009 });
    await expect(inventory(BASE_SEARCH, false, true)).rejects.toThrow("Stale");
    expect(await inventory(BASE_SEARCH, true, true)).toEqual([]);
  });
});

it("holds partial stock downloads even if the response contains valid rows", async () => {
  const get = buildFetchMock([makeJapanStockRow()], [makeAsnetResult()]);
  vi.stubEnv("WEEKLY_ASNET_URL", "http://test-asnet-url:8765");
  vi.stubEnv("WEEKLY_ASNET_KEY", "test-key");
  vi.stubGlobal("fetch", async (url: string) => {
    const result = await get(url);
    return JS_INVENTORY_URL_PATTERN.test(url) ? { ...result, status: 206 } : result;
  });
  try {
    await expect(inventory(BASE_SEARCH, false, true)).rejects.toThrow("incomplete");
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
});

describe("on-demand inventory routing", () => {
  const target = "https://standby.example.test/weekly/targeted-search";
  const primary = "https://relay.example.test/weekly";
  const upstream = vi.fn();
  const backup = vi.fn();
  const vehicle = {
    make:"Toyota", model:"Chaser", ref:"CD123", year:1998, mileage_km:10000,
    transmission:"Automatic", duty_type:"duty-free", jpy_fob_price:1000000,
    photo:"https://image-cdn.beforward.jp/large/202612/123/CD123_ab.jpg",
  };
  const calls: string[] = [];
  const publication = (query: unknown, fields = {}) => Response.json({
    query, verified_at:new Date().toISOString(), complete:true, count:1, results:[vehicle], ...fields,
  });
  beforeEach(() => {
    vi.stubEnv("WEEKLY_INVENTORY_MODE","automatic");
    vi.stubEnv("WEEKLY_ASNET_URL",primary);
    vi.stubEnv("WEEKLY_ASNET_KEY","p".repeat(40));
    vi.stubEnv("WEEKLY_TARGET_URL",target);
    vi.stubEnv("WEEKLY_TARGET_KEY","b".repeat(40));
    calls.length = 0;
    upstream.mockReset().mockImplementation(() => Response.json(asnetResponse([makeAsnetResult()])));
    backup.mockReset().mockImplementation((query) => publication(query));
    vi.spyOn(console,"warn").mockImplementation(() => {});
    vi.stubGlobal("fetch",vi.fn(async (url:string, init:RequestInit) => {
      if (url === vehicle.photo || url.startsWith("https://imgl.asnet2.com/")) return new Response(new Uint8Array(await sharp({
        create:{width:320,height:180,channels:3,background:"green"},
      }).png().toBuffer()));
      const query = JSON.parse(String(init.body));
      const headers = new Headers(init.headers);
      if (url === primary+"/search") {
        calls.push("primary"+query.max_pages);
        expect(headers.get("X-API-Key")).toBe("p".repeat(40));
        return upstream(query);
      }
      if (url === target) {
        calls.push(query.refresh ? "backup2":"backup1");
        expect(headers.get("X-API-Key")).toBe("b".repeat(40));
        expect(Object.keys(query).sort()).toEqual(["make","model","refresh","year_max"]);
        expect(init.redirect).toBe("error");
        return backup(query);
      }
      throw Error("unexpected URL");
    }));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("defaults to the existing relay without touching the catalog or backup", async () => {
    vi.stubEnv("WEEKLY_INVENTORY_MODE",undefined);
    expect(await inventory(BASE_SEARCH,false,true)).toMatchObject([{source:"asnet"}]);
    upstream.mockRejectedValueOnce(Error("offline"));
    await expect(inventory(BASE_SEARCH,true,true)).rejects.toThrow();
    expect(calls).toEqual(["primary1","primary2"]);
  });
  it("holds an obvious colour conflict without switching to backup", async () => {
    upstream.mockImplementation(() => Response.json(asnetResponse([
      makeAsnetResult({color:"White", thumb:"https://imgm.asnet2.com/ASDATA/123/M/abc/xyz.jpg"}),
    ])));
    await expect(shortlist(BASE_SEARCH,[])).rejects.toThrow("photos unavailable");
    expect(calls).toEqual(["primary1","primary2"]);
    expect(backup).not.toHaveBeenCalled();
  });
  it("uses two live ASNET passes and its private gallery on a healthy search",async()=>{
    upstream.mockImplementation(() => Response.json(asnetResponse([
      makeAsnetResult({color:"Green", thumb:"https://imgm.asnet2.com/ASDATA/123/M/abc/xyz.jpg"}),
    ])));
    const results = await shortlist(BASE_SEARCH,[]);
    expect(calls).toEqual(["primary1","primary2"]);
    expect(results).toHaveLength(1);
    expect(results[0].snapshot.source).toBe("asnet");
    expect(results[0].snapshot.photoUrl).toBeUndefined();
    expect(backup).not.toHaveBeenCalled();
  });
  it.each([{rows:[]},{rows:[makeAsnetResult({final_price:"2500"})]}])("accepts a valid empty or sold search without fallback", async ({rows}) => {
    upstream.mockResolvedValueOnce(Response.json(asnetResponse(rows)));
    expect(await shortlist(BASE_SEARCH,[])).toEqual([]);
    expect(calls).toEqual(["primary1"]);
  });
  it.each([206,408,429,500,502,503,504])("uses the private backup on HTTP %s", async status => {
    upstream.mockResolvedValueOnce(new Response("",{status}));
    const found = await inventory(BASE_SEARCH,false,true);
    expect(found).toMatchObject([{ref:"CD123",source:"japan_stock",photoAllowed:false}]);
    expect(JSON.stringify(found)).not.toMatch(/beforward|example.test/i);
    expect(calls).toEqual(["primary1","backup1"]);
  });
  it("restarts both passes after a second-pass timeout and returns to the primary next time",async()=>{
    upstream.mockResolvedValueOnce(Response.json(asnetResponse([makeAsnetResult()])))
      .mockRejectedValueOnce(new DOMException("timeout","TimeoutError"));
    const results = await shortlist({...BASE_SEARCH, maxCad:999999},[]);
    expect(results).toHaveLength(1);
    expect(results[0].snapshot.reference).toMatch(/^JRM-/);
    expect(results[0].snapshot.ref).toBe("CD123");
    expect(results[0].photo.filename).not.toMatch(/CD123|beforward/i);
    await inventory(BASE_SEARCH,false,true);
    expect(calls).toEqual(["primary1","primary2","backup1","backup2","primary1"]);
  });
  it("reaches a verified third angle without exposing the backup URLs", async () => {
    upstream.mockRejectedValueOnce(Error("offline"));
    backup.mockImplementation(query => publication(query, {results: [{
      ...vehicle, photo: vehicle.photo.replace("_ab", "_aa"),
      alternates: [vehicle.photo.replace("_ab", "_bb"), vehicle.photo],
    }]}));
    const [picked] = await shortlist(BASE_SEARCH, []);
    expect(picked.snapshot.ref).toBe(vehicle.ref);
    expect(JSON.stringify(picked.snapshot)).not.toContain("beforward");
    expect(calls).toEqual(["primary1", "backup1", "backup2"]);
    expect(vi.mocked(fetch).mock.calls.slice(-3).map(([url]) => url)).toEqual([
      vehicle.photo.replace("_ab", "_aa"), vehicle.photo.replace("_ab", "_bb"), vehicle.photo,
    ]);
  });
  it("fails over for partial results and malformed responses", async()=>{
    for (const res of [
      Response.json({...asnetResponse([]),partial:true}),
      Response.json({...asnetResponse([]),count:2}), new Response("not json"),
    ]) {
      upstream.mockResolvedValueOnce(res);
      expect((await inventory(BASE_SEARCH,false,true))[0].ref).toBe("CD123");
    }
    expect(backup).toHaveBeenCalledTimes(3);
  });
  it("does not hide bad credentials, invalid destinations or local exchange rate errors", async()=>{
    upstream.mockResolvedValueOnce(new Response("",{status:401}));
    await expect(shortlist(BASE_SEARCH,[])).rejects.toThrow();
    await expect(shortlist({...BASE_SEARCH,destination:"Unrecognized"},[])).rejects.toThrow();
    vi.mocked(fetchJPYtoCAD).mockRejectedValueOnce(new Error("rate unavailable"));
    await expect(shortlist(BASE_SEARCH,[])).rejects.toThrow();
    expect(backup).not.toHaveBeenCalled();
  });
  it("rejects stale, wrong vehicle, incomplete, duplicated or wrong query responses", async()=>{
    vi.stubEnv("WEEKLY_INVENTORY_MODE","beforward");
    for (const invalid of [
      {verified_at:"2020-01-01"}, {complete:false}, {count:2}, {query:{}},
      {results:[{...vehicle,alternates:[vehicle.photo]}]},
      {results:[{...vehicle,alternates:[vehicle.photo.replace("CD123", "XX000")]}]},
      {results:[{...vehicle,alternates:["https://example.test/photo.jpg"]}]},
      {results:[{...vehicle,model:"Vitz"}]}, {results:[{...vehicle,ref:"CD321"}]},
      {count:2,results:[vehicle,vehicle]}, {results:[{...vehicle,jpy_fob_price:0}]},
    ]) {
      backup.mockImplementationOnce(query => publication(query,invalid));
      await expect(inventory(BASE_SEARCH,true,true)).rejects.toThrow();
    }
    expect(upstream).not.toHaveBeenCalled();
  });
  it("never turns two outages or an empty backup into a completed trial",async()=>{
    upstream.mockRejectedValue(Error("unavailable"));
    backup.mockRejectedValueOnce(Error("backup failed"));
    await expect(shortlist(BASE_SEARCH,[])).rejects.toThrow();
    backup.mockImplementationOnce(query=>publication(query,{count:0,results:[]}));
    await expect(shortlist(BASE_SEARCH,[])).rejects.toThrow("Backup");
    expect(calls).toEqual(["primary1","backup1","primary1","backup1"]);
  });
  it("records failures, latency and photo counts without disclosure of source details",async()=>{
    vi.stubEnv("WEEKLY_SEARCH_METRICS_ENABLED","true");
    const log = vi.spyOn(console,"info").mockImplementation(()=>{});
    upstream.mockRejectedValueOnce(Error("private network detail"));
    await shortlist(BASE_SEARCH,[]);
    expect(log.mock.calls.map(([,payload]) => payload)).toMatchObject([
      {provider:"primary",outcome:"failed",count:null},
      {provider:"secondary",outcome:"results",elapsedMs:expect.any(Number)},
      {provider:"secondary",recheck:true,count:1},
      {candidates:1,selected:1},
    ]);
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/private|test|toyota|chaser|CD123|winnipeg|beforward|asnet/i);
  });
  it("combined searches require both live providers and ignore the full export",async()=>{
    vi.stubEnv("WEEKLY_INVENTORY_MODE","combined");
    expect(await inventory(BASE_SEARCH,false,true)).toHaveLength(2);
    upstream.mockRejectedValueOnce(Error());
    await expect(inventory(BASE_SEARCH,true,true)).rejects.toThrow("incomplete");
    expect(backup).toHaveBeenCalledTimes(2);
  });
});
