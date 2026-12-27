import { timingSafeEqual } from "node:crypto";
import { deny, fail } from "@/lib/dockets/workServer";
import { PipelineError } from "@/lib/pipeline/contract";
import { commsEnabled } from "@/lib/pipeline/history";
import { handleRelay } from "@/lib/pipeline/relay";

export const maxDuration = 120;

export async function POST(request: Request) {
  const secret = process.env.DOCKET_BRIDGE_TOKEN;
  if (!commsEnabled() || process.env.DOCKET_PIPELINE_ENABLED !== "true" ||
      !secret || secret.length < 32) return deny();
  const actual = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from("Bearer " + secret);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return deny();
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return fail("Invalid payload.");
  try {
    const result = await handleRelay(body);
    return Response.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof PipelineError && error.status < 500) return fail(error.message, error.status);
    return fail("Communication service unavailable.", 503);
  }
}
