import { weeklyOpening } from "./weeklyOpening";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { renderJapanMatches } from "./weeklyMatches";
import { CASL_SENDER_IDENTITY } from "@/lib/nurture/consent";
import type { Snapshot } from "@/lib/nurture/weeklyTypes";

const unsubscribeUrl = "https://docket.jdmrushimports.ca/nurture/unsubscribe/token-1";

function snapshot(overrides: Partial<Snapshot> = {}): Snapshot {
  return {
    source: "asnet",
    ref: "RAW-ASNET-991",
    sources: [
      { source: "asnet", ref: "RAW-ASNET-991" },
      { source: "japan_stock", ref: "RAW-STOCK-552" },
    ],
    chassis: "JZX100-0012345",
    reference: "JRM-28471",
    year: 1999,
    make: "Toyota",
    model: "Chaser",
    trim: "Tourer V",
    transmission: "Manual",
    colour: "White",
    km: 96000,
    available: true,
    eligible: true,
    destination: "Winnipeg",
    deliveredCad: 34200,
    basis: "Includes shipping, duty and GST",
    photoUrl: "https://photos.example.com/chaser.jpg?w=1&h=2",
    photoAllowed: true,
    ...overrides,
  };
}

const render = (matches: Snapshot[], firstName = "Sam", url = unsubscribeUrl) =>
  renderJapanMatches({ firstName, matches, unsubscribeUrl: url });

