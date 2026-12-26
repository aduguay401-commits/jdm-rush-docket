import { returning } from "./returns";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { evaluate, previousQuestion, routingMode } from "./leadRouting";
import { mapRecord, type LegacyRow } from "./mapping";
import { reviewCandidates } from "./nurturingReview";
import { extractEvidence } from "./qualification";
import type { PipelineEvent, Traffic } from "./contract";

vi.mock("server-only", () => ({}));
const time = "2026-02-01T00:00:00Z";
const row: LegacyRow = {
  id:"11111111-1111-4111-8111-111111111111", created_at:time, status:"new", customer_first_name:"Alex",customer_last_name:null,
  customer_phone:null,customer_email:"test@example.test", vehicle_make:"Toyota",vehicle_model:"Chaser Tourer V",
  vehicle_year:1999, vehicle_description:null, destination_city:"Winnipeg",destination_province:"MB",
  lead_source:"exact_quote", budget_bracket:null,timeline:null,additional_notes:"Exact quote computed: $28,000 CAD landed",
  is_archived:false,is_flagged:false,lost_reason:null,agreement_signed:false,agreement_sent_at:null,deposit_paid:false,
};
const at = Date.parse(time);
const entry = (action:PipelineEvent["action"], revision=1): PipelineEvent => ({
  action,actor_role:["rush","inbound","qualification"].includes(action.type)?"Relay":"Adam",
  revision,created_at:time,baseline:revision===1?{stage:0,archived:null,reviewed:false,rush:true}:null,
});
function map(events:PipelineEvent[]=[],fields:Partial<LegacyRow>={}) {
  return mapRecord({...row,...fields},false,events).order;
}
const inbound = (text:string):Traffic => ({type:"inbound",text,contact:"test@example.test",channel:"Email",
  providerId:"fixture",threadId:"thread",at});
beforeEach(()=>{
  vi.stubEnv("DOCKET_PIPELINE_ENABLED","true");
  vi.stubEnv("PIPELINE_COMMS_ENABLED","true");
  vi.stubEnv("PIPELINE_QUALIFICATION_MODE","live");
  vi.stubEnv("PIPELINE_QUALIFICATION_FROM","2026-01-01T00:00:00Z");
});
afterEach(()=>vi.unstubAllEnvs());

describe("Lead Nurturing placement",()=>{
  it("previews routing without changing owner, stage or readiness",()=>{
    vi.stubEnv("PIPELINE_QUALIFICATION_MODE","observe");
    expect(map()).toMatchObject({routing:{workspace:"sales",proposed:"nurturing"}});
    expect(map([entry(inbound("I am ready to buy now."))])).toMatchObject({
      rush:true,ready:false,stage:0,routing:{signal:"ready",proposed:"sales"}});
  });
  it("requires an explicit launch date and keeps historical cards in sales",()=>{
    vi.stubEnv("PIPELINE_QUALIFICATION_FROM",undefined);
    expect(routingMode()).toBe("observe");
    vi.stubEnv("PIPELINE_QUALIFICATION_FROM","2026-03-01T00:00:00Z");
    expect(map().routing?.workspace).toBe("sales");
  });
  it("does not infer budget or a chat from a delivered estimate",()=>{
    const r=map([],{quoteSent:true,budget_bracket:"$35000"}).routing!;
    expect(r.missing).toContain("budget");
    expect(r).toMatchObject({workspace:"nurturing",engaged:false,quote:"sent"});
  });
  it("passes qualified forms directly and holds timing-only forms",()=>{
    const fields={lead_source:"find_my_jdm",timeline:"Within 30 days",budget_bracket:"$30,000–$49,999"};
    expect(map([],{...fields,additional_notes:"I would buy if you find the right one."}).routing?.workspace).toBe("sales");
    expect(map([],{...fields,additional_notes:null,timeline:"Ready now"}).routing?.workspace).toBe("nurturing");
  });
  it("protects an explicit form handover even if queuing the alert failed",()=>{
    expect(map([],{lead_source:"find_my_jdm",additional_notes:"I am ready to buy now."})).toMatchObject({
      rush:false,ready:true,routing:{workspace:"sales"}});
  });
  it("routes normal conversational qualification to stage 1, preserving Rush",()=>{
    const text="I can purchase within 30 days if you find the right one.";
    const fields={lead_source:"find_my_jdm",budget_bracket:"$30,000–$49,999"};
    const decision=evaluate(map([],fields),extractEvidence(text),at);
    const events=[entry({...inbound(text),assessment:decision})];
    expect(map(events,fields)).toMatchObject({stage:1,rush:true,ready:false,routing:{workspace:"sales",promotedAt:at}});
    vi.stubEnv("PIPELINE_QUALIFICATION_MODE",undefined);
    expect(map(events,fields).stage).toBe(1);
  });
  it.each([["Please secure this car",true,"sales"],["Can I speak with Adam?",false,"nurturing"]] as const)(
    "pauses once for %s", (text,ready,workspace)=>{
      const assessment=evaluate(map(),extractEvidence(text),at);
      const events=[entry({...inbound(text),assessment,signal:assessment.signal})];
      expect(map(events)).toMatchObject({ready,rush:false,routing:{workspace},unread:1});
      const downgraded=ready?[...events,entry({type:"readiness",ready:false},2)]:events;
      expect(map(downgraded).rush).toBe(false);
    });
  it("never borrows a stale question from a previous Rush session or another channel",()=>{
    const rush=entry({...inbound("Are you ready to buy now?"),type:"rush"});
    expect(previousQuestion(map([rush]),"WhatsApp")).toBe("");
    expect(previousQuestion(map([rush,entry({type:"take"},2),entry({type:"resume"},3)]),"Email")).toBe("");
  });
  it("replays prior routes after a subsequent signature or change to legacy status",()=>{
    const ev=entry({type:"route",workspace:"sales"});
    expect(map([ev],{agreement_signed:true,agreement_sent_at:time}).routing?.workspace).toBe("sales");
  });
  it("never infers shared identity or migration permission from an email address",()=>{
    vi.stubEnv("PIPELINE_QUALIFICATION_MODE","observe");
    const a={row,signed:false,events:[]};
    expect(reviewCandidates([a])[0].decision).toBe("review_quote");
    const items=reviewCandidates([a,{...a,row:{...row,id:"b"}},{...a,row:{...row,id:"c",deposit_paid:true}}]);
    expect(items.map(x=>x.decision)).toEqual(["review","review","preserve"]);
    expect(JSON.stringify(items)).not.toContain("test@example.test");
  });
});

