"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { matches } from "@/lib/pipeline/logic";
import { ago } from "@/lib/pipeline/time";
import { STAGES } from "@/lib/pipeline/types";
import type {
  Action,
  BoardProps,
  Filter,
  Order,
  Stage,
} from "@/lib/pipeline/types";
import { Icon } from "./Icons";
import Nurturing, { nurturingCustomers } from "./Nurturing";
import { RoutingTags, RushStatus, WORKSPACES, placement } from "./Routing";

type View = "sales" | "nurturing" | "archive";

/** Staff-only state for a card. Its presence switches the board to live records. */
export interface StaffMark {
  review: string | null;
  unsaved: boolean;
  busy: boolean;
}

type Props = Omit<BoardProps, "onRole" | "onCreate" | "onAction"> &
  Partial<Pick<BoardProps, "onRole" | "onCreate">> & {
    onAction: (id: number, action: Action) => void | Promise<boolean>;
    staff?: ReadonlyMap<number, StaffMark>;
  };

const STAGE_IDS: Stage[] = [0, 1, 2, 3, 4];

interface CardProps {
  order: Order;
  now: number;
  dragging: boolean;
  live: boolean;
  mark?: StaffMark;
  onOpen: (id: number) => void;
  onMove: (stage: Stage) => void;
  onDrag: (id: number | null) => void;
}

function Card({
  order: o,
  now,
  dragging,
  live,
  mark,
  onOpen,
  onMove,
  onDrag,
}: CardProps) {
  const last = o.msgs.filter((m) => m.dir === "in" || m.dir === "out").at(-1);
  const classes = [
    "card",
    !o.reviewed && "new",
    o.ready && "buy",
    dragging && "drag",
  ];
  return (
    <article
      className={classes.filter(Boolean).join(" ")}
      draggable
      data-id={o.id}
      aria-busy={mark?.busy || undefined}
      onDragStart={(e) => {
        e.dataTransfer.setData("text/plain", String(o.id));
        onDrag(o.id);
      }}
      onDragEnd={() => onDrag(null)}
    >
      <button className="open" data-open={o.id} onClick={() => onOpen(o.id)}>
        <span className="top">
          <span className="name">{o.name}</span>
          {o.unread > 0 && (
            <span className="count" aria-label={`${o.unread} unread`}>
              {o.unread}
            </span>
          )}
        </span>
        <span className="car">
          {o.vehicle}
          {o.alts.length > 0 && (
            <>
              {" "}
              <span className="mut">+{o.alts.length}</span>
            </>
          )}
        </span>
        <span className="meta">
          <span className="place">{o.city || "Location unknown"}</span>
          {last ? (
            <>
              {last.channel === "WhatsApp" ? (
                <Icon name="wa" className="wa" />
              ) : (
                <Icon name={last.channel === "SMS" ? "sms" : "mail"} />
              )}
              <span className="vh">{last.channel}</span>
              <span>{ago(last.at, now)}</span>
            </>
          ) : (
            <span>No messages yet</span>
          )}
        </span>
        {(!o.reviewed ||
          o.ready ||
          o.attn || o.mailbox === "bounced" ||
          o.routing?.mode === "live" ||
          mark?.review ||
          mark?.unsaved) && (
          <span className="tags">
            {!o.reviewed && <span className="tag unrev">Unreviewed</span>}
            {o.ready && (
              <span className="tag ready">
                <Icon name="check" />
                Ready to Buy
              </span>
            )}
            {(o.attn || o.mailbox === "bounced") && (
              <span className="tag attn">
                <Icon name="alert" />
                {o.mailbox === "bounced" ? "Email bounced" : "Needs Attention"}
              </span>
            )}
            {mark?.review && (
              <span className="tag attn" title={mark.review}>
                <Icon name="alert" />
                Review record
              </span>
            )}
            {mark?.unsaved && <span className="tag attn">Unsaved edits</span>}
            {o.routing?.mode === "live" && <RoutingTags order={o} />}
          </span>
        )}
        {(!live || o.comms) && <RushStatus order={o} />}
      </button>
      <span className="mv" title="Move to another stage">
        <Icon name="move" />
        <select
          className="move"
          data-move={o.id}
          aria-label={`Move ${o.name}`}
          value=""
          onChange={(e) => {
            const stage = STAGE_IDS.find((s) => String(s) === e.target.value);
            if (stage !== undefined) onMove(stage);
          }}
        >
          <option value="">Move to…</option>
          {STAGE_IDS.filter((s) => s !== o.stage).map((s) => (
            <option key={s} value={s}>
              {STAGES[s]}
            </option>
          ))}
        </select>
      </span>
    </article>
  );
}

