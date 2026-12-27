import "server-only";
import { getCurrentCustomerSession } from "@/lib/customer/auth";
import { createServerClient } from "@/lib/supabase/server";

export async function premiumCustomer(request: Request) {
  if (process.env.PREMIUM_ENABLED !== "true") return null;
  if (
    request.method !== "GET" &&
    (request.headers.get("origin") !== new URL(request.url).origin ||
      request.headers.get("content-type")?.split(";")[0] !== "application/json")
  )
    return null;
  const session = await getCurrentCustomerSession();
  const user = session.user;
  if (
    !session.isCustomer ||
    session.disabled ||
    !user?.email_confirmed_at ||
    !user.email
  )
    return null;
  const email = user.email.trim().toLowerCase();
  const db = createServerClient();
  const { data, error } = await db
    .from("customers")
    .select("id,email,deleted_at")
    .eq("auth_user_id", user.id)
    .maybeSingle();
  if (
    error ||
    !data?.id ||
    data.deleted_at ||
    !email ||
    data.email?.trim().toLowerCase() !== email
  )
    return null;
  // Stripe customer and earned credits are shared. A reassigned login must
  // never inherit the original owner's stored payment or billing history.
  const mismatch = await db
    .from("premium_searches")
    .select("id")
    .eq("customer_id", data.id)
    .neq("owner_auth", user.id)
    .limit(1);
  if (mismatch.error || !mismatch.data || mismatch.data.length) return null;
  return { id: String(data.id), email };
}
