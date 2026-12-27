// Run on the isolated loopback build only. No supplier work is returned to the queue.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, unlinkSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { createServer as secureServer } from "node:https";
import { request } from "node:http";
const publicOrigin = "https://127.0.0.1:3425";
const host = "127.0.0.1",
  origin = "http://127.0.0.1:3424";
const id = "11111111-1111-4111-8111-111111111111";
const token = "22222222-2222-4222-8222-222222222222",
  email = "buyer@example.test";
let accepted = 0;
const db = createServer(async (req, res) => {
  const { pathname, searchParams } = new URL(req.url, origin);
  res.setHeader("content-type", "application/json");
  if (pathname === "/rest/v1/rpc/start_free_trial" && req.method === "POST") {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    assert.equal(JSON.parse(raw).p_token, token);
    accepted++;
    return res.end("true");
  }
  const active = accepted > 0;
  const tables = {
    dockets: [
      {
        id,
        customer_email: email,
        vehicle_make: "Toyota",
        vehicle_model: "Chaser",
        destination_city: "Winnipeg",
        created_at: "2026-09-01T00:00:00Z",
        lead_source: "exact_quote",
        status: "new",
        marketing_consent: active,
      },
    ],
    lead_saved_searches: [{ id: token, docket_id: id, email, active }],
    pipeline_events: [],
    agreement_signatures: [],
    nurture_email_sends: [],
    weekly_trials:
      active && !searchParams.has("state")
        ? [{ state: "active", delivered: 0, docket_id: id }]
        : [],
  };
  const data = tables[pathname.split("/").pop()];
  if (req.method !== "GET" || !data) {
    res.statusCode = 404;
    return res.end("{}");
  }
  res.setHeader("content-range", "*/" + data.length);
  res.end(JSON.stringify(data));
});
db.listen(59979, host);
await once(db, "listening");
// A local TLS listener exercises real form Origin and redirect handling.
const dir = mkdtempSync(tmpdir() + "/trial-browser-");
const key = dir + "/key.pem",
  cert = dir + "/cert.pem";
execFileSync(
  "openssl",
  [
    "req",
    "-x509",
    "-newkey",
    "rsa:2048",
    "-nodes",
    "-subj",
    "/CN=127.0.0.1",
    "-days",
    "1",
    "-keyout",
    key,
    "-out",
    cert,
  ],
  { stdio: "ignore" },
);
const proxy = secureServer(
  { key: readFileSync(key), cert: readFileSync(cert) },
  (req, res) => {
    const upstream = request(
      origin + req.url,
      { method: req.method, headers: req.headers },
      (result) => {
        res.writeHead(result.statusCode, result.headers);
        result.pipe(res);
      },
    );
    upstream.on("error", () => res.writeHead(502).end());
    req.pipe(upstream);
  },
);
unlinkSync(key);
unlinkSync(cert);
rmdirSync(dir);
proxy.listen(3425, host);
await once(proxy, "listening");
const server = spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", "start", "-H", host, "-p", "3424"],
  {
    stdio: "inherit",
    env: {
      PATH: process.env.PATH,
      NODE_ENV: "production",
      DEV_MODE: "false",
      NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:59979",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "preview-only",
      SUPABASE_SERVICE_ROLE_KEY: "fixture-only",
      NEXT_PUBLIC_APP_URL: publicOrigin,
      WEEKLY_TRIALS_ENABLED: "true",
      WEEKLY_DELIVERY_ENABLED: "true",
      WEEKLY_MATCHES_ENABLED: "true",
      PIPELINE_QUALIFICATION_MODE: "live",
      DOCKET_PIPELINE_ENABLED: "true",
      PIPELINE_COMMS_ENABLED: "true",
      PIPELINE_QUALIFICATION_FROM: "2026-01-01T00:00:00Z",
      WEEKLY_READY_SECRET: "x".repeat(40),
      SMTP_USER: "fixture",
      SMTP_PASS: "fixture",
      WEEKLY_ASNET_KEY: "f".repeat(40),
      WEEKLY_ASNET_URL: publicOrigin,
      WEEKLY_STOCK_URL: publicOrigin + "/weekly/inventory.json",
      WEEKLY_PHOTO_ORIGINS: publicOrigin,
      CRON_SECRET: "fixture-cron",
    },
  },
);
let browser;
try {
  await delay(1200);
  browser = await chromium.launch();
  for (const width of [390, 1280]) {
    accepted = 0;
    const page = await browser.newPage({
      ignoreHTTPSErrors: true,
      viewport: { width, height: 880 },
    });
    page.setDefaultTimeout(4500);
    await page.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== publicOrigin) return route.abort();
      await route.continue();
    });
    await page.goto(publicOrigin + "/nurture/opt-in/" + token);
    const start = page.getByRole("button", { name: "Start my free searches" });
    await start.waitFor();
    assert.equal(accepted, 0);
    assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
    await start.click();
    await page.getByText("Your search is active").waitFor();
    await page.reload();
    assert.equal(accepted, 1);
    await page.close();
  }
  console.log(
    "Trial preview, confirmation and reload passed for mobile and desktop",
  );
} finally {
  await browser?.close();
  proxy.close();
  server.kill();
  db.close();
}
