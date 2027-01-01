"use client";

import { useState } from "react";
import { matches } from "@/lib/pipeline/logic";
import { ago } from "@/lib/pipeline/time";
import { STAGES } from "@/lib/pipeline/types";
import type { Order } from "@/lib/pipeline/types";
import WeeklyStock from "./WeeklyStock";
import { Icon } from "./Icons";
import {
  RoutingTags,
  RushStatus,
  WORKSPACES,
  factLabel,
  placement,
  sourceLabel,
} from "./Routing";

type NurtureFilter = "all" | "quotes" | "engaged";

interface Customer {
  key: string;
  /** The most recently active docket in nurturing. */
  lead: Order;
  /** Every other docket for this customer, wherever it is. */
  others: Order[];
}

const ZONE = "America/Winnipeg";

const lastMessage = (order: Order) =>
  order.msgs.filter((m) => m.dir === "in" || m.dir === "out").at(-1);
const activity = (order: Order) => lastMessage(order)?.at ?? order.created;
const newest = (a: Order, b: Order) => activity(b) - activity(a);
const nurtured = (order: Order) =>
  order.archived === null && placement(order) === "nurturing";
const urgent = (order: Order) =>
  Boolean(
    order.attn ||
      order.ready ||
      order.routing?.signal === "human" ||
      order.routing?.signal === "ready",
  );
const dockets = ({ lead, others }: Customer) => [lead, ...others];

/** One entry per customer with at least one open docket in nurturing. */
export function nurturingCustomers(orders: Order[]): Customer[] {
  const groups = new Map<string, Order[]>();
  for (const order of orders) {
    const key = order.routing?.customerKey;
    if (!key) continue;
    groups.set(key, [...(groups.get(key) ?? []), order]);
  }
  const customers: Customer[] = [];
  for (const [key, group] of groups) {
    const lead = group.filter(nurtured).sort(newest)[0];
    if (lead)
      customers.push({
        key,
        lead,
        others: group.filter((order) => order !== lead).sort(newest),
      });
  }
  return customers.sort(
    (a, b) =>
      Number(dockets(b).some((o) => nurtured(o) && urgent(o))) -
        Number(dockets(a).some((o) => nurtured(o) && urgent(o))) ||
      newest(a.lead, b.lead),
  );
}

function passes(customer: Customer, filter: NurtureFilter) {
  if (filter === "all") return true;
  return dockets(customer).some(
    ({ archived, routing }) =>
      archived === null &&
      (filter === "engaged"
        ? routing?.engaged
        : routing?.quote || routing?.source === "exact_quote"),
  );
}

function Row({
  order: o,
  now,
  place,
  onOpen,
}: {
  order: Order;
  now: number;
  /** Set for a customer's other dockets, which can be in another workspace. */
  place?: string;
  onOpen: (id: number) => void;
}) {
  const last = lastMessage(o);
  const missing = o.routing?.missing ?? [];
  const classes = ["nrow", !o.reviewed && "new", o.ready && "buy"];
  return (
    <button
      type="button"
      className={classes.filter(Boolean).join(" ")}
      data-open={o.id}
      onClick={() => onOpen(o.id)}
    >
      <span className="ncust">
        <span className="name">{o.name || "Name unknown"}</span>
        {o.unread > 0 && (
          <span className="count" aria-label={`${o.unread} unread`}>
            {o.unread}
          </span>
        )}
        {place && <span className="mut">{place}</span>}
      </span>
      <span>{o.vehicle || "Vehicle unknown"}</span>
      <span className="mut">{sourceLabel(o.routing?.source ?? "")}</span>
      <span className="mut">
        {o.routing?.engaged ? "Engaged" : "No reply yet"}
        {missing.length > 0 && ` · Missing: ${missing.map(factLabel).join(", ")}`}
      </span>
      <span className="mut">
        {last
          ? `${last.channel ?? "Message"} · ${ago(last.at, now)}`
          : "No messages recorded"}
      </span>
      <span className="tags">
        {!o.reviewed && <span className="tag unrev">Unreviewed</span>}
        {o.ready && (
          <span className="tag ready">
            <Icon name="check" />
            Ready to Buy
          </span>
        )}
        {o.attn && (
          <span className="tag attn">
            <Icon name="alert" />
            Needs Attention
          </span>
        )}
        <RoutingTags order={o} />
        {o.comms && <RushStatus order={o} />}
      </span>
    </button>
  );
}

