import { expect,it } from "vitest";
import {order} from "./fixtures";
import type {PipelineEvent, Traffic} from "./contract";
import {checkinDays,day,nextCheckin,offer,permission,replayCheckin} from "./checkins";

const email="test@example.test";
const lead=order({name:"Test",id:1,created:0,vehicle:"Toyota",email,timeline:"In 1–3 months",
  routing:{workspace:"nurturing",proposed:"nurturing",mode:"live",source:"find_my_jdm",
    customerKey:"fixture",facts:{},missing:[],engaged:true,signal:"none",reason:""}});
const msg:Traffic={type:"inbound",text:"Yes please!",providerId:"one",at:10,threadId:"email1",channel:"Email",contact:email};
function event(action:PipelineEvent["action"],days=0): PipelineEvent {
  return {action,actor_role:"Relay",created_at:new Date(days*day).toISOString(),revision:days+1,baseline:null};
}
const prompt=event({...msg,type:"rush",text:offer(60)});
const yes=event({...msg,checkinConsent:{days:60,email}});
const first=event({type:"checkin",step:1,status:"sent"},60);
const second=event({type:"checkin",step:2,status:"sent"},74);
it("requires a direct answer to the same email offer",()=>{
  expect(permission(lead,[prompt],msg)).toEqual({days:60,email});
  for(const change of [{threadId:"other"},{text:"No"},{text:"Yes, but later"},{at:9*day},{channel:"WhatsApp" as const}])
    expect(permission(lead,[prompt],{...msg,...change})).toBeUndefined();
  expect(permission(lead,[event({...msg,type:"rush",text:"Can I send weekly matches?"})],msg)).toBeUndefined();
  expect(nextCheckin(lead,[event(msg)],60*day)).toBeUndefined();
});
it("sends twice, then waits for the second reply window",()=>{
  expect(nextCheckin(lead,[yes],59*day)).toBeUndefined();
  expect(nextCheckin(lead,[yes],60*day)).toMatchObject({step:1,archive:false});
  expect(nextCheckin(lead,[yes,first],73*day)).toBeUndefined();
  expect(nextCheckin(lead,[yes,first],74*day)).toMatchObject({step:2,archive:false});
  expect(nextCheckin(lead,[yes,first,second],87*day)).toBeUndefined();
  expect(nextCheckin(lead,[yes,first,second],88*day)).toMatchObject({archive:true});
  expect(replayCheckin(lead,{type:"checkin",step:2,status:"archive"},88*day)).toMatchObject({rush:true,archived:"No reply after two check-ins"});
});
it("never repeats uncertain mail or archives after a reply, takeover or failed send",()=>{
  for(const status of ["claim","failed","unknown"] as const)
    expect(nextCheckin(lead,[yes,first,event({type:"checkin",step:2,status},74)],88*day)).toBeUndefined();
  for(const text of ["STOP","Still looking"]) expect(nextCheckin(lead,[yes,first,second,event({...msg,text},75)],88*day)).toBeUndefined();
  expect(nextCheckin({...lead,rush:false},[yes],60*day)).toBeUndefined();
  expect(nextCheckin({...lead,ready:true},[yes],60*day)).toBeUndefined();
  expect(nextCheckin({...lead,email:"changed@example.test"},[yes],60*day)).toBeUndefined();
});
it("does not schedule an unknown buying window",()=>{
  expect(checkinDays("Just researching")).toBe(0);
  expect(checkinDays("In 3 months")).toBe(60);
  expect(checkinDays("In 3–6 months")).toBe(150);
});
