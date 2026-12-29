import "server-only";
import { commsEnabled } from "./history";
import { readOrder } from "./store";

// The legacy schedulers must respect a staff takeover too. A failed read
// defers the job instead of guessing that automation is still allowed.
export async function automationState(docketId: string, recipient: string | null,
  kind: "follow-up" | "matches"): Promise<"allow" | "pause" | "defer"> {
  if (!commsEnabled() || process.env.DOCKET_PIPELINE_ENABLED !== "true") return "allow";
  try {
    const order = await readOrder(docketId);
    if (!order) return "defer";
    if (order.mailbox === "unavailable") return "defer";
    if (order.mailbox || order.routing?.optedOut) return "pause";
    if (kind === "follow-up" && order.routing?.mode === "live" &&
        (order.routing.workspace === "nurturing" || order.routing.source === "exact_quote")) return "pause";
    if ((!order.rush && (kind !== "matches" || order.routing?.mode !== "live")) || order.stage >= 3 || (kind === "follow-up" && order.archived !== null))
      return "pause";
    if (!recipient || order.email.trim().toLowerCase() !== recipient.trim().toLowerCase()) return "pause";
    return "allow";
  } catch {
    return "defer";
  }
}
