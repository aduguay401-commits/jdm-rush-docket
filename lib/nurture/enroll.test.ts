import { afterEach,beforeEach,expect,it,vi } from "vitest";
vi.mock("server-only",()=>({}));
const rpc=vi.hoisted(()=>vi.fn());
vi.mock("@/lib/supabase/server",()=>({createServerClient:()=>({rpc})}));
import { formConsent,enrollForWeeklyMatches } from "./enroll";

const req=(secret="fixture",type="application/json")=>new Request("https://example.test",{
  headers:{"x-intake-proxy-secret":secret,"content-type":type},
});
beforeEach(()=>{
  vi.stubEnv("WEEKLY_MATCHES_ENABLED","true");
  vi.stubEnv("INTAKE_PROXY_SECRET","fixture");
});
afterEach(()=>vi.unstubAllEnvs());
it.each([false,"true","yes",1,{},null,undefined])("ignores non-consent %j",value=>{
  expect(formConsent(req(),value)).toBe(false);
});
it("requires an enabled, trusted form and rejects Rush tool calls",()=>{
  expect(formConsent(req(),true)).toBe(true);
  expect(formConsent(req("wrong"),true)).toBe(false);
  expect(formConsent(req("fixture","text/plain"),true)).toBe(false);
  expect(formConsent(req(),true,true)).toBe(false);
  vi.stubEnv("WEEKLY_MATCHES_ENABLED","false");
  expect(formConsent(req(),true)).toBe(false);
});
it("uses one database operation and reports failure without retrying consent",async()=>{
  rpc.mockResolvedValueOnce({data:true}).mockResolvedValueOnce({data:false});
  await enrollForWeeklyMatches(req(),"lead");
  expect(rpc).toHaveBeenCalledWith("enroll_weekly_intake",expect.objectContaining({p_id:"lead"}));
  await expect(enrollForWeeklyMatches(req(),"lead")).rejects.toThrow();
  expect(rpc).toHaveBeenCalledTimes(2);
});
