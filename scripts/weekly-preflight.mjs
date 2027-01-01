// Read-only. No network access, credentials printed or flags changed.
import { readFileSync } from "node:fs";
import { deliveryIssues } from "../lib/nurture/deliveryConfig.mjs";

const env = process.env;
const issues = deliveryIssues(env);
if (env.WEEKLY_WORKER_MODE !== "external") issues.push("WEEKLY_WORKER_MODE");
for (const name of ["DOCKET_PIPELINE_ENABLED","PIPELINE_COMMS_ENABLED",
  "WEEKLY_MATCHES_ENABLED","WEEKLY_TRIALS_ENABLED","WEEKLY_DELIVERY_ENABLED","HANDOVER_EMAIL_ENABLED"]) {
  if (env[name] !== "true") issues.push(name);
}
if (env.PIPELINE_QUALIFICATION_MODE !== "live") issues.push("PIPELINE_QUALIFICATION_MODE");
if (!(Date.parse(env.PIPELINE_QUALIFICATION_FROM) <= Date.now())) issues.push("PIPELINE_QUALIFICATION_FROM");
for (const key of ["INTAKE_PROXY_SECRET","NEXT_PUBLIC_SUPABASE_URL","SUPABASE_SERVICE_ROLE_KEY",
  "PIPELINE_ADAM_USER_ID","PIPELINE_MARCUS_USER_ID"]) {
  if (!env[key]?.trim()) issues.push(key);
}
if (env.PIPELINE_ADAM_USER_ID && env.PIPELINE_ADAM_USER_ID === env.PIPELINE_MARCUS_USER_ID)
  issues.push("distinct staff IDs");
if ((env.DOCKET_BRIDGE_TOKEN?.trim().length ?? 0) < 32) issues.push("DOCKET_BRIDGE_TOKEN");
if (env.HANDOVER_MARCUS_EMAIL_ENABLED === "true") issues.push("HANDOVER_MARCUS_EMAIL_ENABLED");
const { crons } = JSON.parse(readFileSync(new URL("../vercel.json",import.meta.url),"utf8"));
const jobs = crons.filter(job => job.path === "/api/cron/nurture-matches");
if (jobs.length !== 1 || jobs[0].schedule !== "*/15 * * * *") issues.push("weekly cron schedule");
if (issues.length) {
  console.error("Weekly Matches launch settings need attention", issues.join(", "));
  process.exitCode = 1;
} else {
  console.log("Local settings and schedule passed. Live delivery and feed health remain unverified.");
}
