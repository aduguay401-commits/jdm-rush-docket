import type { Order } from "./types";

export const FORM_READY_INTENT = "Ready now (Find My JDM)";
const keys = ["vehicle", "destination", "budget", "timing", "intent"] as const;
export type QualificationFacts = Partial<Record<typeof keys[number], string>>;
export type QualificationSignal = "none" | "ready" | "human" | "unclear";

function clean(text: string) {
  return text.slice(0, 4000).replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim();
}

const hesitant = /\b(?:not|no|never|cannot|maybe|might|unsure|undecided|uncertain|possibly|considering|just (?:looking|researching|browsing)|later|eventually|someday|changed (?:my|our) mind(?:s)?|tbd|unknown|n\/a|guidance)\b|n't\b/i;
const flexible = /\b(?:any trim|any variant|open to (?:other |all |any )?trims|flexible (?:on )?trim|trim (?:is )?flexible)\b/i;
const makeModel = /\b(?:toyota|nissan|honda|mazda|mitsubishi|subaru|suzuki|daihatsu|isuzu|lexus|infiniti|acura|mitsuoka|hino|bmw|mercedes(?:-benz)?|audi|volkswagen|porsche)\s+([a-z\d-]+)\b/i;

function vehicle(text: string, original = "") {
  if (hesitant.test(text) || text.includes("?")) return false;
  const model = makeModel.exec(text) ?? makeModel.exec(original);
  if (!model || /^(?:car|truck|suv|or|and|in|any|something)$/i.test(model[1])) return false;
  if (flexible.test(text)) return true;
  const variant = text === model.input ? text.slice(model.index + model[0].length) : text;
  return /^\s*(?:[,/-]\s*)?(?:type\s+\w+|tourer\s+\w+|spec[- ]?\w+|[a-z]*\d+[a-z][a-z\d-]*|[a-z]+[-\d][a-z\d-]+|sti|wrx|gtr?|turbo|base|rs|ss|vti|si|vx|sz|rz|tz|gl|gx|ex|lx|ls|limited|premium)\b/i.test(variant);
}

const place = /\b[\p{L}][\p{L}.'-]+(?: [\p{L}.'-]+){0,3}(?:,\s*|\s+)(?:AB|BC|MB|NB|NL|NS|NT|NU|ON|PE|QC|SK|YT|Alberta|British Columbia|Manitoba|New Brunswick|Newfoundland(?: and Labrador)?|Nova Scotia|Northwest Territories|Nunavut|Ontario|Prince Edward Island|Qu[eé]bec|Saskatchewan|Yukon)\b(?=$|[.,!?])/iu;
const price = /(?:^|[\s$–—-])(?:[1-9]\d{0,2}(?:,\d{3})+|[1-9]\d{3,6}|[1-9]\d{0,2}(?:\.\d+)?k)\b/i;
const range = /\b\d[\d,.]*k?\s*(?:to|[-–—])\s*\$?\d[\d,.]*k?\b/i;
const landed = /\b(?:landed|delivered|all[- ]in)\b/i;
const accepted = /\b(?:works for me|works for us|comfortable with|within (?:my|our) (?:budget|range)|can afford|fits (?:my|our) budget|i accept)\b/i;
const stated = /\b(?:(?:my|our) (?:landed |delivered |all[- ]in )?(?:budget|limit|ceiling|max(?:imum)?)|i can spend|i can afford)\b/i;

function rangeQuestion(text: string) {
  return text.endsWith("?") && range.test(text) && price.test(text) && landed.test(text)
    && /\b(?:work|comfortable|budget|range|afford)\b/i.test(text);
}

function budget(text: string) {
  if (hesitant.test(text) || !price.test(text) || /\b(?:USD|JPY|FOB)\b/i.test(text)) return false;
  // A structured budget field is a customer statement. Never mine a listing or a quote for a price.
  const [prompt, answer] = text.split(" — ");
  if (answer && rangeQuestion(prompt)) return affirmative.test(answer) || accepted.test(answer);
  if (text.includes("?")) return false;
  return /^(?:under |up to |max )?(?:CAD\s*)?\$?\d[\d,.k$ +–—-]*(?:CAD)?$/i.test(text)
    || stated.test(text) || (landed.test(text) && accepted.test(text));
}

