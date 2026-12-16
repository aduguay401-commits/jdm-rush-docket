import { describe, it, expect } from "vitest";
import { firstTouch, history, inQueue, stage, stageSince, type RecordRow, type Work } from "./work";
import { performanceReport } from "./performance";

const now = Date.parse("2026-12-15T12:00:00Z");
const iso = (hours: number) => new Date(now + hours * 3600000).toISOString();
const lead: RecordRow = {
  id: "123",
  created_at: iso(-24),
  status: "new",
  customer_first_name: "Test",
  customer_last_name: "Buyer",
  customer_email: null,
  customer_phone: null,
  lead_source: "find_my_jdm",
  lead_source_detail: { readiness: "Hot" },
  vehicle_year: null,
  vehicle_description: "Nissan Skyline",
  vehicle_make: null,
  vehicle_model: null,
  budget_bracket: "$20,000–$29,999",
  destination_city: null,
  destination_province: null,
  is_flagged: false,
  email_log: [{ email_type: "email_1_customer_welcome", sent_at: iso(-23), subject: "Welcome" }],
};
const task: Work = {
  docket_id: "123",
  revision: 1,
  actor_id: "a",
  owner_id: "a",
  state: "Open",
  action: "Call",
  due_at: iso(-1),
  first_contact: null,
  last_contact: null,
  created_at: iso(-1),
};
describe("Daily actions", () => {
  it("excludes automatic welcomes and includes logged staff activity", () => {
    expect(firstTouch(lead)).toBeNull();
    expect(inQueue(lead, task, "Hot leads to contact", now, "a")).toBe(true);
    expect(stage(lead, { ...task, first_contact: iso(-2) })).toBe("Contacted");
    expect(inQueue(lead, { ...task, first_contact: iso(-2) }, "Hot leads to contact", now, "a")).toBe(false);
    expect(
      firstTouch({
        ...lead,
        email_log: [{ email_type: "email_2_questions_sent", sent_at: iso(-10), subject: "Follow up" }],
      }),
    ).toBe(Date.parse(iso(-10)));
  });
  it("keeps incoming messages visible during a snooze and restores due work", () => {
    const snooze = { ...task, state: "Snoozed", due_at: iso(8) };
    expect(inQueue(lead, snooze, "Hot leads to contact", now, "a")).toBe(false);
    expect(inQueue({ ...lead, unreadCount: 1 }, snooze, "Unread messages", now, "a")).toBe(true);
    expect(inQueue(lead, snooze, "Upcoming", now, "a")).toBe(true);
    expect(inQueue(lead, snooze, "Overdue", now + 9 * 3600000, "a")).toBe(true);
  });
  it("handles owners, due times and completion", () => {
    expect(inQueue(lead, task, "My tasks", now, "b")).toBe(false);
    expect(inQueue(lead, task, "My tasks", now, "a")).toBe(true);
    expect(inQueue(lead, { ...task, due_at: iso(0) }, "Due today", now, "a")).toBe(true);
    expect(inQueue(lead, { ...task, state: "Done" }, "Overdue", now, "a")).toBe(false);
    expect(inQueue({ ...lead, status: "lost" }, task, "Overdue", now, "a")).toBe(false);
  });
  it("does not invent a paid date or count paid buyers as pending", () => {
    const paid = { ...lead, status: "decision_made", deposit_paid: true };
    expect(stage(paid)).toBe("Deposit paid");
    expect(stageSince(paid)).toBeNull();
    expect(inQueue(paid, task, "Awaiting deposit", now, "a")).toBe(false);
    expect(stage({ ...paid, status: "sold_in_delivery" })).toBe("Purchased");
    expect(
      stageSince({
        ...lead,
        status: "report_sent",
        docket_status_history: [
          { old_status: "research_in_progress", new_status: "report_sent", changed_at: iso(-2) },
        ],
      }),
    ).toBe(Date.parse(iso(-2)));
  });
  it("orders manual and system activity by time", () => {
    const events = history(
      lead,
      [{ ...task, channel: "Phone", outcome: "Connected", note: "Call" }],
      [{ id: "a", email: "Agent" }],
    );
    expect(events.map((e) => e.label)).toEqual(["Phone · Connected · Agent", "Email", "Request received"]);
  });
  it("separates ledger receipts, exact budgets and recorded margin by cohort", () => {
    const report = performanceReport(
      [lead, { ...lead, id: "456", deposit_paid: true, budget_bracket: "$22,000", customer_id: "account" }],
      new Map([["123", { ...task, first_contact: iso(-21) }]]),
      [{ id: "a", email: "Agent" }],
      {
        totals: [
          { docket_id: "123", revision: 1, revenue_cad: 3000, cost_cad: 1200 },
          { docket_id: "outside", revision: 1, revenue_cad: 1000, cost_cad: 200 },
        ],
        invoices: [{ docket_id: "456", invoice_type: "deposit", amount_cad: 1500, paid_at: iso(0) }],
      },
    );
    expect(report).toMatchObject({
      averageBudget: 22000,
      exactCount: 1,
      responseHours: 3,
      deposits: 1,
      paid: 1500,
      profit: 1800,
      revenue: 3000,
    });
    expect(report.sources.get("Find My JDM")).toEqual({ count: 2, deposits: 1 });
    expect(report.workload.get("Agent")?.open).toBe(1);
  });
});

it("keeps ordinary new leads and answers visible without promoting quote-only or passive research", () => {
  const waiting = { ...lead, lead_source_detail: { readiness: "Researching" } };
  expect(inQueue(waiting, undefined, "Other new leads", now, "a")).toBe(false);
  expect(inQueue({ ...lead, lead_source_detail: null }, undefined, "Other new leads", now, "a")).toBe(true);
  expect(
    inQueue(
      { ...lead, lead_source_detail: null, lead_source: "exact_quote" },
      undefined,
      "Other new leads",
      now,
      "a",
    ),
  ).toBe(false);
  expect(inQueue({ ...lead, status: "answers_received" }, undefined, "Answers received", now, "a")).toBe(
    true,
  );
});
