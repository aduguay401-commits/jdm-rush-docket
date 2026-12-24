import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { runCheckins } from "./runCheckins";
import { day } from "./checkins";
import { order } from "./fixtures";

const mock=vi.hoisted(()=>({load:vi.fn(),appendEvent:vi.fn(),send:vi.fn(),map:vi.fn()}));
vi.mock("server-only",()=>({}));
vi.mock("@/lib/email",()=>({sendEmail:mock.send}));
vi.mock("@/lib/supabase/server",()=>({createServerClient:()=>({})}));
vi.mock("./mapping",()=>({mapRecord:mock.map}));
vi.mock("./store",()=>mock);
const email="buyer@example.test";
const lead=order({name:"Buyer",id:1,vehicle:"Chaser",created:0,email,timeline:"In 1–3 months",
  routing:{workspace:"nurturing",proposed:"nurturing",mode:"live",source:"find_my_jdm",
    customerKey:"fixture",facts:{},missing:[],engaged:true,signal:"none",reason:""}});
const item={row:{id:"1",customer_email:email,marketing_unsubscribed_at:null},
 events:[{revision:1,action:{type:"inbound",checkinConsent:{days:60,email}},created_at:new Date(0).toISOString()}]};
beforeEach(()=>{
  vi.useFakeTimers();
  vi.setSystemTime(60*day);
  for(const key of ["PIPELINE_COMMS_ENABLED","DOCKET_PIPELINE_ENABLED","PIPELINE_CHECKINS_ENABLED"])
    vi.stubEnv(key,"true");
  vi.stubEnv("VERCEL_ENV","production");
  vi.stubEnv("PIPELINE_QUALIFICATION_MODE","live");
  vi.stubEnv("PIPELINE_QUALIFICATION_FROM","1970-01-01T00:00:00Z");
  vi.stubEnv("DEV_MODE","false");
  vi.stubEnv("SMTP_USER","fixture");
  vi.stubEnv("SMTP_PASS","fixture");
  mock.load.mockResolvedValue([item]);
  mock.map.mockReturnValue({order:lead,revision:2});
  mock.appendEvent.mockResolvedValue({revision:2});
  mock.send.mockResolvedValue({data:{accepted:[email],rejected:[]}});
});
afterEach(()=>{vi.useRealTimers();vi.resetAllMocks();vi.unstubAllEnvs();});
it.each(["observe","off"])("does no work in %s",async mode=>{
  vi.stubEnv("PIPELINE_QUALIFICATION_MODE",mode);
  expect(await runCheckins()).toEqual({enabled:false});
  expect(mock.load).not.toHaveBeenCalled();
});
it("holds duplicate contacts and rechecks permission before SMTP",async()=>{
  mock.load.mockResolvedValueOnce([item,item]);
  expect(await runCheckins()).toMatchObject({sent:0});
  mock.load.mockResolvedValueOnce([item]).mockResolvedValueOnce([{...item,row:{...item.row,marketing_unsubscribed_at:"today"}}]);
  expect(await runCheckins()).toMatchObject({held:1});
  expect(mock.send).not.toHaveBeenCalled();
});
it("holds a concurrent edit or losing claim",async()=>{
  mock.map.mockReturnValueOnce({order:lead,revision:1}).mockReturnValueOnce({order:lead,revision:3});
  expect(await runCheckins()).toMatchObject({held:1});
  mock.appendEvent.mockRejectedValueOnce(new Error("conflict"));
  expect(await runCheckins()).toMatchObject({held:1});
  expect(mock.send).not.toHaveBeenCalled();
});
it("requires acceptance and leaves uncertain results for review",async()=>{
  expect(await runCheckins()).toMatchObject({sent:1});
  expect(mock.appendEvent.mock.calls[0][2]).toMatchObject({status:"claim"});
  expect(mock.appendEvent.mock.calls[1][2]).toMatchObject({status:"sent"});
  expect(mock.send.mock.calls[0][0].text).toContain("STOP");
  mock.send.mockRejectedValueOnce(new Error("timeout"));
  expect(await runCheckins()).toMatchObject({held:1});
  expect(mock.appendEvent.mock.calls[3][2]).toMatchObject({status:"unknown"});
});
