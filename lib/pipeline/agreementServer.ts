import "server-only";
import { createServerClient } from "@/lib/supabase/server";
import type { AgreementSnapshot } from "./types";
import { PipelineError, type Dispatch } from "./contract";
import { purchasesEnabled } from "./purchaseFlags";

// Only an invitation created by staff can switch the Garage to universal terms.
// Never fall back to a legacy document after a storage error.
export async function getInvitation(docketId: string): Promise<AgreementSnapshot | null> {
  if (!purchasesEnabled()) return null;
  const { data, error } = await createServerClient().from("pipeline_events")
    .select("action").eq("docket_id", docketId).eq("action->>type", "dispatch")
    .not("action->invitation", "is", null).order("revision", { ascending: false })
    .limit(1).maybeSingle<{ action: Dispatch }>();
  if (error) throw new PipelineError("Agreement unavailable.", 503);
  return data?.action.invitation ?? null;
}
