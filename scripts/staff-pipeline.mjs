// Exercise an isolated production build using loopback-only Auth and PostgREST fixtures.
import { createHash } from "node:crypto";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";

const host = "127.0.0.1";
const origin = "http://127.0.0.1:3423";
const id = "340ee500-dfd2-458e-84f1-cb93fb892bbf";
let qualification = "off";
const trialsOnly = process.argv.includes("--trials-only");
let trialsEnabled = false;
let trialState = "active";
const created = new Date().toISOString();
const trialDue = new Date(Date.now() + 7 * 86400000);
trialDue.setUTCDate(trialDue.getUTCDate() + (5 - trialDue.getUTCDay() + 7) % 7);
trialDue.setUTCHours(14, 0, 0, 0);
const people = { adam: "admin", marcus: "agent", buyer: "customer" };
const events = [];
const signatures = [];
const campaigns = [];
const storedFiles = [];
let privateFixture = false;
let briefFixture = false;
let bounceFixture = false;
const photo = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=", "base64");
const held = [];
const wrongId = "640ee500-dfd2-458e-84f1-cb93fb892bbf";
const agentAlertId = "e480046a-0fe6-4cd3-b647-ddc4aeb04a0a";
const alerts = [
  { id: wrongId, docket_id: id, status: "sent", recipient: "Adam" },
  { id: agentAlertId, docket_id: id, status: "sent", recipient: "Marcus" },
];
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
  if (trialsEnabled && pathname === "/weekly/inventory.json") {
    res.setHeader("last-modified", new Date(created).toUTCString());
    return send(200, Array.from({ length: 500 }, (_, i) => ({
      ref:"internal-only-" + i, url:"https://stock.example.test/", year:2001,
      make:"Honda", model:"Fit", duty_type:"full-duty", jpy_fob_price:500000,
      verified_at:created, images:["https://stock.example.test/photo.jpg"],
    })));
  }
  if (pathname === "/auth/v1/user" && Object.hasOwn(people, user))
    return send(200, { id: user, role: "authenticated", aud: "authenticated" });
  if (pathname === "/rest/v1/profiles")
    return send(200, [{ role: people[user] }]);
  if (user === "buyer" && req.method === "GET") {
    if (pathname === "/rest/v1/dockets") {
      assert.doesNotMatch(searchParams.get("select") ?? "", /(?:report|questions)_url_token/);
      return send(200, [{ id, created_at: created, status: "report_sent", vehicle_make: "Honda",
        vehicle_model: "Fit", agreement_sent_at: created, agreement_signed: false }]);
    }
    assert(!["/rest/v1/marcus_questions", "/rest/v1/customer_questions"].includes(pathname));
  }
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
  if (pathname.startsWith("/storage/v1/object/") && req.method === "GET" &&
      storedFiles.some(file => file.mime === "image/png" && pathname.endsWith("/"+id+"/"+file.id))) {
    res.writeHead(200, {"content-type":"image/png"});
    return res.end(photo);
  }
  if (pathname === "/rest/v1/pipeline_files" && req.method === "GET")
    return send(200,storedFiles.filter(f => searchParams.get("id")?.includes(f.id)));
  if (pathname === "/rest/v1/pipeline_files" && req.method === "PATCH") {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const file = storedFiles.find(f => searchParams.get("id") === "eq." + f.id);
    file.agent_visible = JSON.parse(raw).agent_visible;
    return send(200, {id:file.id});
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
  if (pathname === "/rest/v1/pipeline_events" && searchParams.has("action->>approvalKey"))
    return send(200,events.filter(e => e.action.approvalKey && searchParams.get("action->>approvalKey")==="eq."+e.action.approvalKey));
  if (trialsEnabled && pathname === "/rest/v1/rpc/weekly_permission" && req.method === "POST") {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const args = JSON.parse(raw);
    assert.equal(args.p_enabled, false);
    assert.equal(args.p_source, "weekly_staff_cancel");
    assert.equal(args.p_token, wrongId);
    trialState = "cancelled";
    return send(200, true);
  }
  if (trialsEnabled && pathname === "/rest/v1/weekly_trials" && searchParams.has("state")) {
    assert.equal(searchParams.get("docket_id"), "eq." + id);
    return send(200, [{email:"buyer@example.test",dockets:{
      customer_email:"buyer@example.test", marketing_unsubscribe_token:wrongId,
    }}]);
  }
  const latest = events.findLast(e => ["dispatch","retry","delivery"].includes(e.action.type))?.action;
  const tables = {
    "/rest/v1/pipeline_history": briefFixture ? [] : [
      ...(privateFixture ? [{provider_id:"mail-private",channel:"Email",direction:"in",author:"Customer",subject:"Be Forward",
        body:"https://imgm.asnet2.com/secret",sent_at:"2026-01-04T00:00:00Z"}] : []),
      {provider_id:"wa-first",channel:"WhatsApp",direction:"in",author:"Customer",body:"What about delivery?",sent_at:"2026-01-01T16:00:00Z"},
      {provider_id:"mail-reply",channel:"Email",direction:"out",author:"Rush",subject:"Your delivered estimate",body:"The estimate includes shipping to Vancouver and transport to Winnipeg. I’ve included the full breakdown below.\n\nYou can also collect the vehicle at the port. If you prefer that option, I can update the estimate and remove the inland transport cost. Just let me know which works better.",sent_at:"2026-01-02T16:00:00Z"},
    ],
    "/rest/v1/marcus_questions": [],
    "/rest/v1/customer_questions": [],
    "/rest/v1/sms_log": [],
    "/rest/v1/email_log": qualification === "off" ? [] : [{docket_id:id}],
    "/rest/v1/pipeline_handover_alerts": alerts.filter(row =>
      !searchParams.has("id") || searchParams.get("id") === "eq." + row.id),
    "/rest/v1/nurture_email_sends": campaigns,
    "/rest/v1/weekly_trials": [{docket_id:id, delivered:1, state:trialState,
      due_at:trialState === "active" ? trialDue.toISOString() : null, retry_at:null}],
    "/rest/v1/lead_saved_searches": [{id:agentAlertId, active:trialState === "active"}],
    "/rest/v1/pipeline_unmatched": held,
    "/rest/v1/pipeline_pending": latest && latest.type !== "delivery" ?
      [{ docket_id: id, message_id: latest.requestId ?? latest.messageId }] : [],
    "/rest/v1/pipeline_events": events,
    "/rest/v1/agreement_signatures": signatures,
    "/rest/v1/pipeline_mailbox_bounces": bounceFixture ? [{address_hash:createHash("sha256").update("buyer@example.test").digest("hex")}] : [],
    "/rest/v1/customers": [],
    "/rest/v1/dockets": [{
      id, created_at: created, status: "new", lead_source: qualification === "off" ? "find_my_jdm" : "exact_quote",
      ...(briefFixture ? {
        lead_source:"find_my_jdm", timeline:"Ready now", budget_bracket:"Under $10,000",
        lead_source_detail:{brief_version:"2", preferred_contact:"Phone call", best_contact_time:"5pm"},
      } : {}),
      ...(privateFixture ? {additional_notes:"ASNET internal"} : {}),
      customer_first_name: "Test", customer_last_name: "Buyer",
      destination_city:"Winnipeg",marketing_consent:trialsEnabled && trialState === "active",marketing_unsubscribe_token:wrongId,
      marketing_unsubscribed_at:trialState === "cancelled" ? created : null,
      vehicle_make: "Honda", vehicle_model: "Fit", agreement_signed: qualification === "off",
      customer_email: "buyer@example.test", customer_phone: "+12045550123",
    }],
  };
  if (pathname === "/rest/v1/dockets" && searchParams.get("select") === "customer_email,customer_first_name,created_at,lead_source")
    tables[pathname][0].created_at = "2026-01-01T15:30:00Z";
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
    MAILBOX_BOUNCES_ENABLED:"true", PIPELINE_QUALIFICATION_MODE: qualification, PIPELINE_QUALIFICATION_FROM:"2026-01-01T00:00:00Z",
    PATH: process.env.PATH, NODE_ENV: "production", DEV_MODE: "true",
    NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:59979",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "preview-only", SUPABASE_SERVICE_ROLE_KEY: "fixture-only",
    WEEKLY_INVENTORY_MODE:process.argv.includes("--on-demand") ? "asnet" : "catalog",
    WEEKLY_STOCK_URL:"http://127.0.0.1:59979/weekly/inventory.json",
    WEEKLY_TRIALS_ENABLED:String(trialsEnabled),WEEKLY_MATCHES_ENABLED:String(comms),NEXT_PUBLIC_APP_URL:origin,
    PIPELINE_PUBLIC_ORIGIN: origin, PIPELINE_PURCHASES_ENABLED: String(comms),
    PIPELINE_AGREEMENT_VERSION: "universal-draft-1", PIPELINE_DEPOSIT_INSTRUCTIONS: "Fixture instructions",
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
    const entry = user === "adam" ? "/admin/dashboard" : user === "marcus" ? "/agent/dashboard" : "/agent/pipeline";
    const response = await page.goto(origin + entry, { waitUntil: "networkidle" });
    if (!user || user === "buyer") {
      assert.equal(response.status(), 404);
      return;
    }
    assert.equal(response.status(), 200);
    assert.equal(new URL(page.url()).pathname, "/agent/pipeline");
    assert.equal(await page.getByText("Manage agents").count(), user === "adam" ? 1 : 0);
    assert.equal(await page.getByText("Sign out").count(), 1);
    assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
    assert.equal(await page.locator(".card").count(), qualification === "live" && !briefFixture ? 0 : 1);
    assert.equal(await page.getByLabel("Viewing as").count(), 0);
    return page;
  }
  async function loginFromAlert(user, token, missing = false) {
    const page = await browser.newPage({ viewport: { width: user === "adam" ? 1280 : 390, height: 900 } });
    page.setDefaultTimeout(7000);
    const account = { id: user, role: "authenticated", aud: "authenticated", email: user + "@example.test" };
    // Exercise the actual sign-in form and cookie handling. Keep browser Auth
    // responses in memory and block all third-party hosts, including images.
    await page.route("**/*", route => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin === origin) return route.continue();
      if (url.origin !== "http://127.0.0.1:59979") return route.abort();
      const reply = json => route.fulfill({ json, headers: { "access-control-allow-origin": origin } });
      if (url.pathname === "/auth/v1/token" && request.method() === "POST" &&
          url.searchParams.get("grant_type") === "password" && request.postDataJSON().email === account.email)
        return reply({ user: account, access_token: user, refresh_token: "fixture", expires_in: 3600, token_type: "bearer" });
      if (request.headers().authorization !== "Bearer " + user) return route.abort();
      if (url.pathname === "/auth/v1/user") return reply(account);
      if (url.pathname === "/rest/v1/profiles" && url.searchParams.get("id") === "eq." + user)
        return reply([{ role: people[user] }]);
      return route.abort();
    });
    await page.goto(origin + "/agent/alert/" + token, { waitUntil: "networkidle" });
    assert.equal(page.url(), origin + "/agent/login?alert=" + token);
    await page.getByLabel("Email").fill(account.email);
    await page.getByLabel("Password").fill("fixture-only");
    await page.getByRole("button", { name: "Sign In" }).click();
    if (missing) {
      await page.getByText(/The linked record was removed/).waitFor();
      assert.equal(await page.locator("#log").count(), 0);
    } else {
      await page.locator("#log").getByText("I'm ready to buy now!", { exact: true }).first().waitFor();
    }
    assert.equal(page.url(), origin + "/agent/pipeline");
    const other = user === "adam" ? agentAlertId : wrongId;
    assert.equal((await page.request.get(origin + "/agent/alert/" + other)).status(), 404);
    await page.close();
  }
  if (!trialsOnly && !process.argv.includes("--qualification-only")) {
  for (const width of [390, 1280]) {
    const garage = await browser.newPage({ viewport: { width, height: 900 } });
    await garage.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    const history = "/account/find";
    await garage.goto(origin + history);
    assert.equal(new URL(garage.url()).searchParams.get("next"), history);
    const session = { user: { id: "buyer" }, access_token: "buyer", refresh_token: "fixture", expires_at: 2100000000 };
    await garage.context().addCookies([{
      name: "sb-127-auth-token", value: "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url"), url: origin,
    }]);
    for (const [path, href] of [["/account", "/account/docket/" + id + "/sign"], ["/account/imports", "/account/imports/" + id], [history, "mailto:support@jdmrushimports.ca"]]) {
      const response = await garage.goto(origin + path);
      assert.equal(response.status(), 200, path);
      assert.equal(await garage.locator('a[href="' + href + '"]').count(), 1, path);
      assert.equal(await garage.locator('a[href*="/account/messages"],a[href*="/questions/"],a[href*="/report/"],textarea').count(), 0);
      assert(!/Unread Messages|report ready|view report|answer questions/i.test(await garage.locator("body").innerText()));
      assert(await garage.evaluate(() => document.body.scrollWidth <= innerWidth));
    }
    assert.equal(await garage.getByRole("heading",{name:"Honda Fit"}).count(), 1);
    assert.equal(await garage.locator('a[href^="https://wa.me/"]').count(), 1);
    await garage.goto(origin + "/account/messages?docket=" + wrongId);
    assert.equal(garage.url(), origin + history);
    assert.equal((await garage.request.post(origin + "/api/customer/messages")).status(), 410);
    await garage.close();
  }
  console.log("Garage history, access, actions and contact checks passed");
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
  privateFixture = true;
  for (const path of ["/agent/pipeline", "/api/agent/pipeline", "/api/agent/pipeline/history?id="+id]) {
    const agent = await mobile.request.get(origin + path);
    const admin = await desktop.request.get(origin + path);
    assert.equal(agent.status(), 200);
    assert.equal(admin.status(), 200);
    const output = await agent.text();
    assert.doesNotMatch(output, /asnet|be forward/i);
    assert.match(output, /Private details withheld/);
    assert.match(await admin.text(), path.includes("history") ? /Be Forward/ : /ASNET internal/);
  }
  assert.equal((await mobile.request.get(origin+"/api/agent/work?id="+id)).status(),403);
  privateFixture = false;
  const openDesktop = desktop.waitForResponse(r => r.url() === endpoint && r.request().method() === "PATCH");
  await desktop.locator(".card").click();
  assert.equal((await openDesktop).status(), 200);
  const log = desktop.locator("#log");
  await log.getByText("Your delivered estimate").waitFor();
  assert.equal(await log.locator(".day-divider").count() >= 2, true);
  assert.equal(await log.locator(".msg.in").first().innerText().then(t=>t.includes("What about delivery?")),true);
  const emailToggle = log.getByRole("button",{name:"Show full email"});
  await emailToggle.click();
  await log.getByRole("button",{name:"Show less"}).click();
  assert.equal(await log.locator(".observe").count(), 0);
  const firstText = await log.innerText();
  assert(firstText.indexOf("What about delivery?") < firstText.indexOf("Your delivered estimate"));
  await desktop.locator("#channel").selectOption("Email");
  assert.equal(await log.innerText(), firstText);
  await desktop.locator("#channel").selectOption("WhatsApp");
  if (process.env.PIPELINE_SCREENSHOT_DIR) {
    await mkdir(process.env.PIPELINE_SCREENSHOT_DIR,{recursive:true});
    await desktop.locator("#conv").screenshot({path:process.env.PIPELINE_SCREENSHOT_DIR+"/timeline.png"});
  }
  console.log("Chronological WhatsApp, expandable email and channel-independent timeline passed.");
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
  const mobileResult = await mobileRead;
  assert.equal(mobileResult.status(), 200);
  assert.doesNotMatch(await mobileResult.text(), /fixture\.pdf/);
  const fileUrl = origin + "/api/agent/pipeline/files?id=" + storedFiles[0].id;
  assert.equal((await mobile.request.get(fileUrl)).status(), 404);
  await mobile.getByText("Attachment held for review").waitFor();
  assert.equal(await mobile.getByRole("button",{name:"Share with Marcus"}).count(),0);
  desktop.once("dialog", dialog => dialog.accept());
  const shareButton = desktop.getByRole("button",{name:"Share with Marcus"});
  await shareButton.click();
  await desktop.getByRole("button",{name:"Hide from Marcus"}).click();
  await shareButton.waitFor();
  assert.equal(storedFiles[0].agent_visible,false);
  // Marcus reading advances the shared revision. Adam must see that read before takeover.
  await desktop.evaluate(() => window.dispatchEvent(new Event("focus")));
  await desktop.getByText("Read for the team · opened by Marcus").waitFor();
  await mobile.getByText("Synthetic WhatsApp enquiry").waitFor();
  await mobile.locator("#log").getByText("Your delivered estimate").waitFor();
  assert(await mobile.locator("#log").evaluate(el=>el.scrollWidth<=el.clientWidth &&
    el.scrollHeight-el.scrollTop-el.clientHeight < 5));
  if (process.env.PIPELINE_SCREENSHOT_DIR)
    await mobile.locator("#conv").screenshot({path:process.env.PIPELINE_SCREENSHOT_DIR+"/timeline-mobile.png"});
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
  await channel.selectOption("WhatsApp");
  assert(await message.isEnabled());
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
  const save = async (action, status = 200, page = desktop) => {
    const result = await page.request.patch(endpoint, {
      headers: { "X-Pipeline-Role": page === desktop ? "Adam" : "Marcus" },
      data: { docketId: id, revision: events.length, action },
    });
    assert.equal(result.status(), status, await result.text());
    return result.json();
  };
  const weekly = desktop.locator('details[data-s="weekly"]');
  await weekly.locator("summary").click();
  await weekly.getByLabel("Required trim").fill("RS");
  const weeklySaved = desktop.waitForResponse(r => r.url() === endpoint && r.request().method() === "PATCH");
  await weekly.getByRole("button",{name:"Save criteria"}).click();
  assert.equal((await weeklySaved).status(),200);
  assert.equal(events.at(-1).action.search.trim,"RS");
  const optIn = desktop.waitForResponse(r => r.url() === endpoint && r.request().method() === "PATCH");
  await weekly.getByRole("button",{name:"Email opt-in link"}).click();
  const invited = await optIn;
  assert.equal(invited.status(),200);
  assert.equal((await invited.json()).record.order.weekly.subscribed,false);
  const invitation = (await relay({op:"claim"})).job;
  assert(invitation.text.includes("/nurture/opt-in/"+wrongId));
  await relay({...failure,messageId:invitation.messageId,status:"sent"});
  campaigns.push({docket_id:id,status:"sent",sent_at:new Date().toISOString(),message_id:"<weekly-test>",
    match_config:{search:{make:"Honda",model:"Fit",destination:"Winnipeg"}},
    inventory_refs:[{reference:"JRM-23842",year:2004,make:"Honda",model:"Fit",deliveredCad:10400,destination:"Winnipeg",basis:"fixture"}]});
  const answered = await relay({...email,op:"inbound",replyTo:"<weekly-test>",threadId:"test-weekly",
    providerId:"weekly-reply",text:"The first one",at:Date.now()});
  assert.equal(answered.active,false);
  assert.match(events.at(-1).action.matchContext,/JRM-23842/);
  console.log("Weekly criteria, confirmation invitation and paused reply context passed.");
  await save({type:"move",stage:2});
  await save({type:"invite",channel:"Email",requestId:crypto.randomUUID()});
  const invite = events.at(-1).action.invitation;
  const invitationJob = (await relay({op:"claim"})).job;
  assert(invitationJob.text.includes("/account/register?") && invitationJob.text.includes("Fixture instructions"));
  await relay({...failure,messageId:invitationJob.messageId,status:"sent"});
  await save({type:"deposit",amount:"500",date:"2026-01-01"});
  await save({type:"move",stage:3},400);
  signatures.push({docket_id:id,signed_at:new Date().toISOString(),pdf_hash:"a".repeat(64),
    agreement_type:"universal",metadata:{invitation_id:invite.id,version:invite.version}});
  await save({type:"move",stage:3},403,mobile);
  await save({type:"move",stage:3});
  await save({type:"move",stage:4},400);
  await desktop.evaluate(() => window.dispatchEvent(new Event("focus")));
  await desktop.locator("#ask").click();
  await desktop.getByLabel("Exact vehicle").fill("Honda Fit");
  await desktop.getByLabel("Vehicle identifier").fill("LOT-250");
  await desktop.getByRole("combobox",{name:"Method"}).selectOption("auction");
  await desktop.getByLabel(/JPY/).first().fill("750000");
  await desktop.getByLabel("Send approval request through").selectOption("Email");
  await desktop.locator('#offer input[type=file]').setInputFiles({name:"fit.png",mimeType:"image/png",buffer:photo});
  await desktop.getByRole("button",{name:"Review",exact:true}).click();
  await delay(700);
  const queuedOffer = desktop.waitForResponse(r => r.url() === endpoint && r.request().method() === "PATCH");
  await desktop.getByRole("button",{name:"Send Email request"}).click();
  assert.equal((await queuedOffer).status(),200);
  const customer = await browser.newPage({viewport:{width:390,height:844}});
  customer.setDefaultTimeout(4500);
  await customer.route("**/*",route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  const claimOffer = async () => {
    const dispatch = events.at(-1).action;
    assert(!JSON.stringify(await (await desktop.request.get(endpoint)).json()).includes(dispatch.approvalKey));
    const job = (await relay({op:"claim"})).job;
    assert(job.text.includes("/authorize/"+dispatch.approvalKey));
    assert.deepEqual(job.files,[]);
    await relay({...failure,messageId:job.messageId,status:"sent"});
    const url = origin+"/authorize/"+dispatch.approvalKey;
    const api = origin+"/api/customer/authorization/"+dispatch.approvalKey;
    const respond = () => customer.request.post(api,{data:{id:dispatch.requestId,decision:"authorized"}});
    return {url,api,respond,dispatch};
  };
  const bid = await claimOffer();
  const beforeGet = events.length;
  await customer.goto(bid.url);
  assert.equal(events.length,beforeGet);
  assert(bid.dispatch.offer.photoId);
  assert.equal((await customer.request.get(bid.api+"/photo")).status(),200);
  assert(await customer.evaluate(() => document.body.scrollWidth <= innerWidth));
  assert.equal((await customer.request.post(bid.api,{data:{id:bid.dispatch.requestId,decision:"authorized",jpy:1}})).status(),400);
  await customer.getByText("Authorize Bid",{exact:true}).click();
  await customer.getByText("Bid authorized",{exact:true}).waitFor();
  assert.equal((await bid.respond()).status(),409);
  assert.equal((await customer.request.get(bid.api+"/photo")).status(),404);
  await save({type:"lost",approvalId:bid.dispatch.requestId},200,mobile);
  await save({type:"move",stage:4},400);
  const dealer = async jpy => {
    await save({type:"offer",channel:"Email",requestId:crypto.randomUUID(),
      offer:{method:"dealer",vehicle:"Honda Fit",identifier:"STOCK-3",jpy}});
    return claimOffer();
  };
  const old = await dealer(780000);
  const revised = await dealer(800000);
  assert.equal((await old.respond()).status(),409);
  await customer.setViewportSize({width:1280,height:900});
  await customer.goto(revised.url);
  await customer.getByText("Decline",{exact:true}).click();
  await customer.getByText("Offer declined",{exact:true}).waitFor();
  await save({type:"move",stage:4},400);
  const accepted = await dealer(760000);
  assert.deepEqual((await Promise.all([accepted.respond(),accepted.respond()])).map(r=>r.status()).sort(),[200,409]);
  const purchased = await save({type:"move",stage:4},200,mobile);
  assert.equal(purchased.record.order.approval.jpy,760000);
  assert.equal(purchased.record.order.approval.status,"authorized");
  assert(!JSON.stringify(purchased.record).includes(bid.dispatch.offer.photoId));
  const share = (page,visible) => page.request.patch(endpoint + "/files",{
    headers: {"X-Pipeline-Role":"Adam"},data:{id:bid.dispatch.offer.photoId,visible}});
  assert.equal((await share(mobile,true)).status(),403);
  assert.equal((await share(desktop,true)).status(),200);
  const shared = await (await mobile.request.get(endpoint)).json();
  assert(shared.records[0].order.msgs.some(m => m.files?.some(f => f.id === bid.dispatch.offer.photoId)));
  const reviewed = endpoint + "/files?id=" + bid.dispatch.offer.photoId;
  assert.equal((await mobile.request.get(reviewed)).status(),200);
  assert.equal((await share(desktop,false)).status(),200);
  assert.equal((await mobile.request.get(reviewed)).status(),404);
  await save({type:"edit",fields:{selected:"Different vehicle"}},400);
  const archived = await save({type:"archive",reason:"Complete"});
  assert.equal(archived.record.order.approval.status,"authorized");
  console.log("Invitation, activation, mobile approval, lost auction, supersession, decline, simultaneous decisions and purchase passed.");
  }

  const capture = async (page, label) => {
    assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth), label);
    const dir = process.env.PIPELINE_SCREENSHOT_DIR;
    if (dir) {
      await mkdir(dir, {recursive:true});
      await page.screenshot({path:dir + "/" + qualification + "-" + label + ".png", animations:"disabled"});
    }
  };
  for (qualification of (trialsOnly ? [] : ["observe", "live"])) {
    await browser.close();
    server.kill();
    await once(server,"exit");
    events.length = signatures.length = campaigns.length = held.length = storedFiles.length = 0;
    server = startServer(true);
    await Promise.race([once(server,"exit").then(() => {throw Error("Routing server exited");}),delay(1200)]);
    browser = await chromium.launch();
    const admin = await visit("adam",1280);
    const agent = await visit("marcus",390);
    const live = qualification === "live";
    const endpoint = origin + "/api/agent/pipeline";
    const preview = endpoint + "/routing-preview";
    const report = await admin.request.get(preview);
    assert.equal(report.status(),200);
    const review = await report.json();
    assert.equal(review.dryRun,true);
    assert.equal(review.records[0].docketId,id);
    assert(!JSON.stringify(review).includes("buyer@example.test"));
    assert.deepEqual((await (await admin.request.get(preview)).json()).records,review.records);
    assert([401,403,404].includes((await agent.request.get(preview)).status()));
    assert.equal(events.length,0);
    const workspace = (page,name) => page.getByRole("navigation",{name:"Workspaces"}).getByRole("button",{name});
    const change = async (page, button) => {
      const saved = page.waitForResponse(r => r.url() === endpoint && r.request().method() === "PATCH");
      await button.click();
      const result = await saved;
      assert.equal(result.status(),200,await result.text());
    };
    for (const [page,label] of [[admin,"desktop"],[agent,"mobile"]]) {
      await capture(page,label + "-sales");
      await workspace(page,/Nurturing/).click();
      await page.locator("button.nrow").waitFor();
      assert.equal(await page.locator(".card").count(),0);
      await capture(page,label + "-nurturing");
    }
    await change(agent,agent.locator("button.nrow"));
    await agent.locator('[data-tab="order"][role=tab]').click();
    const panel = agent.locator(".routing");
    await panel.scrollIntoViewIfNeeded();
    assert((await panel.innerText()).includes("Quote sent"));
    await capture(agent,"mobile-drawer");
    assert.equal(await panel.locator("h3").innerText(),live ? "Lead Nurturing" : "Proposed: Lead Nurturing");
    if (!live) {
      assert.equal(await panel.locator("button").count(),0);
      const denied = await agent.request.patch(endpoint,{headers:{"X-Pipeline-Role":"Marcus"},
        data:{docketId:id,revision:events.length,action:{type:"route",workspace:"sales"}}});
      assert([400,403].includes(denied.status()));
    } else {
      await change(agent,panel.getByText("Promote to Sales"));
      assert.equal(events.at(-1).action.workspace,"sales");
      await change(agent,panel.getByText("Return to Nurturing"));
      assert.equal(events.at(-1).action.workspace,"nurturing");
    }
    const reply = await admin.request.post(origin + "/api/system/pipeline",{
      headers:{Authorization:"Bearer "+"x".repeat(32)},data:{
        channel:"WhatsApp",contact:"12045550123",threadId:"routing-thread",op:"inbound",
        text:"I'm ready to buy now!",providerId:"ready-fixture",at:Date.now(),
      },
    });
    assert.equal(reply.status(),200,await reply.text());
    const transition = await reply.json();
    assert.equal(transition.active,!live);
    assert.equal(transition.handoverReceipt, live ? "ready" : undefined);
    const gateResult = await admin.request.post(origin + "/api/system/pipeline",{
      headers:{Authorization:"Bearer "+"x".repeat(32)},data:{
        channel:"WhatsApp",contact:"12045550123",threadId:"routing-thread",op:"gate"
      }
    });
    const current = await gateResult.json();
    assert.equal(current.epoch,transition.epoch);
    assert.equal(current.handoverReceipt,undefined);
    const emailGate = await admin.request.post(origin + "/api/system/pipeline",{
      headers:{Authorization:"Bearer "+"x".repeat(32)},data:{
        channel:"Email",contact:"buyer@example.test",threadId:"",docketId:id,op:"gate",
      }
    });
    const emailState = await emailGate.json();
    assert.equal(emailState.docketId,id);
    assert.equal(emailState.active,!live);
    assert.equal(emailState.epoch,current.epoch);
    assert.equal(emailState.handoverReceipt,undefined);
    await admin.reload({waitUntil:"networkidle"});
    await admin.locator(".card").waitFor();
    const record = (await (await admin.request.get(endpoint)).json()).records[0].order;
    assert.equal(record.routing.workspace,"sales");
    assert.equal(record.ready,live);
    assert.equal(record.rush,!live);
    await capture(admin,"desktop-handover");
    if (live) {
      const alert = origin+"/agent/alert/"+wrongId;
      assert.equal((await agent.request.get(alert)).status(),404);
      await admin.goto(alert,{waitUntil:"networkidle"});
      await admin.getByText("I'm ready to buy now!",{exact:true}).first().waitFor();
      assert.equal(admin.url(),origin+"/agent/pipeline");
      await capture(admin,"desktop-alert");

      // Archive a separate synthetic conversation. Returning through the other
      // channel must restore the same human owner and invalidate Rush's turn.
      await admin.close();
      await agent.close();
      await loginFromAlert("adam", wrongId);
      await loginFromAlert("marcus", agentAlertId);
      await loginFromAlert("adam", "4e5a332a-6996-41ae-889c-a2e9153d662a", true);
      console.log("Signed-out staff alert login, recipient isolation and missing link passed.");
      events.length = 0;
      const returningStaff = await visit("marcus",390);
      const staffAction = async action => {
        const response = await returningStaff.request.patch(endpoint,{headers:{"X-Pipeline-Role":"Marcus"},
          data:{docketId:id,revision:events.length,action}});
        assert.equal(response.status(),200,await response.text());
      };
      await staffAction({type:"take"});
      await staffAction({type:"archive",reason:"Customer postponed"});
      const returnReply = await returningStaff.request.post(origin + "/api/system/pipeline",{
        headers:{Authorization:"Bearer "+"x".repeat(32)},data:{
          channel:"Email",contact:"buyer@example.test",threadId:"return-thread",op:"inbound",
          text:"I’m back. Can we continue?",providerId:"return-fixture",at:Date.now(),
        },
      });
      assert.equal(returnReply.status(),200,await returnReply.text());
      const returned = await returnReply.json();
      assert.equal(returned.active,false);
      assert.equal(returned.handoverReceipt,undefined);
      const restored = (await (await returningStaff.request.get(endpoint)).json()).records[0].order;
      assert.equal(restored.routing.returnTo,"Marcus");
      assert.equal(restored.archived,null);
      assert.equal(restored.rush,false);
      assert.equal(restored.routing.workspace,"sales");
      assert.equal(restored.ready,false);
      assert.match(restored.attn,/Marcus/);
      console.log("Staff archive and returning customer ownership passed.");
      await returningStaff.close();

      // Replay a stored Find My JDM handover, like an existing untouched lead.
      briefFixture = true;
      const checkWhatsApp = async (page, width, expired) => {
        const picker = page.locator("#channel");
        const text = page.locator("#text");
        const send = page.locator("#send");
        const status = page.locator("#channelStatus");
        if (!expired) {
          assert.equal(await picker.inputValue(), "Email");
          assert.match(await status.innerText(), /email/i);
          assert(await text.isEnabled());
          await text.fill("Unsent email draft");
          assert(await send.isEnabled());
        }
        const phone = page.locator("#callCustomer");
        assert(await phone.isVisible());
        assert.equal(await phone.getAttribute("href"), "tel:+12045550123");
        await picker.selectOption("WhatsApp");
        assert.equal(await picker.inputValue(), "WhatsApp");
        assert(await text.isDisabled());
        assert(await send.isDisabled());
        assert(await status.isVisible());
        assert.match(await status.innerText(), expired ? /expired/i : /wait for a WhatsApp message/i);
        assert(await page.locator("#composer").evaluate(el => el.scrollWidth <= el.clientWidth));
        await capture(page,(expired ? "expired-" : "no-inbound-") + width);
        await picker.selectOption("Email");
        if (!expired) {
          assert.equal(await text.inputValue(), "Unsent email draft");
          await text.fill("");
        }
      };
      for (const [user,width] of [["marcus",390],["adam",1280]]) {
        events.length = 0;
        events.push({
          docket_id:id, revision:1, actor_role:"Relay", created_at:created,
          baseline:{stage:0, reviewed:false, archived:null, rush:true},
          action:{type:"qualification", origin:"intake", live:true, signal:"ready", promote:true,
            facts:{intent:"Ready now (Find My JDM)", timing:"Ready now"},
            reason:"Customer selected “Ready now” on Find My JDM. Ready to Buy · hand over to Adam."},
        });
        const page = await visit(user,width);
        await change(page,page.locator(".card"));
        await checkWhatsApp(page,width,false);
        if (width === 390) await page.locator('[data-tab="order"][role=tab]').click();
        const flag = page.locator("#order .flag");
        await flag.waitFor();
        assert.match(await flag.innerText(), /call/i);
        assert.match(await flag.innerText(), /5\s*(?::00)?\s*pm/i);
        assert.match(await flag.innerText(), /Under \$10,000/);
        await capture(page,"brief-" + width);
        for (const key of ["cust","budget"]) {
          const section = page.locator('details[data-s="' + key + '"]');
          if (!await section.evaluate(el => el.open)) await section.locator("summary").click();
          if (key === "cust") {
            assert.match(await section.innerText(), /phone call/i);
            assert.match(await section.innerText(), /5\s*(?::00)?\s*pm/i);
          } else {
            assert.match(await section.innerText(), /Under \$10,000/);
            assert.equal(await section.locator('[data-field="timeline"]').inputValue(),"Ready now");
            for (const field of ["target","max"])
              assert.equal(await section.locator('[data-field="' + field + '"]').inputValue(),"");
          }
        }
        assert(await page.locator("#order").evaluate(el => el.scrollWidth <= el.clientWidth));
        await change(page,flag.getByRole("button",{name:"Mark resolved"}));
        await flag.waitFor({state:"detached"});
        const at = Date.now() - 25 * 60 * 60 * 1000;
        events.push({
          docket_id:id, revision:events.length + 1, actor_role:"Relay", created_at:created, baseline:null,
          action:{type:"inbound", channel:"WhatsApp", contact:"12045550123", providerId:"expired",
            threadId:"expired-thread", text:"Can I collect at port?", at},
        });
        await page.reload({waitUntil:"networkidle"});
        await change(page,page.locator(".card"));
        await checkWhatsApp(page,width,true);
        bounceFixture = true;
        await page.reload({waitUntil:"networkidle"});
        await page.locator(".card").click();
        await page.locator("#channel").selectOption("Email");
        assert.match(await page.locator("#channelStatus").innerText(),/Email bounced/);
        assert(await page.locator("#send").isDisabled());
        assert(await page.locator("#text").isDisabled());
        await capture(page,"bounced-" + width);
        await page.locator("#channel").selectOption("Note");
        assert(await page.locator("#text").isEnabled());
        if (width === 390) await page.locator('[data-tab="order"][role=tab]').click();
        assert.match(await page.locator("#order .flag").innerText(), /Email bounced/);
        const cust=page.locator('details[data-s="cust"]');
        if (!await cust.evaluate(el=>el.open)) await cust.locator("summary").click();
        const corrected = page.waitForResponse(r=>r.url()===endpoint && r.request().method()==="PATCH");
        await cust.locator('[data-field=email]').fill("corrected@example.test");
        await cust.locator('[data-field=email]').blur();
        assert.equal((await corrected).status(),200);
        await page.locator("#order .flag").waitFor({state:"detached"});
        if (width === 390) await page.locator('[data-tab="conv"][role=tab]').click();
        await page.locator("#channel").selectOption("Email");
        assert(await page.locator("#text").isEnabled());
        assert.match(await page.locator("#channelStatus").innerText(),/corrected@example.test/);
        bounceFixture = false;
        await page.close();
      }
      briefFixture = false;
      console.log("Handover, contact, budget, timeline, resolution, email, phone and blocked WhatsApp passed on mobile and desktop.");
    }
    console.log(qualification + " workspace, role access, drawer routing and inbound handover passed.");
  }
  if (!process.argv.includes("--qualification-only")) {
    await browser.close();
    server.kill();
    await once(server,"exit");
    events.length = signatures.length = campaigns.length = held.length = storedFiles.length = 0;
    qualification = "live";
    trialsEnabled = true;
    campaigns.push({docket_id:id,status:"sent",sent_at:created,message_id:"<empty-week>",
      match_config:{search:{make:"Honda",model:"Fit",destination:"Winnipeg"}},inventory_refs:[]});
    campaigns.push({...campaigns[0], message_id:"<illustrated-week>",inventory_refs:[
      {reference:"JRM-789",year:2004,make:"Honda",model:"Fit",deliveredCad:10400,destination:"Winnipeg",basis:"fixture"}]});
    server = startServer(true);
    await Promise.race([once(server,"exit").then(() => {throw Error("Trial server exited");}),delay(1200)]);
    browser = await chromium.launch();
    const endpoint = origin + "/api/agent/pipeline/weekly/cancel";
    for (const [user, width] of [["marcus", 390], ["adam", 1280]]) {
      const page = await visit(user, width);
      await page.getByRole("navigation",{name:"Workspaces"}).getByRole("button",{name:/Nurturing/}).click();
      await page.getByText("Weekly 1/3", {exact:true}).waitFor();
      assert.match(await page.locator(".metrics").innerText(), /Active weekly trials across all leads\s*1/i);
      const stock = page.locator(".weekly-stock");
      const report = await page.request.get(origin + "/api/agent/pipeline/weekly/stock",
        {headers:{"X-Pipeline-Role":"Adam"}});
      if (user === "marcus") {
        assert.equal(report.status(),403);
        assert.equal(await stock.count(),0);
      } else {
        assert.equal(report.status(),200);
        assert.match(report.headers()["cache-control"],/no-store/);
        const json = await report.json();
        if (process.argv.includes("--on-demand")) {
          assert.equal(json.stock,null);
          assert.equal(json.onDemand,"ASNET only");
          await stock.getByText("ASNET only", {exact:true}).waitFor();
          assert.match(await stock.innerText(), /Delivery off/i);
          await page.setViewportSize({width:390,height:900});
          await capture(page,"on-demand-mobile");
          await page.setViewportSize({width,height:900});
        } else {
          assert.equal(json.stock.count,500);
          assert.equal(json.delivery,false);
          assert.doesNotMatch(JSON.stringify(json), /internal-only|example.test|inventory.json/);
          await stock.getByText("Fresh", {exact:true}).waitFor();
          assert.match(await stock.innerText(), /500 listings/i);
          assert.match(await stock.innerText(), /Delivery off/i);
          assert((await stock.innerText()).includes(trialDue.toISOString().slice(0,10) + " 14:00 UTC"));
          await page.setViewportSize({width:390,height:900});
          await capture(page,"stock-mobile");
          await page.setViewportSize({width,height:900});
        }
      }
      await capture(page,"weekly-" + width);
      if (user === "adam" && !process.argv.includes("--on-demand")) {
        // Simulate a later status check without enabling transport or changing the queue.
        const stockData = (await report.json()).stock;
        const override = async (state, expiresAt) => {
          await page.route("**/api/agent/pipeline/weekly/stock", route => route.fulfill({
            json:{delivery:true, stock:{...stockData, state, expiresAt, verifiedAt:expiresAt-72*3600000}},
          }), { times: 1 });
          await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
        };
        await override("fresh",Date.now()+3600000);
        await stock.getByText("Refresh needed before delivery").waitFor();
        assert.match(await stock.innerText(), /In [0-9]+h/);
        assert.match(await stock.innerText(), /Fridays at 9 a.m. Winnipeg time/);
        await override("stale",Date.now()-3600000);
        await stock.getByText("Expired", {exact:true}).waitFor();
        await capture(page,"stock-expired");
      }
      await page.locator("button.nrow").click();
      await page.getByText(/No new vehicles met the search criteria/).waitFor();
      await page.getByRole("button",{name:"View Matches"}).click();
      await page.getByText(/JRM-789.*10,400/).waitFor();
      await page.getByRole("button",{name:"Hide Matches"}).click();
      if (width === 390) await page.locator('[data-tab="order"][role=tab]').click();
      const controls = page.locator('details[data-s="weekly"]');
      await controls.locator("summary").click();
      await controls.getByText(/Next search/).scrollIntoViewIfNeeded();
      await capture(page,"weekly-controls-" + width);
      const cancel = controls.getByRole("button",{name:"Stop Weekly Matches"});
      if (user === "marcus") {
        assert.equal(await cancel.count(),0);
        const denied = await page.request.post(endpoint,{headers:{"X-Pipeline-Role":"Adam"},data:{docketId:id}});
        assert.equal(denied.status(),403);
        assert.equal(trialState,"active");
      } else {
        page.once("dialog",dialog => dialog.accept());
        const pending = page.waitForResponse(r => r.url() === endpoint);
        await cancel.click();
        const result = await pending;
        assert.equal(result.status(),200,await result.text());
        await controls.getByText("1/3 · cancelled").waitFor();
        await page.locator("#dclose").click();
        await page.locator("button.nrow").getByText("Weekly off", {exact:true}).waitFor();
        assert.match(await page.locator(".metrics").innerText(), /Active weekly trials across all leads\s*0/i);
      }
      await page.close();
    }
    console.log("Weekly progress, empty search, active count and Adam-only cancellation passed at 390 and 1280.");
  }
} finally {
  server.kill();
  db.close();
  await browser?.close();
}
