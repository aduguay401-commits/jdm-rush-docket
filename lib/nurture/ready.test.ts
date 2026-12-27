import { afterEach, beforeEach, expect, it, vi } from "vitest";

import * as route from "@/app/api/nurture/ready/[token]/route";
import type { PipelineEvent } from "@/lib/pipeline/contract";
import { mapRecord, type LegacyRow } from "@/lib/pipeline/mapping";
import { available, confirmReady, readyUrl } from "./ready";

const db = vi.hoisted(() => ({ load: vi.fn(), appendEvent: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createServerClient: () => ({}) }));
vi.mock("@/lib/pipeline/store", () => db);

const id = "11111111-1111-4111-8111-111111111111";
const email = "test@example.test";
const time = "2026-02-01T00:00:00Z";
const origin = "https://docket.example.test";
const row: LegacyRow = {
  id,
  created_at: time,
  status: "new",
  customer_first_name: "Alex",
  customer_last_name: null,
  customer_phone: null,
  customer_email: email,
  vehicle_make: "Toyota",
  vehicle_model: "Chaser",
  vehicle_year: 1999,
  vehicle_description: null,
  destination_city: "Winnipeg",
  destination_province: "MB",
  lead_source: "exact_quote",
  budget_bracket: null,
  timeline: null,
  additional_notes: null,
  is_archived: false,
  is_flagged: false,
  lost_reason: null,
  agreement_signed: false,
  agreement_sent_at: null,
  deposit_paid: false,
};
const events: PipelineEvent[] = [];
const record = { row, signed: false, events };
const add = (
  action: PipelineEvent["action"],
  actor_role: PipelineEvent["actor_role"] = "Relay",
) =>
  events.push({
    action,
    actor_role,
    revision: events.length + 1,
    created_at: time,
    baseline: events.length
      ? null
      : { stage: 0, archived: null, reviewed: true, rush: true },
  });
const token = async () => (await readyUrl(id, email))!.split("/").pop()!;

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_APP_URL", origin);
  vi.stubEnv("DOCKET_PIPELINE_ENABLED", "true");
  vi.stubEnv("PIPELINE_COMMS_ENABLED", "true");
  vi.stubEnv("PIPELINE_QUALIFICATION_MODE", "live");
  vi.stubEnv("PIPELINE_QUALIFICATION_FROM", "2026-01-01T00:00:00Z");
  vi.stubEnv("WEEKLY_TRIALS_ENABLED", "true");
  vi.stubEnv("WEEKLY_READY_SECRET", "r".repeat(32));
  events.length = 0;
  db.load.mockResolvedValue([record]);
  db.appendEvent.mockImplementation(async (_, __, action) => add(action));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
  vi.useRealTimers();
});

it("generates opaque unique links and performs no reads or writes when opened", async () => {
  const t = await token();
  expect(t).not.toContain(email);
  expect(t).not.toContain(id);
  expect(t).not.toEqual(await token());
  expect(available(t)).toBe(true);
  expect(route).not.toHaveProperty("GET");
  expect(db.load).not.toHaveBeenCalled();
  expect(db.appendEvent).not.toHaveBeenCalled();
});

it("fails closed on bad tags, expiry, weak secrets, disabled trials and observation", async () => {
  vi.useFakeTimers();
  const t = await token();
  expect(await confirmReady("x" + t.slice(1) + "x")).toBe(false);
  vi.stubEnv("PIPELINE_QUALIFICATION_MODE", "observe");
  expect(await confirmReady(t)).toBe(false);
  vi.stubEnv("PIPELINE_QUALIFICATION_MODE", "live");
  vi.setSystemTime(Date.now() + 31 * 86400000);
  expect(await confirmReady(t)).toBe(false);
  vi.stubEnv("WEEKLY_TRIALS_ENABLED", undefined);
  expect(await readyUrl(id, email)).toBeNull();
  vi.stubEnv("WEEKLY_TRIALS_ENABLED", "true");
  vi.stubEnv("WEEKLY_READY_SECRET", "weak");
  expect(await readyUrl(id, email)).toBeNull();
  expect(db.load).not.toHaveBeenCalled();
});

it("rejects mismatched addresses and archived or deleted opportunities", async () => {
  for (const fields of [
    { customer_email: "else@example.test" },
    { is_archived: true },
    { id: "another" },
  ]) {
    db.load.mockResolvedValueOnce([{ ...record, row: { ...row, ...fields } }]);
    expect(await confirmReady(await token())).toBe(false);
  }
  db.load.mockResolvedValueOnce([]);
  expect(await confirmReady(await token())).toBe(false);
  expect(db.appendEvent).not.toHaveBeenCalled();
});

it("requires explicit same-origin confirmation, promotes once and preserves manual changes on replay", async () => {
  const t = await token();
  const post = (requestOrigin: string, confirm: boolean) =>
    route.POST(
      new Request(origin, {
        method: "POST",
        headers: { origin: requestOrigin, "content-type": "application/json" },
        body: JSON.stringify({ confirm }),
      }),
      { params: Promise.resolve({ token: t }) },
    );
  expect((await post("https://else.example.test", true)).status).toBe(403);
  expect((await post(origin, false)).status).toBe(400);
  expect(db.load).not.toHaveBeenCalled();
  expect((await post(origin, true)).status).toBe(200);
  expect(mapRecord(row, false, events).order).toMatchObject({
    ready: true,
    reviewed: false,
    stage: 0,
    rush: false,
    routing: { workspace: "sales", signal: "ready" },
  });
  expect(db.appendEvent).toHaveBeenCalledWith(
    {},
    record,
    expect.objectContaining({ origin: "confirmation", signal: "ready" }),
    { id: null, role: "Relay" },
  );
  add({ type: "readiness", ready: false }, "Adam");
  expect((await post(origin, true)).status).toBe(200);
  expect(db.appendEvent).toHaveBeenCalledTimes(1);
});

it("reloads on concurrent confirmation and preserves the existing staff owner and stage", async () => {
  add({ type: "take" }, "Marcus");
  add({ type: "move", stage: 1 }, "Marcus");
  db.appendEvent.mockImplementationOnce(async (_, __, action) => {
    add(action);
    throw Object.assign(new Error("conflict"), { status: 409 });
  });
  expect(await confirmReady(await token())).toBe(true);
  expect(db.load).toHaveBeenCalledTimes(2);
  expect(db.appendEvent).toHaveBeenCalledTimes(1);
  expect(mapRecord(row, false, events).order).toMatchObject({
    stage: 1,
    rush: false,
    ready: true,
    routing: { owner: "Marcus" },
  });
});
