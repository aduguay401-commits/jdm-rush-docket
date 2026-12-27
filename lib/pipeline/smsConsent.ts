import "server-only";
import { normalizeContact } from "./routing";

export function smsChoice(
  request: Request,
  input: {
    sms_opt_in?: unknown;
    sms_version?: unknown;
    customer_phone?: unknown;
  },
) {
  const secret = process.env.INTAKE_PROXY_SECRET;
  if (
    process.env.PIPELINE_SMS_ENABLED !== "true" ||
    process.env.PIPELINE_SMS_FORMS_ENABLED !== "true" ||
    process.env.DEV_MODE !== "false" ||
    !secret ||
    request.headers.get("x-intake-proxy-secret") !== secret ||
    request.headers.get("content-type")?.split(";")[0].trim() !==
      "application/json" ||
    input.sms_opt_in !== true ||
    input.sms_version !== "sms-2026-12-28" ||
    typeof input.customer_phone !== "string" ||
    !/^\+[1-9]\d{6,14}$/.test(input.customer_phone)
  )
    return null;
  const phone = normalizeContact("SMS", input.customer_phone);
  return phone
    ? {
        version: input.sms_version,
        phone: "+" + phone,
        scope: "request",
        at: new Date().toISOString(),
      }
    : null;
}
