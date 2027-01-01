import { deny } from "@/lib/dockets/workServer";
import { weeklyStockHealth } from "@/lib/inventory/japanStock";
import { inventoryMode } from "@/lib/nurture/deliveryConfig.mjs";
import { trialAvailable } from "@/lib/nurture/activation";
import { pilotAddress } from "@/lib/nurture/pilot";
import { pipelineActor } from "@/lib/pipeline/access";

export const dynamic = "force-dynamic";

export async function GET() {
  if ((await pipelineActor())?.role !== "Adam") return deny();
  const mode = inventoryMode(process.env);
  return Response.json({
    onDemand: mode && mode !== "catalog" ? {
      asnet: "ASNET only", beforward: "BeForward only",
      automatic: "ASNET with automatic BeForward backup", combined: "ASNET and BeForward",
    }[mode] : null,
    stock: mode === "catalog" ? await weeklyStockHealth() : null,
    delivery: !pilotAddress() && trialAvailable(),
  }, { headers: { "Cache-Control": "private, no-store" } });
}