// A named month alone cannot establish a 30-day deadline. Keep the customer's
// new timing as evidence so it replaces a previous immediate timeline.
const namedMonth = /\b(?:in|by|for|until|during|this|next|come|early|late|mid) (?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/i;
const future = /\b(?:next (?:week|month|year)|months?|years?|tomorrow|in (?:a|the) (?:week|future)|(?:within|in) \w+ (?:days?|weeks?)|this (?:week|month))\b/i;
const immediate = /\b(?:ready now|immediately|today|tomorrow|this (?:week|month)|right away|asap|now)\b/i;
const duration = /(?:^|\b(?:within|in|next|up to) (?:the )?(?:next )?)(\d+|a|one|two|three|four) (day|week)s?\b/i;

function timing(text: string, now: number) {
  if (hesitant.test(text) || text.includes("?") || namedMonth.test(text) || /\b(?:months|years?|next month)\b/i.test(text)) return false;
  const date = /\b\d{4}-\d{2}-\d{2}\b/.exec(text)?.[0];
  if (date) {
    const deadline = Date.parse(date);
    const days = deadline / 86400000 - Math.floor(now / 86400000);
    return days >= 0 && days <= 30 && new Date(deadline).toISOString().startsWith(date);
  }
  const interval = duration.exec(text.toLowerCase());
  if (interval) {
    const words: Record<string, number> = { a: 1, one: 1, two: 2, three: 3, four: 4 };
    return (words[interval[1]] ?? Number(interval[1])) * (interval[2] === "week" ? 7 : 1) <= 30;
  }
  return immediate.test(text) || /\bnext week\b/i.test(text);
}

const willing = /\b(?:i|we)(?:(?:'m|'re| am| are) (?:ready|willing) to|'d like to| would like to|'d|'ll| can| will| would| want to| plan to| intend to) (?:buy|purchase|proceed|move forward|commit)\b/i;
const readyNow = /^(?:(?:yes|ok|okay|great)[, ]+)?(?:i|we)(?:(?:'m|'re| am| are) ready to (?:buy|purchase|proceed|move forward)|(?: want to|'d like to| will|'ll) (?:buy|purchase)(?: it| this(?: car)?)? (?:now|today|immediately))\b/i;
const conditional = /\b(?:if|once|when|provided|unless|assuming|subject to|depending on)\b/i;
const human = /\b(?:speak|talk|connect|chat|put me through|get me)(?: me)?(?: to| with)? (?:a |an |your )?(?:adam|marcus|(?:real )?person|human|agent|representative|sales rep)\b|\b(?:adam|marcus|a human) (?:call|contact|email) me\b|\b(?:i want|i need|please get me) (?:a |an )?(?:human|person|agent)\b/i;
const personalRequest = /\b(?:(?:can|could|may) (?:i|we)|(?:i|we) (?:want|need) to|(?:i|we)'d like to) (?:speak|talk|chat) (?:to|with) (?:someone|somebody)\b|\b(?:can|could|would) (?:someone|somebody) (?:please )?(?:call|phone|contact|email) (?:me|us)\b/i;
const purchase = /^(?:please )?(?:(?:can|could|would) you (?:please )?)?(?:bid on|secure|buy|reserve|purchase|place a bid on) (?:this|that|the|it)\b|^(?:i|we)(?:'d like| want) to (?:(?:buy|purchase) (?:this|that) (?:vehicle|car|one)|bid on|secure|reserve|put down a deposit|pay (?:the |my )?deposit)\b/i;
const deposit = /^where (?:do|can|should) (?:i|we) (?:send|pay|transfer) (?:my|our|the|a) deposit\b/i;
const conditionalIntent = /\b(?:would you|could you|are you) (?:be )?(?:willing to |ready to )?(?:buy|purchase|proceed|move forward)\b/i;
const affirmative = /^(?:yes|yeah|absolutely|correct|sure|that works(?: for me)?|yes please|please do)[.! ]*$/i;

export function assess(order: Order, facts: QualificationFacts, now: number) {
  const intent = clean(facts.intent ?? "");
  const [question, answer] = intent.split(" — ");
  const confirmed = answer && affirmative.test(answer) && conditionalIntent.test(question);
  const destination = clean(facts.destination ?? [order.city, order.province].filter(Boolean).join(", "));
  const pass = {
    vehicle: vehicle(clean(facts.vehicle ?? order.vehicle), clean(order.vehicle)),
    destination: !hesitant.test(destination) && !destination.includes("?") && place.test(destination),
    budget: budget(clean(facts.budget ?? (order.max || order.target))),
    timing: timing(clean(facts.timing ?? order.timeline), now),
    intent: intent === FORM_READY_INTENT ||
      (!hesitant.test(intent) && (Boolean(confirmed) || (!intent.includes("?") && willing.test(intent)))),
  };
  const missing = keys.filter(key => !pass[key]);
  return { missing, qualified: missing.length === 0 };
}

// Only consider the customer's current turn. Quoted mail can contain the CTA or an older decision.
export function extractEvidence(text: string, previousPrompt = "") {
  const facts: QualificationFacts = {};
  const result = (signal: QualificationSignal, reason: string) => ({ facts, signal, reason });
  const turn = clean(text.slice(0, 4000).split(/^[ \t]*(?:>|On .+ wrote:|From:|-----Original Message-----)/im, 1)[0]);
  const previous = clean(previousPrompt).split(/(?<=[.!?])\s+/).at(-1) ?? "";
  const yes = affirmative.test(turn);
  const sentences = turn.split(/(?<=[.!?])\s+/);
  const wantsHuman = sentences.some(sentence => (human.test(sentence) || personalRequest.test(sentence)) &&
    !/\b(?:never|no|not|avoid)\b|n't\b/i.test(sentence.replace(/not ready to buy/i, "")));
  const handoff = () => result("human", "Customer requested a person.");
  if (wantsHuman && hesitant.test(turn)) return handoff();
  if (hesitant.test(turn)) {
    // Retain corrections as negative evidence so an earlier "yes" cannot win.
    if (/changed (?:my|our) mind/i.test(turn) || willing.test(turn) || /\b(?:ready|browsing|researching)\b/i.test(turn)) facts.intent = turn;
    if (/\b(?:afford|budget|too expensive)\b/i.test(turn)) facts.budget = turn;
    return result("none", "");
  }
  if (yes && /\b(?:want|like) (?:me )?to (?:bring in|connect you with) (?:Adam|Marcus)\b/i.test(previous))
    return result("human", "Customer confirmed a staff handover.");
  if (yes && previous.endsWith("?") && !hesitant.test(previous) && !conditional.test(previous)
      && /\b(?:are you ready to (?:buy|purchase|proceed)(?: now)?|would you like (?:adam to help you |to )start the purchase now)\?$/i.test(previous))
    return result("ready", "Customer confirmed an immediate purchase.");
  if (yes && previous.endsWith("?") && conditionalIntent.test(previous) && !hesitant.test(previous)) {
    facts.intent = previous + " — " + turn;
  }
  if ((yes || accepted.test(turn)) && !turn.includes("?") && rangeQuestion(previous)) {
    facts.budget = previous + " — " + turn;
  }
  const immediateAction = !conditional.test(turn) && !future.test(turn) && !namedMonth.test(turn) && !duration.test(turn)
    && !/\b(?:but|after|before|pending|wait|soon|someday|next|on \d)\b/i.test(turn);
  let ready = false;
  for (const sentence of sentences) {
    if (immediateAction && (deposit.test(sentence) || purchase.test(sentence) ||
        /^(?:please )?(?:send|give|email) me (?:the |your )?deposit instructions\b/i.test(sentence))) ready = true;
    if (sentence.includes("?")) continue;
    if (vehicle(sentence) || flexible.test(sentence) || /^(?:tourer [vs]|gt[- ]?[tr]|type r|wrx sti)[.! ]*$/i.test(sentence)) facts.vehicle = sentence;
    if (place.test(sentence)) facts.destination = sentence;
    if (budget(sentence) && (stated.test(sentence) || accepted.test(sentence) ||
        /\b(?:budget|spend)\b/i.test(previous))) facts.budget = sentence;
    if (willing.test(sentence)) {
      facts.intent = sentence;
      if (immediateAction && readyNow.test(sentence)) ready = true;
    }
    if ((willing.test(sentence) || /^(?:within|in|next|ready|this|today|now|immediately|\d+ days?)\b/i.test(sentence)) &&
        (duration.test(sentence) || immediate.test(sentence) || future.test(sentence) || namedMonth.test(sentence))) facts.timing = sentence;
  }
  if (ready) return result("ready", "Customer requested immediate purchase action.");
  if (wantsHuman) return handoff();
  if (/\b(?:let's (?:do it|get started)|go ahead|move forward with this)\b/i.test(turn))
    return result("unclear", "Confirm whether to start a purchase.");
  return result("none", "");
}
