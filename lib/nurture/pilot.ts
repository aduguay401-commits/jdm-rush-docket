// The pilot is independent of the public rollout. A partially configured
// pilot must never turn on public enrollment or schedule bulk mail.
export function pilotAddress(): string | null {
  const email = process.env.WEEKLY_PILOT_EMAIL?.trim().toLowerCase();
  if (!email || !/^[^\s@,;<>]+@[^\s@,;<>]+$/.test(email) ||
      !/^[a-f0-9]{64}$/.test(process.env.WEEKLY_PILOT_TOKEN ?? "") ||
      process.env.WEEKLY_MATCHES_ENABLED === "true" ||
      process.env.WEEKLY_TRIALS_ENABLED === "true" ||
      process.env.WEEKLY_DELIVERY_ENABLED === "true" ||
      process.env.DOCKET_PIPELINE_ENABLED !== "true" ||
      process.env.PIPELINE_COMMS_ENABLED !== "true") return null;
  return email;
}

export function isPilot(email: unknown) {
  return typeof email === "string" && email.trim().toLowerCase() === pilotAddress();
}
