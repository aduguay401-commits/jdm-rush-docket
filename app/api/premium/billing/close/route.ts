import { stripeEnabled } from "@/lib/premium/stripe";
import { closeDue } from "@/lib/premium/billing";

export const maxDuration = 120;
export async function POST(request: Request) {
  if (!stripeEnabled()) return new Response(null, { status: 404 });
  if (
    !process.env.CRON_SECRET ||
    request.headers.get("authorization") !== "Bearer " + process.env.CRON_SECRET
  )
    return new Response(null, { status: 401 });
  try {
    return Response.json(await closeDue());
  } catch {
    return new Response(null, { status: 503 });
  }
}
export const GET = POST;
