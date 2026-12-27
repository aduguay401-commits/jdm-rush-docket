import { weeklyCron } from "@/lib/nurture/weekly";

export const maxDuration = 300;
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== "Bearer " + secret)
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  return weeklyCron();
}

export const POST = GET;
