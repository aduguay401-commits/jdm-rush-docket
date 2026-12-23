// Run against the development server started with the loopback settings in PIPELINE.md.
// No requests to Supabase, production assets, or a real dashboard are allowed.
import { chromium } from "playwright";
import assert from "node:assert/strict";
const base = "http://127.0.0.1:3421";
const service = "http://127.0.0.1:59978";
async function check(browser, role) {
  const page = await browser.newPage();
  const user = {
    id: "00000000-0000-4000-8000-000000000000",
    email: "staff@example.invalid",
    aud: "authenticated",
    role: "authenticated",
  };
  const session = {
    user,
    access_token: "fixture-only",
    refresh_token: "fixture-refresh",
    token_type: "bearer",
    expires_in: 3600,
  };
  const unexpected = [];
  let called = false;
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin === base) {
      if (url.pathname.endsWith("/dashboard")) return route.abort();
      return route.continue();
    }
    if (url.origin === service) {
      if (url.pathname === "/auth/v1/token") {
        called = true;
        return route.fulfill({ json: session });
      }
      if (url.pathname === "/auth/v1/user")
        return route.fulfill({ json: user });
      if (url.pathname === "/rest/v1/profiles")
        return route.fulfill({ json: [{ role }] });
    }
    if (url.pathname.endsWith("JDMRUSH_Imports_RGB_Colour-white_png.png"))
      return route.fulfill({ status: 204 });
    unexpected.push(url.origin + url.pathname);
    return route.abort();
  });
  await page.goto(base + "/agent/login", { waitUntil: "networkidle" });
  await page.getByLabel("Email").fill(user.email);
  await page.getByLabel("Password").fill("fictional-credentials");
  const destination = page.waitForRequest(
    (r) => new URL(r.url()).pathname.endsWith("/dashboard"),
    { timeout: 8000 },
  );
  await page.getByRole("button", { name: "Sign In" }).click();
  assert.equal(
    new URL((await destination).url()).pathname,
    "/" + role + "/dashboard",
  );
  assert(called);
  assert.deepEqual(unexpected, []);
  console.log("Mocked login destination passed", role);
  await page.close();
}
(async () => {
  const browser = await chromium.launch();
  try {
    for (const role of ["agent", "admin"]) await check(browser, role);
  } finally {
    await browser.close();
  }
})();
