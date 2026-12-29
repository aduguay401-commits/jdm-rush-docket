import { notFound, redirect } from "next/navigation";
import { type User } from "@supabase/supabase-js";

import { getCurrentCustomerSession, SOFT_DELETED_CUSTOMER_MESSAGE } from "@/lib/customer/auth";
import { createServerAuthClient } from "@/lib/supabase/server-auth";

export type CustomerDocket = {
  id: string;
  created_at: string | null;
  status: string | null;
  customer_first_name: string | null;
  customer_last_name: string | null;
  customer_email: string | null;
  customer_phone: string | null;
  vehicle_year: string | null;
  vehicle_make: string | null;
  vehicle_model: string | null;
  vehicle_description: string | null;
  selected_path: string | null;
  selected_private_dealer_option: number | null;
  chosen_path?: string | null;
  chosen_dealer_index?: number | null;
  approved_at?: string | null;
  agreement_signed: boolean | null;
  deposit_paid: boolean | null;
};

type UserMetadata = {
  first_name?: unknown;
  last_name?: unknown;
  full_name?: unknown;
  name?: unknown;
};

type DealerVehicle = {
  option_number: number | null;
  grade: string | null;
  mileage: string | null;
  colour: string | null;
  transmission: string | null;
  photos: unknown;
};

export type CustomerPortalContext = {
  user: User;
  dockets: CustomerDocket[];
  selectedDocket: CustomerDocket | null;
  latestDocket: CustomerDocket | null;
  customerName: string;
};

const DOCKET_SELECT = [
  "id",
  "created_at",
  "status",
  "customer_first_name",
  "customer_last_name",
  "customer_email",
  "customer_phone",
  "vehicle_year",
  "vehicle_make",
  "vehicle_model",
  "vehicle_description",
  "selected_path",
  "selected_private_dealer_option",
  "chosen_path",
  "chosen_dealer_index",
  "approved_at",
  "agreement_signed",
  "deposit_paid",
].join(", ");

