// Private stdin only. Do not put customer messages in command arguments or logs.
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

async function main() {
  const args = process.argv.slice(2);
  const apply = args.length === 1 && args[0] === "--apply";
  if (args.length && !apply) throw Error();
  const records = JSON.parse(readFileSync(0, "utf8"));
  if (!Array.isArray(records) || records.length > 5000) throw Error();
  const client = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const { data, error } = await client.rpc("import_pipeline_history", {
    records,
    apply_changes: apply,
  });
  if (error || !Number.isInteger(data)) throw Error();
  console.log(
    JSON.stringify({
      mode: apply ? "import" : "preview",
      input: records.length,
      eligibleOrInserted: data,
    }),
  );
}
main().catch(() => {
  console.error(
    "History import could not be confirmed. Check the private input and database before retrying.",
  );
  process.exitCode = 1;
});
