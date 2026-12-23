// Exercise an isolated production build using loopback-only Auth and PostgREST fixtures.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";

const host = "127.0.0.1";
const origin = "http://127.0.0.1:3423";
const id = "340ee500-dfd2-458e-84f1-cb93fb892bbf";
const people = { adam: "admin", marcus: "agent", buyer: "customer" };
const events = [];
const db = createServer(async (req, res) => {
  const { pathname, searchParams } = new URL(req.url, origin);
  const user = req.headers.authorization?.split(" ")[1];
  function send(status, data, range) {
    res.writeHead(status, {
      "content-type": "application/json",
      ...(range ? { "content-range": range } : {}),
    });
    res.end(JSON.stringify(data));
  }
  if (pathname === "/auth/v1/user" && Object.hasOwn(people, user))
    return send(200, { id: user, role: "authenticated", aud: "authenticated" });
  if (pathname === "/rest/v1/profiles")
    return send(200, [{ role: people[user] }]);
  if (req.headers.apikey !== "fixture-only") return send(403, {});
  if (pathname === "/rest/v1/pipeline_events" && req.method === "POST") {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const event = { ...JSON.parse(raw), created_at: new Date().toISOString() };
    if (event.revision !== events.length + 1) return send(409, { code: "23505" });
    events.push(event);
    return send(201, event);
  }
  const tables = {
    "/rest/v1/pipeline_events": events,
    "/rest/v1/agreement_signatures": [],
    "/rest/v1/dockets": [{
      id, created_at: new Date().toISOString(), status: "new",
      customer_first_name: "Test", customer_last_name: "Buyer",
      vehicle_make: "Honda", vehicle_model: "Fit", agreement_signed: true,
    }],
  };
  const rows = tables[pathname];
  if (!rows || req.method !== "GET") return send(404, {});
  const start = Number(searchParams.get("offset"));
  send(200, rows.slice(start), "*/" + rows.length);
});
db.listen(59979, host);
await once(db, "listening");
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", host, "-p", "3423"], {
  stdio: "inherit",
  env: {
    PATH: process.env.PATH, NODE_ENV: "production", DEV_MODE: "true",
    NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:59979",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "preview-only", SUPABASE_SERVICE_ROLE_KEY: "fixture-only",
    DOCKET_PIPELINE_ENABLED: "true", PIPELINE_ADAM_USER_ID: "adam", PIPELINE_MARCUS_USER_ID: "marcus",
  },
});
let browser;
try {
  await Promise.race([once(server, "exit").then(() => { throw Error("Server exited"); }), delay(1200)]);
  browser = await chromium.launch();
  async function visit(user, width) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    page.setDefaultTimeout(5000);
    await page.route("**/*", route =>
      new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    if (user) {
      const session = { user: { id: user }, access_token: user, refresh_token: "fixture", expires_at: 2100000000 };
      await page.context().addCookies([{
        name: "sb-127-auth-token", value: "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url"), url: origin,
      }]);
    }
    const response = await page.goto(origin + "/agent/pipeline", { waitUntil: "networkidle" });
    if (!user || user === "buyer") {
      assert.equal(response.status(), 404);
      return;
    }
    assert.equal(response.status(), 200);
    assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
    assert.equal(await page.locator(".card").count(), 1);
    assert.equal(await page.getByLabel("Viewing as").count(), 0);
    return page;
  }
  await visit(null, 390);
  await visit("buyer", 390);
  const adam = await visit("adam", 1280);
  const agent = await visit("marcus", 390);
  const endpoint = origin + "/api/agent/pipeline";
  const patch = (page, revision, action) => page.request.patch(endpoint, { headers: { "X-Pipeline-Role": "Marcus" }, data: { docketId: id, revision, action } });
  const opened = adam.waitForResponse(r => r.url() === endpoint && r.request().method() === "PATCH");
  await adam.locator(".card").first().click();
  assert.equal((await opened).status(), 200);
  assert.equal(events[0].action.type, "read");
  assert.equal(events[0].actor_role, "Adam");
  assert.equal((await patch(agent, 0, { type: "readiness", ready: true })).status(), 409);
  assert.equal((await patch(agent, 1, { type: "deposit", date: "2026-01-01", amount: "500" })).status(), 403);
  assert.equal((await patch(agent, 1, { type: "send", channel: "Note", text: "Fixture staff note" })).status(), 200);
  assert.equal(events[1].actor_role, "Marcus");
  await adam.getByLabel("Internal note", { exact: true }).fill("Unsent draft");
  await adam.evaluate(() => window.dispatchEvent(new Event("focus")));
  await adam.getByText("Fixture staff note").first().waitFor();
  assert.equal(await adam.getByLabel("Internal note", { exact: true }).inputValue(), "Unsent draft");
  const saved = adam.waitForResponse(r => r.url() === endpoint && r.request().method() === "PATCH");
  await adam.getByRole("button", { name: "Save note" }).click();
  assert.equal((await saved).status(), 200);
  await adam.locator("#log").getByText("Unsent draft").waitFor();
  assert.equal(events[2].actor_role, "Adam");
  const name = adam.getByLabel("Name", { exact: true });
  await name.fill("Local edit");
  assert.equal((await patch(agent, 3, { type: "edit", fields: { name: "Remote edit" } })).status(), 200);
  await adam.getByRole("button", { name: "Use saved values" }).click();
  assert.equal(await name.inputValue(), "Remote edit");
  assert.equal(events.length, 4);
  const readiness = adam.waitForResponse(r => r.url() === endpoint && r.request().method() === "PATCH");
  await adam.locator("#readiness").selectOption("ready");
  assert.equal((await readiness).status(), 200);
  assert.deepEqual(events[4].action, { type: "readiness", ready: true });
  console.log("Access, shared read, deposit restrictions, refresh, notes, concurrent edits and readiness passed.");
} finally {
  server.kill();
  db.close();
  await browser?.close();
}
