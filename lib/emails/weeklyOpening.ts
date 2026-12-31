import { escapeHtml as esc } from "@/lib/html";
import type { Snapshot } from "@/lib/nurture/weeklyTypes";

const font = "font-family:Manrope,Arial,Helvetica,sans-serif;";

export function weeklyOpening(
  matches: Snapshot[],
  name: string,
  issue: number,
  fallback: string,
) {
  const first = matches[0];
  if (!first)
    return {
      title: fallback,
      accent: "",
      intro: name ? "Hi " + name + "," : "Hi there,",
    };

  // Keep model codes intact. Use neutral wording for mixed searches and
  // names that don't take a simple English plural (e.g. Prius or RX-7).
  const same = matches.every(
    (m) => m.make === first.make && m.model === first.model,
  );
  const model = [first.make, first.model].join(" ").replace(/\s+/g, " ").trim();
  const car = same && model ? model : "car";
  const cars =
    same && /[a-rt-w]$/i.test(model) && !/(ch|sh)$/i.test(model)
      ? model + "s"
      : "matches";
  const many = matches.length > 1;
  const lines = [
    ["Your next " + car + " could be", "right here."],
    [
      many
        ? "More " + cars + " are waiting for you"
        : "Your next " + car + " could be waiting",
      "in Japan.",
    ],
    [many ? "We found some " + cars : "We found one", "you might love."],
    ["Fresh from Japan.", "Picked for you."],
    [many ? "Could one of these " + cars : "Could this " + car, "be yours?"],
  ];
  const [title, accent] = lines[issue % lines.length];
  const km = first.km;
  const description = [
    first.colour?.trim().toLowerCase(),
    first.year,
    first.model,
  ]
    .filter(Boolean)
    .join(" ");
  const lead = name ? "Hi " + name + ", the " : "Hi there, the ";
  const intro =
    lead +
    description +
    " caught our eye this week." +
    (typeof km === "number" && Number.isFinite(km) && km > 0
      ? " It’s listed with " + Math.round(km).toLocaleString("en-CA") + " km."
      : "");
  return { title, accent, intro };
}

export const weeklyStyles = `
@media only screen and (max-width:520px) {
  .weekly-title {font-size:32px!important;letter-spacing:-1.2px!important}
  .weekly-logo {width:114px!important}
  .weekly-tag {letter-spacing:1px!important;font-size:10px!important}
  .weekly-price {font-size:17px!important}
  .weekly-button {padding:13px 14px!important}
}`;

export function weeklyHero(
  logo: string,
  opening: ReturnType<typeof weeklyOpening>,
) {
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-bottom:1px solid #292929"><tr>
  <td style="padding-bottom:20px"><img src="${esc(logo)}" class="weekly-logo" alt="JDM Rush Imports" width="146" style="display:block;max-width:100%;height:auto"></td>
  <td align="right" class="weekly-tag" style="${font}padding-bottom:20px;color:#ddd;letter-spacing:2px;font-weight:700;font-size:11px">WEEKLY MATCHES</td>
  </tr></table>
  ${opening.accent ? `<p style="${font}color:#ff855e;font-size:11px;letter-spacing:2px;font-weight:700;margin:24px 0 10px">— &nbsp; THIS WEEK’S PICKS</p>` : ""}
  <h1 class="weekly-title" style="${font}font-size:48px;letter-spacing:-2px;line-height:1.08;font-weight:800;color:#fff;margin:12px 0;overflow-wrap:anywhere">${esc(opening.title)}${opening.accent ? ` <br><span style="color:#E55125">${esc(opening.accent)}</span>` : ""}</h1>
  <p style="${font}font-size:15px;line-height:1.5;color:#ccc;margin:0 0 24px">${esc(opening.intro)}</p>`;
}
