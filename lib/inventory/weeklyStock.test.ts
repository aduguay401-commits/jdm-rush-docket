import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fetchJapanStockInventory, weeklyStockHealth, WEEKLY_STOCK_AGE } from "./japanStock";

vi.mock("server-only", () => ({}));
const now = Date.parse("2027-01-08T13:00:00Z");
const url = "https://stock.example.test/weekly/inventory.json";
const feed = vi.fn();
const row = {
  make: "Honda", model: "Fit", year: 2001, url: "https://example.test/car",
  images: ["https://example.test/photo"], duty_type: "full-duty", jpy_fob_price: 10000,
  verified_at: new Date(now).toISOString(),
};
function response(first = {}, modified = now, status = 200, count = 500) {
  return Response.json(Array.from({ length: count }, (_, i) =>
    ({ ...row, ref: "ref-" + i, ...(i ? {} : first) })), {
    status, headers: { "Last-Modified": new Date(modified).toUTCString() },
  });
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(now);
  vi.stubGlobal("fetch", feed.mockReset());
  vi.stubEnv("WEEKLY_STOCK_URL", url);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it("never probes a missing, redirected or public fallback feed", async () => {
  vi.stubEnv("WEEKLY_STOCK_URL", "");
  expect(await weeklyStockHealth()).toEqual({ state: "unconfigured" });
  vi.stubEnv("WEEKLY_STOCK_URL", "https://example.test/inventory.json");
  expect(await weeklyStockHealth()).toEqual({ state: "unavailable" });
  expect(feed).not.toHaveBeenCalled();
  vi.stubEnv("WEEKLY_STOCK_URL", url);
  feed.mockRejectedValue(Error("private source"));
  expect(await weeklyStockHealth()).toEqual({ state: "unavailable" });
  expect(feed).toHaveBeenCalledWith(url, expect.objectContaining({ redirect: "error", cache: "no-store" }));
});
it("uses the older timestamp, exposes only aggregates and enforces the same cutoff as matching", async () => {
  const verifiedAt = now - WEEKLY_STOCK_AGE;
  feed.mockImplementation(() => response({ images: [{ src: "https://example.test/photo" }], verified_at: new Date(verifiedAt).toISOString() }));
  expect(await weeklyStockHealth()).toEqual({ state: "fresh", count: 500, verifiedAt, expiresAt: now });
  expect(await fetchJapanStockInventory(true, WEEKLY_STOCK_AGE)).toHaveLength(500);
  vi.advanceTimersByTime(1);
  expect((await weeklyStockHealth()).state).toBe("stale");
  await expect(fetchJapanStockInventory(true, WEEKLY_STOCK_AGE)).rejects.toThrow("freshness");
  feed.mockResolvedValueOnce(response({}, verifiedAt));
  expect((await weeklyStockHealth()).state).toBe("stale");
});
it("blocks partial, repeated, malformed and future-dated publications", async () => {
  for (const bad of [
    Response.json([]), response({}, now, 206), response({}, now, 200, 499),
    response({}, now + 1000), response({ verified_at: new Date(now + 1).toISOString() }),
    response({ verified_at: null }), response({ ref: " REF-1 " }), response({ make: "" }),
    response({ jpy_fob_price: 0 }), response({ images: [] }), response({ images: [{}] }),
  ]) {
    feed.mockResolvedValueOnce(bad);
    expect(await weeklyStockHealth()).toEqual({ state: "unavailable" });
  }
});