function metadataString(value: unknown) {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function getNameFromMetadata(user: User) {
  const metadata = (user.user_metadata ?? {}) as UserMetadata;
  const first = metadataString(metadata.first_name);
  if (first) return first;

  const display = metadataString(metadata.full_name) ?? metadataString(metadata.name);
  return display?.split(/\s+/).filter(Boolean)[0] ?? null;
}

function buildLoginRedirect(nextPath: string, message?: string) {
  const params = new URLSearchParams({ next: nextPath });
  if (message) {
    params.set("message", message);
  }
  return `/account/login?${params.toString()}`;
}

export function getDocketIdParam(searchParams: Record<string, string | string[] | undefined> | undefined) {
  const raw = searchParams?.docket;
  if (Array.isArray(raw)) return raw[0] ?? null;
  return typeof raw === "string" && raw.trim().length > 0 ? raw.trim() : null;
}

export async function getCustomerPortalContext({
  nextPath,
  selectedDocketId,
  requireDocket = false,
}: {
  nextPath: string;
  selectedDocketId?: string | null;
  requireDocket?: boolean;
}): Promise<CustomerPortalContext> {
  const session = await getCurrentCustomerSession();

  if (!session.isCustomer || !session.user) {
    redirect(buildLoginRedirect(nextPath, session.disabled ? SOFT_DELETED_CUSTOMER_MESSAGE : undefined));
  }

  const supabase = await createServerAuthClient();
  const { data, error } = await supabase
    .from("dockets")
    .select(DOCKET_SELECT)
    .order("created_at", { ascending: false })
    .returns<CustomerDocket[]>();

  if (error) {
    throw new Error(error.message);
  }

  const dockets = data ?? [];
  const latestDocket = dockets[0] ?? null;
  const selectedDocket = selectedDocketId
    ? dockets.find((docket) => docket.id === selectedDocketId) ?? null
    : latestDocket;

  if (selectedDocketId && !selectedDocket) {
    notFound();
  }

  if (requireDocket && !selectedDocket) {
    notFound();
  }

  const nameFromDocket = latestDocket?.customer_first_name?.trim() || null;
  const customerName = getNameFromMetadata(session.user) ?? nameFromDocket ?? "there";

  return {
    user: session.user,
    dockets,
    selectedDocket,
    latestDocket,
    customerName,
  };
}

export function getVehicleLabel(docket: CustomerDocket | null | undefined) {
  if (!docket) return "Your JDM import";

  const explicit = [docket.vehicle_year, docket.vehicle_make, docket.vehicle_model]
    .map((part) => part?.trim())
    .filter((part): part is string => Boolean(part));

  if (explicit.length > 0) {
    return explicit.join(" ");
  }

  return docket.vehicle_description?.trim() || "Your JDM import";
}

export function getDocketHref(path: string, docketId: string | null | undefined) {
  return docketId ? `${path}?docket=${encodeURIComponent(docketId)}` : path;
}

export function isPurchaseUnlocked(docket: CustomerDocket) {
  return docket.status === "decision_made" || Boolean(docket.agreement_signed || docket.deposit_paid || docket.approved_at);
}

export function isShippingUnlocked(docket: CustomerDocket) {
  return Boolean(docket.agreement_signed && docket.deposit_paid);
}

export function getCardStatus(docket: CustomerDocket): {
  statusLabel: string;
  statusColor: "orange" | "amber";
  activeSection: number;
  progressLabel: string;
} {
  if (docket.status === "sold_in_delivery") {
    return {
      statusLabel: "Purchase complete — moving to delivery",
      statusColor: "amber",
      activeSection: 3,
      progressLabel: "Delivery stage",
    };
  }

  if (isShippingUnlocked(docket)) {
    return {
      statusLabel: "Purchase complete — journey pending",
      statusColor: "amber",
      activeSection: 3,
      progressLabel: "Shipping tracker",
    };
  }

  if (isPurchaseUnlocked(docket)) {
    return {
      statusLabel: docket.agreement_signed ? "Deposit payment pending" : "Purchase docs pending",
      statusColor: "orange",
      activeSection: 2,
      progressLabel: "Purchase stage",
    };
  }

  return {
    statusLabel: "Search submitted",
    statusColor: "amber",
    activeSection: 1,
    progressLabel: "Vehicle search",
  };
}

export function formatShortDate(value: string | null | undefined) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;

  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

export async function getDealerVehicles(docketId: string) {
  const supabase = await createServerAuthClient();
  const { data, error } = await supabase
    .from("private_dealer_options")
    .select("option_number, grade, mileage, colour, transmission, photos")
    .eq("docket_id", docketId)
    .order("option_number", { ascending: true })
    .returns<DealerVehicle[]>();
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function getAgreementSentAt(docketId: string) {
  const supabase = await createServerAuthClient();
  const { data, error } = await supabase
    .from("dockets")
    .select("agreement_sent_at")
    .eq("id", docketId)
    .maybeSingle<{ agreement_sent_at: string | null }>();

  if (error) {
    const message = error.message.toLowerCase();
    if (error.code === "42703" || message.includes("agreement_sent_at") || message.includes("does not exist")) {
      return null;
    }
    throw new Error(error.message);
  }

  return data?.agreement_sent_at ?? null;
}

export type CustomerInvoice = {
  id: string;
  invoice_type: string;
  label: string;
  amount_cad: number | null;
  status: string;
  issued_at: string | null;
  paid_at: string | null;
  file_path: string | null;
  external_url: string | null;
  created_at: string;
};

// Invoices for the customer's own docket. RLS enforces ownership; void invoices
// are hidden. FAIL-OPEN: a missing docket_invoices table (migration 014 pending),
// an RLS block, or any error resolves to an empty list — the page never 500s.
export async function getDocketInvoicesForCustomer(docketId: string): Promise<CustomerInvoice[]> {
  try {
    const supabase = await createServerAuthClient();
    const { data, error } = await supabase
      .from("docket_invoices")
      .select("id, invoice_type, label, amount_cad, status, issued_at, paid_at, file_path, external_url, created_at")
      .eq("docket_id", docketId)
      .neq("status", "void")
      .order("created_at", { ascending: false });
    if (error || !data) {
      return [];
    }
    return data as CustomerInvoice[];
  } catch {
    return [];
  }
}

export type CustomerShipment = {
  current_stage: string | null;
  stage_updated_at: string | null;
  vessel_name: string | null;
  voyage_number: string | null;
  bill_of_lading: string | null;
  container_number: string | null;
  port_of_loading: string | null;
  port_of_discharge: string | null;
  estimated_departure_date: string | null;
  estimated_arrival_date: string | null;
  actual_departure_date: string | null;
  actual_arrival_date: string | null;
  customer_visible_notes: string | null;
  marine_traffic_url: string | null;
};

// The customer's own shipment, CUSTOMER-VISIBLE columns only — internal_notes is
// never in this SELECT (server-side column separation; migration 015 also blocks
// it at the column-grant level). FAIL-OPEN: missing table / RLS / no row -> null.
export async function getShipmentForCustomer(docketId: string): Promise<CustomerShipment | null> {
  try {
    const supabase = await createServerAuthClient();
    const { data, error } = await supabase
      .from("shipments")
      .select(
        "current_stage, stage_updated_at, vessel_name, voyage_number, bill_of_lading, container_number, port_of_loading, port_of_discharge, estimated_departure_date, estimated_arrival_date, actual_departure_date, actual_arrival_date, customer_visible_notes, marine_traffic_url",
      )
      .eq("docket_id", docketId)
      .maybeSingle();
    if (error || !data) {
      return null;
    }
    return data as CustomerShipment;
  } catch {
    return null;
  }
}
