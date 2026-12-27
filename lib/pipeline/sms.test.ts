import { normalizeContact, routeInbound } from "./routing";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import Twilio from "twilio";
import { POST as inbound } from "@/app/api/webhooks/twilio/sms/route";
import { POST as status } from "@/app/api/webhooks/twilio/sms-delivery/route";
import { callbackPath, submitSms } from "./sms";
import { smsRush } from "./smsRush";
import { smsChoice } from "./smsConsent";
import { parseChange } from "./input";

const mock = vi.hoisted(() => ({
  send: vi.fn(),
  db: { rpc: vi.fn(), from: vi.fn() },
  relay: vi.fn(),
  after: vi.fn(),
  upsert: vi.fn(),
}));
vi.mock("twilio", async (importOriginal) => {
  const actual = await importOriginal<{ default: typeof Twilio }>();
  const fake = Object.assign(() => ({ messages: { create: mock.send } }), {
    validateRequest: actual.default.validateRequest,
    getExpectedTwilioSignature: actual.default.getExpectedTwilioSignature,
  });
  return { default: fake };
});
vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: mock.after }));
vi.mock("@/lib/supabase/server", () => ({ createServerClient: () => mock.db }));
vi.mock("./relay", () => ({ handleRelay: mock.relay }));

const account = "AC" + "1".repeat(32),
  sid = "SM" + "2".repeat(32),
  token = "auth-fixture",
  from = "+12045550123",
  to = "+12045550124",
  origin = "https://example.test";
const docketId = "aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa",
  attemptId = "bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb";