export default function Board({
  orders,
  role,
  now,
  status,
  onRole,
  onOpen,
  onAction,
  onCreate,
  staff,
}: Props) {
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<View>("sales");
  const [dragId, setDragId] = useState<number | null>(null);
  const [overStage, setOverStage] = useState<Stage | null>(null);
  const [refocus, setRefocus] = useState<{ id: number } | null>(null);
  const [notice, setNotice] = useState("");
  const [leadName, setLeadName] = useState("");
  const leadDialog = useRef<HTMLDialogElement>(null);
  const leadInput = useRef<HTMLInputElement>(null);

  // A moved card remounts in its new column, so focus is put back after the render.
  useEffect(() => {
    if (refocus)
      document
        .querySelector<HTMLElement>(`.pipeline [data-open="${refocus.id}"]`)
        ?.focus();
  }, [refocus]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 7000);
    return () => clearTimeout(timer);
  }, [notice]);

  // Without routing data this is the original board. Observe mode adds a preview
  // beside it, and only live mode takes nurturing records off the board.
  const routed = orders.some((o) => o.routing);
  const split = orders.some((o) => o.routing?.mode === "live");
  const view: View = !routed && picked === "nurturing" ? "sales" : picked;
  const showArchive = view === "archive";
  const customers = routed ? nurturingCustomers(orders) : [];
  const archived = orders.filter((o) => o.archived !== null);
  const board = orders.filter(
    (o) =>
      o.archived === null &&
      !(o.routing?.mode === "live" && placement(o) === "nurturing"),
  );
  const inView = showArchive ? archived : board;
  const fresh = inView.filter((o) => !o.reviewed).length;
  const live = board
    .filter((o) => matches(o, filter, query))
    .sort(
      (a, b) =>
        (split ? Number(b.ready) - Number(a.ready) : 0) ||
        b.created - a.created,
    );
  const archivedRows = archived.filter((o) => matches(o, filter, query));
  const count = (f: Filter) =>
    inView.filter((o) => matches(o, f, query)).length;

  function act(id: number, action: Action) {
    setNotice("");
    return onAction(id, action);
  }

  function move(id: number, stage: Stage) {
    const order = orders.find((o) => o.id === id);
    if (order && order.archived === null && order.stage !== stage)
      return act(id, { type: "move", stage });
  }

  // A live move reaches its new column only after the server confirms it.
  function moveFromCard(id: number, stage: Stage) {
    const result = move(id, stage);
    if (!result) return setRefocus({ id });
    void result.then((moved) => {
      if (moved && document.activeElement === document.body) setRefocus({ id });
    });
  }

  function simulateReply() {
    const open = orders.filter((o) => o.archived === null);
    const target = open.find((o) => o.id === 2) ?? open[0];
    if (target) act(target.id, { type: "reply" });
    else setNotice("All orders are archived. Use Simulate reply in Archive.");
  }

  function askLead() {
    const dialog = leadDialog.current;
    const input = leadInput.current;
    if (!dialog || !input) return;
    input.value = "";
    dialog.returnValue = "";
    dialog.showModal();
  }

  // One dialog asks twice: first the customer name, then the vehicle.
  function leadClosed() {
    const value = leadInput.current?.value.trim();
    if (leadDialog.current?.returnValue !== "ok" || !value) return;
    if (!leadName) {
      flushSync(() => setLeadName(value));
      askLead();
      return;
    }
    setNotice("");
    setPicked("sales");
    setFilter("all");
    setQuery("");
    onCreate?.(leadName, value);
  }

  const filterButton = (value: Filter, label: React.ReactNode) => (
    <button
      data-filter={value}
      aria-pressed={filter === value}
      onClick={() => setFilter(value)}
    >
      <span>{label}</span> <span className="n">{count(value)}</span>
    </button>
  );
  const boardFilters = (
    <>
      {filterButton(
        "all",
        <>
          All<span className="lg"> leads</span>
        </>,
      )}
      {filterButton(
        "ready",
        <>
          Ready<span className="lg"> to Buy</span>
        </>,
      )}
      {filterButton(
        "attn",
        <>
          <span className="lg">Needs </span>Attention
        </>,
      )}
    </>
  );
  const viewButton = (value: View, label: React.ReactNode, total: number) => (
    <button
      id={value === "archive" ? "archiveToggle" : undefined}
      data-view={value}
      aria-pressed={view === value}
      onClick={() => setPicked(value)}
    >
      <span>{label}</span> <span className="n">{total}</span>
    </button>
  );
  const message = notice || status;

  return (
    <>
      <header className="site">
        <Image
          className="logo"
          src="/pipeline/logo.png"
          alt="JDM Rush Imports"
          width={167}
          height={36}
          loading="eager"
        />
        {routed ? (
          <nav className="bar" aria-label="Workspaces">
            {viewButton(
              "sales",
              <>
                Sales<span className="lg"> Pipeline</span>
              </>,
              board.length,
            )}
            {viewButton(
              "nurturing",
              <>
                <span className="lg">Lead </span>Nurturing
                {!split && <span className="lg"> preview</span>}
              </>,
              customers.length,
            )}
            {viewButton("archive", "Archive", archived.length)}
          </nav>
        ) : (
          <nav className="bar" aria-label="Board filters">
            {boardFilters}
            <button
              id="archiveToggle"
              onClick={() => setPicked(showArchive ? "sales" : "archive")}
            >
              {showArchive ? "Back to board" : `Archive (${archived.length})`}
            </button>
          </nav>
        )}
        {!staff && (
          <button
            id="newLead"
            className="primary"
            onClick={() => {
              flushSync(() => setLeadName(""));
              askLead();
            }}
          >
            <Icon name="plus" />
            New lead
          </button>
        )}
      </header>

      <div className="head">
        <div>
          <h1 id="title">
            {showArchive
              ? "Archive"
              : view === "nurturing"
                ? `${WORKSPACES.nurturing}${split ? "" : " preview"}`
                : "Sales pipeline"}
          </h1>
          <p className="mut" id="summary">
            {showArchive
              ? `${inView.length} archived`
              : view === "nurturing"
                ? `${customers.length} customer${customers.length === 1 ? "" : "s"}`
                : `${inView.length} open${fresh ? ` · ${fresh} unreviewed` : ""}`}
          </p>
        </div>
        {routed && view !== "nurturing" && (
          <div className="filters" role="group" aria-label="Board filters">
            {boardFilters}
          </div>
        )}
        <div className="find">
          <Icon name="search" />
          <input
            type="search"
            id="search"
            placeholder="Name, vehicle, email or phone"
            aria-label="Search orders"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>

      <main>
        {view === "nurturing" && (
          <Nurturing
            showStock={!!staff && role === "Adam"}
            orders={orders}
            customers={customers}
            query={query}
            now={now}
            live={split}
            onOpen={onOpen}
          />
        )}
        <div id="board" hidden={view !== "sales"}>
          {/* The nurturing list has its own openers, so the board's are not kept behind it. */}
          {(view === "nurturing" ? [] : STAGE_IDS).map((stage) => {
            const cards = live.filter((o) => o.stage === stage);
            return (
              <section
                key={stage}
                className={overStage === stage ? "col over" : "col"}
                data-stage={stage}
                aria-label={STAGES[stage]}
                onDragOver={(e) => {
                  e.preventDefault();
                  setOverStage(stage);
                }}
                onDragLeave={(e) => {
                  const to = e.relatedTarget;
                  if (!(to instanceof Node && e.currentTarget.contains(to))) {
                    setOverStage((current) =>
                      current === stage ? null : current,
                    );
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setOverStage(null);
                  setDragId(null); // the source card unmounts, so its dragend never arrives
                  move(Number(e.dataTransfer.getData("text/plain")), stage);
                }}
              >
                <h2>
                  {STAGES[stage]}
                  <span>{cards.length}</span>
                </h2>
                <div className="list">
                  {cards.map((o) => (
                    <Card
                      key={o.id}
                      order={o}
                      now={now}
                      dragging={dragId === o.id}
                      live={Boolean(staff)}
                      mark={staff?.get(o.id)}
                      onOpen={onOpen}
                      onDrag={setDragId}
                      onMove={(to) => moveFromCard(o.id, to)}
                    />
                  ))}
                  {cards.length === 0 && <p className="empty">No orders</p>}
                </div>
              </section>
            );
          })}
        </div>
        <div id="archive" hidden={!showArchive}>
          {archivedRows.map((o) => (
            <div className="row" key={o.id}>
              <div>
                <strong>{o.name}</strong> · {o.vehicle}
                <div className="mut">
                  From {STAGES[o.stage]} · Reason: {o.archived}
                </div>
                {staff?.get(o.id)?.review && (
                  <div className="warn">
                    <Icon name="alert" />
                    {staff.get(o.id)?.review}
                  </div>
                )}
              </div>
              {o.routing && (
                <button data-open={o.id} onClick={() => onOpen(o.id)}>
                  Open
                </button>
              )}
              <button
                data-restore={o.id}
                onClick={() => act(o.id, { type: "restore" })}
              >
                Restore
              </button>
              {!staff && (
                <button
                  data-reply={o.id}
                  onClick={() => act(o.id, { type: "reply" })}
                >
                  Simulate reply
                </button>
              )}
            </div>
          ))}
          {archivedRows.length === 0 && (
            <p className="empty">No archived orders match.</p>
          )}
        </div>
      </main>

      <p id="status" role="status" className={message ? "on" : undefined}>
        {message}
      </p>

      {!staff && (
        <>
          <footer className="sim" aria-label="Simulation controls">
            <p>
              <strong>Simulation</strong>
              <span className="long">
                {" "}
                · Fictional people and data. Nothing is sent or saved. Reload
                resets.
              </span>
            </p>
            <label>
              <span className="as">Viewing as</span>
              <select
                id="role"
                className="quiet"
                value={role}
                onChange={(e) => {
                  setNotice("");
                  onRole?.(e.target.value === "Marcus" ? "Marcus" : "Adam");
                }}
              >
                <option>Adam</option>
                <option>Marcus</option>
              </select>
            </label>
            <button id="incoming" onClick={simulateReply}>
              Simulate customer reply
            </button>
          </footer>

          <dialog
            id="leadDialog"
            ref={leadDialog}
            aria-labelledby="leadTitle"
            onClose={leadClosed}
          >
            <form method="dialog">
              <label id="leadTitle" htmlFor="leadInput">
                {leadName
                  ? `Vehicle wanted by ${leadName}`
                  : "New lead: customer name"}
              </label>
              <input id="leadInput" ref={leadInput} required maxLength={120} />
              <div className="line">
                {/* type="button" so Enter in the field confirms instead of cancelling */}
                <button type="button" onClick={() => leadDialog.current?.close()}>
                  Cancel
                </button>
                <button value="ok" className="primary">
                  Confirm
                </button>
              </div>
            </form>
          </dialog>
        </>
      )}
    </>
  );
}
