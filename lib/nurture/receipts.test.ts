import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/system/weekly-receipts/route";

const db = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createServerClient: () => db }));
const key = "a".repeat(48);
const event = {
  eventId: "evt_19",
  messageId: "weekly-90821741-5be9-47b4-8ccd-cbadca23a707@jdmrushimports.ca",
  recipient: " Buyer@example.test ",
  type: "delivered",
  occurredAt: new Date().toISOString(),
};
function request(payload: unknown = event, age = 0, secret = key) {
  const stamp = String(Math.floor(Date.now() / 1000) - age);
  const body = JSON.stringify(payload);
  const signature = createHmac("sha256", secret)
    .update(stamp + "." + body)
    .digest("hex");
  return new Request("https://example.test/api/system/weekly-receipts", {
    method: "POST",
    body,
    headers: { "x-weekly-timestamp": stamp, "x-weekly-signature": signature },
  });
}

describe("weekly delivery evidence", () => {
  beforeEach(() => {
    vi.stubEnv("WEEKLY_RECEIPTS_ENABLED", "true");
    vi.stubEnv("WEEKLY_RECEIPTS_SECRET", key);
    db.rpc.mockReset().mockResolvedValue({ data: "recorded" });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });
  it("requires explicit activation and a dedicated signing key", async () => {
    vi.stubEnv("WEEKLY_RECEIPTS_ENABLED", "false");
    expect((await POST(request())).status).toBe(503);
    vi.stubEnv("WEEKLY_RECEIPTS_ENABLED", "true");
    vi.stubEnv("WEEKLY_RECEIPTS_SECRET", "short");
    expect((await POST(request())).status).toBe(503);
    expect(db.rpc).not.toHaveBeenCalled();
  });
  it("rejects invalid, tampered and replayed signatures", async () => {
    const signed = request();
    const changed = new Request(signed.url, {
      method: "POST",
      headers: signed.headers,
      body: JSON.stringify({ ...event, type: "complaint" }),
    });
    for (const req of [
      changed,
      request(event, 301),
      request(event, -302),
      request(event, 0, "bad"),
      new Request(signed.url, { method: "POST" }),
    ])
      expect((await POST(req)).status).toBe(401);
    expect(db.rpc).not.toHaveBeenCalled();
  });
  it("rejects other events, impossible dates and oversized requests", async () => {
    for (const field of [
      { type: "accepted" },
      { type: "opened" },
      { type: "temporary_bounce" },
      { messageId: "<other@example.test>" },
      { occurredAt: "2026-02-31T00:00:00Z" },
      { occurredAt: "2099-01-01T00:00:00Z" },
      { recipient: "a@b,c@d" },
      { eventId: "a".repeat(4097) },
      { text: "unnecessary" },
    ])
      expect((await POST(request({ ...event, ...field }))).status).toBe(401);
    expect(db.rpc).not.toHaveBeenCalled();
  });
  it.each(["complaint", "permanent_bounce", "delivered", "failed"])(
    "binds signed %s to one message",
    async (type) => {
      expect((await POST(request({ ...event, type }))).status).toBe(204);
      expect(db.rpc).toHaveBeenCalledWith("record_weekly_receipt", {
        p_event: event.eventId,
        p_message: "<" + event.messageId + ">",
        p_recipient: "buyer@example.test",
        p_kind: type,
        p_occurred: event.occurredAt,
      });
    },
  );
  it("acknowledges only successful writes or identical retries", async () => {
    for (const [data, status] of [
      ["recorded", 204],
      ["duplicate", 204],
      ["conflict", 409],
      ["unmatched", 409],
      [null, 503],
    ]) {
      db.rpc.mockResolvedValueOnce({ data });
      expect((await POST(request())).status).toBe(status);
    }
    db.rpc.mockRejectedValueOnce(Error("private"));
    expect((await POST(request())).status).toBe(503);
  });
});
