import { requireAdminOrAgent } from "@/lib/admin/auth";
import { deny, fail, uuid } from "@/lib/dockets/workServer";
import { changePermission, getConsentRequestMeta } from "@/lib/nurture/consent";
import { trialEnabled } from "@/lib/nurture/trial";
import { pipelineActor } from "@/lib/pipeline/access";
import { createServerClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  if (!(await requireAdminOrAgent())) return deny();
  const actor = await pipelineActor();
  if (actor?.role !== "Adam" || request.headers.get("x-pipeline-role") !== actor.role ||
      !trialEnabled()) return deny();
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json")
    return fail("Expected JSON.", 415);
  const body = await request.json().catch(() => null);
  if (typeof body?.docketId !== "string" || !uuid.test(body.docketId) || Object.keys(body).length !== 1)
    return fail("Invalid docket.");

  try {
    // Derive the withdrawal token server-side and bind it to the active trial.
    const db = createServerClient();
    const { data, error } = await db.from("weekly_trials")
      .select("email,dockets!inner(customer_email,marketing_unsubscribe_token)")
      .eq("docket_id", body.docketId).in("state", ["active", "review"])
      .maybeSingle<{ email: string; dockets: { customer_email: string | null; marketing_unsubscribe_token: string } }>();
    if (error) return fail("Weekly Matches unavailable.", 503);
    if (!data || data.email !== data.dockets.customer_email?.trim().toLowerCase())
      return fail("Active trial unavailable.", 409);
    const result = await changePermission(data.dockets.marketing_unsubscribe_token,
      getConsentRequestMeta(request.headers), false, "weekly_staff_cancel");
    if (!result?.docket.marketing_unsubscribed_at || result.savedSearch.active)
      return fail("Cancellation unconfirmed.", 503);
    return Response.json({ success: true });
  } catch {
    return fail("Cancellation unconfirmed.", 503);
  }
}
