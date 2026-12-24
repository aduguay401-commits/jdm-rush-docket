import type { Order, Role } from "./types";
import type { Traffic } from "./contract";
import { evaluate } from "./leadRouting";
import { extractEvidence } from "./qualification";

export type ReturnRoute = { owner: Role | "Rush"; protectedSale: boolean };

// Evaluate the new turn independently of the old deadline, the last prompt
// and the buyer's former willingness to proceed.
export function returning(order: Order, action: Traffic, now: number): Traffic {
  const r = order.routing!;
  const protectedSale = !!(order.stage >= 2 || order.deposit || order.agreement !== "Not sent" || order.ready);
  const owner = r.owner ?? (!order.rush || protectedSale ? "Adam" : "Rush");
  const reopen = {owner, protectedSale} as const;
  if (owner !== "Rush") return {...action, reopen};
  const assessment = evaluate({...order, timeline:"",routing:{...r, workspace:"nurturing",
    proposed:"nurturing", facts:{...r.facts,timing:undefined,intent:undefined}}},
    extractEvidence(action.text),now);
  return {...action,reopen,assessment,signal:assessment.signal};
}
