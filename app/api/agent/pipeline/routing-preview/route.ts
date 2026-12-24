import { deny, fail } from "@/lib/dockets/workServer";
import { pipelineActor } from "@/lib/pipeline/access";
import { routingMode } from "@/lib/pipeline/leadRouting";
import { reviewCandidates } from "@/lib/pipeline/nurturingReview";
import { load } from "@/lib/pipeline/store";
import { createServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const actor = await pipelineActor();
  if (actor?.role !== "Adam" || !routingMode()) return deny();
  try {
    const records = reviewCandidates(await load(createServerClient()));
    return Response.json({dryRun:true, generatedAt:new Date().toISOString(), records},
      {headers:{"Cache-Control":"private, no-store"}});
  } catch {
    return fail("Routing preview unavailable.",503);
  }
}
