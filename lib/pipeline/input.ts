import { validCriteria } from "../nurture/preferences";
import { parseOffer } from "./purchaseRules";
import { purchasesEnabled } from "./purchaseFlags";
import { uuid } from "@/lib/dockets/workServer";
import { STAGES } from "./types";
import { EDITABLE_TEXT_FIELDS } from "./logic";
import type { Action } from "./types";

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function text(value: unknown, max = 500) {
  return typeof value === "string" && value.length <= max && !value.includes("\0");
}

// Only validated fields may reach the permanent event log, including nested edits.
function allowed(action: unknown, comms: boolean): action is Action {
  if (!object(action)) return false;
  const keys = (...names: string[]) =>
    Object.keys(action).every(key => key === "type" || names.includes(key));
  switch (action.type) {
    case "route":
      return keys("workspace") && (action.workspace === "sales" || action.workspace === "nurturing");
    case "weekly":
      return comms && keys("search","invite","requestId") && validCriteria(action.search) &&
        typeof action.invite === "boolean" && typeof action.requestId === "string" && uuid.test(action.requestId);
    case "read":
    case "restore":
    case "resolve":
      return keys();
    case "move":
      return keys("stage") && typeof action.stage === "number" &&
        Number.isInteger(action.stage) && action.stage >= 0 && action.stage < STAGES.length;
    case "readiness":
      return keys("ready") && typeof action.ready === "boolean";
    case "lost":
      return keys("approvalId") && typeof action.approvalId === "string" && uuid.test(action.approvalId);
    case "invite":
    case "offer":
      return comms && purchasesEnabled() &&
        (action.channel === "Email" || action.channel === "WhatsApp") &&
        typeof action.requestId === "string" && uuid.test(action.requestId) &&
        (action.type === "invite" ? keys("channel", "requestId") :
          keys("channel", "requestId", "offer") && !!parseOffer(action.offer, Date.now()));
    case "take":
    case "resume":
      return comms && keys();
    case "retry":
      return comms && keys("messageId") && typeof action.messageId === "string" && uuid.test(action.messageId);
    case "send":
      if (action.channel === "Note") return keys("channel", "text") && text(action.text, 8000);
      return comms && keys("channel", "text", "requestId", "fileIds") &&
        (action.channel === "Email" || action.channel === "WhatsApp" ||
          (action.channel === "SMS" && process.env.PIPELINE_SMS_ENABLED === "true" &&
            (!action.fileIds || (Array.isArray(action.fileIds) && !action.fileIds.length)))) &&
        text(action.text, action.channel === "SMS" ? 1200 : action.channel === "WhatsApp" ? 4000 : 8000) &&
        typeof action.requestId === "string" && uuid.test(action.requestId) &&
        (action.fileIds === undefined || (Array.isArray(action.fileIds) && action.fileIds.length <= 3 &&
          action.fileIds.every(id => typeof id === "string" && uuid.test(id))));
    case "deposit":
      return keys("amount", "date") && typeof action.amount === "string" &&
        /^\d{1,10}(?:\.\d{1,2})?$/.test(action.amount) && text(action.date, 10);
    case "archive":
      return keys("reason") && text(action.reason);
    case "edit": {
      if (!keys("fields") || !object(action.fields)) return false;
      const entries = Object.entries(action.fields);
      return entries.length > 0 && entries.every(([key, value]) => {
        if (key === "alts") return Array.isArray(value) && value.length <= 30 &&
          value.every(item => text(item));
        return EDITABLE_TEXT_FIELDS.some(field => field === key) &&
          text(value, key === "notes" ? 8000 : 500);
      });
    }
    default:
      return false;
  }
}

export function parseChange(body: unknown, comms = false) {
  if (!object(body) || Object.keys(body).length !== 3) return null;
  const { docketId, revision, action } = body;
  if (typeof docketId !== "string" || !uuid.test(docketId) ||
      typeof revision !== "number" || !Number.isSafeInteger(revision) ||
      revision < 0 || !allowed(action, comms)) return null;
  return { docketId, revision, action };
}
