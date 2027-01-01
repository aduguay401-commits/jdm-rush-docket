import { heldForColour } from "./weeklyColour";
import { identity } from "./rank";
import { inventoryMode } from "./deliveryConfig.mjs";
import { displayDestination } from "../importCalculator";
import { mentionsSource } from "../pipeline/sourcePrivacy";
import { describe, type Campaign } from "./preferences";
import type { Listing } from "./weeklyTypes";

export interface Enquiry { text: string; subject?: string; replyTo?: string }
const clarify = "Weekly Japan Matches — please ask which JRM reference the customer means before quoting or confirming availability.";

export function identify(history: Campaign[], enquiry: Enquiry) {
  const message = [enquiry.subject,enquiry.text].join(" ");
  const refs = new Set(message.toUpperCase().match(/\bJRM-[A-Z0-9]+\b/g));
  const parents = history.filter(c => c.message_id === enquiry.replyTo?.trim());
  const campaignReply = /^<(weekly|premium)-/.test(enquiry.replyTo?.trim() ?? "");
  if (campaignReply && !parents.length) return clarify;
  const choices = history.filter(c => c.inventory_refs.some(m => refs.has(m.reference)));
  const index = [...enquiry.text.matchAll(/(?:\b(?:first|second|third|fourth|fifth|1st|2nd|3rd|4th|5th|(?:number |option )[12345])|#[12345])\b/gi)]
    .map(m => ["first","second","third","fourth","fifth"].indexOf(m[0].toLowerCase())+1 || Number(m[0].match(/[12345]/)?.[0]));
  if (!refs.size && !parents.length && !campaignReply &&
      !(history.length && index.length)) return null;
  if (refs.size > 1 || new Set(index).size > 1 || (refs.size && choices.length !== 1) ||
      (parents.length && choices.length && !parents.includes(choices[0]))) return clarify;
  // A consolidated digest restarts the numbering in each section. A reference
  // selects its section, an ordinal alone must have only one possible owner.
  const matching = parents.filter(c => !index.length || c.inventory_refs[index[0]-1]);
  const campaign = choices[0] ?? (matching.length === 1 ? matching[0] :
    !enquiry.replyTo && history.length === 1 ? history[0] : undefined);
  if (!campaign) return clarify;
  const byRef = campaign.inventory_refs.find(m => refs.has(m.reference));
  const byNumber = campaign.inventory_refs[index[0]-1];
  if ((index.length && !byNumber) || (byNumber && byRef && byNumber !== byRef)) return clarify;
  return { campaign, selected: byRef ?? byNumber };
}

export async function replyContext(history: Campaign[], enquiry: Enquiry, active: boolean, allowStockWait = false) {
  const result = identify(history,enquiry);
  if (!result || typeof result === "string") return result;
  const { campaign, selected } = result;
  if (campaign.match_config.expired) return "Weekly Japan Matches history expired. Ask the customer for the vehicle details and verify current availability and pricing before quoting.";
  let live: Listing[] = [];
  const premium = campaign.message_id.startsWith("<premium-");
  if (active || premium) {
    // Older relays have a ten-second deadline. Preserve the enquiry
    // and mark stock unconfirmed if a supplier takes too long.
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const { inventory } = await import("./weeklyInventory");
      // In automatic mode a reply must recheck the original provider even
      // after recovery. A replacement car cannot confirm a previous quote.
      const original = selected ?? campaign.inventory_refs[0];
      const pinned = inventoryMode(process.env) === "automatic" && original
        ? (original.source === "japan_stock" ? "beforward" : "asnet") : undefined;
      live = await Promise.race([
        pinned ? inventory(campaign.match_config.search,true,premium,pinned)
          : inventory(campaign.match_config.search,true,premium),
        new Promise<Listing[]>(resolve => { timer = setTimeout(() => resolve([]), allowStockWait ? 95000 : 3500); }),
      ]);
    } catch { /* Keep the original selection, never imply it is still available. */ }
    finally { clearTimeout(timer); }
  }
  const lines = campaign.inventory_refs.map((m,i) => {
    if (heldForColour(m)) return "Vehicle details withheld. Ask staff to review.";
    const available = live.find(item => item.available && item.eligible &&
      identity(m, item) === "same" &&
      item.year === m.year && item.make === m.make && item.model === m.model &&
      (!m.chassis || item.chassis === m.chassis) && item.source === m.source && item.ref === m.ref);
    const current = available && Number.isFinite(available.deliveredCad) && available.deliveredCad > 0 ? available : null;
    const line = (i+1) + ". " + describe(m) + (current ? " (listed now, current estimate $" + current.deliveredCad.toLocaleString("en-CA") + " CAD delivered to " + displayDestination(current.destination) + " on " + new Date().toISOString().slice(0,10) + ", reconfirm before purchase)" : " (availability unconfirmed)");
    return mentionsSource(line) ? "Vehicle details withheld. Ask staff to review." : line;
  });
  return ["Weekly Japan Matches sent " + campaign.sent_at,
    selected ? "Customer asked about " + selected.reference : "Confirm the reference if unclear.",
    ...lines].join("\n");
}
