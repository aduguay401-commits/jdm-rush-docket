import { describe, expect, it } from "vitest";
import { order } from "./fixtures";
import { assess, extractEvidence } from "./qualification";

const now = Date.UTC(2026, 11, 24);
const lead = order({
  id: 1, created: now, name: "Buyer", vehicle: "1999 Toyota Chaser Tourer V",
  city: "Winnipeg", province: "MB", timeline: "Within 30 days", max: "35000",
});
const intent = "I would buy if you find the right one.";

describe("customer evidence", () => {
  it("requires all five facts, even with a hot timeline", () => {
    expect(assess(lead, { intent }, now)).toEqual({ qualified: true, missing: [] });
    expect(assess({ ...lead, timeline: "Ready now" }, {}, now).missing).toEqual(["intent"]);
    expect(assess({ ...lead, vehicle: "Nissan Skyline", province: "", max: "", timeline: "soon",
      notes: "Quote $32,000. Ready now." }, {}, now).missing)
      .toEqual(["vehicle", "destination", "budget", "timing", "intent"]);
  });
  it("accepts flexible trim on a specified model, not a vague vehicle request", () => {
    const flexible = { intent, vehicle: "Open to other trims" };
    expect(assess({ ...lead, vehicle: "Toyota Chaser" }, flexible, now).qualified).toBe(true);
    expect(assess({ ...lead, vehicle: "sports car" }, flexible, now).qualified).toBe(false);
  });
  it.each(["Within 30 days", "in two weeks", "in 4 weeks", "2027-01-23", "this month"])("includes %s", timing => {
    expect(assess(lead, { intent, timing }, now).qualified).toBe(true);
  });
  it.each(["Within 31 days", "in five weeks", "in 5 weeks", "2027-01-24", "2026-12-23", "just browsing", "I am unsure"])("excludes %s", timing => {
    expect(assess(lead, { intent, timing }, now).missing).toEqual(["timing"]);
  });
  it("captures explicit acceptance with the original delivered range", () => {
    const prompt = "Would $32,000–$36,000 CAD delivered to Winnipeg work for you?";
    for (const answer of ["Yes", "Yes, that's within my range."]) {
      const { facts } = extractEvidence(answer, prompt);
      expect(facts.budget).toContain("$32,000–$36,000");
      expect(assess({ ...lead, max: "" }, { intent, ...facts }, now).qualified).toBe(true);
    }
    expect(extractEvidence("No", prompt).facts).toEqual({});
    expect(extractEvidence("Yes", "Did your $32,000–$36,000 quote arrive?").facts).toEqual({});
    expect(assess(lead, { budget: "I need guidance", intent }, now).missing).toEqual(["budget"]);
  });
  it("keeps conditional willingness in the ordinary qualified flow", () => {
    const result = extractEvidence("I can buy this month if we find the right one.");
    expect(result.signal).toBe("none");
    expect(assess({ ...lead, timeline: "" }, result.facts, now).qualified).toBe(true);
  });
  it.each(["I'm ready to buy now!", "Where do I send my deposit?", "Bid on this car", "Please secure this one", "I’d like to bid on this car."])("routes %s", text => {
    expect(extractEvidence(text).signal).toBe("ready");
  });
  it.each(["How much is the deposit?", "Is it insured?", "I'm not ready to buy now.",
    "I don't want to bid on this.", "I am ready to buy if I can arrange financing.",
    "Can I bid on this car?", "I’m ready to buy in 3 months", "No thanks\n> I'm ready to buy now",
    "I'm still researching\nOn Monday Adam wrote:\nBid on this car"])("does not hand over %s", text => {
    expect(extractEvidence(text).signal).toBe("none");
  });
  it.each(["Can I speak to someone?", "Can someone call me?", "I want to talk to a real person."])(
    "recognizes a request for staff help: %s", text => {
      expect(extractEvidence(text).signal).toBe("human");
    });
  it.each(["I don't want to talk to a real person.", "Should I speak to someone at the port?",
    "Can someone explain how bidding works?"])("ignores unrelated or declined help: %s", text => {
    expect(extractEvidence(text).signal).toBe("none");
  });
  it.each(["I'm ready to buy in January.", "I am ready to purchase by Sept."])(
    "replaces earlier timing without assuming an immediate purchase: %s", text => {
      const result = extractEvidence(text);
      expect(result.signal).toBe("none");
      expect(assess(lead, { timing: "Today", ...result.facts }, now).missing).toContain("timing");
    });
  it.each(["I'm ready to buy now. Actually, I changed my mind.", "We've changed our minds."])(
    "honours a purchase retraction: %s", text => {
      const result = extractEvidence(text);
      expect(result.signal).toBe("none");
      expect(assess(lead, { intent, ...result.facts }, now).missing).toContain("intent");
    });
  it("separates human requests, ambiguous requests, and a confirmed close", () => {
    expect(extractEvidence("Can I speak to Adam?").signal).toBe("human");
    expect(extractEvidence("Let's do it").signal).toBe("unclear");
    expect(extractEvidence("Yes", "Would you like Adam to help you start the purchase now?").signal).toBe("ready");
    expect(extractEvidence("Yes", "Would you like matches?").signal).toBe("none");
  });
});

describe("conversation continuity", () => {
  it("accepts a precise answer to a question about intent without claiming a purchase", () => {
    const { signal, facts } = extractEvidence("Yes", "Would you buy if we find the right car?");
    expect(signal).toBe("none");
    expect(assess(lead, facts, now).qualified).toBe(true);
    expect(extractEvidence("Yes", "Do you want photos?").facts).toEqual({});
    expect(extractEvidence("Yes", "Are you ready to buy now?").signal).toBe("ready");
  });

  it("preserves customer corrections as negative evidence", () => {
    const facts = { intent, ...extractEvidence("Actually I'm not ready to buy now.").facts };
    expect(assess(lead, facts, now).missing).toContain("intent");
    expect(extractEvidence("I'm not ready to buy, but can I speak to Marcus?").signal).toBe("human");
    expect(extractEvidence("I don't want to speak to Marcus.").signal).toBe("none");
  });

  it("qualifies only once all five facts have been confirmed", () => {
    const blank = order({ name: "Sam", vehicle: "", id: 2, created: now });
    const a = extractEvidence("I'm looking for a Toyota Chaser Tourer V. Winnipeg, MB.");
    const b = extractEvidence("My budget is $32,000 CAD delivered. Within 30 days.");
    const c = extractEvidence("I can proceed if the right car comes up.");
    const facts = { ...a.facts, ...b.facts };
    expect(assess(blank, facts, now).missing).toEqual(["intent"]);
    expect(assess(blank, { ...facts, ...c.facts }, now).qualified).toBe(true);
  });

  it("does not confuse vehicle pricing, logistics timing and interest with buying evidence", () => {
    expect(extractEvidence("The car is $24,999, can you deliver in two weeks?").facts).toEqual({});
    expect(extractEvidence("Shipping takes 15 days.").facts).toEqual({});
    expect(extractEvidence("Please send me the deposit instructions.").signal).toBe("ready");
    expect(extractEvidence("I'd like to purchase this vehicle.").signal).toBe("ready");
    expect(extractEvidence("I'm ready to buy next year.").signal).toBe("none");
  });
});
