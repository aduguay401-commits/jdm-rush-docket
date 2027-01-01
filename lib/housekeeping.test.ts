import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { alertPlan, housekeeping, measure } from "./housekeeping";
import { mailboxBytes, notifyAdam } from "./housekeepingMail";

const mock = vi.hoisted(() => ({
  stock: vi.fn(),
  open: vi.fn(),
  close: vi.fn(),
  fetch: vi.fn(),
  send: vi.fn(),
  rpc: vi.fn(),
  insert: vi.fn(),
  update: vi.fn(),
  rows: [] as Record<string, unknown>[],
}));
vi.mock("server-only", () => ({}));
vi.mock("./inventory/japanStock", () => ({ weeklyStockHealth: mock.stock }));
vi.mock("./email", () => ({ sendEmail: mock.send }));
vi.mock("imapflow", () => ({
  ImapFlow: class {
    on() {}
    async connect() {}
    async list() {
      return ["\\All", "\\Trash", "\\Junk", "\\Sent"].map((path) => ({
        path,
        specialUse: path,
      }));
    }
    mailboxOpen = mock.open;
    fetch = mock.fetch;
    close = mock.close;
  },
}));
vi.mock("./supabase/server", () => ({
  createServerClient: () => ({
    rpc: mock.rpc,
    from: () => ({
      select: () => ({ gte: () => ({ order: () => ({ data: mock.rows }) }) }),
      insert: mock.insert,
      update: mock.update,
      delete: () => ({ lt: () => ({ eq: () => ({ not: () => ({}) }) }) }),
    }),
  }),
}));

const request = new Request("http://localhost/", {
  headers: { authorization: "Bearer fixture" },
});
const yesterday = {
  day: new Date(Date.now() - 86400000).toISOString().slice(0, 10),
  finished_at: "done",
  issues: ["failed" as const],
  notified: [],
};
const db = { rpc: mock.rpc } as unknown as Parameters<typeof measure>[0];
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("WEEKLY_INVENTORY_MODE", "catalog");
  for (const key of ["REPORT", "ALERTS", "AUTOMATION"])
    vi.stubEnv("HOUSEKEEPING_" + key + "_ENABLED", "true");
  for (const key of ["CLEANUP", "GMAIL"])
    vi.stubEnv("HOUSEKEEPING_" + key + "_ENABLED", "false");
  vi.stubEnv("DEV_MODE", "false");
  vi.stubEnv("CRON_SECRET", "fixture");
  vi.stubEnv("SMTP_USER", "support@jdmrushimports.ca");
  vi.stubEnv("SMTP_PASS", "fixture");
  mock.rows = [];
  mock.rpc.mockResolvedValue({
    data: { mode: "report_only", databaseBytes: 42, objectBytes: 32 },
  });
  mock.open.mockResolvedValue({ exists: 1 });
  mock.fetch.mockReturnValue([{ size: 10 }]);
  mock.send.mockResolvedValue({
    data: { accepted: ["adam@jdmrushimports.ca"] },
  });
  mock.insert.mockResolvedValue({});
  mock.update.mockReturnValue({ eq: () => ({}) });
  for (const method of ["warn", "info", "error"] as const)
    vi.spyOn(console, method).mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it("reads sizes only, keeps mailboxes read-only and skips overlapping labels", async () => {
  expect(await mailboxBytes()).toBe(30);
  expect(mock.fetch.mock.calls).toEqual(Array(3).fill(["1:*", { size: true }]));
  expect(mock.open.mock.calls.map((c) => c[1])).toEqual(
    Array(3).fill({ readOnly: true }),
  );
  expect(mock.close).toHaveBeenCalledOnce();
  mock.fetch.mockReturnValue([]);
  await expect(mailboxBytes()).rejects.toThrow("changed");
  expect(mock.close).toHaveBeenCalledTimes(2);
});
it("reports Gmail size separately and fails closed on a different account", async () => {
  vi.stubEnv("HOUSEKEEPING_GMAIL_ENABLED", "true");
  vi.stubEnv("HOUSEKEEPING_GMAIL_WARN_BYTES", "29");
  expect(await measure(db, null, false)).toMatchObject({
    gmailBytes: 30,
    warnings: ["gmailBytes"],
  });
  vi.stubEnv("SMTP_USER", "different@example.test");
  expect(await measure(db, null, false)).toMatchObject({
    gmailBytes: null,
    warnings: ["mailbox"],
  });
  expect(await notifyAdam(["mailbox"])).toBe(false);
  expect(mock.send).not.toHaveBeenCalled();
});
it("requires activation and a real cutover before attempting cleanup", async () => {
  vi.stubEnv("HOUSEKEEPING_CLEANUP_ENABLED", "true");
  expect((await measure(db, null, false)).cleanup).toBeNull();
  await expect(measure(db, null, true)).rejects.toThrow("Live routing");
  expect(mock.rpc.mock.calls.map((c) => c[0])).toEqual([
    "weekly_housekeeping_report",
    "weekly_housekeeping_report",
  ]);
  mock.rpc
    .mockResolvedValueOnce({
      data: { mode: "report_only", databaseBytes: 4, objectBytes: 8 },
    })
    .mockResolvedValueOnce({ data: { paused: true } });
  expect((await measure(db, "2026-01-01", true)).warnings).toContain("volume");
});
it("suppresses repeated alerts until the condition clears", () => {
  expect(alertPlan(["failed"]).pending).toEqual([]);
  expect(alertPlan(["failed"], yesterday).pending).toEqual(["failed"]);
  expect(
    alertPlan(["failed", "volume"], { ...yesterday, notified: ["failed"] }),
  ).toEqual({ pending: ["volume"], carried: ["failed"] });
  expect(alertPlan([], { ...yesterday, notified: ["failed"] })).toEqual({
    pending: [],
    carried: [],
  });
});
it("alerts only Adam on consecutive failures, without including database errors", async () => {
  mock.rows = [yesterday];
  mock.rpc.mockRejectedValue(new Error("private details"));
  expect((await housekeeping(request)).status).toBe(503);
  expect(mock.send).toHaveBeenCalledOnce();
  const mail = mock.send.mock.calls[0][0];
  expect(mail.to).toBe("adam@jdmrushimports.ca");
  expect(Object.keys(mail).sort()).toEqual(["from", "subject", "text", "to"]);
  expect(mail.text).not.toContain("private details");
});
it("detects a missed run without invoking cleanup and skips duplicate schedulers", async () => {
  expect((await housekeeping(request, true)).status).toBe(204);
  expect(mock.send).toHaveBeenCalledOnce();
  mock.insert.mockResolvedValue({ error: { code: "23505" } });
  expect((await housekeeping(request)).status).toBe(204);
  expect(mock.rpc).not.toHaveBeenCalled();
  expect(mock.send).toHaveBeenCalledOnce();
});
it("records healthy runs without mail and never sends from development", async () => {
  expect((await housekeeping(request)).status).toBe(200);
  vi.stubEnv("DEV_MODE", "true");
  expect(await notifyAdam(["missed"])).toBe(false);
  expect(mock.send).not.toHaveBeenCalled();
});

