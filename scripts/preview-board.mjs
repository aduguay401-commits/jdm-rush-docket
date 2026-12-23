import { chromium } from "playwright";
import assert from "node:assert/strict";

const url = process.env.OFFLINE_PIPELINE
  ? new URL("file://" + process.env.OFFLINE_PIPELINE).href
  : "http://127.0.0.1:3421/preview/pipeline";
const browser = await chromium.launch();
try {
  for (const width of [390, 1280, 360, 375, 768, 1440]) {
    const compact = width <= 760;
    const p = await browser.newPage({
      viewport: { width, height: 880 },
      hasTouch: compact,
      reducedMotion: "reduce",
    });
    const errors = [];
    p.setDefaultTimeout(5000);
    p.on("pageerror", (e) => errors.push(e.message));
    await p.route("**/*", (route) => {
      const target = new URL(route.request().url());
      if (target.origin === new URL(url).origin) return route.continue();
      errors.push(target.origin);
      return route.abort();
    });
    await p.goto(url, { waitUntil: "networkidle" });
    await p.evaluate(() => document.fonts.ready);
    assert.equal(await p.locator(".card").count(), 19);
    assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
    if (width >= 1280)
      assert(
        await p
          .locator("#board")
          .evaluate((b) => b.scrollWidth <= b.clientWidth),
      );
    const screenshot = async (name) => {
      if (process.env.PREVIEW_SHOTS)
        await p.screenshot({
          path: process.env.PREVIEW_SHOTS + "/" + name + "-" + width + ".png",
        });
    };
    await screenshot("Sales");
    const open = async (id) => {
      const card = p.locator('[data-open="' + id + '"]');
      if (compact) await card.tap();
      else await card.click();
      await p.waitForSelector("#drawer[open]");
    };
    await open(1);
    assert(
      await p
        .locator("#drawer")
        .evaluate((d) => d.scrollWidth <= d.clientWidth),
    );
    await screenshot("Drawer");
    assert.equal(await p.inputValue("#channel"), "WhatsApp");
    await p.selectOption("#channel", "Note");
    await p.fill("#text", "Check listing");
    await p.click("#send");
    assert.match(await p.innerText("#drush"), /Take over/);
    await p.selectOption("#channel", "Email");
    await p.fill("#text", "Hello");
    await p.click("#send");
    assert.match(await p.innerText("#drush"), /Resume Rush/);
    await p.keyboard.press("Escape");
    await p.waitForFunction(() => document.activeElement.dataset.open === "1");
    assert.equal(await p.locator('[data-open="1"] .count').count(), 0);
    await open(4);
    if (compact) {
      await p.focus("#t-conv");
      await p.keyboard.press("ArrowRight");
      await p.getByRole("tabpanel", { name: "Order Form" }).waitFor();
    }
    await p.selectOption("#drole", "Marcus");
    assert(await p.isDisabled("[name=amount]"));
    await p.selectOption("#readiness", "ready");
    await p.selectOption("#drole", "Adam");
    assert.equal(await p.inputValue("#readiness"), "ready");
    await p.selectOption("#readiness", "later");
    await p.fill("[name=amount]", "1000");
    await p.fill("[name=date]", "2026-12-23");
    await p.click("#depositForm button");
    await p.selectOption("#drole", "Marcus");
    assert(
      await p.getByRole("button", { name: "Activate order" }).isDisabled(),
    );
    await p.selectOption("#drole", "Adam");
    await p.getByRole("button", { name: "Activate order" }).click();
    assert.match(await p.innerText("#dname"), /Active Orders/);
    await p.getByRole("button", { name: "Record purchase" }).click();
    assert.match(await p.innerText("#dname"), /Purchased/);
    await p.click("#dclose");
    if (width === 1280) {
      await p.dragAndDrop('[data-id="1"]', '[data-stage="1"] h2');
      await p.waitForSelector('[data-stage="1"] [data-id="1"]');
      await p.click("#archiveToggle");
      await p.click('[data-reply="7"]');
      await p.click("#archiveToggle");
      await p.waitForSelector('.new[data-id="7"]');
    }
    assert.deepEqual(errors, []);
    console.log("Passed", width);
    await p.close();
  }
} finally {
  await browser.close();
}
