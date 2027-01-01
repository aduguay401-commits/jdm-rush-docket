import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const script = fileURLToPath(new URL("./weekly-preflight.mjs",import.meta.url));
const fixture = {
  DOCKET_PIPELINE_ENABLED:"true", PIPELINE_COMMS_ENABLED:"true", WEEKLY_MATCHES_ENABLED:"true",
  WEEKLY_TRIALS_ENABLED:"true", WEEKLY_DELIVERY_ENABLED:"true", DEV_MODE:"false",
  PIPELINE_QUALIFICATION_MODE:"live", PIPELINE_QUALIFICATION_FROM:"2020-01-01",
  PIPELINE_ADAM_USER_ID:"admin", PIPELINE_MARCUS_USER_ID:"agent",
  HANDOVER_EMAIL_ENABLED:"true", INTAKE_PROXY_SECRET:"private-proxy", SMTP_USER:"staff@example.test",
  SMTP_PASS:"private-smtp", CRON_SECRET:"private-cron", DOCKET_BRIDGE_TOKEN:"private-bridge".repeat(3),
  WEEKLY_ASNET_KEY:"private-key".repeat(4), WEEKLY_READY_SECRET:"private-ready".repeat(4),
  NEXT_PUBLIC_APP_URL:"https://docket.example.test", WEEKLY_ASNET_URL:"https://relay.example.test/weekly",
  WEEKLY_INVENTORY_MODE:"catalog", WEEKLY_WORKER_MODE:"external",
  WEEKLY_STOCK_URL:"https://stock.example.test/weekly/inventory.json",
  WEEKLY_PHOTO_ORIGINS:"https://stock.example.test",
  NEXT_PUBLIC_SUPABASE_URL:"https://db.example.test", SUPABASE_SERVICE_ROLE_KEY:"private-role",
};
function check(patch) {
  const run = spawnSync(process.execPath,[script],{env:{...fixture,...patch}, encoding:"utf8"});
  assert.doesNotMatch(run.stderr+run.stdout,/private-|example\.test/);
  return run;
}
test("configured local rehearsal reports the live checks still required",()=>{
  const run = check({});
  assert.equal(run.status,0,run.stderr);
  assert.match(run.stdout,/unverified/);
});
for (const [name,value] of Object.entries({
  HANDOVER_MARCUS_EMAIL_ENABLED:"true", HANDOVER_EMAIL_ENABLED:"false",
  DOCKET_BRIDGE_TOKEN:"", WEEKLY_DELIVERY_ENABLED:"false", CRON_SECRET:"",
  PIPELINE_QUALIFICATION_MODE:"observe", WEEKLY_ASNET_URL:"http://private-invalid.example.test",
  WEEKLY_STOCK_URL:"", VERCEL_ENV:"preview", WEEKLY_WORKER_MODE:"vercel",
})) {
  test("blocks release with unsafe " + name,()=>{
    const result = check({[name]:value});
    assert.equal(result.status,1);
    assert(result.stderr.includes(name));
  });
}
test("ASNET requires neither catalog nor backup secrets", () => {
  assert.equal(check({WEEKLY_INVENTORY_MODE:"asnet", WEEKLY_STOCK_URL:"", WEEKLY_PHOTO_ORIGINS:""}).status,0);
});
const target = {
  WEEKLY_STOCK_URL:"", WEEKLY_TARGET_URL:"https://target.example.test/weekly/targeted-search",
  WEEKLY_TARGET_KEY:"private-target".repeat(4),
};
for (const mode of ["automatic", "combined", "beforward"]) {
  test("validates the private targeted endpoint in " + mode, () => {
    const settings = {...target, WEEKLY_INVENTORY_MODE:mode};
    assert.equal(check(settings).status,0);
    assert.equal(check({...settings,WEEKLY_TARGET_KEY:fixture.WEEKLY_ASNET_KEY}).status,1);
    assert.equal(check({...settings,WEEKLY_TARGET_URL:"https://example.test/inventory.json"}).status,1);
    assert.equal(check({...settings,WEEKLY_ASNET_URL:"",WEEKLY_ASNET_KEY:""}).status,mode==="beforward"?0:1);
  });
}
test("a misspelled mode blocks release", () => {
  assert.equal(check({WEEKLY_INVENTORY_MODE:"auto"}).status,1);
});
