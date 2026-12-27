import { describe, type Campaign } from "./preferences";
import type { Listing } from "./weeklyTypes";

export interface Enquiry { text: string; subject?: string; replyTo?: string }
const clarify = "Weekly Japan Matches — please ask which JRM reference the customer means before quoting or confirming availability.";

export function identify(history: Campaign[], enquiry: Enquiry) {
  const message = [enquiry.subject,enquiry.text].join(" ");
  const refs = new Set(message.toUpperCase().match(/\bJRM-[A-Z0-9]+\b/g));
  const parent = history.find(c => c.message_id === enquiry.replyTo?.trim());
  const choices = history.filter(c => c.inventory_refs.some(m => refs.has(m.reference)));
  const index = [...enquiry.text.matchAll(/(?:\b(?:first|second|third|1st|2nd|3rd|(?:number |option )[123])|#[123])\b/gi)]
    .map(m => ["first","second","third"].indexOf(m[0].toLowerCase())+1 || Number(m[0].match(/[123]/)?.[0]));
  if (!refs.size && !parent && !enquiry.replyTo?.startsWith("<weekly-") &&
      !(history.length && index.length)) return null;
  if (refs.size > 1 || new Set(index).size > 1 || (refs.size && choices.length !== 1) ||
      (parent && choices.length && choices[0] !== parent)) return clarify;
  const campaign = parent ?? choices[0] ?? (!enquiry.replyTo && history.length === 1 ? history[0] : undefined);
  if (!campaign) return clarify;
  const byRef = campaign.inventory_refs.find(m => refs.has(m.reference));
  const byNumber = campaign.inventory_refs[index[0]-1];
  if ((index.length && !byNumber) || (byNumber && byRef && byNumber !== byRef)) return clarify;
  return { campaign, selected: byRef ?? byNumber };
}

export async function replyContext(history: Campaign[], enquiry: Enquiry, active: boolean) {
  const result = identify(history,enquiry);
  if (!result || typeof result === "string") return result;
  const { campaign, selected } = result;
  if (campaign.match_config.expired) return "Weekly Japan Matches history expired. Ask the customer for the vehicle details and verify current availability and pricing before quoting.";
  let live: Listing[] = [];
  if (active) {
    // The relay has a ten-second request deadline. Preserve the enquiry
    // and mark stock unconfirmed if a supplier takes too long.
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const { inventory } = await import("./weeklyInventory");
      live = await Promise.race([
        inventory(campaign.match_config.search,true),
        new Promise<Listing[]>(resolve => { timer = setTimeout(() => resolve([]), 3500); }),
      ]);
    } catch { /* Keep the original selection, never imply it is still available. */ }
    finally { clearTimeout(timer); }
  }
  const lines = campaign.inventory_refs.map((m,i) => {
    const available = live.find(item => item.available && item.eligible &&
      item.year === m.year && item.make === m.make && item.model === m.model &&
      (!m.chassis || item.chassis === m.chassis) && item.source === m.source && item.ref === m.ref);
    return (i+1) + ". " + describe(m) + (available ? " (listed now, current estimate $" + available.deliveredCad.toLocaleString("en-CA") + " CAD delivered to " + available.destination + ", reconfirm before purchase)" : " (availability unconfirmed)");
  });
  return ["Weekly Japan Matches sent " + campaign.sent_at,
    selected ? "Customer asked about " + selected.reference : "Confirm the reference if unclear.",
    ...lines].join("\n");
}
