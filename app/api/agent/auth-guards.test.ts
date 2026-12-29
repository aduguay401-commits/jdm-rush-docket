import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const boundary = vi.hoisted(() => ({
  getUser: vi.fn(),
  profile: vi.fn(),
  authFrom: vi.fn(),
  authSelect: vi.fn(),
  authEq: vi.fn(),
  service: vi.fn(),
  sendEmail: vi.fn(),
  sendSMS: vi.fn(),
  exchange: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server-auth", () => ({
  createServerAuthClient: async () => ({
    auth: { getUser: boundary.getUser },
    from: boundary.authFrom,
  }),
}));
vi.mock("@/lib/supabase/server", () => ({ createServerClient: boundary.service }));
vi.mock("@/lib/email", () => ({ sendEmail: boundary.sendEmail }));
vi.mock("@/lib/sms", () => ({ sendSMS: boundary.sendSMS }));
vi.mock("@/lib/exchangeRate", () => ({ fetchJPYtoCAD: boundary.exchange }));

// Deliberately do not mock lib/admin/auth: role decisions use the real helper.
import { POST as proceed } from "./proceed/route";
import { POST as sendQuestions } from "./send-questions/route";
import { POST as research } from "./research/[id]/route";

import { POST as saveWork, GET as readWork } from './work/route'
import { POST as saveTotals, GET as readTotals } from '../admin/deal-totals/route'

const routes: { name: string; post: (request: Request) => Promise<Response> }[] = [
  { name: "proceed", post: proceed },
  { name: "send-questions", post: sendQuestions },
  { name: "research", post: research },
];

