import "server-only";
import { weeklyFont, weeklyHero, weeklyOpening, weeklyStyles } from "@/lib/emails/weeklyOpening";
import {
  LOGO_URL,
  SUPPORT_EMAIL,
  renderCardHtml,
  toCard,
} from "@/lib/emails/weeklyMatches";
import { escapeHtml as esc } from "@/lib/html";
import { CASL_SENDER_IDENTITY } from "@/lib/nurture/consent";
import { containsPrivate } from "@/lib/pipeline/sourcePrivacy";
import type { Section } from "./matching";

interface DigestInput {
  issue?: number;
  sections: Section[];
  firstName: string;
  unsubscribeUrl: string;
  readyUrl: string;
  readyUrls?: string[];
  manageUrl: string;
}

function status({ brief }: Section) {
  const next = brief.nextDate ? " Next search on " + brief.nextDate + "." : "";
  if (brief.tier === "premium") return "Premium" + next;
  if (![1, 2, 3].includes(brief.edition ?? 0))
    throw new Error("Missing trial edition");
  if (brief.edition === 3)
    return "Final free search. Your trial ends here. No automatic charges.";
  const note =
    brief.edition === 2
      ? " Premium includes up to five matches a week for $7.99 CAD per search each month."
      : "";
  return "Free search " + brief.edition + " of 3." + next + note;
}

function link(url: string, label: string) {
  return `<a style="display:inline-block;padding:14px 0;color:#FF946A" href="${esc(url)}">${esc(label)}</a>`;
}

export function renderDigest({
  issue = 0,
  sections,
  firstName,
  readyUrl,
  readyUrls,
  manageUrl,
  unsubscribeUrl,
}: DigestInput) {
  const actions = [
    readyUrl,
    manageUrl,
    unsubscribeUrl,
    ...(readyUrls ?? []),
  ].map((value) => new URL(value));
  if (
    !sections.length ||
    (readyUrls && readyUrls.length !== sections.length) ||
    actions.some(
      (u) =>
        u.protocol !== "https:" ||
        u.origin !== actions[0].origin ||
        u.username ||
        u.password,
    )
  )
    throw new Error("Invalid digest actions");
  const subject = "Your weekly Japan matches";
  const opening = weeklyOpening(sections.flatMap(s => s.items.map(item => item.snapshot)), firstName.trim() === "there" ? "" : firstName.trim(), issue, "Your search update");
  const references = new Set<string>();
  const photos = new Set<string>();
  const ready = "I’m ready to buy now";
  const blocks = sections.map((section, index) => {
    const { brief, items } = section;
    if (items.length > (brief.tier === "trial" ? 3 : 5))
      throw new Error("Too many results");
    const title = brief.search.make + " " + brief.search.model;
    const caption = status(section);
    const empty = items.length
      ? ""
      : "No new matches this week. Would you consider a wider year range?";
    const upgrade =
      brief.tier === "trial" && brief.edition === 3
        ? "Continue my search — $7.99 CAD/month per search"
        : "";
    const cards = items.map(({ snapshot, photo }, i) => {
      if (
        !snapshot.qualified ||
        !/^JRM-[A-F0-9]{12}$/.test(snapshot.reference) ||
        references.has(snapshot.reference) ||
        photos.has(photo.cid) ||
        !photo.content.length ||
        !/^vehicle-[a-f0-9-]{36}@jdmrushimports\.ca$/.test(photo.cid)
      )
        throw new Error("Unverified digest item");
      references.add(snapshot.reference);
      photos.add(photo.cid);
      return { ...toCard(snapshot, i), photoUrl: "cid:" + photo.cid };
    });
    return {
      body: `<h2 style="color:white;margin:24px 20px 8px">${esc(title)}</h2>
        <p style="color:#ccc;margin:12px 20px">${esc(caption)}</p>
        ${empty ? "<p>" + esc(empty) + "</p>" : cards.map(renderCardHtml).join("")}
        ${readyUrls ? link(readyUrls[index], ready) : ""}
        ${upgrade ? link(manageUrl, upgrade) : ""}`,
      plain: [
        title,
        caption,
        empty,
        ...cards.map((c) =>
          [
            c.rank + ". " + c.label,
            c.details,
            c.deviations,
            c.estimate,
            c.basis,
            "Enquire at " + SUPPORT_EMAIL + " with reference " + c.reference,
          ]
            .filter(Boolean)
            .join("\n"),
        ),
        readyUrls && ready + " " + readyUrls[index],
        upgrade && upgrade + " " + manageUrl,
      ]
        .filter(Boolean)
        .join("\n\n"),
    };
  });

  const manage = "Manage my searches";
  const stop = "Unsubscribe from Weekly Matches";
  const signature = "Adam & the JDM Rush Team";
  const html = `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1">${weeklyFont}<style>${weeklyStyles}</style><title>${subject}</title></head>
  <body style="background:#000;color:#fff;margin:0;font:16px/1.5 Manrope,Arial,sans-serif">
  <div style="max-width:600px;margin:0 auto">
    <div class="shell" style="padding:26px 32px 0">${weeklyHero(LOGO_URL, opening)}</div>
    ${blocks.map((b) => b.body).join("")}
    <div style="padding:0 20px 24px">
    ${readyUrls ? "" : link(readyUrl, ready)}
    <p>${esc(signature)}<br>${link("mailto:" + SUPPORT_EMAIL, SUPPORT_EMAIL)}</p>
    <div style="color:#bbb;font-size:14px">${link(manageUrl, manage)}<br>${esc(CASL_SENDER_IDENTITY)}<br>${link(unsubscribeUrl, stop)}</div>
  </div></div></body></html>`;
  const text = [
    subject,
    opening.title + " " + opening.accent,
    opening.intro,
    ...blocks.map((b) => b.plain),
    readyUrls ? "" : ready + " " + readyUrl,
    signature,
    SUPPORT_EMAIL,
    manage + " " + manageUrl,
    CASL_SENDER_IDENTITY,
    stop + " " + unsubscribeUrl,
  ].join("\n\n");
  if (containsPrivate([html, text]))
    throw new Error("Private digest content withheld");
  return { subject, html, text };
}
