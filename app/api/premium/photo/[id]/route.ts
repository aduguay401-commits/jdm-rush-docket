import { createServerClient } from "@/lib/supabase/server";
import { premiumCustomer } from "@/lib/premium/customer";
import {
  downloadWeeklyPhoto,
  registerGalleryPhoto,
} from "@/lib/nurture/weeklyPhotos";
import type { Snapshot } from "@/lib/nurture/weeklyTypes";
export const dynamic = "force-dynamic";
export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const customer = await premiumCustomer(req);
  const { id } = await context.params;
  const missing = () => new Response(null, { status: 404 });
  if (!customer || !/^[0-9a-f-]{36}$/i.test(id)) return missing();
  const { data } = await createServerClient()
    .from("premium_presentations")
    .select("gallery,snapshot,premium_searches!inner(customer_id)")
    .eq("premium_searches.customer_id", customer.id)
    .eq("recipient_email", customer.email)
    .eq("id", id)
    .eq("accepted", true)
    .maybeSingle();
  if (!data?.gallery) return missing();
  const listing: Snapshot = data.snapshot;
  try {
    registerGalleryPhoto(listing, data.gallery);
    const image = await downloadWeeklyPhoto(listing);
    if (!image) return missing();
    return new Response(new Uint8Array(image.content), {
      headers: {
        "Content-Type": image.contentType,
        "Cache-Control": "private,max-age=900",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return missing();
  }
}
