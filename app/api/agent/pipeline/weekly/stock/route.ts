import { deny } from "@/lib/dockets/workServer";
import { weeklyStockHealth } from "@/lib/inventory/japanStock";
import { trialAvailable } from "@/lib/nurture/activation";
import { pilotAddress } from "@/lib/nurture/pilot";
import { pipelineActor } from "@/lib/pipeline/access";

export const dynamic = "force-dynamic";

export async function GET() {
  if ((await pipelineActor())?.role !== "Adam") return deny();
  return Response.json({
    stock: await weeklyStockHealth(),
    delivery: !pilotAddress() && trialAvailable(),
  }, { headers: { "Cache-Control": "private, no-store" } });
}
