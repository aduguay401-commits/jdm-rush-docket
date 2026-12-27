import type { Search } from "@/lib/nurture/weeklyTypes";

export type Criteria = Search & { notes?: string };

export type PremiumSearch = {
  id: string;
  status: "pending" | "active" | "paused" | "attention" | "ended";
  criteria: Criteria;
  period_end: string | null;
  next_run_at: string | null;
  cancel_at_end: boolean;
};

export type PremiumMatch = {
  id: string;
  search_id: string;
  occurred_at: string;
  reference: string;
  vehicle: {
    year: number;
    make: string;
    model: string;
    trim?: string;
    colour?: string;
    km?: number;
    deliveredCad: number;
    destination: string;
  };
  favourite: boolean;
};

export type PremiumTrial = {
  id: string;
  status: string;
  criteria: Search;
  edition: number;
};

export type PremiumStatement = {
  searchId: string;
  periodStart: string;
  periodEnd: string;
  amountCents: number;
  status: string;
};

export type PremiumData = {
  billingEnabled: boolean;
  billing: {
    creditCents: number;
    ready: boolean;
    statements: PremiumStatement[];
  };
  searches: PremiumSearch[];
  history: PremiumMatch[];
  trials: PremiumTrial[];
};

export type PremiumAction =
  | { action: "create"; criteria: Criteria }
  | { action: "edit"; id: string; criteria: Criteria }
  | { action: "cancel" | "resume" | "favourite" | "ready"; id: string };

export const SUPPORT_EMAIL = "support@jdmrushimports.ca";
export const PRICE_CENTS = 799;

export async function request<T>(url: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      cache: "no-store",
      ...(body === undefined
        ? {}
        : {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }),
    });
  } catch {
    throw new Error(
      "We couldn't connect. Check your connection and try again.",
    );
  }

  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok || payload === null) {
    const message =
      payload &&
      typeof payload === "object" &&
      "error" in payload &&
      typeof payload.error === "string"
        ? payload.error
        : "Something went wrong. Please try again.";
    throw new Error(message);
  }
  return payload as T;
}

export function errorMessage(error: unknown) {
  return error instanceof Error
    ? error.message
    : "Something went wrong. Please try again.";
}

const centsFormat = new Intl.NumberFormat("en-CA", {
  style: "currency",
  currency: "CAD",
});
const dollarsFormat = new Intl.NumberFormat("en-CA", {
  style: "currency",
  currency: "CAD",
  maximumFractionDigits: 0,
});
const dateFormat = new Intl.DateTimeFormat("en-CA", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

export const formatCents = (cents: number) =>
  `${centsFormat.format(cents / 100)} CAD`;
export const formatCad = (amount: number) =>
  `${dollarsFormat.format(amount)} CAD`;
export const formatKm = (km: number) => `${km.toLocaleString("en-CA")} km`;

export function formatDate(value: string | null) {
  if (!value) return null;
  // Date-only values would otherwise parse as UTC and show the previous day in Canada.
  const date = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  return Number.isNaN(date.getTime()) ? null : dateFormat.format(date);
}

export function humanize(value: string) {
  const text = value.replace(/[_-]+/g, " ").trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function searchTitle(criteria: Search) {
  return [criteria.make, criteria.model, criteria.trim]
    .filter(Boolean)
    .join(" ");
}

export function searchSummary(criteria: Search) {
  const { minYear, maxYear, preferredYear } = criteria;
  let years: string | null = null;
  if (minYear && maxYear)
    years = minYear === maxYear ? String(minYear) : `${minYear}–${maxYear}`;
  else if (minYear) years = `${minYear} or newer`;
  else if (maxYear) years = `${maxYear} or older`;
  else if (preferredYear) years = `Around ${preferredYear}`;

  return [
    years,
    criteria.maxCad ? `Up to ${formatCad(criteria.maxCad)} landed` : null,
    criteria.maxKm ? `Around ${formatKm(criteria.maxKm)} or less` : null,
    criteria.transmission,
    criteria.destination,
  ]
    .filter(Boolean)
    .join(" · ");
}
