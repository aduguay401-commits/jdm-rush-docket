import "server-only";
import { getConsentRequestMeta } from "./consent";
import { createServerClient } from "@/lib/supabase/server";

// The website forwards a literal boolean and its server-only proxy credential.
// Neither ordinary contact permission nor a conversation tool grants consent.
export function formConsent(request:Request, value:unknown, rush=false) {
  const secret = process.env.INTAKE_PROXY_SECRET;
  return !rush && process.env.WEEKLY_MATCHES_ENABLED === "true" && value === true &&
    !!secret && request.headers.get("x-intake-proxy-secret") === secret &&
    request.headers.get("content-type")?.split(";")[0].trim() === "application/json";
}

export async function enrollForWeeklyMatches(request:Request,docketId:string) {
  const meta = getConsentRequestMeta(request.headers);
  const {error,data} = await createServerClient().rpc("enroll_weekly_intake", {
    p_id:docketId,p_ip:meta.ip_hash,p_agent:meta.user_agent,
  });
  if (error || data !== true) throw new Error("Weekly enrollment unavailable.");
}
