import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const db = new PGlite();
await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table public.dockets(id uuid primary key default gen_random_uuid(),status text, customer_first_name text,customer_phone text,lead_source text,lead_source_set_at timestamptz,lead_source_detail jsonb);
grant select,insert on public.dockets to service_role;`);
for (const file of [
  "021_pipeline_events",
  "022_pipeline_communications",
  "022_pipeline_communications",
])
  await db.exec(readFileSync("supabase/migrations/" + file + ".sql", "utf8"));

const privacy = readFileSync("supabase/migrations/20261227020000_agent_source_privacy.sql", "utf8");
await db.exec(`
  create schema auth;
  create function auth.uid() returns text language sql as $$select current_setting('test.uid')$$;
  grant usage on schema auth to authenticated;
  create table profiles(id text,role text);
  insert into profiles values ('marcus','agent'), ('adam','admin'), ('buyer','customer');
  insert into dockets(status) values ('owned'), ('other');
  insert into pipeline_files(id,docket_id,name,size,mime)
    select gen_random_uuid(),id,'car.pdf',100,'application/pdf' from dockets where status='owned';
  alter table dockets enable row level security;
  create policy existing on dockets for all to authenticated
    using (auth.uid() in ('adam','marcus') or (auth.uid()='buyer' and status='owned'));
  grant select,update on dockets to authenticated;
  grant select on profiles to authenticated;
`);
await db.exec(privacy);
await db.exec(privacy);
await db.exec("set role service_role");
assert.equal((await db.query("select agent_visible from pipeline_files")).rows[0].agent_visible,false);
await db.exec("update pipeline_files set agent_visible=true");
assert.equal((await db.query("select agent_visible from pipeline_files")).rows[0].agent_visible,true);
await db.exec("reset role; set role authenticated");
for (const [user,count] of [["marcus",0],["adam",2],["buyer",1]]) {
  await db.query("select set_config('test.uid', $1, false)", [user]);
  assert.equal((await db.query("select * from dockets")).rows.length,count);
  assert.equal((await db.query("update dockets set status=status returning id")).rows.length,count);
}
await db.close();
console.log("Agent isolation, admin access, customer ownership and service file review passed.");
