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
const storedFiles = [];
const held = [];
const wrongId = "640ee500-dfd2-458e-84f1-cb93fb892bbf";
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
  if (pathname.startsWith("/storage/v1/object/pipeline-files/") && req.method === "POST") {
    assert(pathname.includes("/" + id + "/"));
    for await (const chunk of req) assert(chunk.length > 0);
    return send(200, { Key: pathname });
  }
  if (pathname === "/rest/v1/pipeline_files" && req.method === "POST") {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    storedFiles.push(JSON.parse(raw));
    return send(201, {});
  }
  if (pathname === "/rest/v1/pipeline_holds" && req.method === "POST") {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    held.push({ id: wrongId, ...JSON.parse(raw) });
    return send(201, {});
  }
  if (pathname === "/rest/v1/pipeline_events" && searchParams.has("action->>providerId")) {
    const found = events.filter(e => ["channel", "providerId", "type"].every(k =>
      searchParams.get("action->>" + k) === "eq." + e.action[k]));
    return send(200, found.map(({ docket_id }) => ({ docket_id })));
  }
  const latest = events.findLast(e => ["dispatch","retry","delivery"].includes(e.action.type))?.action;
  const tables = {
    "/rest/v1/pipeline_unmatched": held,
    "/rest/v1/pipeline_pending": latest && latest.type !== "delivery" ?
      [{ docket_id: id, message_id: latest.requestId ?? latest.messageId }] : [],
    "/rest/v1/pipeline_events": events,
    "/rest/v1/agreement_signatures": [],
    "/rest/v1/dockets": [{
      id, created_at: new Date().toISOString(), status: "new",
      customer_first_name: "Test", customer_last_name: "Buyer",
      vehicle_make: "Honda", vehicle_model: "Fit", agreement_signed: true,
      customer_email: "buyer@example.test", customer_phone: "+12045550123",
    }],
  };
  const rows = tables[pathname];
  if (!rows || req.method !== "GET") return send(404, {});
  const start = Number(searchParams.get("offset"));
  send(200, rows.slice(start), "*/" + rows.length);
});
db.listen(59979, host);
await once(db, "listening");
const startServer = (comms) => spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", host, "-p", "3423"], {
  stdio: "inherit",
  env: {
    PATH: process.env.PATH, NODE_ENV: "production", DEV_MODE: "true",
    NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:59979",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "preview-only", SUPABASE_SERVICE_ROLE_KEY: "fixture-only",
    DOCKET_BRIDGE_TOKEN: "x".repeat(32),
    DOCKET_PIPELINE_ENABLED: "true", PIPELINE_COMMS_ENABLED: String(comms), PIPELINE_ADAM_USER_ID: "adam", PIPELINE_MARCUS_USER_ID: "marcus",
  },
});
let server = startServer(false);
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
  assert.equal(await adam.getByLabel("Send through").count(), 0);
  assert.equal((await patch(agent, 1, { type: "take" })).status(), 400);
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
  await browser.close();
  browser = undefined;
  server.kill();
  await once(server, "exit");
  events.length = 0;
  server = startServer(true);
  await Promise.race([once(server, "exit").then(() => { throw Error("Enabled server exited"); }), delay(1200)]);
  browser = await chromium.launch();
  const desktop = await visit("adam", 1280);
  const mobile = await visit("marcus", 390);
  const openDesktop = desktop.waitForResponse(r => r.url() === endpoint && r.request().method() === "PATCH");
  await desktop.locator(".card").click();
  assert.equal((await openDesktop).status(), 200);
  const relay = async (payload, token = "x".repeat(32), expected = 200) => {
    const result = await desktop.request.post(origin + "/api/system/pipeline",
      { headers: { Authorization: "Bearer " + token }, data: payload });
    assert.equal(result.status(), expected, await result.text());
    return result.json();
  };
  const wa = { channel: "WhatsApp", contact: "12045550123", threadId: "fixture-thread" };
  const inbound = { ...wa, op: "inbound", providerId: "fixture-inbound", text: "Synthetic WhatsApp enquiry", at: Date.now() };
  await relay(inbound, "wrong", 403);
  const first = await relay(inbound);
  assert.equal(first.active, true);
  assert.equal((await relay(inbound)).active, false);
  assert.equal(events.length, 2);
  const media = { op: "attachment", providerId: inbound.providerId, channel: "WhatsApp", index: 0,
    mime: "application/pdf", name: "fixture.pdf", base64: Buffer.from("%PDF-1.4 fixture").toString("base64") };
  await relay({ ...media, providerId: "wrong" }, undefined, 404);
  await relay({ ...media, channel: "Email" }, undefined, 404);
  await relay({ ...media, docketId: wrongId });
  await relay(media);
  assert.equal(storedFiles.length, 1);
  assert.equal(storedFiles[0].docket_id, id);
  await desktop.evaluate(() => window.dispatchEvent(new Event("focus")));
  await desktop.getByText("Synthetic WhatsApp enquiry").waitFor();
  await desktop.locator("#log a.file").filter({ hasText: "fixture.pdf" }).waitFor();
  const mobileRefresh = mobile.waitForResponse(r => r.url() === endpoint && r.request().method() === "GET");
  await mobile.evaluate(() => window.dispatchEvent(new Event("focus")));
  await mobileRefresh;
  await mobile.locator(".card .count").waitFor();
  const mobileRead = mobile.waitForResponse(r => r.url() === endpoint && r.request().method() === "PATCH");
  await mobile.locator(".card").click();
  assert.equal((await mobileRead).status(), 200);
  // Marcus reading advances the shared revision. Adam must see that read before takeover.
  await desktop.evaluate(() => window.dispatchEvent(new Event("focus")));
  await desktop.getByText("Read for the team · opened by Marcus").waitFor();
  await mobile.getByText("Synthetic WhatsApp enquiry").waitFor();
  for (const page of [desktop, mobile]) {
    assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
    assert(await page.locator("#composer").isVisible());
    assert(await page.locator("#log").isVisible());
  }
  const toggle = async (button, type) => {
    const response = desktop.waitForResponse(r => r.url() === endpoint && r.request().method() === "PATCH");
    await desktop.getByRole("button", { name: button }).click();
    assert.equal((await response).status(), 200);
    assert.equal(events.at(-1).action.type, type);
  };
  await toggle("Take over", "take");
  const email = { channel: "Email", contact: "buyer@example.test", threadId: "", docketId: id };
  assert.equal((await relay({ ...email, op: "gate" })).active, false);
  await toggle("Resume Rush", "resume");
  assert.notEqual((await relay({ ...wa, op: "gate" })).epoch, first.epoch);
  await mobile.getByLabel("Send through").selectOption("Email");
  assert.match(await mobile.locator("#sender").innerText(), /support@jdmrushimports\.ca/);
  await mobile.getByLabel("Message", { exact: true }).fill("Marcus private draft");
  const channel = desktop.getByLabel("Send through");
  const message = desktop.getByLabel("Message", { exact: true });
  await message.fill("WhatsApp draft");
  await channel.selectOption("Email");
  await message.fill("Email draft");
  await channel.selectOption("Note");
  await message.fill("Private draft");
  await channel.selectOption("WhatsApp");
  assert.equal(await message.inputValue(), "WhatsApp draft");
  await channel.selectOption("Email");
  assert.equal(await message.inputValue(), "Email draft");
  assert.match(await desktop.locator("#sender").innerText(), /adam@jdmrushimports\.ca/);
  await channel.selectOption("Note");
  assert.equal(await message.inputValue(), "Private draft");
  const note = desktop.waitForResponse(r => r.url() === endpoint && r.request().method() === "PATCH");
  await desktop.getByRole("button", { name: "Save note" }).click();
  assert.equal((await note).status(), 200);
  await desktop.getByText("Private draft").first().waitFor();
  assert(await desktop.getByRole("button", { name: "Take over" }).isVisible());
  await channel.selectOption("Email");
  assert.equal(await message.inputValue(), "Email draft");
  assert.equal(await mobile.getByLabel("Message", { exact: true }).inputValue(), "Marcus private draft");
  const queued = desktop.waitForResponse(r => r.url() === endpoint && r.request().method() === "PATCH");
  await desktop.getByRole("button", { name: "Send Email" }).click();
  assert.equal((await queued).status(), 200);
  const dispatch = events.at(-1).action;
  assert.deepEqual(dispatch, { type: "dispatch", channel: "Email", contact: "buyer@example.test", requestId: dispatch.requestId, text: "Email draft", files: [], sender: "adam@jdmrushimports.ca" });
  assert.match(dispatch.requestId, /^[0-9a-f-]{36}$/i);
  await desktop.getByRole("button", { name: "Resume Rush" }).waitFor();
  await desktop.getByText("Queued", { exact: true }).waitFor();
  await desktop.getByText("adam@jdmrushimports.ca", { exact: true }).waitFor();
  assert.equal((await relay({ ...wa, op: "gate" })).active, false);
  const { job } = await relay({ op: "claim" });
  assert.equal(job.text, "Email draft");
  assert(!JSON.stringify(job).includes("Private draft"));
  assert.equal((await relay({ op: "claim" })).job, null);
  const failure = { op: "receipt", docketId: id, messageId: job.messageId, status: "failed" };
  await relay(failure);
  await relay(failure);
  await desktop.evaluate(() => window.dispatchEvent(new Event("focus")));
  await desktop.locator(".delivery.failed").waitFor();
  assert.match(await desktop.locator(".delivery.failed").innerText(), /Not sent/);
  await toggle("Retry", "retry");
  const retry = (await relay({ op: "claim" })).job;
  assert.notEqual(retry.messageId, job.messageId);
  await relay(failure);
  assert.equal(events.at(-1).action.status, "sending");
  await relay({ ...failure, messageId: retry.messageId, status: "sent", threadId: "adam-thread" });
  const mail = await relay({ ...email, op: "inbound", providerId: "reply", threadId: "adam-thread", text: "Email while paused", at: Date.now() });
  assert.equal(mail.active, false);
  await desktop.evaluate(() => window.dispatchEvent(new Event("focus")));
  await desktop.getByText("Email while paused").waitFor();
  const bad = await patch(mobile, events.length, { type: "send", channel: "Email", text: "Bad", requestId: "invalid" });
  assert.equal(bad.status(), 400);
  assert.equal((await patch(mobile, 0, { type: "take" })).status(), 409);
  const mismatch = await relay({ ...inbound, channel: "Email", contact: "other@example.test",
    threadId: "adam-thread", providerId: "ambiguous", text: "Must not be linked" });
  assert.equal(mismatch.active, false);
  const review = await desktop.request.get(endpoint + "/holds");
  assert.equal(review.status(), 200);
  assert.deepEqual((await review.json()).holds[0].candidates, []);
  const rejected = await desktop.request.post(endpoint + "/holds", {
    headers: { "X-Pipeline-Role": "Adam" }, data: { id: wrongId, docketId: id },
  });
  assert.equal(rejected.status(), 409);
  console.log("Enabled communications: inbound, takeover, drafts, notes, queued email, delivery errors and layouts passed.");
} finally {
  server.kill();
  db.close();
  await browser?.close();
}
