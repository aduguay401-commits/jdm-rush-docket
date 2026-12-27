// Exercise the real Garage component and styles in memory. No customer session,
// external network, mail transport or payment account is used.
import assert from "node:assert/strict";
import path from "node:path";
import { chromium } from "playwright";
import { build } from "vite";

const entry = path.resolve("scripts/premium-fixture.tsx");
const { output } = await build({
  configFile: false,
  logLevel: "error",
  resolve: { alias: { "@": process.cwd() } },
  plugins: [
    {
      name: "garage-fixture",
      resolveId(id) {
        if (id === "next/link") return "\0fixture-link";
        if (id === entry) return id;
      },
      load(id) {
        if (id === "\0fixture-link") return 'export default "a"';
        if (id === entry)
          return `
        import {createRoot} from "react-dom/client";
        import Garage from "@/app/account/weekly-matches/WeeklyGarage";
        import "@/app/globals.css";
        createRoot(document.querySelector("main")).render(<Garage/>);
      `;
      },
    },
  ],
  build: { write: false, rollupOptions: { input: entry } },
});
const js = output.find((item) => item.type === "chunk" && item.isEntry).code;
const css = output.find((item) => item.fileName.endsWith(".css")).source;
const origin = "http://127.0.0.1:3456";
const browser = await chromium.launch();
try {
  for (const width of [390, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 850 } });
    page.setDefaultTimeout(5000);
    const errors = [];
    const actions = [];
    const searches = ["Chaser", "Supra"].map((model, index) => ({
      id: String(index),
      criteria: { make: "Toyota", model, destination: "Winnipeg" },
      status: "active",
      period_end: "2027-01-28",
      next_run_at: "2027-01-08",
      cancel_at_end: false,
    }));
    const match = {
      id: "match",
      search_id: "0",
      reference: "JRM-ABCDEF123456",
      occurred_at: "2026-12-27",
      vehicle: {
        year: 1998,
        make: "Toyota",
        model: "Chaser",
        destination: "Winnipeg",
        deliveredCad: 24296,
      },
      favourite: false,
    };
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/*", async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.origin === origin) {
        if (url.pathname === "/")
          return route.fulfill({
            contentType: "text/html",
            body: '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><main></main><script type="module" src="/fixture.js"></script>',
          });
        if (url.pathname === "/fixture.js")
          return route.fulfill({
            contentType: "application/javascript",
            body: js,
          });
        if (url.pathname === "/api/premium/photo/match")
          return route.fulfill({ status: 404 });
        if (url.pathname === "/api/premium") {
          if (req.method() === "GET")
            return route.fulfill({
              json: {
                billingEnabled: false,
                billing: { creditCents: 799, ready: true, statements: [] },
                searches,
                trials: [],
                history: [match],
              },
            });
          const payload = req.postDataJSON();
          actions.push(payload);
          if (payload.action === "favourite" && payload.id === match.id)
            match.favourite = !match.favourite;
          else if (payload.action === "cancel" && payload.id === "0")
            searches[0].cancel_at_end = true;
          else if (payload.action === "create")
            searches.push({
              id: "new",
              criteria: payload.criteria,
              status: "pending",
              period_end: null,
              next_run_at: null,
              cancel_at_end: false,
            });
          else errors.push(payload);
          return route.fulfill({ json: { id: payload.id || "new" } });
        }
      }
      errors.push(req.url());
      await route.abort();
    });
    await page.goto(origin);
    await page.addStyleTag({ content: css });
    const btn = (name) => page.getByRole("button", { name, exact: true });
    const fits = async () =>
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth),
        width,
      );
    await page.getByText("$15.98 CAD", { exact: true }).first().waitFor();
    await fits();
    assert.match(
      decodeURIComponent(
        await page.getByRole("link", { name: /Enquire/ }).getAttribute("href"),
      ),
      /support@jdmrushimports.ca.*JRM-ABCDEF123456/s,
    );
    await btn("Save 1998 Toyota Chaser").click();
    await page
      .locator('button[aria-pressed=true][aria-label^="Save"]')
      .waitFor();
    const card = page.getByRole("article", {
      name: "Toyota Chaser",
      exact: true,
    });
    await card.getByRole("button", { name: "Cancel", exact: true }).click();
    await fits();
    assert.equal(actions.length, 1);
    await btn("Cancel search").click();
    await page.getByText("Cancellation scheduled", { exact: true }).waitFor();
    await btn("Add a vehicle search").click();
    await page.getByLabel("Make", { exact: true }).fill("Nissan");
    await page.getByLabel("Model", { exact: true }).fill("Skyline");
    await page
      .getByLabel("Delivery destination", { exact: true })
      .fill("Winnipeg");
    await page.getByLabel("Maximum landed budget (CAD)").fill("45,000");
    await fits();
    await btn("Save search").click();
    await page.getByRole("article", { name: "Nissan Skyline" }).waitFor();
    await fits();
    assert.deepEqual(
      actions.map((a) => a.action),
      ["favourite", "cancel", "create"],
    );
    assert.equal(actions.at(-1).criteria.maxCad, 45000);
    assert.doesNotMatch(
      await page.content(),
      /asnet|beforward|japan_stock|corner_id/i,
    );
    assert.deepEqual(errors, []);
    await page.close();
    console.log("Garage checks passed at", width);
  }
} finally {
  await browser.close();
}
