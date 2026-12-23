export const purchasesEnabled = () =>
  process.env.DOCKET_PIPELINE_ENABLED === "true" &&
  process.env.PIPELINE_COMMS_ENABLED === "true" &&
  process.env.PIPELINE_PURCHASES_ENABLED === "true";
