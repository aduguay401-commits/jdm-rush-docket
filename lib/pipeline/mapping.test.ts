import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { PipelineError, type PipelineEvent } from "./contract";
import { LEGACY_COLUMNS, mapRecord, type LegacyRow } from "./mapping";
import type { Action } from "./types";

const row: LegacyRow = {
  id: "11111111-1111-1111-1111-111111111111",
  created_at: "2026-01-01T00:00:00Z",
  status: "new",
  customer_first_name: "Test",
  customer_last_name: "Buyer",
  customer_email: "buyer@example.com",
  customer_phone: "204-555-0100",
  vehicle_year: 1998,
  vehicle_make: "Toyota",
  vehicle_model: "Chaser",
  vehicle_description: "Manual",
  destination_city: "Winnipeg",
  destination_province: "MB",
  budget_bracket: "$20,000–$29,999",
  timeline: "Within 2 months",
  additional_notes: "No rust repairs",
  is_archived: false,
  is_flagged: false,
  lost_reason: null,
  agreement_signed: false,
  agreement_sent_at: null,
  deposit_paid: false,
};

const event = (revision: number, action: Action, extra: Partial<PipelineEvent> = {}): PipelineEvent => ({
  revision,
  action,
  actor_role: "Adam",
  created_at: "2026-01-02T00:00:00Z",
  baseline: revision === 1 ? { stage: 0, archived: null, reviewed: false } : null,
  ...extra,
});

function map(overrides: Partial<LegacyRow> = {}, signed = false, events: PipelineEvent[] = []) {
  return mapRecord({ ...row, ...overrides }, signed, events);
}

describe("legacy docket mapping", () => {
  it("selects only explicitly mapped docket fields and exposes safe defaults", () => {
    expect(LEGACY_COLUMNS.split(",")).toEqual(Object.keys(row));
    const result = map();
    expect(result).toMatchObject({
      docketId: row.id,
      revision: 0,
      review: null,
      order: {
        id: 0,
        name: "Test Buyer",
        vehicle: "1998 Toyota Chaser",
        created: Date.parse(row.created_at!),
        city: "Winnipeg",
        province: "MB",
        stage: 0,
        rush: false,
        reviewed: false,
        ready: false,
        deposit: null,
        agreement: "Not sent",
        target: "",
        max: "",
        msgs: [],
      },
    });
    expect(result.order.notes).toContain("No rust repairs");
    expect(result.order.notes).toContain("Manual");
    expect(result.order.notes).toContain("$20,000–$29,999");
  });

  it.each([
    ["new", 0],
    ["questions_sent", 1],
    ["answers_received", 1],
    ["research_in_progress", 1],
    ["report_sent", 1],
    ["decision_made", 2],
    ["sold_in_delivery", 4],
    ["cleared", 4],
  ])("maps %s to stage %i without deriving a paid deposit", (status, stage) => {
    const result = map({ status, deposit_paid: true, agreement_signed: true }, true);
    expect(result.order.stage).toBe(stage);
    expect(result.order.deposit).toBeNull();
    expect(result.review).toContain("Legacy deposit marked paid");
    if (stage === 4) {
      expect(result.order.delivery).toBe(status);
      expect(result.review).toContain("Historical purchase");
    }
  });

  it.each([null, "unexpected"])("flags unknown status %s", status => {
    expect(map({ status })).toMatchObject({
      order: { stage: 0, reviewed: false },
      review: expect.any(String),
    });
  });

  it.each(["lost", "paused", "unresponsive"])("preserves %s as archived for review", status => {
    const result = map({ status, lost_reason: "Historical reason" });
    expect(result.order.archived).toBe("Historical reason");
    expect(result.review).toBeTruthy();
  });

  it("preserves explicit archive and flag state", () => {
    const result = map({ status: "report_sent", is_archived: true, is_flagged: true });
    expect(result.order.stage).toBe(1);
    expect(result.order.archived).toBeTruthy();
    expect(result.order.attn).toContain("Flagged");
  });

  it("requires both signature flag and evidence", () => {
    const agreement_sent_at = "2026-01-01T02:00:00Z";
    expect(map({ agreement_sent_at }).order.agreement).toBe("Sent");
    expect(map({ agreement_sent_at, agreement_signed: true }).order.agreement).toBe("Sent");
    expect(map({ agreement_signed: true }).review).toContain("verified signature evidence");
    expect(map({ agreement_sent_at }, true).order.agreement).toBe("Sent");
    expect(map({ agreement_signed: true }, true).order.agreement).toBe("Signed");
  });
});

