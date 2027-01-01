// Shared by the server and the offline release check. Return setting names only.
/** @param {string | undefined} value */
function secureUrl(value) {
  if (!value || value !== value.trim() || !URL.canParse(value)) return null;
  const url = new URL(value);
  return url.protocol === "https:" && !url.username && !url.password &&
    !url.search && !url.hash ? url : null;
}

/** @param {Record<string, string | undefined>} env
 * @returns {"asnet"|"automatic"|"beforward"|"combined"|"catalog"|null} */
export function inventoryMode(env) {
  const value = env.WEEKLY_INVENTORY_MODE ?? "asnet";
  switch (value) {
    case "asnet": case "automatic": case "beforward": case "combined": case "catalog":
      return value;
    default: return null;
  }
}

/** @param {Record<string, string | undefined>} env */
export function deliveryIssues(env) {
  const issues = [];
  if (env.VERCEL_ENV === "preview" || env.VERCEL_ENV === "development") issues.push("VERCEL_ENV");
  if (env.DEV_MODE !== "false") issues.push("DEV_MODE");
  const resend=env.WEEKLY_MAIL_PROVIDER==="resend";
  if(env.WEEKLY_MAIL_PROVIDER && !resend && env.WEEKLY_MAIL_PROVIDER!=="smtp") issues.push("WEEKLY_MAIL_PROVIDER");
  if(resend) {
    if(!env.WEEKLY_RESEND_API_KEY?.startsWith("re_"))issues.push("WEEKLY_RESEND_API_KEY");
    if(!/^whsec_[\w+/]{24,}={0,2}$/.test(env.WEEKLY_RESEND_WEBHOOK_SECRET??"")) issues.push("WEEKLY_RESEND_WEBHOOK_SECRET");
    if(env.WEEKLY_RECEIPTS_ENABLED!=="true") issues.push("WEEKLY_RECEIPTS_ENABLED");
  }
  for (const name of resend?["CRON_SECRET"]:["SMTP_USER", "SMTP_PASS", "CRON_SECRET"]) {
    if (!env[name]?.trim()) issues.push(name);
  }
  if ((env.WEEKLY_READY_SECRET?.trim().length ?? 0) < 32) issues.push("WEEKLY_READY_SECRET");
  if (secureUrl(env.NEXT_PUBLIC_APP_URL)?.pathname !== "/") issues.push("NEXT_PUBLIC_APP_URL");
  const mode = inventoryMode(env);
  if (!mode) issues.push("WEEKLY_INVENTORY_MODE");
  if (mode !== "beforward") {
    if (!secureUrl(env.WEEKLY_ASNET_URL)) issues.push("WEEKLY_ASNET_URL");
    if ((env.WEEKLY_ASNET_KEY?.trim().length ?? 0) < 32) issues.push("WEEKLY_ASNET_KEY");
  }
  if (mode === "catalog") {
    const stock = secureUrl(env.WEEKLY_STOCK_URL);
    if (!stock || stock.pathname !== "/weekly/inventory.json" ||
        stock.href === env.NEXT_PUBLIC_INVENTORY_JSON_URL) issues.push("WEEKLY_STOCK_URL");
  }
  if (mode === "automatic" || mode === "combined" || mode === "beforward") {
    const target = secureUrl(env.WEEKLY_TARGET_URL);
    if (!target || target.pathname !== "/weekly/targeted-search" ||
        target.href === env.WEEKLY_ASNET_URL) issues.push("WEEKLY_TARGET_URL");
    if ((env.WEEKLY_TARGET_KEY?.trim().length ?? 0) < 32 ||
        env.WEEKLY_TARGET_KEY?.trim() === env.WEEKLY_ASNET_KEY?.trim()) issues.push("WEEKLY_TARGET_KEY");
  }
  // Private provider photos are independently pinned. Additional hosted photo
  // origins are optional outside catalog mode, but always validate if supplied.
  if (mode === "catalog" || env.WEEKLY_PHOTO_ORIGINS) {
    const origins = env.WEEKLY_PHOTO_ORIGINS?.split(",").map(value => value.trim());
    if (!origins?.length || origins.some(value => secureUrl(value)?.origin !== value))
      issues.push("WEEKLY_PHOTO_ORIGINS");
  }
  return issues;
}
