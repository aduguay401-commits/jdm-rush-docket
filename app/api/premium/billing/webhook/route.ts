import { signedEvent, stripeEnabled } from "@/lib/premium/stripe";
import { reconcile } from "@/lib/premium/billing";

export async function POST(request: Request) {
  if (!stripeEnabled()) return new Response(null, { status: 404 });
  const event = signedEvent(
    await request.text(),
    request.headers.get("stripe-signature") ?? "",
    process.env.WEEKLY_STRIPE_WEBHOOK_SECRET!,
  );
  if (!event) return new Response(null, { status: 400 });
  try {
    await reconcile(event.id, event.type, event.data.object);
    return new Response(null, { status: 200 });
  } catch {
    return new Response(null, { status: 503 });
  }
}