const contact = from.slice(1);
const job = {
  attemptId,
  docketId,
  contact,
  text: "A brief answer",
  who: "Adam",
};
const turn = {
  channel: "SMS" as const,
  text: "Hello",
  contact,
  providerId: sid,
  threadId: contact,
  docketId,
  epoch: 1,
};
const gate = {
  active: true,
  docketId,
  epoch: 1,
  qualification: { mode: "live" },
};
const db = mock.db as unknown as Parameters<typeof submitSms>[0];
const hook = "/api/webhooks/twilio/sms";
function signed(fields: Record<string, string>, path = hook, key = token) {
  const params = {
    AccountSid: account,
    From: from,
    To: to,
    MessageSid: sid,
    Body: "Hello",
    ...fields,
  };
  const url = origin + path;
  return new Request(url, {
    method: "POST",
    headers: {
      "x-twilio-signature": Twilio.getExpectedTwilioSignature(key, url, params),
    },
    body: new URLSearchParams(params),
  });
}
beforeEach(() => {
  vi.resetAllMocks();
  for (const [key, value] of Object.entries({
    TWILIO_AUTH_TOKEN: token,
    TWILIO_ACCOUNT_SID: account,
    TWILIO_PHONE_NUMBER: to,
    NEXT_PUBLIC_APP_URL: origin,
    DEV_MODE: "false",
    PIPELINE_SMS_ENABLED: "true",
    PIPELINE_SMS_RUSH_ENABLED: "true",
    PIPELINE_COMMS_ENABLED: "true",
    DOCKET_PIPELINE_ENABLED: "true",
    SMS_RUSH_URL: "https://relay.example.test",
    SMS_RUSH_SECRET: "x".repeat(32),
  }))
    vi.stubEnv(key, value);
  mock.db.from.mockReturnValue({ upsert: mock.upsert });
  mock.upsert.mockResolvedValue({ error: null });
  mock.db.rpc.mockResolvedValue({ data: true });
  mock.relay.mockResolvedValue(gate);
  mock.send.mockResolvedValue({ sid, status: "queued" });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ text: "Hello back" })),
  );
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it("requires signed requests on our account and number before any writes", async () => {
  for (const req of [
    signed({}, hook, "wrong"),
    signed({ AccountSid: "ACbad" }),
    signed({ To: from }),
    signed({ From: "not a number" }),
  ])
    expect((await inbound(req)).status).toBe(403);
  expect(mock.db.from).not.toHaveBeenCalled();
  expect(mock.relay).not.toHaveBeenCalled();
});
it("records STOP even while sending is disabled", async () => {
  vi.stubEnv("PIPELINE_SMS_ENABLED", "false");
  expect((await inbound(signed({}))).status).toBe(503);
  expect((await inbound(signed({ Body: "STOP" }))).status).toBe(200);
  expect(mock.upsert).toHaveBeenCalledWith(
    { kind: "stop", phone: contact, sid },
    expect.objectContaining({ ignoreDuplicates: true }),
  );
  expect(mock.relay).not.toHaveBeenCalled();
});
it.each(["HELP", "START", "STOP", "CANCEL"])(
  "never dispatches Rush on %s",
  async (Body) => {
    expect((await inbound(signed({ Body }))).status).toBe(200);
    expect(mock.after).not.toHaveBeenCalled();
    expect(mock.send).not.toHaveBeenCalled();
  },
);
it("routes one signed turn and skips a duplicate or held turn", async () => {
  mock.relay
    .mockResolvedValueOnce(gate)
    .mockResolvedValueOnce({ active: false });
  for (let i = 0; i < 2; i++)
    expect((await inbound(signed({}))).status).toBe(200);
  expect(mock.relay).toHaveBeenCalledWith(
    expect.objectContaining({
      contact,
      threadId: contact,
      providerId: sid,
      channel: "SMS",
      op: "inbound",
    }),
  );
  expect(mock.after).toHaveBeenCalledTimes(1);
});
it("rechecks ownership after the model completes", async () => {
  mock.relay
    .mockResolvedValueOnce(gate)
    .mockResolvedValueOnce({ ...gate, epoch: 2 });
  await smsRush(turn);
  expect(fetch).toHaveBeenCalledOnce();
  expect(mock.send).not.toHaveBeenCalled();
});
it("blocks unsafe model output", async () => {
  vi.mocked(fetch).mockResolvedValueOnce(Response.json({ text: "ASNET lot" }));
  await smsRush(turn);
  expect(mock.send).not.toHaveBeenCalled();
});
it("records Rush only after Twilio accepts", async () => {
  await smsRush(turn);
  expect(mock.send).toHaveBeenCalledOnce();
  expect(mock.relay).toHaveBeenLastCalledWith(
    expect.objectContaining({ op: "rush", providerId: sid, docketId }),
  );
});
it("guards the staff send and never retries a timeout", async () => {
  mock.db.rpc.mockResolvedValueOnce({ data: false });
  expect(await submitSms(db, job)).toBe("failed");
  expect(mock.send).not.toHaveBeenCalled();
  mock.send.mockRejectedValueOnce(Error("timeout"));
  expect(await submitSms(db, job)).toBe("unknown");
  expect(mock.send).toHaveBeenCalledOnce();
  expect(await submitSms(db, job)).toBeNull();
  expect(mock.send).toHaveBeenLastCalledWith(
    expect.objectContaining({
      to: from,
      from: to,
      statusCallback: origin + callbackPath(docketId, attemptId),
    }),
  );
});
it("uses a signed terminal receipt for the exact attempt", async () => {
  const fields = { From: to, To: from, MessageStatus: "delivered" };
  const path = callbackPath(docketId, attemptId);
  expect((await status(signed(fields, path, "wrong"))).status).toBe(403);
  expect(
    (await status(signed({ ...fields, MessageStatus: "sent" }, path))).status,
  ).toBe(204);
  expect(mock.relay).not.toHaveBeenCalled();
  expect((await status(signed(fields, path))).status).toBe(204);
  expect(mock.relay).toHaveBeenCalledWith(
    expect.objectContaining({
      op: "receipt",
      messageId: attemptId,
      docketId,
      status: "sent",
      providerId: sid,
      contact,
    }),
  );
});
it("permits text only when enabled", () => {
  const change = {
    docketId,
    revision: 0,
    action: {
      type: "send",
      channel: "SMS",
      text: "Test",
      requestId: attemptId,
    },
  };
  expect(parseChange(change, true)).toBeTruthy();
  expect(
    parseChange(
      { ...change, action: { ...change.action, fileIds: [attemptId] } },
      true,
    ),
  ).toBeNull();
  vi.stubEnv("PIPELINE_SMS_ENABLED", "false");
  expect(parseChange(change, true)).toBeNull();
});
it("accepts only current, explicit, trusted website permission", () => {
  vi.stubEnv("INTAKE_PROXY_SECRET", "proxy");
  vi.stubEnv("PIPELINE_SMS_FORMS_ENABLED", "true");
  const req = new Request(origin, {
    headers: {
      "content-type": "application/json",
      "x-intake-proxy-secret": "proxy",
    },
  });
  const choice = {
    sms_opt_in: true,
    sms_version: "sms-2026-12-28",
    customer_phone: from,
  };
  expect(smsChoice(req, choice)?.phone).toBe(from);
  expect(smsChoice(req, { ...choice, sms_opt_in: false })).toBeNull();
  expect(smsChoice(new Request(origin), choice)).toBeNull();
});

it("routes short international SMS keys to the signed number only", () => {
  for (const phone of ["4912345678", "354123456"]) {
    expect(normalizeContact("SMS", phone)).toBe(phone);
    expect(routeInbound([
      {docketId: "local", email: "", phone: "+1" + phone},
      {docketId: "international", email: "", phone: "+" + phone},
    ], [], {channel: "SMS", contact: phone, threadId: phone})).toBe("international");
  }
  expect(normalizeContact("WhatsApp", "2045550123")).toBe("12045550123");
});