describe("pipeline event replay", () => {
  it("anchors workflow state and preserves staff edits over the current legacy row", () => {
    const events = [
      event(1, { type: "move", stage: 1 }),
      event(2, { type: "edit", fields: { name: "Updated Buyer", alts: ["Honda Acty"] } }),
      event(3, { type: "read" }, { actor_role: "Marcus" }),
      event(4, { type: "send", channel: "Note", text: "Review specs" }),
      event(5, { type: "archive", reason: "Waiting until spring" }),
    ];
    const result = map({ status: "report_sent", is_archived: true, customer_email: "new@example.com" }, false, events);
    expect(result).toMatchObject({
      revision: 5,
      order: {
        stage: 1,
        archived: "Waiting until spring",
        reviewed: true,
        readBy: "Marcus",
        name: "Updated Buyer",
        alts: ["Honda Acty"],
        email: "new@example.com",
        rush: false,
      },
    });
    expect(result.order.msgs.find(message => message.dir === "note")).toMatchObject({
      text: "Review specs",
      who: "Adam",
      at: Date.parse(events[3].created_at),
    });
  });

  it("restores an archived baseline despite later legacy changes", () => {
    const result = map({}, false, [
      event(1, { type: "restore" }, {
        baseline: { stage: 1, archived: "Waiting", reviewed: true },
      }),
    ]);
    expect(result.order).toMatchObject({ stage: 1, archived: null, reviewed: true });
  });

  it("replays a resolution even after the legacy attention flag was cleared", () => {
    const events = [event(1, { type: "resolve" })];
    expect(map({ is_flagged: true }, false, events).order.attn).toBe("");
    expect(map({ is_flagged: false }, false, events)).toMatchObject({ revision: 1, order: { attn: "" } });
  });

  it("requires actual signature evidence and explicit deposit confirmation before activation", () => {
    const events = [
      event(1, { type: "deposit", amount: "1500", date: "2026-01-01" }),
      event(2, { type: "move", stage: 3 }),
      event(3, { type: "move", stage: 4 }),
    ];
    expect(() => map({ agreement_signed: true }, false, events)).toThrow(PipelineError);
    expect(map({ agreement_signed: true }, true, events).order).toMatchObject({
      stage: 4,
      deposit: { amount: "1500", date: "2026-01-01", by: "Adam" },
    });
  });

  it.each([
    [event(2, { type: "read" })],
    [event(1, { type: "read" }), event(1, { type: "read" })],
    [event(1, { type: "read" }, { baseline: null })],
    [event(1, { type: "read" }, { baseline: { stage: 3, archived: null, reviewed: true } })],
    [event(1, { type: "read" }), event(2, { type: "read" }, { baseline: { stage: 0, archived: null, reviewed: false } })],
    [event(1, { type: "read" }, { created_at: "bad date" })],
    [event(1, { type: "read" }, { actor_role: "Unknown" as PipelineEvent["actor_role"] })],
    [event(1, { type: "move", stage: 3 })],
    [event(1, { type: "deposit", amount: "1500", date: "2026-01-01" }, { actor_role: "Marcus" })],
    [event(1, { type: "sign" })],
    [event(1, { type: "resume" }, { actor_role: "Relay" })],
    [event(1, { type: "send", channel: "Email", text: "Hello" })],
    [event(1, { type: "edit", fields: { rush: true } } as unknown as Action)],
  ])("rejects corrupt or unauthorized event history %#", (...events) => {
    expect(() => map({}, false, events)).toThrow(PipelineError);
  });
});

it("limits weekly progress to the trial switch and labels an empty delivered search", () => {
  const trial = {delivered:1,state:"active" as const,due_at:"2027-01-01",retry_at:null};
  const weeklyRow = { ...row, trial, campaigns:[{inventory_refs:[], message_id:"trial", sent_at:"2026-12-25",
    match_config:{search:{make:"Toyota",model:"Chaser",destination:"Winnipeg"}}}] };
  try {
    for (const name of ["DOCKET_PIPELINE_ENABLED","PIPELINE_COMMS_ENABLED","WEEKLY_MATCHES_ENABLED"])
      vi.stubEnv(name, "true");
    vi.stubEnv("WEEKLY_TRIALS_ENABLED", "false");
    expect(mapRecord(weeklyRow,false,[]).order.weekly?.trial).toBeUndefined();
    vi.stubEnv("WEEKLY_TRIALS_ENABLED", "true");
    const { order } = mapRecord(weeklyRow,false,[]);
    expect(order.weekly?.trial).toEqual(trial);
    expect(order.msgs.at(-1)?.text).toContain("No new vehicles");
  } finally {
    vi.unstubAllEnvs();
  }
});

it("preserves original intake answers when staff refine the order", () => {
  const result = map({budget_bracket:"Under $10,000",timeline:"Ready now",
    lead_source_detail:{brief_version:"2",preferred_contact:"Phone call",best_contact_time:"5pm"}},
    false,[event(1,{type:"edit",fields:{timeline:"Next month",target:"9000"}})]);
  expect(result.order).toMatchObject({intake:{contact:"Phone call",when:"5pm",budget:"Under $10,000",timing:"Ready now"},
    timeline:"Next month",target:"9000",max:""});
});
