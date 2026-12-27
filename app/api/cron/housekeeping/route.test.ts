vi.mock("server-only", () => ({}));
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET } from "./route";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/server", () => ({
  createServerClient: () => ({ rpc }),
}));
const request = (key = "test") =>
  new Request("http://localhost/api/cron/housekeeping", {
    headers: { authorization: "Bearer " + key },
  });
beforeEach(() => {
  vi.stubEnv("CRON_SECRET", "test");
  vi.stubEnv("HOUSEKEEPING_REPORT_ENABLED", "true");
  vi.stubEnv("HOUSEKEEPING_DB_WARN_BYTES", "1024");
  vi.stubEnv("HOUSEKEEPING_FILES_WARN_BYTES", "2048");
  vi.stubEnv("PIPELINE_QUALIFICATION_MODE", "observe");
  for (const method of ["info", "warn", "error"] as const)
    vi.spyOn(console, method).mockImplementation(() => {});
  rpc
    .mockReset()
    .mockResolvedValue({
      data: { mode: "report_only", databaseBytes: 1024, objectBytes: 200 },
    });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
it("requires a configured secret and explicit activation before database access", async () => {
  expect((await GET(request("wrong"))).status).toBe(401);
  vi.stubEnv("HOUSEKEEPING_REPORT_ENABLED", "");
  expect((await GET(request())).status).toBe(204);
  vi.stubEnv("CRON_SECRET", "");
  expect((await GET(request(""))).status).toBe(401);
  expect(rpc).not.toHaveBeenCalled();
});
it("protects observation mode records and reports threshold crossings", async () => {
  const response = await GET(request());
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect((await response.json()).warnings).toEqual(["databaseBytes"]);
  expect(rpc).toHaveBeenCalledWith("weekly_housekeeping_report", {
    p_live_from: null,
  });
  expect(console.warn).toHaveBeenCalledOnce();
});
it("reports only from the actual live routing cutoff", async () => {
  vi.stubEnv("PIPELINE_QUALIFICATION_MODE", "live");
  vi.stubEnv("PIPELINE_QUALIFICATION_FROM", "2025-01-01");
  vi.stubEnv("DOCKET_PIPELINE_ENABLED", "true");
  vi.stubEnv("PIPELINE_COMMS_ENABLED", "true");
  expect((await GET(request())).status).toBe(200);
  expect(rpc).toHaveBeenCalledWith("weekly_housekeeping_report", {
    p_live_from: "2025-01-01T00:00:00.000Z",
  });
});
it("fails closed without leaking storage errors", async () => {
  rpc.mockRejectedValue(new Error("sensitive details"));
  const response = await GET(request());
  expect(response.status).toBe(503);
  expect(await response.text()).toBe("");
  expect(console.error).toHaveBeenCalledWith("Housekeeping report unavailable");
});
