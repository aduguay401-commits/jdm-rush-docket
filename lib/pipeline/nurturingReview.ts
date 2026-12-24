import type { Loaded } from "./store";
import { mapRecord } from "./mapping";

// A review document only. Never infer consent, merge contacts or change a docket here.
export function reviewCandidates(dockets: Loaded[]) {
  const records = dockets.map(({row, signed, events}) => mapRecord(row,signed,events));
  const contacts = new Map<string, Set<string>>();
  for (const {order,docketId} of records) {
    const email = order.email.trim().toLowerCase();
    if (email) {
      const owners = contacts.get(email) ?? new Set<string>();
      owners.add(order.routing?.customerKey ?? docketId);
      contacts.set(email,owners);
    }
  }
  return records.map(({order,docketId,revision},index) => {
    const {row,events} = dockets[index];
    const r = order.routing;
    const ambiguous = (contacts.get(order.email.trim().toLowerCase())?.size ?? 0) > 1;
    let decision = "review";
    if (!r || order.archived || order.ready || order.stage !== 0 || row.agreement_signed ||
        row.deposit_paid || row.agreement_sent_at || order.attn || order.deposit ||
        events.some(e => e.action.type !== "read")) decision = "preserve";
    else if (r.workspace === "nurturing") decision = "already_nurturing";
    else if (r.source === "exact_quote" && r.proposed === "nurturing" && !ambiguous && order.email &&
        row.status === "new" && order.rush && !row.is_paused) decision = "review_quote";
    return {docketId, revision, source:r?.source, stage:order.stage, archived:!!order.archived,
      workspace:r?.workspace, proposed:r?.proposed, missing:r?.missing, ambiguous, decision};
  });
}
