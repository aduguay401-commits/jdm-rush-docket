import { checkNurtureTokenLookupRateLimit } from "@/lib/nurture/consent";
import { confirmReady } from "@/lib/nurture/ready";
import { getAppBaseUrl } from "@/lib/urls";

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const reject = (status: number) => Response.json({ confirmed: false }, { status });
  if (request.headers.get("origin") !== new URL(getAppBaseUrl()).origin ||
      request.headers.get("content-type")?.split(";")[0] !== "application/json") return reject(403);
  if (!checkNurtureTokenLookupRateLimit("weekly-ready", request.headers)) return reject(429);
  const body = await request.json().catch(() => null);
  if (body?.confirm !== true) return reject(400);
  try {
    if (!await confirmReady((await params).token)) return reject(410);
    return Response.json({ confirmed: true });
  } catch {
    return reject(503);
  }
}
