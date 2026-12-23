"use client";

import Image from "next/image";
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import type { FormEvent, ReactNode } from "react";
import { blocker } from "@/lib/pipeline/logic";
import { ago } from "@/lib/pipeline/time";
import { STAGES } from "@/lib/pipeline/types";
import type {
  Channel,
  DrawerProps,
  Edits,
  Message,
  Order,
  Role,
  Stage,
} from "@/lib/pipeline/types";
import { Icon, Rush } from "./Icons";

/** Live record state. Its presence switches the drawer from the simulation to staff use. */
export interface StaffDrawer {
  docketId: string;
  review: string | null;
  note: string;
  onNote: (note: string) => void;
  busy: boolean;
  saveLine: string;
  stale: boolean;
  error: string;
  conflicts: { label: string; saved: string; mine: string }[];
  onRetry: () => void;
  onKeepMine: () => void;
  onUseSaved: () => void;
}

type Props = Omit<DrawerProps, "onRole"> &
  Partial<Pick<DrawerProps, "onRole">> & { staff?: StaffDrawer };

type Tab = "conv" | "order";
type Section =
  "cust" | "veh" | "budget" | "deliv" | "add" | "sel" | "money" | "files";
type TextKey = Exclude<keyof Edits, "alts">;

/** UI state that survives close/reopen. Held in module memory only, never persisted. */
interface Memory {
  picked?: { channel: Channel; after: number };
  logTop: number;
  stick: boolean;
  orderTop: number;
  sections: Set<Section>;
}

const memories = new Map<string, Memory>();
const draftStore = new Map<string, string>();

const ADDRESS = ["street", "city", "province", "postal", "country"] as const;
const ADDRESS_LABELS: Record<(typeof ADDRESS)[number], string> = {
  street: "Street",
  city: "City",
  province: "Province / state",
  postal: "Postal / ZIP",
  country: "Country",
};

function recall(key: string, order: Order): Memory {
  let memory = memories.get(key);
  if (!memory) {
    const sections = new Set<Section>(["cust", "veh"]);
    if (order.stage === 2 || order.stage === 3) sections.add("money");
    memory = { logTop: 0, stick: true, orderTop: 0, sections };
    memories.set(key, memory);
  }
  return memory;
}

const COMPACT = "(max-width:760px)";

