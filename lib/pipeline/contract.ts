import type { Action, AgreementSnapshot, Attachment, Edits, Offer, Order, Role, Stage } from "./types";

export interface StaffRecord {
  docketId: string;
  revision: number;
  order: Order;
  review: string | null;
}

export interface StaffSnapshot {
  emailBlocked?: boolean;
  comms?: boolean;
  role: Role;
  records: StaffRecord[];
}

export type Medium = "Email" | "WhatsApp" | "SMS";
export type Traffic = {
  type: "inbound" | "rush";
  assignedBy?: string;
  receipt?: true;
  optOut?: true | "email";
  checkinConsent?: {days: number; email: string};
  reopen?: import("./returns").ReturnRoute;
  assessment?: import("./routingState").Assessment;
  signal?: import("./routingState").Signal;
  matchContext?: string;
  channel: Medium;
  contact: string;
  threadId: string;
  providerId: string;
  text: string;
  at: number;
};
export type ReceivedFile = {
  type: "attachment";
  channel: Medium;
  providerId: string;
  index: number;
  file: Attachment;
};
export type Dispatch = {
  type: "dispatch";
  weekly?: import("../nurture/preferences").Criteria;
  invitation?: AgreementSnapshot;
  offer?: Offer;
  approvalKey?: string;
  channel: Medium;
  contact: string;
  requestId: string;
  files: Attachment[];
  text: string;
  sender: string;
};
export type Receipt = {
  type: "delivery";
  attemptId?: string;
  messageId: string;
  status: "sending" | "sent" | "failed" | "unknown";
  providerId?: string;
  threadId?: string;
};
export interface Decision {
  type: "decision";
  approvalId: string;
  decision: "authorized" | "declined";
  offer: Offer;
}
export interface PipelineEvent {
  revision: number;
  actor_role: Role | "Relay" | "CustomerLink";
  action: Action | import("./checkins").Checkin | import("./routingState").QualificationEvent | Decision | Traffic | Receipt | Dispatch | ReceivedFile | { type: "handoff"; fields: Edits };
  created_at: string;
  baseline: { rush?: boolean; stage: Stage; archived: string | null; reviewed: boolean } | null;
}

export class PipelineError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}