export default function Nurturing({
  showStock,
  orders,
  customers,
  query,
  now,
  live,
  onOpen,
}: {
  showStock: boolean;
  orders: Order[];
  customers: Customer[];
  query: string;
  now: number;
  live: boolean;
  onOpen: (id: number) => void;
}) {
  const [filter, setFilter] = useState<NurtureFilter>("all");
  const found = customers.filter((customer) =>
    dockets(customer).some((order) => matches(order, "all", query)),
  );
  const rows = found.filter((customer) => passes(customer, filter));

  const month = (at: number) =>
    new Intl.DateTimeFormat("en-CA", {
      month: "long",
      year: "numeric",
      timeZone: ZONE,
    }).format(at);
  const period = month(now);
  const promoted = new Set(
    orders
      .filter(
        ({ routing }) =>
          routing?.promotedAt && month(routing.promotedAt) === period,
      )
      .map(({ routing }) => routing?.customerKey),
  ).size;
  const trialsEnabled = orders.some(order => order.weekly?.trial !== undefined);
  const activeTrials = orders.filter(order => order.weekly?.trial?.state === "active").length;
  const waiting = customers.filter((customer) =>
    dockets(customer).some((order) => nurtured(order) && urgent(order)),
  ).length;

  const filterButton = (value: NurtureFilter, label: string) => (
    <button
      type="button"
      aria-pressed={filter === value}
      onClick={() => setFilter(value)}
    >
      {label}{" "}
      <span className="n">{found.filter((c) => passes(c, value)).length}</span>
    </button>
  );

  return (
    <div id="nurturing">
      {!live && (
        <p className="observe">
          <strong>Observation only.</strong> These are proposed placements. Every
          record is still on the Sales Pipeline board, and nothing is moved.
        </p>
      )}
      {showStock && <WeeklyStock orders={orders} now={now} />}
      <div className="nbar">
        <div className="filters" role="group" aria-label="Nurturing filters">
          {filterButton("all", "All")}
          {filterButton("quotes", "Quotes")}
          {filterButton("engaged", "Engaged")}
        </div>
        <dl className="metrics">
          {trialsEnabled && (
            <div>
              <dt>Active weekly trials across all leads</dt>
              <dd>{activeTrials}</dd>
            </div>
          )}
          <div>
            <dt>Ready or needs a person</dt>
            <dd>{waiting}</dd>
          </div>
          {live && (
            <div>
              <dt>Promoted in {period} (Winnipeg time)</dt>
              <dd>{promoted}</dd>
            </div>
          )}
        </dl>
      </div>
      {rows.length > 0 && (
        <div className="nrow nhead" aria-hidden="true">
          <span>Customer</span>
          <span>Vehicle</span>
          <span>Source</span>
          <span>Engagement</span>
          <span>Last activity</span>
        </div>
      )}
      <ul>
        {rows.map(({ key, lead, others }) => (
          <li key={key}>
            <Row order={lead} now={now} onOpen={onOpen} />
            {others.length > 0 && (
              <details>
                <summary>
                  <span className="t">
                    {others.length} more docket{others.length === 1 ? "" : "s"}{" "}
                    for {lead.name || "this customer"}
                  </span>
                  <Icon name="chev" className="chev" />
                </summary>
                {others.map((order) => (
                  <Row
                    key={order.id}
                    order={order}
                    now={now}
                    place={
                      order.archived !== null
                        ? "Archive"
                        : placement(order) === "nurturing"
                          ? WORKSPACES.nurturing
                          : `${WORKSPACES.sales} · ${STAGES[order.stage]}`
                    }
                    onOpen={onOpen}
                  />
                ))}
              </details>
            )}
          </li>
        ))}
      </ul>
      {rows.length === 0 && (
        <p className="empty">
          {customers.length ? "No customers match." : "No leads in nurturing."}
        </p>
      )}
    </div>
  );
}
