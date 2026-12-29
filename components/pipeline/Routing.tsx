"use client";

import type { Routing } from "@/lib/pipeline/routingState";
import type { Action, Order } from "@/lib/pipeline/types";
import { Icon, Rush } from "./Icons";

export const WORKSPACES: Record<Routing["workspace"], string> = {
  sales: "Sales Pipeline",
  nurturing: "Lead Nurturing",
};

const SOURCES: Record<string, string> = {
  exact_quote: "Exact quote",
  find_my_jdm: "Find My JDM",
  rush_whatsapp: "Rush WhatsApp",
};

const FACTS: Record<string, string> = {
  vehicle: "Vehicle",
  destination: "Destination",
  budget: "Budget",
  timing: "Timing (30 days)",
  intent: "Intent to buy",
};

const QUOTES: Record<NonNullable<Routing["quote"]>, string> = {
  sent: "Quote sent",
  failed: "Quote delivery failed",
  unconfirmed: "Quote delivery not confirmed",
};

const ALERTS: Record<string, string> = {
  pending: "Waiting to send",
  sending: "Sending",
  sent: "Sent",
  failed: "Not sent",
  unknown: "Delivery not confirmed",
  cancelled: "Cancelled, replaced by a newer change",
};

const words = (value: string) => {
  const text = value.replace(/_/g, " ").trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
};

export const sourceLabel = (source: string) =>
  SOURCES[source] ?? (words(source) || "Unknown source");

export const factLabel = (key: string) => FACTS[key] ?? words(key);

/** Where a record belongs. Observe mode shows only the proposal. */
export const placement = ({ routing }: Order): Routing["workspace"] =>
  !routing
    ? "sales"
    : routing.mode === "live"
      ? routing.workspace
      : routing.proposed;

/** Rush's face means he has really written here. Otherwise the state is text only. */
export function RushStatus({ order }: { order: Order }) {
  if (!order.routing) return <Rush active={order.rush} />;
  const wrote = order.msgs.some(
    (message) =>
      message.dir === "out" &&
      message.who === "Rush" &&
      message.deliveryStatus !== "failed",
  );
  if (order.rush && wrote) return <Rush active label="Rush replying" />;
  return (
    <span className="rush said">
      <span>{order.rush ? "Rush available" : "Human managing"}</span>
    </span>
  );
}

export function TrialTag({ order }: { order: Order }) {
  const trial = order.weekly?.trial;
  if (!trial) return null;
  const progress = trial.state === "active" ? trial.delivered + "/3"
    : trial.state === "complete" ? "complete" : trial.state === "review" ? "review" : "off";
  return <span className={"tag " + (trial.state === "active" ? "trial" : trial.state === "review" ? "attn" : "mut")}>
    Weekly {progress}
  </span>;
}

/** Routing states that need a person, always with a text label. */
export function RoutingTags({ order }: { order: Order }) {
  const { routing } = order;
  if (!routing) return null;
  const { signal, quote, alert } = routing;
  const warnings = [
    signal === "human" && "Asked for a person",
    signal === "unclear" && "Intent unclear",
    quote && quote !== "sent" && QUOTES[quote],
    alert === "failed" && "Alert not sent",
    alert === "unknown" && "Alert not confirmed",
  ].filter((label): label is string => Boolean(label));
  return (
    <>
      <TrialTag order={order} />
      {signal === "ready" && !order.ready && (
        <span className="tag ready">
          <Icon name="check" />
          Buying signal
        </span>
      )}
      {warnings.map((label) => (
        <span className="tag attn" key={label}>
          <Icon name="alert" />
          {label}
        </span>
      ))}
      {quote === "sent" && <span className="tag mut">{QUOTES.sent}</span>}
    </>
  );
}

export function RoutingPanel({
  order,
  busy,
  onAction,
}: {
  order: Order;
  busy?: boolean;
  onAction: (action: Action) => void;
}) {
  const { routing } = order;
  if (!routing) return null;
  const live = routing.mode === "live";
  const place = placement(order);
  const target = place === "sales" ? "nurturing" : "sales";
  const canRoute = live && order.archived === null && order.stage <= 1 && !order.ready && !order.deposit && order.agreement === "Not sent";
  const messages = order.msgs.filter(
    (message) => message.dir === "in" || message.dir === "out",
  ).length;
  const facts: Partial<Record<string, string>> = routing.facts;
  const keys = [...new Set([...Object.keys(FACTS), ...routing.missing])];

  return (
    <section className="step routing" aria-labelledby="routingTitle">
      <div className="line">
        <h3 id="routingTitle">
          {live ? WORKSPACES[place] : `Proposed: ${WORKSPACES[place]}`}
        </h3>
        {canRoute && (
          <button
            type="button"
            className={target === "sales" ? "primary" : undefined}
            disabled={busy}
            onClick={() => onAction({ type: "route", workspace: target })}
          >
            {target === "sales" ? "Promote to Sales" : "Return to Nurturing"}
          </button>
        )}
      </div>
      {!live && (
        <p className="mut">Observation only. This does not move the record.</p>
      )}
      {routing.reason && routing.reason !== order.attn && !(live && ["ready", "human"].includes(routing.signal)) && <p>{routing.reason}</p>}
      <div className="tags">
        <RoutingTags order={order} />
      </div>
      <dl className="terms">
        {keys.map((key) => {
          const existing = key === "vehicle" ? order.vehicle
            : key === "destination" ? [order.city,order.province].filter(Boolean).join(", ")
            : key === "timing" ? order.timeline : key === "budget" ? order.max || order.target : "";
          const value = facts[key]?.trim() || existing;
          const missing = routing.missing.includes(key);
          return (
            <div key={key}>
              <dt>{factLabel(key)}</dt>
              <dd>
                {value}
                {missing ? (
                  <span className="need">
                    {value ? " · Needs confirming" : "Missing"}
                  </span>
                ) : (
                  !value && "On the order form"
                )}
              </dd>
            </div>
          );
        })}
        <div>
          <dt>Source</dt>
          <dd>{sourceLabel(routing.source)}</dd>
        </div>
        <div>
          <dt>Quote</dt>
          <dd>{routing.quote ? QUOTES[routing.quote] : "None recorded"}</dd>
        </div>
        <div>
          <dt>Conversation log</dt>
          <dd>
            {messages
              ? `${messages} message${messages === 1 ? "" : "s"} recorded`
              : "No messages recorded. Earlier contact may be missing."}
          </dd>
        </div>
        <div>
          <dt>Email alert to {routing.returnTo ?? "Adam"}</dt>
          <dd>
            {routing.alert
              ? (ALERTS[routing.alert] ?? words(routing.alert))
              : "None"}
          </dd>
        </div>
      </dl>
    </section>
  );
}
