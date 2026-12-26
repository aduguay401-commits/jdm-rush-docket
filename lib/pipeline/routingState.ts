export interface Routing {
  mode: "observe" | "live";
  workspace: "sales" | "nurturing";
  proposed: "sales" | "nurturing";
  source: string; // exact_quote | find_my_jdm | rush_whatsapp etc
  missing: string[];
  facts: Partial<Record<"vehicle" | "destination" | "budget" | "timing" | "intent",string>>;
  signal: "none" | "ready" | "human" | "unclear";
  reason: string;
  promotedAt?: number;
  engaged: boolean;
  optedOut?: true | "email";
  owner?: import("./types").Role;
  returnTo?: import("./types").Role;
  quote?: "sent" | "failed" | "unconfirmed";
  customerKey: string; // unique unless same verified customer
  alert?: string;
}

export type Evidence = import("./qualification").QualificationFacts;
export type Signal = import("./qualification").QualificationSignal;
export interface Assessment {
  facts: Evidence;
  signal: Signal;
  reason: string;
  promote: boolean;
  fromNurturing: boolean;
}
export type QualificationEvent = Assessment & {
  type: "qualification";
  live: true;
  origin: "intake" | "conversation" | "confirmation";
  providerId?: string;
};
