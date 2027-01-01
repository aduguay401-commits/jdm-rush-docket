import { createHmac } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/system/weekly-provider/route";
import { sendWeeklyEmail } from "./provider";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  insert: vi.fn(),
  smtp: vi.fn(),
  fetch: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/email", () => ({ sendEmail: mocks.smtp }));
vi.mock("@/lib/supabase/server", () => ({
  createServerClient: () => ({
    from: () => ({ insert: mocks.insert }),
    rpc: mocks.rpc,
  }),
}));

const provider = "11111111-1111-4111-8111-111111111111";
const token = "22222222-2222-4222-8222-222222222222";
const message =
  "<weekly-33333333-3333-4333-8333-333333333333@jdmrushimports.ca>";
const key = Buffer.from("fixtures-only-for-weekly-provider");
const recipient = "buyer@example.test";
const mail = {
  to: recipient,
  from: "support@jdmrushimports.ca",
  subject: "Weekly matches",
  html: '<img src="cid:vehicle">',
  text: "Your matches",
  headers: { "Message-ID": message },
  listUnsubscribe: { url: "https://example.test/unsubscribe", oneClick: true },
  attachments: [
    {
      filename: "car.jpg",
      content: Buffer.from("photo"),
      contentType: "image/jpeg",
      cid: "vehicle",
      contentDisposition: "inline" as const,
    },
  ],
};
const data = {
  email_id: provider,
  tags: { weekly_token: token },
  to: [recipient],
  message_id: "<assigned@example.test>",
};
const event = {
  type: "email.delivered",
  created_at: new Date().toISOString(),
  data,
};
function signed(body: unknown = event, age = 0) {
  const id = "msg_fixture",
    stamp = Math.floor(Date.now() / 1000) - age;
  const raw = JSON.stringify(body);
  const mac = createHmac("sha256", key)
    .update(id + "." + stamp + "." + raw)
    .digest("base64");
  return new Request("https://example.test/api/system/weekly-provider", {
    method: "POST",
    body: raw,
    headers: {
      "svix-id": id,
      "svix-signature": "v1,old v1," + mac,
      "svix-timestamp": String(stamp),
    },
  });
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("fetch", mocks.fetch);
  mocks.insert.mockReturnValue({
    select: () => ({ single: async () => ({ data: { token } }) }),
  });
  mocks.rpc.mockImplementation(async (name) => ({
    data: name === "bind_weekly_provider" ? message : "recorded",
  }));
  mocks.fetch.mockResolvedValue(Response.json({ id: provider }));
  for (const [k, v] of Object.entries({
    DEV_MODE: "false",
    WEEKLY_DELIVERY_ENABLED: "true",
    WEEKLY_RECEIPTS_ENABLED: "true",
    WEEKLY_MAIL_PROVIDER: "resend",
    WEEKLY_RESEND_API_KEY: "re_test",
    WEEKLY_RESEND_WEBHOOK_SECRET: "whsec_" + key.toString("base64"),
  }))
    vi.stubEnv(k, v);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("leaves SMTP as the default transport", async () => {
  vi.stubEnv("WEEKLY_MAIL_PROVIDER", "");
  await sendWeeklyEmail(mail);
  expect(mocks.smtp).toHaveBeenCalledWith(mail);
  expect(mocks.fetch).not.toHaveBeenCalled();
});
it("reserves an opaque identifier before sending and preserves CID and one-click", async () => {
  const result = await sendWeeklyEmail(mail);
  expect(result.data.accepted).toEqual([recipient]);
  expect(mocks.insert).toHaveBeenCalledWith({
    message_id: message,
    recipient_email: recipient,
  });
  const [url, req] = mocks.fetch.mock.calls[0];
  expect(url).toBe("https://api.resend.com/emails");
  expect(req.headers["Idempotency-Key"]).toBe("weekly/" + token);
  const payload = JSON.parse(req.body);
  expect(payload.attachments[0]).toMatchObject({
    content: Buffer.from("photo").toString("base64"),
    content_id: "vehicle",
  });
  expect(payload.headers).toEqual({
    "List-Unsubscribe": "<https://example.test/unsubscribe>",
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  });
  expect(payload.tags).toEqual([{ name: "weekly_token", value: token }]);
  expect(mocks.rpc).toHaveBeenCalledWith("bind_weekly_provider", {
    p_provider: provider,
    p_recipient: recipient,
    p_token: token,
    p_wire: null,
  });
  expect(mocks.smtp).not.toHaveBeenCalled();
});
it("never falls back or retries after uncertain delivery", async () => {
  mocks.fetch.mockRejectedValueOnce(Error("timeout"));
  await expect(sendWeeklyEmail(mail)).rejects.toThrow();
  mocks.rpc.mockResolvedValueOnce({ data: null });
  await expect(sendWeeklyEmail(mail)).rejects.toThrow();
  expect(mocks.fetch).toHaveBeenCalledTimes(2);
  expect(mocks.smtp).not.toHaveBeenCalled();
});
it("fails closed for private data, missing keys, copies, duplicates and disabled settings", async () => {
  await expect(sendWeeklyEmail({ ...mail, text: "ASNET" })).rejects.toThrow();
  await expect(
    sendWeeklyEmail({ ...mail, cc: "other@example.test" }),
  ).rejects.toThrow();
  mocks.insert.mockReturnValueOnce({
    select: () => ({ single: async () => ({ error: "duplicate" }) }),
  });
  await expect(sendWeeklyEmail(mail)).rejects.toThrow();
  vi.stubEnv("WEEKLY_RESEND_WEBHOOK_SECRET", "");
  await expect(sendWeeklyEmail(mail)).rejects.toThrow();
  expect((await POST(signed())).status).toBe(503);
  expect(mocks.fetch).not.toHaveBeenCalled();
});
it("accepts the official Svix manual verification fixture", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(1731705121000);
  vi.stubEnv("WEEKLY_RESEND_WEBHOOK_SECRET", "whsec_plJ3nmyCDGBKInavdOK15jsl");
  const req = new Request("https://example.test", {
    method: "POST",
    body: '{"event_type":"ping","data":{"success":true}}',
    headers: {
      "svix-id": "msg_loFOjxBNrRLzqYUf",
      "svix-timestamp": "1731705121",
      "svix-signature": "v1,rAvfW3dJ/X/qxhsaXPOyyCGmRKsaKWcsNccKXlIktD0=",
    },
  });
  expect((await POST(req)).status).toBe(204);
  expect(mocks.rpc).not.toHaveBeenCalled();
});
it.each([
  ["email.complained", "complaint"],
  ["email.failed", "failed"],
  ["email.delivered", "delivered"],
  ["email.bounced", "permanent_bounce"],
])("maps %s only after binding", async (type, kind) => {
  const req = signed({
    ...event,
    type,
    data: { ...data, bounce: { type: "Permanent" } },
  });
  expect((await POST(req)).status).toBe(204);
  expect(mocks.rpc).toHaveBeenNthCalledWith(1, "bind_weekly_provider", {
    p_token: token,
    p_recipient: recipient,
    p_provider: provider,
    p_wire: data.message_id,
  });
  expect(mocks.rpc).toHaveBeenNthCalledWith(2, "record_weekly_receipt", {
    p_message: message,
    p_kind: kind,
    p_recipient: recipient,
    p_event: "resend:msg_fixture",
    p_occurred: event.created_at,
  });
});
it("does not permanently suppress transient bounces", async () => {
  await POST(
    signed({
      ...event,
      type: "email.bounced",
      data: { ...data, bounce: { type: "Transient" } },
    }),
  );
  expect(mocks.rpc).toHaveBeenLastCalledWith(
    "record_weekly_receipt",
    expect.objectContaining({ p_kind: "failed" }),
  );
});
it("rejects stale or changed bodies and ignores opens and unrelated mail", async () => {
  const req = signed();
  expect(
    (
      await POST(
        new Request(req.url, {
          method: "POST",
          headers: req.headers,
          body: JSON.stringify(event) + " ",
        }),
      )
    ).status,
  ).toBe(401);
  expect((await POST(signed(event, 302))).status).toBe(401);
  expect((await POST(signed({ ...event, type: "email.opened" }))).status).toBe(
    204,
  );
  expect(
    (await POST(signed({ ...event, data: { ...data, tags: {} } }))).status,
  ).toBe(204);
  expect(
    (
      await POST(
        signed({ ...event, data: { ...data, to: [recipient, recipient] } }),
      )
    ).status,
  ).toBe(400);
  expect(mocks.rpc).not.toHaveBeenCalled();
});
it("refuses mismatched message linkage and retries storage errors", async () => {
  mocks.rpc.mockResolvedValueOnce({ data: null });
  expect((await POST(signed())).status).toBe(409);
  mocks.rpc.mockRejectedValueOnce(Error("timeout"));
  expect((await POST(signed())).status).toBe(503);
  expect(mocks.rpc).toHaveBeenCalledTimes(2);
});

it("checks a late stop after the Resend reservation and before network delivery", async () => {
  const guard = vi.fn(async () => false);
  expect((await sendWeeklyEmail(mail, guard)).error).toBe("blocked");
  expect(mocks.insert.mock.invocationCallOrder[0]).toBeLessThan(guard.mock.invocationCallOrder[0]);
  expect(mocks.fetch).not.toHaveBeenCalled();
  expect(mocks.smtp).not.toHaveBeenCalled();
  expect(mocks.rpc).not.toHaveBeenCalled();
});
