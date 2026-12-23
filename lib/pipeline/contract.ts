import type { Action, Order, Role, Stage } from "./types";

export interface StaffRecord {
  docketId: string;
  revision: number;
  order: Order;
  review: string | null;
}

export interface StaffSnapshot {
  role: Role;
  records: StaffRecord[];
}

export interface PipelineEvent {
  revision: number;
  actor_role: Role;
  action: Action;
  created_at: string;
  baseline: { stage: Stage; archived: string | null; reviewed: boolean } | null;
}

export class PipelineError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}
