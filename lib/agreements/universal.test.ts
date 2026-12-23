import { describe, expect, it } from "vitest";

import { AUCTION_AGREEMENT_TEMPLATE, DEALER_AGREEMENT_TEMPLATE } from "@/lib/agreements/templates";
import { UNIVERSAL_VERSION, universalText } from "./universal";

const snapshot = {
  id: "invite-1", name: "Sam Lee", email: "sam@example.com", phone: "204-555-0100",
  vehicle: "1995 Nissan Skyline", version: UNIVERSAL_VERSION,
};

// Sections 1 to 17 of a template, exactly as written.
const terms = (template: string) =>
  template.slice(template.indexOf("### 1."), template.indexOf("voluntarily accepted all terms"));

describe("universalText", () => {
  const text = universalText(snapshot, "1 Main St Winnipeg, MB R3B 0S5");

  it("contains both sets of existing terms unmodified, as separate schedules", () => {
    const a = text.indexOf("## Schedule A: Auction Purchases");
    const b = text.indexOf("## Schedule B: Dealer Purchases");
    expect(a).toBeGreaterThan(0);
    expect(b).toBeGreaterThan(a);
    expect(text.slice(a, b)).toContain(terms(AUCTION_AGREEMENT_TEMPLATE));
    expect(text.slice(b)).toContain(terms(DEALER_AGREEMENT_TEMPLATE));
  });

  it("has one parties block and one signature line, with no placeholders", () => {
    expect(text.match(/THIS AGREEMENT BETWEEN/g)).toHaveLength(1);
    expect(text.match(/Client Signature:/g)).toHaveLength(1);
    expect(text).not.toContain("{{");
    for (const value of [snapshot.name, snapshot.email, snapshot.phone, snapshot.vehicle, "1 Main St"]) {
      expect(text).toContain(value);
    }
  });

  it("does not let customer values add agreement lines", () => {
    const injected = universalText({ ...snapshot, name: "Sam\n\n## **Extra**" }, "x\n### y");
    expect(injected).toContain("**Sam ## Extra**");
    expect(injected).not.toContain("\n### y");
  });
});

it("produces a readable signed PDF and a matching audit hash", async () => {
  const { createHash } = await import("node:crypto");
  const { PDFDocument } = await import("pdf-lib");
  const { signAgreementPdf } = await import("./sign");
  const address = "1 Main St Winnipeg, MB R3B 0S5";
  const result = await signAgreementPdf({
    filledAgreementMarkdown: universalText(snapshot, address),
    signatureDataUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
    signedByName: snapshot.name, signedByEmail: snapshot.email, customerAddress: address,
    docketId: "fixture", agreementType: "universal", signedAt: "2026-12-23T12:00:00Z",
    ipAddress: null, userAgent: null,
  });
  expect((await PDFDocument.load(result.pdfBytes)).getPageCount()).toBeGreaterThan(2);
  expect(createHash("sha256").update(result.pdfBytes).digest("hex")).toBe(result.sha256);
});
