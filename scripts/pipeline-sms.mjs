import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const db = new PGlite();
const one = async (sql, ...params) =>
  Object.values((await db.query(sql, params)).rows[0])[0];
await db.exec(`
 create role anon; create role authenticated; create role service_role bypassrls;
 create table dockets(id uuid primary key default gen_random_uuid(),customer_first_name text, customer_phone text,status text,lead_source text,lead_source_detail jsonb,lead_source_set_at timestamptz);
 create table pipeline_events(docket_id uuid,actor_role text,action jsonb);
 grant select,insert,update on dockets,pipeline_events to service_role;
`);
const migration = readFileSync(
  "supabase/migrations/20261228130000_pipeline_sms.sql",
  "utf8",
);
await db.exec(migration);
await db.exec(migration);
const phone = "12045550123";
const lead = () => one("select pipeline_sms_lead($1)", phone);
const allowed = (id) => one("select allow_sms_reply($1,$2)", id, phone);
await db.exec("set role authenticated");
await assert.rejects(lead(), /permission denied/);
await assert.rejects(
  one("select * from pipeline_sms_inbound"),
  /permission denied/,
);
await db.exec("set role service_role");
const id = await lead();
assert.equal(await lead(), null);
assert.equal(await allowed(id), false);
await db.exec(
  "insert into pipeline_sms_inbound(sid,phone,kind) values('incoming','12045550123','question')",
);
assert.equal(await allowed(id), false);
await db.query("insert into pipeline_events values($1,'Relay',$2)", [
  id,
  JSON.stringify({
    type: "inbound",
    channel: "SMS",
    contact: phone,
    providerId: "incoming",
  }),
]);
assert.equal(await allowed(id), true);
const second =
  await one(`insert into dockets(customer_phone,lead_source,lead_source_set_at,lead_source_detail)
values('+12045550123','exact_quote',now(),'{}') returning id`);
assert.equal(await allowed(second), false);
await db.query("update dockets set lead_source_detail=$1 where id=$2", [
  JSON.stringify({
    sms_consent: {
      phone: "+" + phone,
      scope: "request",
      version: "sms-2026-12-28",
    },
  }),
  second,
]);
assert.equal(await allowed(second), true);
await db.exec(
  "reset role; update pipeline_sms_inbound set received_at=now()-interval '25 hours'; set role service_role",
);
assert.equal(await allowed(id), false);
await db.exec(
  "insert into pipeline_sms_inbound(sid,phone,kind) values('stop','12045550123','stop'),('later','12045550123','start')",
);
assert.equal(await allowed(second), false);
await db.close();
console.log("SMS consent, duplicate, expiry, isolation and STOP checks passed");
