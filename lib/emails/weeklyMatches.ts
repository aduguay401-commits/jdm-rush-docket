import "server-only";

import { escapeHtml } from "@/lib/html";
import { CASL_SENDER_IDENTITY } from "@/lib/nurture/consent";
import type { Search, Snapshot } from "@/lib/nurture/weeklyTypes";

const LOGO_URL =
  "https://scfezjqjbzqbtfsveedl.supabase.co/storage/v1/object/public/docket-files/Assets/JDMRUSH_Imports_RGB_Colour-white_png.png";
const SUPPORT_EMAIL = "support@jdmrushimports.ca";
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

function toCard(match: Snapshot, index: number): Card {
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
  const subject = `Ask about ${reference}: ${label}`;
  const body = `Hi Adam,\r\n\r\nI'd like to know more about this vehicle.\r\n\r\n${label}\r\nReference: ${reference}\r\n\r\n`;

  return {
    rank: index + 1,
    label,
    deviations: match.deviations?.length ? "Close match · " + match.deviations.map(clean).join(" · ") : "",
    details: [clean(match.colour), clean(match.transmission), km].filter(Boolean).join(" · "),
    estimate: `Estimated $${Math.round(match.deliveredCad).toLocaleString("en-CA")} CAD delivered to ${clean(match.destination)}`,
    basis: clean(match.basis),
    reference,
    photoUrl: match.photoAllowed === true ? parseUrl(match.photoUrl, ["https:"]) : null,
    mailto: `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`,
  };
}

function renderCardHtml(card: Card): string {
  const label = escapeHtml(card.label);
  const photo = card.photoUrl
    ? `<tr><td style="padding:0;"><img src="${escapeHtml(card.photoUrl)}" width="536" alt="${label}" style="display:block;width:100%;max-width:536px;height:auto;border:0;" /></td></tr>`
    : "";
  const details = card.details
    ? `<p style="${FONT}font-size:14px;line-height:1.6;color:#bbbbbb;margin:0 0 14px 0;">${escapeHtml(card.details)}</p>`
    : "";
  const basis = card.basis
    ? `<p style="${FONT}font-size:12px;line-height:1.6;color:#999999;margin:0 0 18px 0;">${escapeHtml(card.basis)}</p>`
    : "";

  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:536px;margin:0 auto 24px auto;background-color:#111111;border:1px solid #2a2a2a;border-collapse:collapse;">
  ${photo}
  <tr>
    <td class="card" style="padding:24px;">
      <p style="${FONT}font-size:12px;font-weight:700;line-height:1.4;color:#E55125;margin:0 0 8px 0;">MATCH ${card.rank}</p>
      <h2 style="${FONT}font-size:20px;font-weight:700;line-height:1.3;color:#ffffff;margin:0 0 6px 0;">${label}</h2>
      ${details}
      ${card.deviations ? `<p style="${FONT}font-size:14px;line-height:1.6;color:#ff966e;margin:0 0 14px;">${escapeHtml(card.deviations)}</p>` : ""}
      <p style="${FONT}font-size:16px;font-weight:700;line-height:1.5;color:#ffffff;margin:0 0 6px 0;">${escapeHtml(card.estimate)}</p>
      ${basis}
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">
        <tr>
          <td align="center" bgcolor="#E55125" style="background-color:#E55125;">
            <a href="${escapeHtml(card.mailto)}" style="${FONT}display:block;padding:15px 20px;color:#0A0A0A;font-size:15px;font-weight:700;text-decoration:none;line-height:1.3;">Enquire about this vehicle</a>
          </td>
        </tr>
      </table>
      <p style="${FONT}font-size:12px;line-height:1.6;color:#999999;text-align:center;margin:12px 0 0 0;">Reference ${escapeHtml(card.reference)}</p>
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
  const greeting = firstName ? `Hi ${firstName},` : "Hi there,";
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
  const subject = trial ? heading : `${heading}: ${cards[0].label}${single ? "" : " and more"}`;
  const readyLabel = "I’m ready to buy now";

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="color-scheme" content="dark" />
    <title>${escapeHtml(subject)}</title>
    <style>
      td { overflow-wrap:anywhere; word-break:break-word; }
      a:focus-visible { outline:3px solid white; outline-offset:2px; }
      @media only screen and (max-width:480px) {
        .shell { padding:28px 16px !important; }
        .card { padding:20px 18px !important; }
      }
    </style>
  </head>
  <body style="margin:0;padding:0;background:#0d0d0d;color:#ffffff;">
    <div style="display:none;max-height:0;overflow:hidden;">${escapeHtml(cards[0]?.estimate ?? intro)}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#0d0d0d" style="background:#0d0d0d;">
      <tr>
        <td align="center" style="padding:0;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;margin:0 auto;">
            <tr>
              <td class="shell" align="left" style="padding:40px 32px;">
                <img src="${LOGO_URL}" alt="JDM Rush Imports" height="50" style="display:block;height:50px;width:auto;border:0;margin:0 0 32px 0;" />
                <h1 style="${FONT}font-size:26px;font-weight:700;line-height:1.3;color:#ffffff;margin:0 0 16px 0;">${escapeHtml(heading)}</h1>
                <p style="${FONT}font-size:15px;line-height:1.7;color:#cccccc;margin:0 0 6px 0;">${escapeHtml(greeting)}</p>
                <p style="${FONT}font-size:15px;line-height:1.7;color:#cccccc;margin:0 0 28px 0;">${escapeHtml(intro)}</p>
                ${cards.map(renderCardHtml).join("\n")}
                <p style="${FONT}font-size:15px;line-height:1.7;color:#cccccc;margin:4px 0 20px 0;">${escapeHtml(help)}</p>
                ${ready ? `<a href="${escapeHtml(ready)}" style="${FONT}display:block;line-height:44px;text-align:center;font-size:15px;font-weight:700;text-decoration:none;color:#97C459;border:1px solid #97C459;margin-bottom:20px;">${readyLabel}</a>` : ""}
                <p style="${FONT}font-size:15px;line-height:1.7;color:#ffffff;margin:0;">Adam &amp; the JDM Rush Team<br /><a href="mailto:${SUPPORT_EMAIL}" style="display:inline-block;line-height:44px;color:#F5683A;text-decoration:none;">${SUPPORT_EMAIL}</a></p>
                <hr style="border:0;border-top:1px solid #2a2a2a;margin:30px 0 20px 0;" />
                <p style="${FONT}font-size:12px;line-height:1.6;color:#888888;margin:0 0 8px 0;">${escapeHtml(reason)}</p>
                <p style="${FONT}font-size:12px;line-height:1.6;color:#888888;margin:0 0 8px 0;">${escapeHtml(CASL_SENDER_IDENTITY)}</p>
                <p style="${FONT}font-size:12px;line-height:1.6;color:#888888;margin:0;"><a href="${escapeHtml(unsubscribeUrl)}" target="_blank" style="display:inline-block;line-height:44px;color:#F5683A;text-decoration:underline;">Unsubscribe from weekly matches</a></p>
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

  const text = `${heading}

${greeting}

${intro}

${textCards}

${help}
${ready ? `\n${readyLabel}: ${ready}\n` : ""}
Adam & the JDM Rush Team
${SUPPORT_EMAIL}

${reason}
${CASL_SENDER_IDENTITY}
Unsubscribe from weekly matches: ${unsubscribeUrl}`;

  return { subject, html, text };
}
