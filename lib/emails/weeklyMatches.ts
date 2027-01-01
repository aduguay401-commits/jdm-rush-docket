import { displayDestination } from "../importCalculator";
import { mentionsSource } from "../pipeline/sourcePrivacy";
import "server-only";
import { weeklyFont, weeklyHero, weeklyOpening, weeklyStyles } from "./weeklyOpening";

import { transmissionLabel } from "@/lib/nurture/listingLabels";
import { escapeHtml } from "@/lib/html";
import { CASL_SENDER_IDENTITY } from "@/lib/nurture/consent";
import type { Search, Snapshot } from "@/lib/nurture/weeklyTypes";

export const LOGO_URL =
  "https://scfezjqjbzqbtfsveedl.supabase.co/storage/v1/object/public/docket-files/Assets/JDMRUSH_Imports_RGB_Colour-white_png.png";
export const SUPPORT_EMAIL = "support@jdmrushimports.ca";
const FONT = "font-family:Manrope,Arial,Helvetica,sans-serif;";
const MAX_MATCHES = 3;

export type RenderJapanMatchesInput = {
  firstName: string;
  matches: Snapshot[];
  photoIds?: string[];
  unsubscribeUrl: string;
  trial?: {
    edition: 1 | 2 | 3;
    nextDate: string | null;
    readyUrl: string;
    search: Search;
  };
};

export type JapanMatchesEmail = { subject: string; html: string; text: string };

type Card = {
  rank: number;
  label: string;
  details: string;
  deviations: string;
  estimate: string;
  price: string;
  destination: string;
  basis: string;
  reference: string;
  photoUrl: string | null;
  mailto: string;
};

// Collapses line breaks and control characters so values stay on one line in the
// subject header, the mailto link and the plain text version.
function clean(value: string | number | null | undefined): string {
  return String(value ?? "")
    .replace(/[\s\u0000-\u001f\u007f]+/g, " ")
    .trim();
}

