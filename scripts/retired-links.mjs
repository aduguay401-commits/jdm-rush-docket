// Run against a local production build without credentials or real customer tokens.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

const id = randomUUID();
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", "3434"], {
  env: { ...process.env, NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:59979",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "preview-only", SUPABASE_SERVICE_ROLE_KEY: "fixture-only" },
  stdio: "inherit",
});
const request = (path, method = "GET") => fetch("http://127.0.0.1:3434/" + path, { method, redirect: "manual" });
try {
  for (let attempt = 0; attempt < 50; attempt++) {
    if (await request("agent/login").catch(() => null)) break;
    await delay(100);
  }
  for (const path of [
    `report/${id}`, `questions/${id}`, `api/customer/approve/${id}`,
    `api/customer/questions/${id}`, `api/customer/questions/${id}/ask`,
    `api/customer/report/${id}/question`, `api/customer/report/${id}/decision`,
    "api/cron/follow-up", `api/admin/remind/${id}`, `api/agent/rollback-research/${id}`,
    `agent/docket/${id}/preview`,
  ]) {
    for (const method of ["GET", "POST"]) {
      const response = await request(path, method);
      assert.equal(response.status, 410, path);
      assert.match(response.headers.get("cache-control"), /no-store/);
      assert.equal(response.headers.get("referrer-policy"), "no-referrer");
      const text = await response.text();
      assert.match(text, /retired/);
      assert(!text.includes(id));
    }
  }
  for (const path of ["proceed", "send-questions", `research/${id}`]) {
    assert.equal((await request("api/agent/" + path, "POST")).status, 403, path);
  }
  assert.equal((await request("api/customer/messages", "POST")).status, 410);
  assert.equal((await request("agent/login")).status, 200);
  console.log("Legacy links, cache protection, staff guards and login passed.");
} finally {
  server.kill();
}
