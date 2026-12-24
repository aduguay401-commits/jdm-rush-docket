import { dispatchAlerts } from "@/lib/pipeline/alerts";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== "Bearer " + secret)
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  try {
    return Response.json(await dispatchAlerts());
  } catch {
    return Response.json({ error: "Alert service unavailable" }, { status: 503 });
  }
}
