import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

// Fake exchange rate: stable across tests.
vi.mock("@/lib/exchangeRate", () => ({
  fetchJPYtoCAD: vi.fn().mockResolvedValue({ rate: 0.0092, date: "2026-01-01" }),
}));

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
        json: async () => japanStockRows,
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
          return { ok: true, json: async () => [makeJapanStockRow()] };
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

  it("sets basis with exchange rate and date", async () => {
    const fetchMock = buildFetchMock([makeJapanStockRow()], []);
    vi.stubGlobal("fetch", fetchMock);

    const results = await inventory(BASE_SEARCH);
    expect(results[0].basis).toContain("0.009200");
    expect(results[0].basis).toContain("2026-01-01");
  });
});