function subscribeCompact(onChange: () => void) {
  const query = window.matchMedia(COMPACT);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function StageOptions({ current }: { current: Stage }) {
  return (
    <>
      <option value="">Move to…</option>
      {STAGES.map((name, index) =>
        index === current ? null : (
          <option key={name} value={index}>
            {name}
          </option>
        ),
      )}
    </>
  );
}

function LogEntry({ message, now }: { message: Message; now: number }) {
  if (message.dir === "sys")
    return <div className="msg sys">{message.text}</div>;
  return (
    <div className={`msg ${message.dir}`}>
      <div className="by">
        {message.dir === "note" ? (
          <>
            <Icon name="lock" />
            <b>Private note · {message.who}</b>
          </>
        ) : (
          <>
            {message.who === "Rush" && message.dir === "out" && (
              <Image
                className="rush-icon"
                src="/pipeline/rush-bubble.png"
                alt=""
                width={24}
                height={24}
              />
            )}
            <b>{message.who}</b>
            {message.channel === "WhatsApp" ? (
              <Icon name="wa" className="wa" />
            ) : (
              <Icon name="mail" />
            )}
            {message.channel && `${message.channel} · `}
            {ago(message.at, now)}
          </>
        )}
      </div>
      <div className="body">{message.text}</div>
    </div>
  );
}

interface SectionProps {
  id: Section;
  title: string;
  memory: Memory;
  side?: ReactNode;
  children: ReactNode;
}

function FormSection({ id, title, memory, side, children }: SectionProps) {
  const [open, setOpen] = useState(() => memory.sections.has(id));
  return (
    <details
      data-s={id}
      open={open}
      onToggle={(event) => {
        const next = event.currentTarget.open;
        if (next) memory.sections.add(id);
        else memory.sections.delete(id);
        setOpen(next);
      }}
    >
      <summary>
        <Icon name={id} />
        <span className="t">{title}</span>
        <span className="side">{side}</span>
        <Icon name="chev" className="chev" />
      </summary>
      <div className="fields">{children}</div>
    </details>
  );
}

interface FieldProps {
  order: Order;
  name: TextKey;
  label: string;
  onEdit: (fields: Edits) => void;
  type?: "text" | "email" | "tel" | "number";
  wide?: boolean;
  missing?: boolean;
}

function Field({
  order,
  name,
  label,
  onEdit,
  type = "text",
  wide,
  missing,
}: FieldProps) {
  return (
    <label className={wide ? "wide" : undefined}>
      {label}
      <input
        type={type}
        data-field={name}
        className={missing ? "missing" : undefined}
        value={order[name]}
        maxLength={500}
        onChange={(event) => onEdit({ [name]: event.target.value })}
      />
    </label>
  );
}

function StaffNotice({ staff }: { staff: StaffDrawer }) {
  const { review, conflicts, stale, error } = staff;
  return (
    <>
      {review && (
        <div className="notice">
          <Icon name="alert" />
          <p>
            <strong>Review this record.</strong> {review}
          </p>
        </div>
      )}
      {conflicts.length > 0 ? (
        <div className="notice" role="alert">
          <Icon name="alert" />
          <div>
            <strong>
              A team member changed the same fields. Your edits are kept but
              not saved.
            </strong>
            <ul>
              {conflicts.map(({ label, saved, mine }) => (
                <li key={label}>
                  {label}. Saved: {saved}. Yours: {mine}.
                </li>
              ))}
            </ul>
          </div>
          <button type="button" onClick={staff.onUseSaved}>
            Use saved values
          </button>
          <button type="button" className="primary" onClick={staff.onKeepMine}>
            Save my edits
          </button>
        </div>
      ) : (
        (stale || error) && (
          <div className="notice" role="alert">
            <Icon name="alert" />
            <p>{error || "This order changed. Loading the latest version."}</p>
            <button type="button" onClick={staff.onRetry}>
              {stale ? "Check again" : "Try again"}
            </button>
          </div>
        )
      )}
    </>
  );
}

function AgreementStep({
  order,
  staff,
  onAction,
}: Pick<Props, "order" | "staff" | "onAction">) {
  const signed = order.agreement === "Signed";
  return (
    <div className="step">
      <div className="line">
        <strong>Agreement</strong>
        <span className={`state ${signed ? "ok" : "wait"}`}>
          {signed && <Icon name="check" />}
          {order.agreement}
        </span>
      </div>
      {!signed && !staff && (
        <div className="acts">
          <button
            type="button"
            disabled={order.agreement !== "Not sent"}
            onClick={() => onAction({ type: "agreement" })}
          >
            Simulate sending agreement + deposit instructions
          </button>
          <button
            type="button"
            disabled={order.agreement !== "Sent"}
            onClick={() => onAction({ type: "sign" })}
          >
            Simulate customer signature
          </button>
        </div>
      )}
    </div>
  );
}

function DepositStep({
  order,
  role,
  onAction,
}: Pick<DrawerProps, "order" | "role" | "onAction">) {
  const { deposit } = order;
  function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    onAction({
      type: "deposit",
      amount: String(data.get("amount")),
      date: String(data.get("date")),
    });
  }
  return (
    <div className="step">
      <div className="line">
        <strong>Deposit</strong>
        <span className={`state ${deposit ? "ok" : "wait"}`}>
          {deposit && <Icon name="check" />}
          {deposit
            ? `$${Number(deposit.amount).toLocaleString("en-CA")} received`
            : "Not confirmed"}
        </span>
      </div>
      {deposit ? (
        <p className="mut">
          Received {deposit.date}, confirmed by {deposit.by}
        </p>
      ) : (
        <form id="depositForm" onSubmit={confirm}>
          <fieldset disabled={role !== "Adam"}>
            <legend className="mut">Confirm deposit · Adam only</legend>
            <label>
              Amount received (CAD)
              <input name="amount" type="number" min="1" step="0.01" required />
            </label>
            <label>
              Date received
              <input name="date" type="date" required />
            </label>
            <button>Confirm deposit</button>
          </fieldset>
        </form>
      )}
    </div>
  );
}

