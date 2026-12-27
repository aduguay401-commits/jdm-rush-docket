import { premiumCustomer } from "@/lib/premium/customer";
import { stripeEnabled } from "@/lib/premium/stripe";
import { startSetup } from "@/lib/premium/billing";

export async function POST(request: Request) {
  if (!stripeEnabled()) return new Response(null, { status: 404 });
  const origin = new URL(request.url).origin;
  if (request.headers.get("origin") !== origin)
    return new Response(null, { status: 403 });
  const user = await premiumCustomer(request);
  if (!user) return new Response(null, { status: 403 });
  const body = await request.json().catch(() => null);
  if (
    body?.consent !== true ||
    typeof body.searchId !== "string" ||
    !/^[a-f0-9-]{36}$/i.test(body.searchId)
  )
    return new Response(null, { status: 400 });
  try {
    const url = await startSetup(user, body.searchId, origin);
    return url ? Response.json({ url }) : new Response(null, { status: 409 });
  } catch {
    return new Response(null, { status: 503 });
  }
}
