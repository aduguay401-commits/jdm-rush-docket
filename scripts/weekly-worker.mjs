// Run one pass in a private server process. No Next.js server or listening socket.
import { registerHooks } from "node:module";
import { closeSync, constants, openSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import ts from "typescript";

const lib = new URL("../lib/", import.meta.url).href;
// Limit transpilation and Next's server-only marker to this repo's server modules.
registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.startsWith(lib) && specifier === "server-only")
      return { shortCircuit: true, url: "data:text/javascript,export {}" };
    if (
      specifier.startsWith("@/lib/") ||
      (context.parentURL?.startsWith(lib) && /^\.{1,2}\//.test(specifier))
    ) {
      const url = specifier.startsWith("@/lib/")
        ? new URL(specifier.slice(6), lib)
        : new URL(specifier, context.parentURL);
      if (url.href.startsWith(lib) && !/\.\w+$/.test(url.pathname))
        return { shortCircuit: true, url: url.href + ".ts" };
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (!url.startsWith(lib) || !url.endsWith(".ts")) return next(url, context);
    const source = ts.transpileModule(readFileSync(new URL(url), "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText;
    return { shortCircuit: true, format: "module", source };
  },
});

function lock() {
  // flock in the child locks the shared open file description. Keep our fd
  // until the pass exits. Kernel cleanup also handles a crashed worker.
  const fd = openSync(
    join(homedir(), ".jdm-weekly-worker.lock"),
    constants.O_CREAT | constants.O_RDWR | constants.O_NOFOLLOW,
    0o600,
  );
  const result = spawnSync("flock", ["-n", "-E", "75", "3"], {
    stdio: ["ignore", "ignore", "ignore", fd],
  });
  if (result.status === 0) return fd;
  closeSync(fd);
  if (result.status === 75) return null;
  throw Error("Lock unavailable");
}

async function main() {
  const mode = process.argv[2] ?? "--check";
  if (
    process.argv.length > 3 ||
    !["--check", "--status", "--run"].includes(mode)
  )
    throw Error("Invalid command");
  if (
    mode === "--run" &&
    (process.env.VERCEL ||
      process.env.WEEKLY_WORKER_MODE !== "external" ||
      process.env.WEEKLY_WORKER_RUN_ENABLED !== "true")
  )
    throw Error("External worker disabled");
  const { weeklyCron } = await import("@/lib/nurture/weekly");
  const { premiumDelivery } = await import("@/lib/premium/dispatch");
  const { trialAvailable } = await import("@/lib/nurture/activation");
  if (mode === "--check") {
    if (process.env.WEEKLY_PHOTO_PYTHON) {
      const { photoReviewReady } = await import("@/lib/nurture/weeklyPhotoReview");
      if (!(await photoReviewReady())) throw Error("Photo review unavailable");
      console.log("Photo screening self-test passed.");
    } else {
      console.log("Photo screening not configured. Delivery will be held.");
      if (process.env.WEEKLY_WORKER_MODE === "external") process.exitCode = 1;
    }
    console.log(
      "Weekly worker modules loaded. No database connection or delivery.",
    );
    return;
  }
  if (mode === "--status") {
    const { createServerClient } = await import("@/lib/supabase/server");
    const db = createServerClient();
    const now = new Date().toISOString();
    const counts = {};
    for (const [name, table, key, state] of [
      ["dueTrials", "weekly_trials", "due_at", "state"],
      ["duePremium", "premium_searches", "next_run_at", "status"],
    ]) {
      const { count, error } = await db
        .from(table)
        .select("*", { count: "exact", head: true })
        .eq(state, "active")
        .lte(key, now);
      if (error || count === null) throw Error("Queue unavailable");
      counts[name] = count;
    }
    console.log(JSON.stringify(counts));
    return;
  }
  if (
    !trialAvailable() ||
    (process.env.PREMIUM_DELIVERY_ENABLED === "true" && !premiumDelivery())
  )
    throw Error("Delivery unavailable");
  const fd = lock();
  if (fd === null) {
    console.log("Weekly worker already running.");
    return;
  }
  try {
    const response = await weeklyCron(undefined, "external");
    const { sent, skipped, failed, unknown, inventoryHeld, photoReviewHeld } = await response.json();
    console.log(JSON.stringify({ sent, skipped, failed, unknown, inventoryHeld, photoReviewHeld }));
    if (!response.ok || typeof sent !== "number") process.exitCode = 1;
  } finally {
    closeSync(fd);
  }
}
main().catch(() => {
  console.error(
    "Weekly worker unavailable. Check worker mode, photo screening, release configuration and database health.",
  );
  process.exitCode = 1;
});