export default function Drawer({
  order,
  role,
  now,
  status,
  onRole,
  onAction,
  onClose,
  staff,
}: Props) {
  // Client ids can change between page loads, so live records use the docket id.
  const [initialMemory] = useState(() =>
    recall(staff?.docketId ?? String(order.id), order),
  );
  const memory = useRef(initialMemory);
  const [tab, setTab] = useState<Tab>("conv");
  const [picked, setPicked] = useState(initialMemory.picked);
  const [drafts, setDrafts] = useState(() => new Map(draftStore));
  const [edited, setEdited] = useState(false);
  const [notice, setNotice] = useState("");
  // The parent's status from before this drawer opened is hidden until it changes.
  const [staleStatus, setStaleStatus] = useState<string | null>(status);
  const compact = useSyncExternalStore(
    subscribeCompact,
    () => window.matchMedia(COMPACT).matches,
    () => false,
  );

  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const orderRef = useRef<HTMLDivElement>(null);
  const askRef = useRef<HTMLDialogElement>(null);
  const reasonRef = useRef<HTMLInputElement>(null);
  const newAlt = useRef(false);

  if (staleStatus !== null && status !== staleStatus) setStaleStatus(null);

  const incoming = order.msgs.filter((message) => message.dir === "in").at(-1);
  const lastInAt = incoming?.at ?? 0;
  // A newer customer message moves the composer back to the channel they used.
  const channel: Channel = staff
    ? "Note"
    : picked && picked.after === lastInAt
      ? picked.channel
      : (incoming?.channel ?? "WhatsApp");
  const note = channel === "Note";
  const draftKey = `${order.id}:${role}:${channel}`;
  const text = staff ? staff.note : (drafts.get(draftKey) ?? "");

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    closeRef.current?.focus();
    return () => dialog.close();
  }, []);

  useLayoutEffect(() => {
    const log = logRef.current;
    if (log?.clientHeight)
      log.scrollTop = memory.current.stick
        ? log.scrollHeight
        : memory.current.logTop;
  }, [memory, tab, order.msgs.length, order.readBy]);

  useLayoutEffect(() => {
    const panel = orderRef.current;
    if (panel?.clientHeight) panel.scrollTop = memory.current.orderTop;
  }, [memory, tab]);

  // Keep focus inside the drawer when an action removes or disables the focused control.
  useLayoutEffect(() => {
    const active = document.activeElement;
    if (
      active === document.body ||
      (active instanceof HTMLButtonElement && active.disabled)
    )
      closeRef.current?.focus();
  }, [order, role]);

  useLayoutEffect(() => {
    if (!newAlt.current) return;
    newAlt.current = false;
    orderRef.current
      ?.querySelector<HTMLInputElement>(`[data-alt="${order.alts.length - 1}"]`)
      ?.focus();
  }, [order.alts.length]);

  const act: DrawerProps["onAction"] = (action) => {
    setNotice("");
    onAction(action);
  };

  function edit(fields: Edits) {
    setEdited(true);
    act({ type: "edit", fields });
  }

  function writeDraft(value: string) {
    if (staff) return staff.onNote(value);
    draftStore.set(draftKey, value);
    setDrafts((current) => new Map(current).set(draftKey, value));
  }

  function pickChannel(value: Channel) {
    memory.current.picked = { channel: value, after: lastInAt };
    setPicked(memory.current.picked);
  }

  function send(event: FormEvent) {
    event.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return setNotice("Write a message first.");
    memory.current.stick = true;
    act({ type: "send", channel, text: trimmed });
    // A live note stays in the composer until the server has stored it.
    if (!staff) writeDraft("");
  }

  function archive(event: FormEvent) {
    event.preventDefault();
    const reason = reasonRef.current?.value.trim();
    if (!reason) return;
    askRef.current?.close();
    act({ type: "archive", reason });
  }

  const tabButton = (id: Tab, label: string, panel: string) => (
    <button
      type="button"
      role="tab"
      id={`t-${id}`}
      aria-controls={panel}
      aria-selected={tab === id}
      tabIndex={tab === id ? 0 : -1}
      data-tab={id}
      onClick={() => setTab(id)}
      onKeyDown={(event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        const next: Tab = id === "conv" ? "order" : "conv";
        setTab(next);
        dialogRef.current
          ?.querySelector<HTMLButtonElement>(`#t-${next}`)
          ?.focus();
      }}
    >
      {label}
    </button>
  );

  const activateWhy = blocker(order, 3, role);
  const addressMissing =
    Boolean(order.deposit) && ADDRESS.some((key) => !order[key].trim());
  const place = [order.city, order.province].filter(Boolean).join(", ");

  return (
    <>
      <dialog
        id="drawer"
        aria-labelledby="dname"
        ref={dialogRef}
        onClose={(event) => {
          // Ignore the queued close event when the dialog has already been reopened (Strict Mode).
          if (event.target === event.currentTarget && !event.currentTarget.open)
            onClose();
        }}
      >
        <div className="dhead">
          <div className="who">
            <h2 id="dname">
              {order.name} <span>· {STAGES[order.stage]}</span>
            </h2>
            <p className="mut" id="dsub">
              {[order.vehicle, place].filter(Boolean).join(" · ")}
            </p>
          </div>
          {!staff && (
            <>
              <span id="drush">
                <Rush active={order.rush} />
                <button
                  type="button"
                  onClick={() => act({ type: order.rush ? "take" : "resume" })}
                >
                  {order.rush ? "Take over" : "Resume Rush"}
                </button>
              </span>
              <select
                id="drole"
                className="quiet"
                aria-label="Viewing as"
                value={role}
                onChange={(event) => onRole?.(event.target.value as Role)}
              >
                <option>Adam</option>
                <option>Marcus</option>
              </select>
            </>
          )}
          <select
            id="dmove"
            aria-label="Move to stage"
            value=""
            onChange={(event) => {
              if (event.target.value)
                act({
                  type: "move",
                  stage: Number(event.target.value) as Stage,
                });
            }}
          >
            <StageOptions current={order.stage} />
          </select>
          <button
            type="button"
            id="dclose"
            aria-label="Close"
            ref={closeRef}
            onClick={() => dialogRef.current?.close()}
          >
            <Icon name="x" />
          </button>
        </div>
        <p id="dstatus" role="status">
          {notice ||
            (status === staleStatus ? "" : status) ||
            (staff?.busy ? "Saving…" : "")}
        </p>
        {staff && <StaffNotice staff={staff} />}
        <div className="tabs" role="tablist" aria-label="Docket sections">
          {tabButton("conv", "Communication", "conv")}
          {tabButton("order", "Order Form", "orderPane")}
        </div>
        <div className="split" data-tab={tab}>
          <section
            className="pane"
            id="conv"
            aria-label={compact ? undefined : "Communication"}
            role={compact ? "tabpanel" : undefined}
            aria-labelledby={compact ? "t-conv" : undefined}
          >
            <div
              id="log"
              ref={logRef}
              onScroll={(event) => {
                const log = event.currentTarget;
                if (!log.clientHeight) return;
                memory.current.logTop = log.scrollTop;
                memory.current.stick =
                  log.scrollHeight - log.scrollTop - log.clientHeight < 4;
              }}
            >
              {order.msgs.map((message, index) => (
                <LogEntry key={index} message={message} now={now} />
              ))}
              {order.readBy && (
                <div className="msg sys read">
                  <Icon name="check" />
                  Read for the team · opened by {order.readBy}
                </div>
              )}
            </div>
            <form
              id="composer"
              className={note ? "isnote" : undefined}
              onSubmit={send}
            >
              <div className="line">
                {staff ? (
                  <strong>Internal note</strong>
                ) : (
                  <select
                    id="channel"
                    aria-label="Send through"
                    value={channel}
                    onChange={(event) =>
                      pickChannel(event.target.value as Channel)
                    }
                  >
                    <option>WhatsApp</option>
                    <option>Email</option>
                    <option value="Note">Internal note</option>
                  </select>
                )}
                <span className="mut" id="sender">
                  {note
                    ? "Staff only"
                    : channel === "Email"
                      ? `From ${role === "Adam" ? "adam" : "support"}@jdmrushimports.ca · signed ${role}`
                      : `Shared business number · signed ${role}`}
                </span>
              </div>
              <textarea
                id="text"
                rows={3}
                required
                maxLength={8000}
                aria-label={staff ? "Internal note" : "Message"}
                placeholder={
                  note
                    ? "Private note for the team"
                    : `Message to ${order.name}`
                }
                value={text}
                onChange={(event) => {
                  setNotice("");
                  writeDraft(event.target.value);
                }}
              />
              <div className="line">
                <span className="mut" id="hint">
                  {staff
                    ? "Never reaches the customer."
                    : note
                      ? "Never reaches the customer. Rush unaffected."
                      : order.rush
                        ? "Sending pauses Rush."
                        : "Rush is paused."}
                </span>
                <button className="primary" id="send">
                  <Icon name={note ? "lock" : "send"} />
                  {note ? "Save note" : `Simulate ${channel} send`}
                </button>
              </div>
            </form>
          </section>
          <section
            className="pane"
            id="orderPane"
            aria-label={compact ? undefined : "Order form"}
            role={compact ? "tabpanel" : undefined}
            aria-labelledby={compact ? "t-order" : undefined}
          >
            <div
              id="order"
              ref={orderRef}
              onScroll={(event) => {
                if (event.currentTarget.clientHeight)
                  memory.current.orderTop = event.currentTarget.scrollTop;
              }}
            >
              <p className="mut" id="saved">
                {staff
                  ? staff.saveLine
                  : edited
                    ? "Saved in this tab (simulation)."
                    : "Edits stay in this tab until you reload."}
              </p>
              {order.attn && (
                <div className="flag">
                  <div>
                    <span className="tag attn">
                      <Icon name="alert" />
                      Needs Attention
                    </span>
                    <span>{order.attn}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => act({ type: "resolve" })}
                  >
                    Mark resolved
                  </button>
                </div>
              )}
              <label className="readiness" htmlFor="readiness">
                Buyer readiness
                <select
                  id="readiness"
                  value={order.ready ? "ready" : "later"}
                  onChange={(event) =>
                    act({
                      type: "readiness",
                      ready: event.target.value === "ready",
                    })
                  }
                >
                  <option value="ready">Ready to Buy</option>
                  <option value="later">Not ready yet</option>
                </select>
              </label>

              <FormSection
                id="cust"
                title="Customer information"
                memory={initialMemory}
              >
                <Field
                  order={order}
                  name="name"
                  label="Name"
                  onEdit={edit}
                  wide
                />
                <Field
                  order={order}
                  name="email"
                  label="Email"
                  type="email"
                  onEdit={edit}
                />
                <Field
                  order={order}
                  name="phone"
                  label="Phone"
                  type="tel"
                  onEdit={edit}
                />
              </FormSection>

              <FormSection
                id="veh"
                title="Vehicle requirements"
                memory={initialMemory}
              >
                <Field
                  order={order}
                  name="vehicle"
                  label="Primary vehicle"
                  onEdit={edit}
                  wide
                />
                {order.alts.map((alt, index) => (
                  <label className="wide" key={index}>
                    Alternative {index + 1}
                    <input
                      data-alt={index}
                      value={alt}
                      maxLength={500}
                      onChange={(event) =>
                        edit({
                          alts: order.alts.map((value, i) =>
                            i === index ? event.target.value : value,
                          ),
                        })
                      }
                    />
                  </label>
                ))}
                <button
                  type="button"
                  disabled={order.alts.length >= 30}
                  onClick={() => {
                    newAlt.current = true;
                    act({
                      type: "edit",
                      fields: { alts: [...order.alts, ""] },
                    });
                  }}
                >
                  <Icon name="plus" />
                  Add vehicle preference
                </button>
              </FormSection>

              <FormSection
                id="budget"
                title="Budget & timeline"
                memory={initialMemory}
              >
                <Field
                  order={order}
                  name="target"
                  label="Target delivered CAD"
                  type="number"
                  onEdit={edit}
                />
                <Field
                  order={order}
                  name="max"
                  label="Maximum delivered CAD"
                  type="number"
                  onEdit={edit}
                />
                <Field
                  order={order}
                  name="timeline"
                  label="Timeline"
                  onEdit={edit}
                  wide
                />
              </FormSection>

              <FormSection
                id="deliv"
                title="Delivery information"
                memory={initialMemory}
                side={
                  addressMissing && (
                    <span className="tag attn">
                      <Icon name="alert" />
                      Address incomplete
                    </span>
                  )
                }
              >
                {ADDRESS.map((key) => (
                  <Field
                    key={key}
                    order={order}
                    name={key}
                    label={ADDRESS_LABELS[key]}
                    onEdit={edit}
                    missing={Boolean(order.deposit) && !order[key].trim()}
                  />
                ))}
                <Field
                  order={order}
                  name="unit"
                  label="Unit (if applicable)"
                  onEdit={edit}
                />
                {order.delivery && (
                  <p className="mut">
                    Existing delivery status (read only, not changed by board
                    moves): <code>{order.delivery}</code>
                  </p>
                )}
              </FormSection>

              <FormSection
                id="add"
                title="Additional requirements"
                memory={initialMemory}
              >
                <label className="wide">
                  Requirements and deal breakers
                  <textarea
                    rows={3}
                    maxLength={8000}
                    data-field="notes"
                    value={order.notes}
                    onChange={(event) => edit({ notes: event.target.value })}
                  />
                </label>
              </FormSection>

              <FormSection
                id="sel"
                title={
                  order.stage === 4 ? "Purchased Vehicle" : "Selected Vehicle"
                }
                memory={initialMemory}
              >
                <Field
                  order={order}
                  name="selected"
                  label="Vehicle"
                  onEdit={edit}
                  wide
                />
              </FormSection>

              <FormSection
                id="money"
                title="Agreement & deposit"
                memory={initialMemory}
              >
                <AgreementStep order={order} staff={staff} onAction={act} />
                <DepositStep order={order} role={role} onAction={act} />
                {order.stage < 3 && (
                  <>
                    <button
                      type="button"
                      className="primary"
                      disabled={Boolean(activateWhy)}
                      onClick={() => act({ type: "move", stage: 3 })}
                    >
                      Activate order
                    </button>
                    <p className="mut">
                      {activateWhy || "Signature and deposit are in place."}
                    </p>
                  </>
                )}
              </FormSection>

              {!staff && (
                <FormSection id="files" title="Files" memory={initialMemory}>
                  <p className="mut">
                    No files in this simulation. Upload is not prototyped.
                  </p>
                </FormSection>
              )}

              <div className="foot">
                {order.stage === 3 && (
                  <button
                    type="button"
                    className="primary"
                    onClick={() => act({ type: "move", stage: 4 })}
                  >
                    Record purchase
                  </button>
                )}
                {staff && order.archived !== null ? (
                  <button
                    type="button"
                    onClick={() => act({ type: "restore" })}
                  >
                    Restore order
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      // A live archive can fail, so its reason is kept for another try.
                      if (reasonRef.current && !staff)
                        reasonRef.current.value = "";
                      askRef.current?.showModal();
                    }}
                  >
                    Archive order
                  </button>
                )}
              </div>
            </div>
          </section>
        </div>
      </dialog>

      <dialog
        id="archiveAsk"
        className="ask"
        aria-labelledby="archiveAskTitle"
        ref={askRef}
      >
        <form onSubmit={archive}>
          <label id="archiveAskTitle" htmlFor="archiveReason">
            Reason for archiving {order.name}
          </label>
          <input id="archiveReason" ref={reasonRef} required maxLength={120} />
          <div className="line">
            <button type="button" onClick={() => askRef.current?.close()}>
              Cancel
            </button>
            <button className="primary">Confirm</button>
          </div>
        </form>
      </dialog>
    </>
  );
}