const mailtos = (html: string) =>
  [...html.matchAll(/href="(mailto:[^"]*\?[^"]*)"/g)].map(
    (match) => new URL(match[1].replace(/&#39;/g, "'").replace(/&amp;/g, "&")),
  );

describe("renderJapanMatches", () => {
  it("shows the vehicle, delivered estimate, basis and reference in both versions", () => {
    const { subject, html, text } = render([snapshot()]);
    expect(subject).toBe("Your Japan match this week: 1999 Toyota Chaser Tourer V");
    for (const output of [html, text]) {
      expect(output).toContain("Hi Sam,");
      expect(output).toContain("1999 Toyota Chaser Tourer V");
      expect(output).toContain("White · Manual · 96,000 km");
      expect(output).toContain("Estimated $34,200 CAD delivered to Winnipeg");
      expect(output).toContain("Includes shipping, duty and GST");
      expect(output).toContain("Reference JRM-28471");
    }
  });

  it.each([1, 2, 3])("renders exactly %i cards in the given order", (count) => {
    const refs = ["JRM-3", "JRM-1", "JRM-2"].slice(0, count);
    const { html, text } = render(refs.map((reference) => snapshot({ reference })));
    expect([...html.matchAll(/>0(\d)</g)].map((m) => Number(m[1]))).toEqual(refs.map((_, i) => i + 1));
    expect([...html.matchAll(/>Reference (JRM-\d)</g)].map((m) => m[1])).toEqual(refs);
    expect([...text.matchAll(/^Reference (JRM-\d)$/gm)].map((m) => m[1])).toEqual(refs);
  });

  it("rejects unusable input", () => {
    expect(() => render([])).toThrow("1 to 3");
    expect(() => render(["a", "b", "c", "d"].map((reference) => snapshot({ reference })))).toThrow("1 to 3");
    expect(() => render([snapshot({ reference: " " })])).toThrow("reference");
    expect(() => render([snapshot(), snapshot()])).toThrow("unique reference");
    expect(() => render([snapshot({ deliveredCad: Number.NaN })])).toThrow("delivered estimate");
    expect(() => render([snapshot()], "Sam", "javascript:alert(1)")).toThrow("unsubscribe");
  });

  it("puts each reference in its own mailto subject and body", () => {
    const { html } = render([
      snapshot({ reference: "JRM-1" }),
      snapshot({ reference: "JRM-2", model: "Mark II & Co?#" }),
    ]);
    expect(html.match(/>Enquire &nbsp;↗<\/a>/g)).toHaveLength(2);
    const links = mailtos(html);
    expect(links.map((link) => link.pathname)).toEqual(Array(2).fill("support@jdmrushimports.ca"));
    links.forEach((link, index) => {
      expect([...link.searchParams.keys()]).toEqual(["subject", "body"]);
      expect(link.searchParams.get("subject")).toContain(`JRM-${index + 1}`);
      expect(link.searchParams.get("body")).toContain(`Reference: JRM-${index + 1}\r\n`);
    });
    expect(links[1].searchParams.get("body")).toContain("Mark II & Co?#");
  });

  it("does not expose raw refs, sources, chassis or inventory links", () => {
    const { subject, html, text } = render([snapshot()]);
    expect(subject + html + text).not.toMatch(/RAW-|asnet|japan[_ ]stock|JZX100/i);
    const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
    expect(hrefs.filter((href) => !href.startsWith("mailto:support@jdmrushimports.ca"))).toEqual([unsubscribeUrl]);
  });

  it("uses only approved https photos", () => {
    const images = (overrides: Partial<Snapshot>) =>
      [...render([snapshot(overrides)]).html.matchAll(/<img src="([^"]*)"/g)].slice(1).map((m) => m[1]);
    expect(images({})).toEqual(["https://photos.example.com/chaser.jpg?w=1&amp;h=2"]);
    expect(images({ photoAllowed: false })).toEqual([]);
    for (const photoUrl of [
      undefined,
      "not a url",
      "http://photos.example.com/a.jpg",
      "data:image/svg+xml,<svg/>",
      "javascript:alert(1)",
      "https://user:pass@photos.example.com/a.jpg",
    ]) {
      expect(images({ photoUrl })).toEqual([]);
    }
  });

  it("escapes every customer and listing value", () => {
    const evil = `"><script>alert('x')</script>`;
    const { html } = render(
      [
        snapshot({
          make: evil, model: evil, trim: evil, colour: evil, transmission: evil,
          destination: evil, basis: evil, reference: evil,
          photoUrl: `https://photos.example.com/a.jpg?q=${evil}`,
        }),
      ],
      evil,
      `${unsubscribeUrl}?q=${evil}`,
    );
    expect(html).not.toContain("<script");
    expect(html).not.toContain(`"><script`);
    expect(html).toContain("&lt;script&gt;");
  });

  it("keeps line breaks out of the subject and handles missing optional details", () => {
    const { subject, html, text } = render(
      [snapshot({ make: "Toyota\r\nBcc: x@example.com", colour: undefined, transmission: undefined, km: undefined, trim: undefined })],
      " ",
    );
    expect(subject).not.toMatch(/[\r\n]/);
    expect(text).toContain("Hi there,");
    expect(html + text).not.toMatch(/undefined|null|NaN/);
  });

  it("includes sender identity, sign-off and unsubscribe in both versions", () => {
    const { html, text } = render([snapshot()]);
    for (const output of [html, text]) {
      expect(output).toContain(CASL_SENDER_IDENTITY);
      expect(output).toContain(unsubscribeUrl);
    }
    expect(html).toContain("Adam &amp; the JDM Rush Team");
    expect(text).toContain("Adam & the JDM Rush Team");
  });
});

const readyUrl = "https://docket.jdmrushimports.ca/ready/opaque";
const trial = {
  edition: 1 as const, nextDate: "Friday, January 8", readyUrl,
  search: { make: "Toyota", model: "Chaser", destination: "Winnipeg" },
};

it("keeps the branded trial and its inline photo free of supplier attribution", () => {
  const cid = "vehicle-12345678-1234-1234-1234-123456789abc@jdmrushimports.ca";
  const { subject, html, text } = renderJapanMatches({
    firstName: "Sam", unsubscribeUrl, trial, photoIds: [cid],
    matches: [snapshot({ photoUrl: "https://imgl.asnet2.com/private.jpg" })],
  });
  expect(subject + html + text).not.toMatch(/asnet|RAW-|japan[_ ]stock/i);
  expect(html).toContain("cid:" + cid);
  expect(html).toContain('bgcolor="#000000"');
  expect(html).toContain('bgcolor="#111111"');
  expect(html).toContain("WEEKLY MATCHES");
});

it("shows the search, disclosures, next date and direct handover in both trial formats", () => {
  const result = renderJapanMatches({
    firstName: "Sam", unsubscribeUrl, trial, matches: [snapshot({deviations:["5,000 km above your preference"]})],
  });
  expect(result.subject).toBe("Your Japan matches · Toyota Chaser");
  for (const version of [result.html, result.text]) {
    for (const phrase of ["Free search 1 of 3", trial.nextDate, "Close match · 5,000 km above your preference",
      "Enquire", "I’m ready to buy now", readyUrl, unsubscribeUrl]) expect(version).toContain(phrase);
  }
});

it("closes a trial with no results without promising more searches or payment", () => {
  const result = renderJapanMatches({
    firstName: "Sam", unsubscribeUrl, trial: {...trial, edition:3, nextDate:null}, matches: [],
  });
  for (const version of [result.html, result.text]) {
    expect(version).toContain("No new vehicles");
    expect(version).toContain("Your free searches have ended");
    expect(version).toContain(readyUrl);
    expect(version).not.toMatch(/next search|premium|upgrade|7\.99|null|undefined|Enquire about/i);
  }
});

it("escapes trial data and refuses unsafe handover links", () => {
  const input = { firstName:"", unsubscribeUrl, matches:[], trial: {...trial, nextDate:"<script>", search:{...trial.search,model:"<script>"}} };
  expect(renderJapanMatches(input).html).not.toContain("<script>");
  for (const url of ["javascript:alert(1)", "https://evil.example"]) {
    expect(() => renderJapanMatches({...input,trial:{...trial,readyUrl:url}})).toThrow("secure ready");
  }
});

it("holds the whole email if private details reach visible copy or photo links", () => {
  for (const match of [snapshot({trim:"ASNET"}),snapshot({basis:"BE FORWARD"}),
    snapshot({photoUrl:"https://image-cdn.beforward.jp/secret.jpg"})])
    expect(() => render([match])).toThrow("Private content withheld");
});

describe("weekly headline rotation", () => {
  const pair = [snapshot(),snapshot({reference:"JRM-12345"})];
  it("opens the second edition with a personal, vehicle-specific headline", () => {
    const result = renderJapanMatches({firstName:"Sam",matches:pair,unsubscribeUrl,trial:{...trial,edition:2}});
    expect(result.text).toContain("More Toyota Chasers are waiting for you in Japan.");
    expect(result.html).toContain("More Toyota Chasers<br>are waiting for you");
    for (const output of [result.text,result.html]) {
      expect(output).toContain("Hi Sam, the white 1999 Chaser caught our eye this week.");
      expect(output).toContain("listed with 96,000 km.");
    }
  });
  it("uses five distinct headlines before repeating and handles unusual models", () => {
    const titles = Array.from({length:6},(_,i)=>weeklyOpening(pair,"Sam",i,"").title);
    expect(new Set(titles.slice(0,5)).size).toBe(5);
    expect(titles[5]).toBe(titles[0]);
    const one = snapshot({model:"Prius",km:undefined});
    expect(weeklyOpening([one], "Sam",1,"").intro).not.toContain("km");
    expect(weeklyOpening([one,one],"Sam",1,"").title).not.toContain("Priuss");
    expect(weeklyOpening([one,pair[0]],"Sam",1,"").title).toContain("More matches");
    expect(weeklyOpening([],"Sam",1,"Search update").title).toBe("Search update");
  });
});
