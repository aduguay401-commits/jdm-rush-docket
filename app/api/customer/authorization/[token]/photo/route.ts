import { offerPhoto } from "@/lib/pipeline/purchaseServer";

export async function GET(_: Request, context: { params: Promise<{ token: string }> }) {
  const photo = await offerPhoto((await context.params).token).catch(() => null);
  return photo ?? new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
}
