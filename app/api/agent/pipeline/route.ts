import { staffView } from "@/lib/pipeline/agentView";
import { requireAdminOrAgent } from "@/lib/admin/auth";
import { deny, fail } from "@/lib/dockets/workServer";
import { pipelineActor } from "@/lib/pipeline/access";
import { PipelineError } from "@/lib/pipeline/contract";
import { parseChange } from "@/lib/pipeline/input";
import { readPipeline, writePipeline } from "@/lib/pipeline/store";

function json(data: unknown) {
  return Response.json(data, { headers: { "Cache-Control": "private, no-store" } });
}

export async function GET() {
  const actor = await pipelineActor();
  if (!actor) return deny();
  try {
    return json({ role: actor.role, records: await staffView(actor.role, await readPipeline()) });
  } catch {
    return fail("Pipeline unavailable.", 503);
  }
}

export async function PATCH(request: Request) {
  if (!(await requireAdminOrAgent())) return deny();
  const actor = await pipelineActor();
  if (!actor) return deny();
  // A stale tab must never post a draft under a newly signed-in account.
  if (request.headers.get("x-pipeline-role") !== actor.role)
    return fail("Staff account changed. Reload before continuing.", 403);
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json")
    return fail("Expected JSON.", 415);
  const change = parseChange(await request.json().catch(() => null), process.env.PIPELINE_COMMS_ENABLED === "true");
  if (!change) return fail("Invalid pipeline change.");
  const { docketId, revision, action } = change;
  if (actor.role !== "Adam" && (action.type === "deposit" ||
      (action.type === "move" && action.stage === 3))) return deny();
  try {
    return json({ record: await staffView(actor.role, await writePipeline(docketId, revision, action, actor)) });
  } catch (error) {
    if (error instanceof PipelineError && error.status >= 400 && error.status < 500)
      return fail(error.message, error.status);
    return fail("Could not save. Refresh to check the latest version.", 503);
  }
}