function parseUrl(value: string | undefined, protocols: string[]): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return protocols.includes(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export function toCard(match: Snapshot, index: number): Card {
  const reference = clean(match.reference);
  if (!reference) throw new Error("Japan matches email requires a reference for every match");
  if (!Number.isFinite(match.deliveredCad) || match.deliveredCad <= 0) {
    throw new Error(`Japan matches email requires a delivered estimate for ${reference}`);
  }

  const label = [match.year, match.make, match.model, match.trim].map(clean).filter(Boolean).join(" ");
  const km =
    typeof match.km === "number" && Number.isFinite(match.km) && match.km >= 0
      ? `${Math.round(match.km).toLocaleString("en-CA")} km`
      : "";
  const price = "$" + Math.round(match.deliveredCad).toLocaleString("en-CA");
  const destination = clean(displayDestination(match.destination));
  const subject = `Ask about ${reference}: ${label}`;
  const body = `Hi Adam,\r\n\r\nI'd like to know more about this vehicle.\r\n\r\n${label}\r\nReference: ${reference}\r\n\r\n`;

  return {
    rank: index + 1,
    label,
    deviations: match.deviations?.length ? "Close match · " + match.deviations.map(clean).join(" · ") : "",
    details: [clean(match.colour), transmissionLabel(match.transmission), km].filter(Boolean).join(" · "),
    price, destination,
    estimate: `Estimated ${price} CAD delivered to ${destination}`,
    basis: clean(match.basis),
    reference,
    photoUrl: match.photoAllowed === true ? parseUrl(match.photoUrl, ["https:"]) : null,
    mailto: `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`,
  };
}

export function renderCardHtml(card: Card): string {
  const label = escapeHtml(card.label);
  const photo = card.photoUrl
    ? `<tr><td style="padding:0;"><img src="${escapeHtml(card.photoUrl)}" width="600" alt="${label}" style="display:block;width:100%;max-width:600px;height:auto;border:0;" /></td></tr>`
    : "";
  const details = card.details
    ? `<p style="${FONT}font-size:14px;line-height:1.6;color:#bbbbbb;margin:0 0 14px 0;">${escapeHtml(card.details)}</p>`
    : "";
  const basis = card.basis
    ? `<p style="${FONT}font-size:12px;line-height:1.6;color:#aaaaaa;margin:0 0 18px 0;">${escapeHtml(card.basis)}</p>`
    : "";

  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#111111" style="max-width:600px;margin:0 auto 20px auto;background-color:#111111;border-collapse:collapse;">
  ${photo}
  <tr>
    <td class="card" bgcolor="#111111" style="background-color:#111111;padding:24px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
        <tr><td><h2 class="weekly-model" style="${FONT}font-size:22px;letter-spacing:-0.6px;font-weight:800;line-height:1.3;color:#ffffff;margin:0 0 6px;">${label}</h2></td>
          <td align="right" valign="top" width="32" style="${FONT}font-size:20px;font-weight:800;color:#aaa;">0${card.rank}</td>
        </tr>
      </table>
      ${details}
      ${card.deviations ? `<p style="${FONT}font-size:14px;line-height:1.6;color:#ff966e;margin:0 0 14px;">${escapeHtml(card.deviations)}</p>` : ""}
      <div style="border-top:1px solid #303030;height:14px;font-size:1px;line-height:1px">&nbsp;</div>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">
        <tr>
          <td class="weekly-price" aria-label="${escapeHtml(card.estimate)}" style="${FONT}font-size:24px;font-weight:800;line-height:1.3;color:#fff;padding-right:8px">
            ${escapeHtml(card.price)} <span style="font-size:11px;color:#ddd">CAD</span>
            <div style="font-size:12px;color:#bbb;font-weight:400">Est. delivered to ${escapeHtml(card.destination)}</div>
          </td>
          <td width="112" align="center" bgcolor="#E55125" style="background-color:#E55125;">
            <a href="${escapeHtml(card.mailto)}" class="weekly-button" aria-label="Enquire about ${label}, reference ${escapeHtml(card.reference)}" style="${FONT}display:block;padding:15px 12px;color:#0A0A0A;font-size:15px;font-weight:700;text-decoration:none;line-height:1.3;">Enquire &nbsp;↗</a>
          </td>
        </tr>
      </table>
      <p style="${FONT}font-size:12px;line-height:1.6;color:#aaaaaa;margin:12px 0 4px;">Reference ${escapeHtml(card.reference)}</p>
      ${basis}
    </td>
  </tr>
</table>`;
}

/** Renders the ranked snapshots in the order given. Selection and availability checks belong to the caller. */
export function renderJapanMatches(input: RenderJapanMatchesInput): JapanMatchesEmail {
  const { matches, trial } = input;
  if ((!trial && matches.length < 1) || matches.length > MAX_MATCHES) {
    throw new Error(`Japan matches email requires 1 to ${MAX_MATCHES} matches`);
  }
  const unsubscribeUrl = parseUrl(input.unsubscribeUrl, ["https:", "http:"]);
  if (!unsubscribeUrl) throw new Error("Japan matches email requires a valid unsubscribe URL");

  const cards = matches.map(toCard);
  // Live trials may only use screened inline attachments. A missing CID
  // cannot fall back to an unscreened remote image.
  if (trial && !input.photoIds) for (const card of cards) card.photoUrl = null;
  if (input.photoIds) {
    if (input.photoIds.length !== cards.length || new Set(input.photoIds).size !== cards.length)
      throw new Error("Each vehicle requires a separate photo");
    input.photoIds.forEach((cid,index)=>{
      if (!/^vehicle-[a-f0-9-]{36}@jdmrushimports\.ca$/.test(cid)) throw new Error("Invalid vehicle photo identifier");
      cards[index].photoUrl="cid:"+cid;
    });
  }
  if (new Set(cards.map((card) => card.reference)).size !== cards.length) {
    throw new Error("Japan matches email requires a unique reference for every match");
  }

  const single = cards.length === 1;
  const firstName = clean(input.firstName);
  const vehicle = trial ? clean(trial.search.make + " " + trial.search.model) : "";
  const ready = trial && parseUrl(trial.readyUrl, ["https:"]);
  if (trial && (!ready || new URL(ready).origin !== new URL(unsubscribeUrl).origin)) {
    throw new Error("A trial requires a secure ready link on the same site");
  }
  const heading = trial ? `${cards.length ? "Your Japan matches" : "Your search update"} · ${vehicle}`
    : single ? "Your Japan match this week" : `Your ${cards.length} Japan matches this week`;
  const intro = trial
    ? `Free search ${trial.edition} of 3. ` + (trial.edition === 3
        ? "Your free searches have ended. There’s no charge."
        : `Your next search is ${clean(trial.nextDate) || "scheduled for an upcoming Friday"}.`)
    : single ? "We found a vehicle in Japan that fits what you asked us to look for."
    : `We found ${cards.length} vehicles in Japan that fit what you asked us to look for, with the closest match first.`;
  const help = !cards.length
    ? "No new vehicles met your criteria this time. Would you consider a wider year range? Reply to let us know."
    : "Want to change what we look for? Reply to this email and tell us.";
  const reason = "You're receiving this because you asked for weekly Japan matches from JDM Rush Imports.";
  const subject = trial && matches.length > 1 ? `Which of these ${matches.length} would you bring home? · ${vehicle}` : trial ? heading : `${heading}: ${cards[0].label}${single ? "" : " and more"}`;
  const opening = weeklyOpening(matches, firstName, (trial?.edition ?? 1) - 1, heading);
  const lowest = cards.length > 1 ? cards.reduce((a, b) => matches[a.rank - 1].deliveredCad <= matches[b.rank - 1].deliveredCad ? a : b) : null;
  const preview = lowest ? `Estimated from ${lowest.price} CAD delivered to ${lowest.destination}.` : cards[0]?.estimate ?? intro;
  const premiumUrl = trial && ready && trial.edition>1 && process.env.PREMIUM_ENABLED==="true" && process.env.PREMIUM_OFFER_ENABLED==="true"
    ? new URL("/account/weekly-matches", ready).href : null;
  const upgrade = trial?.edition===3 ? "Continue my search — $7.99 CAD/month per search" : "Premium offers up to five matches each week for $7.99 CAD per search each month.";
  const readyLabel = "I’m ready to buy now";

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="color-scheme" content="dark" />
    <meta name="supported-color-schemes" content="dark" />
    <title>${escapeHtml(subject)}</title>
    ${weeklyFont}
    <style>
      ${weeklyStyles}
      :root { color-scheme:dark; supported-color-schemes:dark; }
      td { overflow-wrap:anywhere; word-break:break-word; }
      a:focus-visible { outline:3px solid white; outline-offset:2px; }
    </style>
  </head>
  <body bgcolor="#000000" style="margin:0;padding:0;background-color:#000000;color:#ffffff;">
    <div style="display:none;max-height:0;overflow:hidden;">${escapeHtml(preview)}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#000000" style="background-color:#000000;">
      <tr>
        <td align="center" style="padding:0;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#000000" style="background-color:#000000;max-width:600px;margin:0 auto;">
            <tr>
              <td class="shell" align="left" bgcolor="#000000" style="background-color:#000000;padding:26px 32px 0;">
                ${weeklyHero(LOGO_URL,opening)}
              </td>
            </tr>
            <tr><td style="padding:0">
              ${cards.map(renderCardHtml).join("\n")}
            </td></tr>
            <tr>
              <td align="left" style="padding:0 24px 28px;">
                <p style="${FONT}font-size:14px;line-height:1.6;color:#ccc;">${escapeHtml(intro)}</p>
                <p style="${FONT}font-size:15px;line-height:1.7;color:#cccccc;margin:4px 0 20px 0;">${escapeHtml(help)}</p>
                ${premiumUrl ? `<p><a style="color:#ff946a" href="${escapeHtml(premiumUrl)}">${escapeHtml(upgrade)}</a></p>` : ""}
                ${ready ? `<a href="${escapeHtml(ready)}" style="${FONT}display:block;line-height:44px;text-align:center;font-size:15px;font-weight:700;text-decoration:none;color:#FF794D;border:2px solid #E55125;margin-bottom:20px;">${readyLabel}</a>` : ""}
                <p style="${FONT}font-size:15px;line-height:1.7;color:#ffffff;margin:0;">Adam &amp; the JDM Rush Team<br /><a href="mailto:${SUPPORT_EMAIL}" style="display:inline-block;line-height:44px;color:#F5683A;text-decoration:none;">${SUPPORT_EMAIL}</a></p>
                <hr style="border:0;border-top:1px solid #2a2a2a;margin:30px 0 20px 0;" />
                <p style="${FONT}font-size:12px;line-height:1.6;color:#aaaaaa;margin:0 0 8px 0;">${escapeHtml(reason)}</p>
                <p style="${FONT}font-size:12px;line-height:1.6;color:#aaaaaa;margin:0 0 8px 0;">${escapeHtml(CASL_SENDER_IDENTITY)}</p>
                <p style="${FONT}font-size:12px;line-height:1.6;color:#aaaaaa;margin:0;"><a href="${escapeHtml(unsubscribeUrl)}" target="_blank" style="display:inline-block;line-height:44px;color:#F5683A;text-decoration:underline;">Unsubscribe from weekly matches</a></p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const textCards = cards
    .map((card) =>
      [
        `${card.rank}. ${card.label}`,
        card.details,
        card.deviations,
        card.estimate,
        card.basis,
        `Reference ${card.reference}`,
        `Enquire about this vehicle: email ${SUPPORT_EMAIL} with reference ${card.reference}`,
      ]
        .filter(Boolean)
        .join("\n"),
    )
    .join("\n\n");

  const text = `${opening.title} ${opening.accent}

${opening.intro}

${intro}

${textCards}
${premiumUrl ? upgrade+" "+premiumUrl : ""}

${help}
${ready ? `\n${readyLabel}: ${ready}\n` : ""}
Adam & the JDM Rush Team
${SUPPORT_EMAIL}

${reason}
${CASL_SENDER_IDENTITY}
Unsubscribe from weekly matches: ${unsubscribeUrl}`;

  if ([subject, html, text].some(mentionsSource)) throw new Error("Private content withheld");
  return { subject, html, text };
}