beforeEach(() => {
  vi.resetAllMocks();
  boundary.getUser.mockResolvedValue({ data: { user: null }, error: null });
  boundary.profile.mockResolvedValue({ data: null, error: null });
  boundary.authFrom.mockReturnValue({ select: boundary.authSelect });
  boundary.authSelect.mockReturnValue({ eq: boundary.authEq });
  boundary.authEq.mockReturnValue({ maybeSingle: boundary.profile });
  boundary.service.mockImplementation(() => { throw new Error("Unexpected business access"); });
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.stubGlobal("fetch", vi.fn(() => { throw new Error("Unexpected network access"); }));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

for (const route of routes) {
  describe(route.name, () => {
    it.each([
      "anonymous", "customer", "unknown role", "missing profile", "null role", "profile error", "auth error",
    ])("denies %s before body parsing or side effects", async (scenario) => {
      if (scenario !== "anonymous" && scenario !== "auth error") {
        boundary.getUser.mockResolvedValue({ data: { user: { id: "fixture-user" } }, error: null });
      }
      if (scenario === "customer") boundary.profile.mockResolvedValue({ data: { role: "customer" }, error: null });
      if (scenario === "unknown role") boundary.profile.mockResolvedValue({ data: { role: "owner" }, error: null });
      if (scenario === "null role") boundary.profile.mockResolvedValue({ data: { role: null }, error: null });
      // Even a privileged-looking row must not override an explicit profile error.
      if (scenario === "profile error") boundary.profile.mockResolvedValue({ data: { role: "admin" }, error: { message: "profile unavailable" } });
      if (scenario === "auth error") boundary.getUser.mockResolvedValue({ data: { user: null }, error: { message: "session expired" } });
      const request = new Request("http://localhost/fixture", { method: "POST", body: "not JSON", headers: { "content-type": "application/json" } });
      const parse = vi.spyOn(request, "json");
      const text = vi.spyOn(request, "text");
      const form = vi.spyOn(request, "formData");
      const response = await route.post(request);
      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({ success: false, error: "Unauthorized" });
      expect(parse).not.toHaveBeenCalled();
      expect(text).not.toHaveBeenCalled();
      expect(form).not.toHaveBeenCalled();
      expect(request.bodyUsed).toBe(false);
      expect(boundary.service).not.toHaveBeenCalled();
      expect(boundary.sendEmail).not.toHaveBeenCalled();
      expect(boundary.sendSMS).not.toHaveBeenCalled();
      expect(boundary.exchange).not.toHaveBeenCalled();
      expect(console.error).not.toHaveBeenCalled();
      expect(console.log).not.toHaveBeenCalled();
      expect(fetch).not.toHaveBeenCalled();
      if (scenario === "anonymous" || scenario === "auth error") {
        expect(boundary.authFrom).not.toHaveBeenCalled();
      } else {
        expect(boundary.authFrom).toHaveBeenCalledWith("profiles");
        expect(boundary.authEq).toHaveBeenCalledWith("id", "fixture-user");
      }
    });

    it.each(["admin", "agent"])("returns 410 for %s without reading the request or contacting customers", async (role) => {
      asStaff(role);
      const request = new Request("http://localhost/fixture", { method: "POST", body: "not JSON" });
      const response = await route.post(request);
      expect(response.status).toBe(410);
      expect(await response.json()).toMatchObject({ success: false });
      expect(request.bodyUsed).toBe(false);
      expect(boundary.service).not.toHaveBeenCalled();
      expect(boundary.sendEmail).not.toHaveBeenCalled();
      expect(boundary.sendSMS).not.toHaveBeenCalled();
      expect(boundary.exchange).not.toHaveBeenCalled();
      expect(fetch).not.toHaveBeenCalled();
    });
  });
}

const owner='11111111-1111-1111-1111-111111111111'
const record='22222222-2222-2222-2222-222222222222'
const req=(body:unknown)=>new Request('http://localhost/fixture',{method:'POST',body:JSON.stringify(body)})
const task={docket_id:record,owner_id:owner,revision:0,actor_id:'spoof',state:'Open',outcome:'',channel:'Internal',action:'Call',note:'',due_at:'2035-04-01T17:00:00Z'}
function asStaff(role:string){
  boundary.getUser.mockResolvedValue({data:{user:{id:owner}},error:null})
  boundary.profile.mockResolvedValue({data:{role},error:null})
}
describe('Staff workspace permissions and competing writes',()=>{
  it.each(['anonymous','customer','agent'])('denies %s access to privileged records',async role=>{
    if(role!=='anonymous') asStaff(role)
    const request=req(task)
    expect((await readTotals()).status).toBe(403)
    expect((await saveTotals(request)).status).toBe(403)
    if(role!=='agent'){
      expect((await readWork(request)).status).toBe(403)
      expect((await saveWork(request)).status).toBe(403)
    }
    expect(request.bodyUsed).toBe(false)
    expect(boundary.service).not.toHaveBeenCalled()
  })
  it('requires valid due times, amounts and contact outcomes',async()=>{
    asStaff('admin')
    expect((await saveWork(req({...task,channel:'Phone'}))).status).toBe(400)
    expect((await saveWork(req({...task,due_at:'invalid'}))).status).toBe(400)
    expect((await saveTotals(req({revenue_cad:5,cost_cad:-5}))).status).toBe(400)
    expect(boundary.service).not.toHaveBeenCalled()
  })
  it('records the signed-in actor, rejects stale versions and catches simultaneous saves',async()=>{
    asStaff('agent')
    const query={select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),in:vi.fn().mockReturnThis(),
      order:vi.fn().mockReturnThis(),limit:vi.fn().mockReturnThis(),maybeSingle:vi.fn(),insert:vi.fn().mockResolvedValue({error:null})}
    boundary.service.mockReturnValue({from:()=>query})
    const read=(version:number)=>query.maybeSingle.mockResolvedValueOnce({data:{id:owner}}).mockResolvedValueOnce({data:{revision:version}})
    read(0)
    expect((await saveWork(req(task))).status).toBe(200)
    expect(query.insert).toHaveBeenCalledWith(expect.objectContaining({actor_id:owner,revision:1}))
    read(1)
    expect((await saveWork(req(task))).status).toBe(409)
    expect(query.insert).toHaveBeenCalledTimes(1)
    read(0)
    query.insert.mockResolvedValue({error:{code:'23505'}})
    expect((await saveWork(req(task))).status).toBe(409)
    expect(boundary.sendEmail).not.toHaveBeenCalled()
  })
})
