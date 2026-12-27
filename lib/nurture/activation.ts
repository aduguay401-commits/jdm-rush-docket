import "server-only";
import { mapRecord } from "@/lib/pipeline/mapping";
import { load } from "@/lib/pipeline/store";
import { createServerClient } from "@/lib/supabase/server";
import { isNurtureTokenShape } from "./consent";
import { weeklyDestination } from "./weeklyInventory";
import { trialEnabled } from "./trial";
import { routingMode } from "@/lib/pipeline/leadRouting";

export function trialAvailable() {
  return (
    trialEnabled() &&
    routingMode() === "live" &&
    process.env.WEEKLY_DELIVERY_ENABLED === "true" &&
    process.env.DEV_MODE === "false" &&
    process.env.NEXT_PUBLIC_APP_URL?.startsWith("https://") &&
    (process.env.WEEKLY_READY_SECRET?.trim().length ?? 0) >= 32 &&
    !!(
      process.env.SMTP_USER &&
      process.env.SMTP_PASS &&
      process.env.WEEKLY_ASNET_URL &&
      process.env.WEEKLY_ASNET_KEY
    )
  );
}

// An offer identifies a specific search. It is never the unsubscribe credential.
export async function readOffer(token: string) {
  if (!trialAvailable() || !isNurtureTokenShape(token)) return null;
  const db = createServerClient();
  const { data, error } = await db
    .from("lead_saved_searches")
    .select("id,docket_id,email,active")
    .eq("offer_token", token)
    .eq("offer_version", "weekly-free-v1")
    .gt("offer_at", new Date(Date.now() - 30 * 86400000).toISOString())
    .maybeSingle();
  if (error || !data) return null;
  const [record] = await load(db, data.docket_id);
  if (!record) return null;
  const { order } = mapRecord(record.row, record.signed, record.events);
  const search = order.weekly?.search;
  if (
    !search ||
    !weeklyDestination(search.destination) ||
    order.email.trim().toLowerCase() !== data.email.trim().toLowerCase() ||
    order.routing?.optedOut ||
    order.stage >= 3 ||
    record.row.marketing_unsubscribed_at
  )
    return null;
  const trial = order.weekly?.trial;
  if (trial && trial.state !== "active") return null;
  return {
    id: data.docket_id,
    vehicle: search.make + " " + search.model,
    destination: search.destination,
    active: !!trial && data.active && order.weekly?.subscribed,
  };
}

export async function canInvite(docketId: string, email: string) {
  if (!trialAvailable()) return false;
  try {
    const { data, error } = await createServerClient().rpc(
      "can_offer_free_trial",
      { p_docket: docketId, p_email: email },
    );
    return !error && data === true;
  } catch {
    return false;
  }
}
