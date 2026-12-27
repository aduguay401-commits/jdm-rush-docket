import { staffView } from "@/lib/pipeline/agentView";
import { pipelineActor } from "@/lib/pipeline/access";
import { readHistory } from "@/lib/pipeline/readHistory";

const headers = { "Cache-Control": "private, no-store" };
export async function GET(request: Request) {
  const actor = await pipelineActor();
  if (!actor)
    return new Response(null, { status: 403, headers });
  const id = new URL(request.url).searchParams.get("id");
  if (!id || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id))
    return new Response(null, { status: 400, headers });
  try {
    const result = await readHistory(id);
    if (!result) return new Response(null, { status: 404, headers });
    return Response.json(await staffView(actor.role, result), { headers });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
