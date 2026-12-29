export const STAGES = [
  "New Leads",
  "In Conversation",
  "Awaiting Deposit",
  "Active Orders",
  "Purchased",
] as const;
export type Stage = 0 | 1 | 2 | 3 | 4;
export type Role = "Adam" | "Marcus";
export type Channel = "Email" | "WhatsApp" | "SMS" | "Note";
export type Filter = "all" | "ready" | "attn";
export interface Attachment {
  agentVisible?: boolean;
  id: string;
  name: string;
  size: number;
  mime: string;
}
export interface Message {
  weeklyMatches?: string[];
  messageId?: string;
  deliveryStatus?: "queued" | "sending" | "sent" | "failed" | "unknown";
  files?: Attachment[];
  filesHeld?: boolean;
  sender?: string;
  who: string;
  channel: Channel | null;
  text: string;
  at: number;
  dir: "in" | "out" | "note" | "sys";
}
export interface Deposit {
  amount: string;
  date: string;
  by: Role;
}
export interface AgreementSnapshot {
  id: string;
  name: string;
  email: string;
  phone: string;
  vehicle: string;
  version: string;
}
export interface Offer {
  vehicle: string;
  identifier: string;
  method: "auction" | "dealer";
  jpy: number;
  photoId?: string;
  expiresAt?: string;
}
export interface Approval extends Offer {
  id: string;
  status: "pending" | "authorized" | "declined" | "lost" | "superseded";
  requestedAt: number;
  decidedAt?: number;
}
export interface WeeklyTrial {
  delivered: number;
  state: "active" | "cancelled" | "complete" | "review";
  due_at: string | null;
  retry_at: string | null;
}

export interface Order {
  mailbox?: "bounced" | "unavailable";
  intake?: { contact: string; when: string; budget: string; timing: string };
  routing?: import("./routingState").Routing;
  weekly?: { trial?: WeeklyTrial | null; subscribed: boolean; search: import("../nurture/weeklyTypes").Search | null };
  purchases?: boolean;
  approval?: Approval;
  comms?: boolean;
  id: number;
  created: number;
  stage: Stage;
  name: string;
  email: string;
  phone: string;
  vehicle: string;
  alts: string[];
  city: string;
  province: string;
  country: string;
  street: string;
  postal: string;
  unit: string;
  target: string;
  max: string;
  timeline: string;
  notes: string;
  selected: string;
  delivery: string;
  rush: boolean;
  reviewed: boolean;
  readBy: Role | "";
  unread: number;
  ready: boolean;
  attn: string;
  archived: string | null;
  agreement: "Not sent" | "Sent" | "Signed";
  deposit: Deposit | null;
  msgs: Message[];
}
export type Edits = Partial<
  Pick<
    Order,
    | "name"
    | "email"
    | "phone"
    | "vehicle"
    | "alts"
    | "city"
    | "province"
    | "country"
    | "street"
    | "postal"
    | "unit"
    | "target"
    | "max"
    | "timeline"
    | "notes"
    | "selected"
  >
>;
export type Action =
  | { type: "route"; workspace: "sales" | "nurturing" }
  | { type: "weekly"; search: import("../nurture/preferences").Criteria; invite: boolean; requestId: string }
  | { type: "invite"; channel: "Email" | "WhatsApp"; requestId: string }
  | { type: "offer"; channel: "Email" | "WhatsApp"; requestId: string; offer: Offer }
  | { type: "lost"; approvalId: string }
  | { type: "move"; stage: Stage }
  | { type: "edit"; fields: Edits }
  | { type: "readiness"; ready: boolean }
  | { type: "send"; channel: Channel; text: string; requestId?: string; fileIds?: string[] }
  | { type: "retry"; messageId: string }
  | { type: "deposit"; amount: string; date: string }
  | { type: "archive"; reason: string }
  | {
      type:
        | "read"
        | "resolve"
        | "take"
        | "resume"
        | "agreement"
        | "sign"
        | "reply"
        | "restore";
    };
export interface BoardProps {
  orders: Order[];
  role: Role;
  now: number;
  status: string;
  onRole: (role: Role) => void;
  onOpen: (id: number) => void;
  onAction: (id: number, action: Action) => void;
  onCreate: (name: string, vehicle: string) => void;
}
export interface DrawerProps {
  order: Order;
  role: Role;
  now: number;
  status: string;
  onRole: (role: Role) => void;
  onAction: (action: Action) => void;
  onClose: () => void;
}
