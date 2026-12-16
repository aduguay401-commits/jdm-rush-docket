import {
  getUnreadCustomerMessageCount,
  isWorkingLead,
  waitingForResearcher,
  type DashboardDisplayDocket,
} from "./dashboardDisplay";
import type { SearchableDocket } from "./dashboardFilters";
import { readinessOf } from "./qualification";

export type RecordRow = DashboardDisplayDocket &
  SearchableDocket & {
    lead_source: string | null;
    lost_reason?: string | null;
  };
export const channels = ["Internal", "Phone", "WhatsApp", "Email", "Text"];
export const outcomes = ["", "Connected", "No answer", "Left message", "Not interested"];
export const states = ["Open", "Snoozed", "Done"];
export interface Staff {
  id: string;
  email: string;
}
export interface Task {
  docket_id: string;
  revision: number;
  owner_id: string | null;
  action: string;
  state: string;
  due_at: string | null;
}
export interface Work extends Task {
  first_contact: string | null;
  last_contact: string | null;
  created_at: string;
  actor_id: string;
}
export interface Entry extends Task {
  created_at: string;
  actor_id: string;
  channel: string;
  outcome: string;
  note: string;
}
export interface Totals {
  docket_id: string;
  revision: number;
  revenue_cad: number;
  cost_cad: number;
}
export interface Invoice {
  docket_id: string;
  amount_cad: number | null;
  invoice_type: string;
  paid_at: string | null;
}
export interface Workspace {
  staff: Staff[];
  me: string;
  enabled: boolean;
  work: Work[];
}
export interface Finance {
  invoices: Invoice[] | null;
  totals: Totals[] | null;
}

const outbound = new Set([
  "email_2_questions_sent",
  "email_4_proceed_to_research",
  "email_4_report_ready",
  "manual_reminder",
  "email_6_agreement_sent",
]);
export function firstTouch(d: RecordRow, work?: Work) {
  const dates = [
    work?.first_contact,
    ...(d.marcus_questions ?? []).map((q) => q.created_at),
    ...(d.email_log ?? [])
      .filter((e) => outbound.has(e.email_type ?? "") && !("error" in e && e.error))
      .map((e) => e.sent_at),
  ]
    .map((t) => Date.parse(t ?? ""))
    .filter((t) => Number.isFinite(t) && t >= Date.parse(d.created_at));
  return dates.length ? Math.min(...dates) : null;
}

export const stages = [
  "New",
  "Contacted",
  "Research",
  "Report sent",
  "Approved",
  "Deposit paid",
  "Purchased",
  "Paused",
  "Lost",
] as const;
export function stage(d: RecordRow, work?: Work) {
  switch (d.status) {
    case "lost":
      return "Lost";
    case "paused":
    case "unresponsive":
      return "Paused";
    case "cleared":
    case "sold_in_delivery":
      return "Purchased";
  }
  if (d.deposit_paid) return "Deposit paid";
  switch (d.status) {
    case "decision_made":
      return "Approved";
    case "report_sent":
      return "Report sent";
    case "research_in_progress":
      return "Research";
    case "questions_sent":
    case "answers_received":
      return "Contacted";
    default:
      return firstTouch(d, work) === null ? "New" : "Contacted";
  }
}

export function stageSince(d: RecordRow, work?: Work) {
  const current = stage(d, work);
  if (current === "Deposit paid") return null; // The paid flag has no timestamp.
  if (current === "New") return Date.parse(d.created_at);
  if (current === "Contacted" && d.status === "new") return firstTouch(d, work);
  const changes = (d.docket_status_history ?? [])
    .filter((h) => h.new_status === d.status && stage({ ...d, status: h.old_status }, work) !== current)
    .map((h) => Date.parse(h.changed_at ?? ""))
    .filter(Number.isFinite);
  return changes.length ? Math.max(...changes) : current === "Contacted" ? firstTouch(d, work) : null;
}

export const queues = [
  "Hot leads to contact",
  "Other new leads",
  "Unread messages",
  "Answers received",
  "Research underway",
  "Awaiting deposit",
  "Overdue",
  "Due today",
  "Upcoming",
  "My tasks",
] as const;
export type Queue = (typeof queues)[number];
export function inQueue(d: RecordRow, w: Work | undefined, queue: Queue, now: number, me: string) {
  if (queue === "Unread messages") return getUnreadCustomerMessageCount(d) > 0;
  if (d.status === "lost" || d.status === "cleared") return false;
  const due = w?.state !== "Done" && w?.due_at ? Date.parse(w.due_at) : NaN;
  const sleeping = w?.state === "Snoozed" && due > now;
  switch (queue) {
    case "Answers received":
      return d.status === "answers_received" && !sleeping;
    case "Other new leads":
      return (
        !sleeping &&
        isWorkingLead(d) &&
        !waitingForResearcher(d) &&
        readinessOf(d) !== "Hot" &&
        stage(d, w) === "New"
      );
    case "Hot leads to contact":
      return !sleeping && readinessOf(d) === "Hot" && stage(d, w) === "New";
    case "Overdue":
      return due < now;
    case "Due today":
      return due >= now && new Date(due).toDateString() === new Date(now).toDateString();
    case "Upcoming":
      return due >= now;
    case "My tasks":
      return !!me && w?.owner_id === me && w.state !== "Done";
    case "Research underway":
      return !sleeping && d.status === "research_in_progress";
    case "Awaiting deposit":
      return !sleeping && d.status === "decision_made" && !d.deposit_paid;
  }
}

export interface HistoryEvent {
  at: string;
  label: string;
  body: string;
}
export function history(
  d: RecordRow,
  log: Entry[],
  staff: Staff[],
  invoices: Invoice[] = [],
  extra: HistoryEvent[] = [],
) {
  const lines: HistoryEvent[] = extra.filter((item) => Number.isFinite(Date.parse(item.at)));
  function add(at: string | null | undefined, label: string, body?: string | null) {
    if (at && Number.isFinite(Date.parse(at))) lines.push({ at, label, body: body ?? "" });
  }
  add(d.created_at, "Request received", d.vehicle_description);
  for (const q of d.marcus_questions ?? []) {
    add(q.created_at, "Staff question", q.question_text);
    add(q.answered_at, "Customer answer", q.answer_text);
  }
  for (const q of d.customer_questions ?? []) {
    add(q.created_at, "Customer question", q.question_text);
  }
  for (const e of d.email_log ?? [])
    add(e.sent_at, "error" in e && e.error ? "Email failed" : "Email", e.subject ?? e.email_type);
  for (const h of d.docket_status_history ?? [])
    add(h.changed_at, "Stage changed", h.new_status?.replaceAll("_", " "));
  for (const s of d.sms_log ?? []) add(s.created_at, "SMS", s.status);
  for (const invoice of invoices) add(invoice.paid_at, "Invoice paid", invoice.invoice_type);
  for (const e of log) {
    const name = (id: string | null) => staff.find((s) => s.id === id)?.email ?? "Staff";
    add(
      e.created_at,
      [e.channel, e.outcome, name(e.actor_id)].filter(Boolean).join(" · "),
      [
        e.note,
        e.state,
        e.action,
        e.owner_id && name(e.owner_id),
        e.due_at && new Date(e.due_at).toLocaleString(),
      ]
        .filter(Boolean)
        .join(" · "),
    );
  }
  return lines.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
