import "server-only";
import { createServerClient } from "@/lib/supabase/server";
import { routingMode, evaluate, prospective } from "./leadRouting";
import { extractEvidence } from "./qualification";
import { load, appendEvent } from "./store";
import { mapRecord } from "./mapping";

// Intake and its receipt must still work when the optional pipeline is unavailable.
// Fail closed on automation if an explicit handover cannot be persisted.
export async function routeIntake(docketId:string, notes?:string | null) {
  const live = routingMode() === "live" && process.env.DOCKET_PIPELINE_ENABLED === "true";
  if (!live) return {live:false, stop:false};
  const result = extractEvidence(notes ?? "");
  if (result.signal !== "ready" && result.signal !== "human") return {live,stop:false};
  try {
    const db = createServerClient();
    for (let attempt=0; attempt<3; attempt++) {
      const [docket] = await load(db,docketId);
      if (!docket || !prospective(Date.parse(docket.row.created_at ?? ""))) break;
      const {order} = mapRecord(docket.row,docket.signed,docket.events);
      if (docket.events.some(e => e.action.type === "qualification" ||
          ["take","dispatch","readiness","resume","resolve"].includes(e.action.type))) break;
      try {
        await appendEvent(db,docket,{type:"qualification", live:true, origin:"intake",
          ...evaluate({...order,ready:false},result,Date.now())},{id:null,role:"Relay"});
        break;
      } catch (error) {
        if (attempt === 2 || !(error instanceof Error && "status" in error && error.status === 409)) throw error;
      }
    }
  } catch {
    console.error("Intake handover needs staff review", {docketId});
    return {live,stop:true,adminFallback:true};
  }
  return {live, stop:true};
}
