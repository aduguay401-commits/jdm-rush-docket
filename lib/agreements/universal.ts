import { AUCTION_AGREEMENT_TEMPLATE, DEALER_AGREEMENT_TEMPLATE } from "@/lib/agreements/templates";
import type { AgreementSnapshot } from "@/lib/pipeline/types";

/** DRAFT: not legally reviewed. Change this whenever the text below or either schedule changes. */
export const UNIVERSAL_VERSION = "universal-draft-1";

// The existing terms, without each template's own parties block and signature block.
function schedule(template: string) {
  const start = template.indexOf("## Contract Agreement");
  const end = template.search(/\n---\n\nwe, the undersigned/i);
  if (start < 0 || end < 0) throw new Error("Agreement template markers not found");
  return template.slice(start, end).trim();
}

// Customer values must not add lines or bold markers to the agreement.
function inline(value: string) {
  return value.replace(/\*\*/g, "").replace(/\s+/g, " ").trim();
}

export function universalText(snapshot: AgreementSnapshot, address: string): string {
  return [
    "# JDM Rush Imports Inc. Japanese Vehicle Purchase Agreement",
    "**DRAFT: PENDING LEGAL REVIEW**",
    "---",
    "THIS AGREEMENT BETWEEN:",
    "**JDM Rush Imports Inc.,**",
    "a duly incorporated company under the laws of the Province of Manitoba",
    "Address: 11 Humboldt Ave, Winnipeg, Manitoba, R3B 0S5, CANADA",
    '(hereinafter called "JDM Rush Imports")',
    "– AND –",
    `**${inline(snapshot.name)}**  \nEmail: ${inline(snapshot.email)}  \nPhone: ${inline(snapshot.phone) || "Not provided"}  \nAddress: ${inline(address)}`,
    "– REGARDING –",
    `**Vehicle Description:** ${inline(snapshot.vehicle)}`,
    '(hereinafter called the "Vehicle")',
    "---",
    "## Schedule A: Auction Purchases",
    schedule(AUCTION_AGREEMENT_TEMPLATE),
    "---",
    "## Schedule B: Dealer Purchases",
    schedule(DEALER_AGREEMENT_TEMPLATE),
    "---",
    "We, the undersigned, fully understand and agree to the terms of this agreement.",
    "**Client Signature:** _______________________________",
    "**Upload:** Photo of Valid Provincial Drivers License",
  ].join("\n\n");
}
