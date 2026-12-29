import { afterEach, expect, it, vi } from "vitest";
import { recordBounce, mailboxIndex, checkMailbox } from "./mailboxes";
vi.mock("server-only",()=>({}));
afterEach(()=>vi.unstubAllEnvs());
const report = {contact:"buyer@example.test",account:"adam@jdmrushimports.ca",providerId:"1111222233334444",originalId:"aaaabbbbccccdddd",at:Date.now()};
function fixture() {
  const rows: {address_hash:string; evidence_hash:string; failed_at:string}[]=[];
  const table = {
    insert:vi.fn(row=>{rows.push(row);return {error:null};}),
    select:vi.fn(()=>table),order:vi.fn(()=>table),gte:vi.fn(()=>table),
    range:vi.fn(()=>({data:rows})),eq:vi.fn(()=>table),limit:vi.fn(()=>({data:rows})),
  };
  return {rows,table,db:{from:()=>table} as unknown as Parameters<typeof recordBounce>[0]};
}
it("accepts recent evidence only from configured mailboxes and stores no plaintext",async()=>{
  const {db,rows}=fixture();
  await expect(recordBounce(db,report)).rejects.toThrow();
  vi.stubEnv("MAILBOX_BOUNCES_ENABLED","true");
  for(const patch of [{account:"other@example.test"},{at:0},{providerId:"bad"},{contact:"bad"},
    {originalId:report.providerId},{contact:report.account},{at:Date.now()+3600000}])
    await expect(recordBounce(db,{...report,...patch})).rejects.toThrow();
  expect(rows).toHaveLength(0);
  await expect(recordBounce(db,report)).resolves.toEqual({ok:true});
  expect(JSON.stringify(rows)).not.toMatch(/buyer|@|1111222233334444/);
  const status=await mailboxIndex(db);
  expect(status?.(" BUYER@example.test ")).toBe("bounced");
  expect(status?.("corrected@example.test")).toBeUndefined();
  expect(await checkMailbox(db,report.contact)).toBe("bounced");
});
it("does not mislabel a lookup outage as a confirmed bounce",async()=>{
  vi.stubEnv("MAILBOX_BOUNCES_ENABLED","true");
  const {db,table}=fixture();
  table.range.mockImplementation(()=>{throw Error("offline");});
  expect((await mailboxIndex(db))?.(report.contact)).toBe("unavailable");
});
