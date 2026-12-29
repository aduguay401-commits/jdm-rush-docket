import { isPilot, pilotAddress } from "./pilot";
import { timingSafeEqual } from "node:crypto";
import "server-only";
import { trialAvailable } from "./activation";
import { readyUrl } from "./ready";
import { escapeHtml } from "@/lib/html";

export function formChoice(request: Request, payload: object, rush = false) {
  const input = payload as Record<string, unknown>;
  const secret = process.env.INTAKE_PROXY_SECRET;
  if (pilotAddress()) {
    const token = request.headers.get("x-weekly-pilot-token") ?? "";
    if (!isPilot(input.email) || !/^[a-f0-9]{64}$/.test(token) ||
        !timingSafeEqual(Buffer.from(token), Buffer.from(process.env.WEEKLY_PILOT_TOKEN!))) return null;
  }
  if (
    rush ||
    !trialAvailable() ||
    !secret ||
    request.headers.get("x-intake-proxy-secret") !== secret ||
    request.headers.get("content-type")?.split(";")[0].trim() !==
      "application/json" ||
    input.weekly_matches_version !== "weekly-free-v1"
  )
    return null;
  const action = input.weekly_matches_action;
  if (
    action !== "request_only" &&
    !(action === "trial" && input.marketing_consent === true)
  )
    return null;
  return {
    action,
    version: "weekly-free-v1",
    scope: "weekly_matches",
    at: new Date().toISOString(),
  };
}

export async function receiptAction(docketId: string, email?: string | null, authorizedPilot = false) {
  const url =
    trialAvailable() && email && (!pilotAddress() || (authorizedPilot && isPilot(email))) ? await readyUrl(docketId, email) : null;
  return url
    ? {
        html:
          '<p><a style="display:inline-block;padding:14px 0;color:#97C459;font-weight:bold" href="' +
          escapeHtml(url) +
          '">I’m ready to buy now</a></p>',
        text: "\nI’m ready to buy now: " + url + "\n",
      }
    : { html: "", text: "" };
}