it("keeps stock monitoring optional and out of preview", async () => {
  await measure(db, null, true);
  vi.stubEnv("WEEKLY_STOCK_MONITOR_ENABLED", "true");
  vi.stubEnv("VERCEL_ENV", "preview");
  await measure(db, null, true);
  expect(mock.stock).not.toHaveBeenCalled();
});

it("notifies Adam once on expiry and escalates separately before Friday delivery", async () => {
  vi.stubEnv("WEEKLY_STOCK_MONITOR_ENABLED", "true");
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2027-01-07T08:30:00Z"));
  mock.stock.mockResolvedValue({ state: "stale" });
  expect((await housekeeping(request)).status).toBe(200);
  expect(mock.send).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    to: "adam@jdmrushimports.ca", text: expect.stringContaining("inventory is stale"),
  }));
  mock.rows = [{ day: "2027-01-07", issues: ["weeklyStock"], notified: ["weeklyStock"], finished_at: "done" }];
  expect(alertPlan(["weeklyStock"], { ...yesterday, notified: ["weeklyStock"] }).pending).toEqual([]);
  vi.setSystemTime(new Date("2027-01-08T08:30:00Z"));
  mock.stock.mockResolvedValue({ state: "fresh", expiresAt: Date.parse("2027-01-08T12:00:00Z") });
  expect((await housekeeping(request)).status).toBe(200);
  expect(mock.send).toHaveBeenCalledTimes(2);
  expect(mock.send.mock.calls[1][0].text).toContain("delivery is at risk");
  mock.stock.mockResolvedValue({ state: "fresh", expiresAt: Date.parse("2027-01-09T00:00:00Z") });
  expect((await measure(db, null, true)).warnings).toEqual([]);
});

it("ignores catalog warnings in automatic mode even if the old monitoring flag remains set",async()=>{
  vi.stubEnv("WEEKLY_INVENTORY_MODE","automatic");
  vi.stubEnv("WEEKLY_STOCK_MONITOR_ENABLED","true");
  await measure(db,null,true);
  expect(mock.stock).not.toHaveBeenCalled();
});
