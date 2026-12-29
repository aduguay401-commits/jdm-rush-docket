import { expect, it } from "vitest";
import { channelStatus, day } from "./channels";
import { order } from "./fixtures";
import { checkDestination } from "./history";
import { attentionBrief } from "./brief";
import type { Routing } from "./routingState";

const now = Date.now();
const lead = order({id:1,name:"Buyer",vehicle:"Chaser",created:now,
  email:"Buyer@example.test",phone:"+12045550123",
  intake:{contact:"Phone call",when:"5pm",budget:"Under $10,000",timing:"Ready now"}});
const inbound = {dir:"in",channel:"WhatsApp",at:now-1000,text:"Can we talk?",who:"Buyer",sender:"12045550123"} as const;

it("requires a real inbound WhatsApp on this number within the last day",()=>{
  const recent = {...lead,msgs:[inbound]};
  expect(checkDestination(recent,"WhatsApp")).toBe("12045550123");
  expect(channelStatus(recent,now).window).toMatch(/left/);
  expect(channelStatus(recent, inbound.at+day).blocked.WhatsApp).toMatch(/expired/);
  expect(channelStatus(recent, inbound.at+day-1).blocked.WhatsApp).toBe("");
  for (const o of [lead,{...recent,phone:"+12045550124"},{...lead,msgs:[{...inbound,channel:"Email" as const}]},
    {...lead,msgs:[{...inbound,at:now+day}]}]) {
    expect(channelStatus(o,now).blocked.WhatsApp).toBeTruthy();
    expect(()=>checkDestination(o,"WhatsApp")).toThrow();
  }
});
it("requires server permission for the exact SMS number and respects opt-outs",()=>{
  expect(channelStatus(lead,now).blocked.SMS).toBeTruthy();
  expect(channelStatus(lead,now,false,"12045550123").blocked.SMS).toBe("");
  expect(channelStatus(lead,now,false,"12045550124").blocked.SMS).toBeTruthy();
  const stopped={...lead,routing:{optedOut:true} as Routing};
  expect(channelStatus(stopped,now).phone).toBeNull();
  expect(()=>checkDestination(stopped,"Email")).toThrow(/opted out/);
  expect(channelStatus(stopped,now).blocked.Note).toBe("");
});
it("holds email only on a confirmed bounce and keeps correction and phone options distinct",()=>{
  const o={...lead,mailbox:"bounced" as const};
  expect(()=>checkDestination(o,"Email")).toThrow(/bounced/);
  expect(channelStatus(o,now).phone).toBe("12045550123");
  expect(attentionBrief(o).next).toMatch(/Call/);
  expect(channelStatus(lead,now,true).blocked.Email).toMatch(/Gmail/);
  expect(channelStatus({...lead,email:"invalid"},now).blocked.Email).toMatch(/address/);
  expect(checkDestination(lead,"Email")).toBe("buyer@example.test");
});