describe("Find My JDM immediate handover", () => {
  const brief = {
    lead_source: "find_my_jdm", lead_source_detail: { brief_version: "2" },
    timeline: "Ready now", additional_notes: null, vehicle_model: "Chaser", budget_bracket: "I need guidance",
  };
  it("previews Sales with evidence and leaves the current owner and readiness alone", () => {
    vi.stubEnv("PIPELINE_QUALIFICATION_MODE", "observe");
    const order = map([], brief);
    expect(order).toMatchObject({ready:false, rush:true, stage:0,
      routing:{proposed:"sales", signal:"ready", facts:{intent:"Ready now (Find My JDM)"}}});
    expect(order.routing?.missing).toEqual(["vehicle","budget"]);
  });
  it("pauses Rush and marks a prospective New Lead ready even when the budget needs guidance", () => {
    expect(map([], brief)).toMatchObject({stage:0, ready:true, rush:false, reviewed:false,
      routing:{workspace:"sales",signal:"ready"}});
  });
  it("does not turn an earlier submission green on activation", () => {
    vi.stubEnv("PIPELINE_QUALIFICATION_FROM","2026-03-01T00:00:00Z");
    expect(map([], brief)).toMatchObject({ready:false, rush:true});
  });
  it.each([
    {lead_source:"exact_quote"}, {lead_source:"rush_whatsapp"}, {lead_source_detail:null},
    {timeline:"Within 30 days"}, {timeline:"Right away"}, {timeline:"Ready now, maybe"},
    {timeline:"Just researching", additional_notes:"Ready now"},
  ])("ignores unrelated inputs %o", change => {
    expect(map([], {...brief,...change})).toMatchObject({ready:false, rush:true,routing:{signal:"none"}});
  });
});

describe("Returning customer",()=>{
  const archive=entry({type:"archive",reason:"Later"});
  const fields={lead_source:"find_my_jdm",budget_bracket:"$35,000",timeline:"Within 30 days",additional_notes:null};
  it.each([
    ["How does insurance work?", "nurturing",false,true,0],
    ["I can buy within 30 days if you find the right car.", "sales",false,true,1],
    ["Please secure this car", "sales",true,false,0],
    ["Can I speak with Adam?", "nurturing",false,false,0],
    ["I would buy if you find the right one.", "nurturing",false,true,0],
  ] as const)("reassesses %s", (text,workspace,ready,rush,stage)=>{
    const action=returning(map([archive],fields),inbound(text),at);
    const events=[archive,entry(action,2)];
    expect(map(events,fields)).toMatchObject({archived:null,rush,ready,stage,routing:{workspace}});
    vi.stubEnv("PIPELINE_QUALIFICATION_MODE",undefined);
    expect(map(events,fields)).toMatchObject({archived:null,rush,ready,stage});
  });
  it.each(["Marcus","Adam"] as const)("returns to %s without Rush",actor_role=>{
    const history=[{...entry({type:"take"}),actor_role},{...archive,revision:2,baseline:null}];
    const action=returning(map(history,fields),inbound("I'm ready to buy now!"),at);
    expect(action.assessment).toBeUndefined();
    const order=map([...history,entry(action,3)],fields);
    expect(order).toMatchObject({rush:false,archived:null,ready:false,reviewed:false,unread:1,
      routing:{workspace:"sales",returnTo:actor_role}});
    expect(order.attn).toContain(actor_role);
  });
  it("keeps a purchase in its current stage",()=>{
    const event={...archive,baseline:{...archive.baseline!,stage:4 as const,rush:false}};
    const action=returning(map([event],fields),inbound("Any news?"),at);
    expect(map([event,entry(action,2)],fields)).toMatchObject({stage:4,rush:false,archived:null});
  });
});

it("records STOP without a handover, promotion or automated reply", () => {
  const stop = entry({...inbound("STOP"),optOut:true});
  expect(map([stop])).toMatchObject({rush:false,ready:false,
    routing:{optedOut:true,workspace:"nurturing",signal:"none"}});
});

it("keeps email-only withdrawal distinct and cannot weaken an earlier STOP", () => {
  const email = {...inbound("No more emails please"),optOut:"email" as const};
  expect(map([entry(email)])).toMatchObject({rush:true,routing:{optedOut:"email"}});
  expect(map([entry({...inbound("STOP"),optOut:true}),entry(email,2)]))
    .toMatchObject({rush:false,routing:{optedOut:true}});
});
