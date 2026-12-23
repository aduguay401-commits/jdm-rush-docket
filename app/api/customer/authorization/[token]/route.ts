import { PipelineError } from "@/lib/pipeline/contract";
import { decide } from "@/lib/pipeline/purchaseServer";

export async function POST(request: Request, context: { params: Promise<{ token: string }> }) {
  const body = request.headers.get("content-type")?.split(";")[0] === "application/json"
    ? await request.json().catch(() => null) : null;
  if (!body || Object.keys(body).length !== 2 || typeof body.id !== "string" ||
      (body.decision !== "authorized" && body.decision !== "declined"))
    return Response.json({ error: "Invalid response." }, { status: 400 });
  try {
    await decide((await context.params).token, body.id, body.decision);
    return Response.json({ ok: true });
  } catch (error) {
    const conflict = error instanceof PipelineError && error.status === 409;
    return Response.json({ error: conflict ? "This request changed. Reload to check its status." :
      "Unable to record your response." }, { status: conflict ? 409 : 503 });
  }
}
