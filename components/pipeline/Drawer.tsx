"use client";

import Image from "next/image";
import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { FormEvent, ReactNode } from "react";
import { channelStatus, latestWhatsApp, day } from "@/lib/pipeline/channels";
import { attentionBrief } from "@/lib/pipeline/brief";
import { useTimeline } from "./useTimeline";
import { emailPreview, type TimelineMessage } from "@/lib/pipeline/timeline";
import { blocker } from "@/lib/pipeline/logic";
import { ago } from "@/lib/pipeline/time";
import { STAGES } from "@/lib/pipeline/types";
import type {
  Attachment,
  Channel,
  DrawerProps,
  Edits,
  Message,
  Order,
  Role,
  Stage,
} from "@/lib/pipeline/types";
import { Icon } from "./Icons";
import { RoutingPanel, RushStatus, WORKSPACES } from "./Routing";
import {
  ApprovalStep,
  InviteControls,
  OfferForm,
  approvalState,
} from "./PurchaseControls";
import type {
  CustomerChannel,
  OfferChange,
  OfferDraft,
} from "./PurchaseControls";
import PurchaseCredit from "./PurchaseCredit";
import WeeklyControls from "./WeeklyControls";

export const FILES_ENDPOINT = "/api/agent/pipeline/files";
export const MAX_ATTACHED = 3;
export const SMS_MAX = 1200;
const SMS_ENABLED = process.env.NEXT_PUBLIC_PIPELINE_SMS_ENABLED === "true";
const PREMIUM_ENABLED = process.env.NEXT_PUBLIC_PREMIUM_ENABLED === "true";

/** Whether staff can text this customer. Past SMS stays visible either way. */
export const canText = (order: Order) =>
  SMS_ENABLED && Boolean(order.comms) && Boolean(order.phone.trim());

/** An unsent message for one channel. */
export interface StaffDraft {
  text: string;
  files: Attachment[];
  /** Files still on their way to the server. */
  uploading: number;
}

/** Live record state. Its presence switches the drawer from the simulation to staff use. */
export interface StaffDrawer {
  emailBlocked?: boolean;
  docketId: string;
  review: string | null;
  drafts: Record<Channel, StaffDraft>;
  onDraft: (channel: Channel, text: string) => void;
  onAttach: (channel: CustomerChannel, files: File[]) => void;
  onDetach: (channel: Channel, fileId: string) => void;
  onSend: (channel: Channel) => void;
  offer: OfferDraft | null;
  /** Null discards the approval request being written. */
  onOffer: (change: OfferChange | null) => void;
  onOfferPhoto: (file: File) => void;
  onSendOffer: (channel: CustomerChannel) => void;
  onInvite: (channel: CustomerChannel) => void;
  busy: boolean;
  saveLine: string;
  stale: boolean;
  error: string;
  conflicts: { label: string; saved: string; mine: string }[];
  onRetry: () => void;
  onWeeklyCancelled: () => void;
  onKeepMine: () => void;
  onUseSaved: () => void;
}

type Props = Omit<DrawerProps, "onRole"> &
  Partial<Pick<DrawerProps, "onRole">> & { staff?: StaffDrawer };

type Tab = "conv" | "order";
type Section =
  | "cust"
  | "veh"
  | "budget"
  | "deliv"
  | "add"
  | "weekly"
  | "sel"
  | "money"
  | "files";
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
    if (order.approval) sections.add("sel");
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

const fileUrl = (file: Attachment) =>
  `${FILES_ENDPOINT}?id=${encodeURIComponent(file.id)}`;

const fileSize = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

const DELIVERY: Record<NonNullable<Message["deliveryStatus"]>, string> = {
  queued: "Queued",
  sending: "Sending…",
  sent: "Sent",
  failed: "Not sent",
  unknown: "Delivery not confirmed",
};

function Thumb({ file }: { file: Attachment }) {
  const [broken, setBroken] = useState(false);
  return (
    <span className="thumb">
      {!broken && /^image\/(jpeg|png)$/.test(file.mime) ? (
        <Image
          src={fileUrl(file)}
          alt=""
          width={160}
          height={96}
          unoptimized
          onError={() => setBroken(true)}
        />
      ) : (
        <Icon name="files" />
      )}
    </span>
  );
}

function Gallery({ msgs, now }: { msgs: Message[]; now: number }) {
  const files = new Map<string, { file: Attachment; message: Message }>();
  for (const message of [...msgs].sort((a, b) => b.at - a.at))
    for (const file of message.files ?? [])
      if (!files.has(file.id)) files.set(file.id, { file, message });
  if (!files.size) return <p className="mut">No files yet.</p>;
  return (
    <ul className="gallery">
      {[...files.values()].map(({ file, message }) => (
        <li key={file.id}>
          <a href={fileUrl(file)} download={file.name}>
            <Thumb file={file} />
            <span>{file.name}</span>
            <span className="mut">
              {message.who} · {ago(message.at, now)} · {fileSize(file.size)}
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}

const calendar = new Intl.DateTimeFormat("en-CA", {
  weekday: "short",
  month: "short",
  day: "numeric",
  year: "numeric",
});
const clock = new Intl.DateTimeFormat("en-CA", {
  hour: "numeric",
  minute: "2-digit",
});

function MessageBody({ message }: { message: TimelineMessage }) {
  const [open, setOpen] = useState(false);
  const preview =
    message.channel === "Email" ? emailPreview(message.text) : message.text;
  return (
    <div className="body">
      {message.subject && (
        <strong className="subject">{message.subject}</strong>
      )}
      <div>{open ? message.text : preview}</div>
      {message.weeklyMatches?.length ? (
        <>
          <button
            className="expand-mail"
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? "Hide Matches" : "View Matches"}
          </button>
          {open && message.weeklyMatches.map((match, index) => (
            <p key={index}>{index + 1}. {match}</p>
          ))}
        </>
      ) : preview !== message.text && (
        <button
          className="expand-mail"
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? "Show less" : "Show full email"}
        </button>
      )}
    </div>
  );
}

function FileAccess({ file }: { file: Attachment }) {
  const [saving, setSaving] = useState(false);
  const [visible, setVisible] = useState(file.agentVisible);
  const [error, setError] = useState("");
  async function change() {
    if (!visible && !window.confirm("Have you checked this file for private details, watermarks and metadata? Marcus will be able to download it.")) return;
    setSaving(true);
    setError("");
    try {
      const res = await fetch(FILES_ENDPOINT, { method: "PATCH",
        headers: { "Content-Type": "application/json", "X-Pipeline-Role": "Adam" },
        body: JSON.stringify({ id: file.id, visible: !visible }) });
      const result = await res.json();
      if (res.ok && result.visible === !visible) setVisible(result.visible);
      else setError(result.error || "Could not update access.");
    } catch { setError("Check file access after refreshing."); }
    finally { setSaving(false); }
  }
  return (
    <div>
      <button type="button" className="mut" disabled={saving} onClick={change}>
        {visible ? "Hide from Marcus" : "Share with Marcus"}
      </button>
      {error && <small role="alert">{error}</small>}
    </div>
  );
}

interface LogEntryProps {
  message: TimelineMessage;
  role: Role;
  busy?: boolean;
  onRetry?: (messageId: string) => void;
}

function LogEntry({ message, role, busy, onRetry }: LogEntryProps) {
  const { messageId, deliveryStatus, sender } = message;
  if (message.dir === "sys")
    return (
      <div className="msg sys">
        {message.text} · {clock.format(message.at)}
      </div>
    );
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
            {sender && sender !== message.who && sender !== message.channel && (
              <span>{sender}</span>
            )}
            {message.channel === "WhatsApp" && (
              <Icon name="wa" className="wa" />
            )}
            {message.channel === "SMS" && <Icon name="sms" />}
            {message.channel === "Email" && <Icon name="mail" />}
            <span>{message.channel ?? message.source}</span>
            {message.source === "Recovered excerpt" && <span>· Excerpt</span>}
          </>
        )}
        <time dateTime={new Date(message.at).toISOString()}>
          {clock.format(message.at)}
        </time>
      </div>
      {(message.text || message.subject || !message.files?.length) && (
        <MessageBody message={message} />
      )}
      {message.filesHeld && <small>Attachment held for review</small>}
      {message.files?.map((file) => (
        <Fragment key={file.id}>
        <a
          className="file"
          href={fileUrl(file)}
          download={file.name}
        >
          {/^image\/(jpeg|png)$/.test(file.mime) ? (
            <Thumb file={file} />
          ) : (
            <Icon name="files" />
          )}
          <span>{file.name}</span>
          <span className="mut">{fileSize(file.size)}</span>
        </a>
        {role === "Adam" && file.agentVisible !== undefined && <FileAccess file={file} />}
        </Fragment>
      ))}
      {message.dir === "out" && deliveryStatus && (
        <div className={`delivery ${deliveryStatus}`}>
          {(deliveryStatus === "failed" || deliveryStatus === "unknown") && (
            <Icon name="alert" />
          )}
          {message.channel === "Email" && deliveryStatus === "sent" ? "Sent · delivery unconfirmed" : DELIVERY[deliveryStatus]}
          {deliveryStatus === "failed" &&
            messageId &&
            onRetry &&
            (message.who === role ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => onRetry(messageId)}
              >
                Retry
              </button>
            ) : (
              <span>· {message.who} can retry</span>
            ))}
        </div>
      )}
    </div>
  );
}

interface SectionProps {
  id: Section;
  title: string;
  icon?: string;
  memory: Memory;
  side?: ReactNode;
  children: ReactNode;
}

function FormSection({
  id,
  title,
  icon = id,
  memory,
  side,
  children,
}: SectionProps) {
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
        <Icon name={icon} />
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
  readOnly?: boolean;
}

function Field({
  order,
  name,
  label,
  onEdit,
  type = "text",
  wide,
  missing,
  readOnly,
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
        readOnly={readOnly}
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
              A team member changed the same fields. Your edits are kept but not
              saved.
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
  channel,
  onAction,
}: Pick<Props, "order" | "staff" | "onAction"> & { channel: CustomerChannel }) {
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
      {staff &&
        order.purchases &&
        order.stage === 2 &&
        order.agreement === "Not sent" &&
        order.archived === null && (
          <InviteControls
            channel={channel}
            busy={staff.busy}
            onInvite={staff.onInvite}
          />
        )}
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
  const fileRef = useRef<HTMLInputElement>(null);
  const newAlt = useRef(false);

  if (staleStatus !== null && status !== staleStatus) setStaleStatus(null);

  const brief = order.attn || order.mailbox === "bounced" ? attentionBrief(order) : null;
  const history = useTimeline(staff?.docketId, order.msgs);
  const incoming = history.messages.findLast(
    (m) =>
      m.dir === "in" &&
      (m.channel === "Email" || m.channel === "WhatsApp" || m.channel === "SMS"),
  );
  // Offers, agreements and replies without SMS use the last other channel.
  const lastOther = history.messages.findLast(
    (m) =>
      m.dir === "in" && (m.channel === "Email" || m.channel === "WhatsApp"),
  );
  const [clock, setClock] = useState(now);
  const liveComposer = Boolean(staff);
  const expiry = latestWhatsApp(order) + day;
  useEffect(() => {
    if (!liveComposer || expiry <= clock) return;
    const update = () => setClock(Date.now());
    const timer = window.setTimeout(update, Math.max(1, Math.min(60000, expiry - Date.now())));
    window.addEventListener("focus", update);
    return () => { window.clearTimeout(timer); window.removeEventListener("focus", update); };
  }, [clock, expiry, liveComposer]);
  const channels = channelStatus(order, clock, staff?.emailBlocked, history.smsPhone);
  const otherChannel: CustomerChannel = staff
    ? lastOther?.channel === "WhatsApp" && !channels.blocked.WhatsApp ? "WhatsApp"
      : channels.blocked.Email && !channels.blocked.WhatsApp ? "WhatsApp" : "Email"
    : lastOther?.channel === "Email" ? "Email" : "WhatsApp";
  const hasConversation = history.messages.some(
    (m) => m.dir === "in" || m.dir === "out",
  );
  const lastInAt = incoming?.at ?? 0;
  // A newer customer message moves the composer back to the channel they used.
  // A live message being written keeps its channel until it is sent or cleared.
  const pickedDraft = picked && staff?.drafts[picked.channel];
  const writing = Boolean(
    pickedDraft &&
    (pickedDraft.text || pickedDraft.files.length || pickedDraft.uploading),
  );
  const comms = !staff || Boolean(order.comms);
  const purchases = Boolean(staff && order.comms && order.purchases);
  const offer = purchases && staff?.offer?.open ? staff.offer : null;
  const smsReady = Boolean(staff) && canText(order);
  const channel: Channel = !comms
    ? "Note"
    : picked &&
        (picked.after === lastInAt || writing || offer) &&
        // An SMS already being written stays visible if the phone is removed.
        (picked.channel !== "SMS" || smsReady || writing)
      ? picked.channel
      : incoming?.channel === "SMS" && smsReady
        ? "SMS"
        : otherChannel;
  const note = channel === "Note";
  const sms = channel === "SMS";
  const blocked = staff && channels.blocked[channel];
  const blockedSms = sms && !smsReady;
  const customerChannel: CustomerChannel =
    channel === "Email" || channel === "WhatsApp" ? channel : otherChannel;
  const draftKey = `${order.id}:${role}:${channel}`;
  const staffDraft = staff?.drafts[channel];
  const text = staffDraft ? staffDraft.text : (drafts.get(draftKey) ?? "");

  const offerOpen = Boolean(offer);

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
  }, [memory, tab, history.messages.length, history.loading, order.readBy]);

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
  }, [order, role, offerOpen]);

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
    if (staff) {
      if (comms) pickChannel(channel);
      return staff.onDraft(channel, value);
    }
    draftStore.set(draftKey, value);
    setDrafts((current) => new Map(current).set(draftKey, value));
  }

  function pickChannel(value: Channel) {
    memory.current.picked = { channel: value, after: lastInAt };
    setPicked(memory.current.picked);
  }

  function send(event: FormEvent) {
    event.preventDefault();
    if (blocked || blockedSms) return;
    const trimmed = text.trim();
    if (!trimmed && !staffDraft?.files.length)
      return setNotice("Write a message first.");
    memory.current.stick = true;
    if (staff) {
      // A live message stays in the composer until the server has stored it.
      setNotice("");
      return staff.onSend(channel);
    }
    act({ type: "send", channel, text: trimmed });
    writeDraft("");
  }

  function attach(input: HTMLInputElement) {
    const files = [...(input.files ?? [])];
    input.value = "";
    if (!staff || channel === "Note" || channel === "SMS" || !files.length)
      return;
    setNotice("");
    pickChannel(channel);
    staff.onAttach(channel, files);
  }

  function openOffer() {
    setNotice("");
    // Holds the channel, so a new customer message cannot switch it mid-request.
    pickChannel(customerChannel);
    staff?.onOffer({ open: true });
  }

  function sendOffer() {
    setNotice("");
    memory.current.stick = true;
    staff?.onSendOffer(customerChannel);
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
        <div className={staff && comms ? "dhead comms" : "dhead"}>
          <div className="who">
            <h2 id="dname">
              {order.name}{" "}
              <span>
                ·{" "}
                {order.routing?.mode === "live" &&
                order.routing.workspace === "nurturing"
                  ? WORKSPACES.nurturing
                  : STAGES[order.stage]}
              </span>
            </h2>
            <p className="mut" id="dsub">
              {[order.vehicle, place].filter(Boolean).join(" · ")}
            </p>
          </div>
          {comms && (
            <span id="drush">
              <RushStatus order={order} />
              <button
                type="button"
                onClick={() => act({ type: order.rush ? "take" : "resume" })}
              >
                {order.rush ? "Take over" : "Resume Rush"}
              </button>
            </span>
          )}
          {!staff && (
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
              {history.loading && (
                <div className="msg sys" role="status">
                  Loading earlier messages…
                </div>
              )}
              {history.partial && (
                <div className="msg sys" role="status">
                  Some history could not load.{" "}
                  <button
                    type="button"
                    className="expand-mail"
                    onClick={history.retry}
                  >
                    Retry history
                  </button>
                </div>
              )}
              {!history.loading && !history.partial && !hasConversation && (
                <p className="msg sys">No customer messages recorded yet.</p>
              )}
              {history.messages.map((message, index) => (
                <Fragment key={message.messageId ?? message.at + ":" + index}>
                  {(index === 0 ||
                    calendar.format(message.at) !==
                      calendar.format(history.messages[index - 1].at)) && (
                    <div className="day-divider">
                      {calendar.format(message.at)}
                    </div>
                  )}
                  <LogEntry
                    message={message}
                    role={role}
                    busy={staff?.busy}
                    onRetry={
                      staff && comms && message.channel && !channels.blocked[message.channel] && (message.channel !== "SMS" || smsReady)
                        ? (messageId) => act({ type: "retry", messageId })
                        : undefined
                    }
                  />
                </Fragment>
              ))}
              {order.readBy && (
                <div className="msg sys read">
                  <Icon name="check" />
                  Read for the team · opened by {order.readBy}
                </div>
              )}
            </div>
            {staff && offer ? (
              <OfferForm
                order={order}
                draft={offer}
                channel={customerChannel}
                busy={staff.busy}
                thumb={(file) => <Thumb file={file} />}
                onChannel={pickChannel}
                onChange={staff.onOffer}
                onPhoto={staff.onOfferPhoto}
                onSend={sendOffer}
              />
            ) : (
              <form
                id="composer"
                className={note ? "isnote" : undefined}
                onSubmit={send}
              >
                <div className="line">
                  {!comms ? (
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
                      <option value="WhatsApp">WhatsApp{staff && channels.blocked.WhatsApp ? " · Closed" : ""}</option>
                      <option value="Email">Email{staff && channels.blocked.Email ? order.mailbox === "bounced" ? " · Bounced" : " · Unavailable" : ""}</option>
                      {(smsReady || sms) && <option value="SMS">SMS{channels.blocked.SMS ? " · Unavailable" : ""}</option>}
                      <option value="Note">Internal note</option>
                    </select>
                  )}
                  <span className="mut" id="sender">
                    {blocked ? "Sending unavailable" : note
                      ? "Staff only"
                      : channel === "Email"
                        ? <><span className="senderAddress">{`From ${role === "Adam" ? "adam" : "support"}@jdmrushimports.ca `}</span>Signed {role}</>
                        : sms
                          ? `Text only · ${text.length}/${SMS_MAX}`
                          : `Shared business number · signed ${role}`}
                  </span>
                </div>
                {staff && comms && !note && (
                  <div className="line channelInfo">
                    <span id="channelStatus" role="status" className={blocked ? "closed" : ""}>
                      {blocked || (channel === "Email" ? "Email · " + channels.email :
                        channel + " · +" + channels.phone + (sms ? "" : " · " + channels.window))}
                    </span>
                    {channels.phone && (
                      <a id="callCustomer" href={"tel:+" + channels.phone} aria-label={"Call " + order.name + " at +" + channels.phone}>
                        Call {order.phone}
                      </a>
                    )}
                  </div>
                )}
                <textarea
                  disabled={Boolean(blocked)}
                  aria-describedby={staff && comms && !note ? "channelStatus" : undefined}
                  id="text"
                  rows={3}
                  required={!staffDraft?.files.length}
                  maxLength={
                    sms
                      ? SMS_MAX
                      : staff && channel === "WhatsApp"
                        ? 4000
                        : 8000
                  }
                  aria-label={comms ? "Message" : "Internal note"}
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
                {staffDraft &&
                  (staffDraft.files.length > 0 || staffDraft.uploading > 0) && (
                    <ul className="attached" aria-label="Attachments">
                      {staffDraft.files.map((file) => (
                        <li key={file.id}>
                          <span>{file.name}</span>
                          <span className="mut">{fileSize(file.size)}</span>
                          <button
                            type="button"
                            aria-label={`Remove ${file.name}`}
                            disabled={staff?.busy}
                            onClick={() => staff?.onDetach(channel, file.id)}
                          >
                            <Icon name="x" />
                          </button>
                        </li>
                      ))}
                      {staffDraft.uploading > 0 && (
                        <li className="mut" role="status">
                          Uploading {staffDraft.uploading}…
                        </li>
                      )}
                    </ul>
                  )}
                <div className="line">
                  <span className="mut" id="hint">
                    {blocked
                      ? "Select another channel."
                      : blockedSms
                        ? "Add a phone number to send SMS."
                      : !comms
                        ? "Never reaches the customer."
                        : note
                          ? "Never reaches the customer. Rush unaffected."
                          : order.rush
                            ? "Sending pauses Rush."
                            : "Rush is paused."}
                  </span>
                  {staff && !note && !sms && (
                    <>
                      {purchases &&
                        order.archived === null &&
                        (order.stage === 3 || staff.offer) && (
                          <button type="button" id="ask" disabled={Boolean(blocked)} onClick={openOffer}>
                            {staff.offer
                              ? "Continue approval draft"
                              : "Request Approval"}
                          </button>
                        )}
                      <input
                        ref={fileRef}
                        type="file"
                        accept=".pdf,.jpg,.jpeg,.png"
                        multiple
                        hidden
                        onChange={(event) => attach(event.currentTarget)}
                      />
                      <button
                        type="button"
                        id="attach"
                        title={`PDF, JPEG or PNG. Up to ${MAX_ATTACHED} files, 3 MB each.`}
                        disabled={
                          Boolean(blocked) ||
                          !staffDraft ||
                          staffDraft.files.length + staffDraft.uploading >=
                            MAX_ATTACHED
                        }
                        onClick={() => fileRef.current?.click()}
                      >
                        <Icon name="plus" />
                        Attach
                      </button>
                    </>
                  )}
                  <button
                    className="primary"
                    id="send"
                    disabled={
                      Boolean(blocked) ||
                      blockedSms ||
                      Boolean(staffDraft?.uploading)
                    }
                  >
                    <Icon name={note ? "lock" : "send"} />
                    {note
                      ? "Save note"
                      : staff
                        ? `Send ${channel}`
                        : `Simulate ${channel} send`}
                  </button>
                </div>
              </form>
            )}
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
              {brief && (
                <div className="flag">
                  <div>
                    <span className="tag attn">
                      <Icon name="alert" />
                      Needs Attention
                    </span>
                    <strong>{brief.why}</strong>
                    {brief.details.map(line => <span key={line}>{line}</span>)}
                    {brief.next && <span className="briefNext"><b>Next step</b> · {brief.next}</span>}
                  </div>
                  {order.attn && <button
                    type="button"
                    onClick={() => act({ type: "resolve" })}
                  >
                    Mark resolved
                  </button>}
                </div>
              )}
              <RoutingPanel order={order} busy={staff?.busy} onAction={act} />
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
                {(order.intake?.contact || order.intake?.when) && (
                  <div className="wide intakeFacts">
                    {order.intake.contact && <span>Preferred contact <strong>{order.intake.contact}</strong></span>}
                    {order.intake.when && <span>Best time <strong>{order.intake.when}</strong></span>}
                  </div>
                )}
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
                {(order.intake?.budget || order.intake?.timing) && (
                  <div className="wide intakeFacts">
                    {order.intake.budget && <span>Stated budget <strong>{order.intake.budget}</strong></span>}
                    {order.intake.timing && <span>Original timeline <strong>{order.intake.timing}</strong></span>}
                  </div>
                )}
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

              {staff && order.weekly && (
                <FormSection
                  id="weekly"
                  title="Weekly Japan Matches"
                  icon="mail"
                  memory={initialMemory}
                  side={
                    <span className="mut">
                      {order.weekly.trial
                        ? `${order.weekly.trial.delivered}/3 · ${order.weekly.trial.state}`
                        : order.weekly.subscribed
                        ? "Subscribed"
                        : "Not subscribed"}
                    </span>
                  }
                >
                  <WeeklyControls
                    order={order}
                    weekly={order.weekly}
                    onCancelled={role === "Adam" ? staff.onWeeklyCancelled : undefined}
                    docketId={staff.docketId}
                    now={now}
                    busy={staff.busy}
                    onAction={act}
                  />
                </FormSection>
              )}

              <FormSection
                id="sel"
                title={
                  order.stage === 4 ? "Purchased Vehicle" : "Selected Vehicle"
                }
                memory={initialMemory}
                side={
                  staff &&
                  order.approval && (
                    <span className="mut">
                      {approvalState(order.approval, now).label}
                    </span>
                  )
                }
              >
                <Field
                  order={order}
                  name="selected"
                  label="Vehicle"
                  onEdit={edit}
                  readOnly={order.stage === 4 && Boolean(order.approval)}
                  wide
                />
                {staff && (
                  <ApprovalStep
                    order={order}
                    now={now}
                    busy={staff.busy}
                    thumb={(file) => <Thumb file={file} />}
                    onLost={(approvalId) => act({ type: "lost", approvalId })}
                  />
                )}
              </FormSection>

              <FormSection
                id="money"
                title="Agreement & deposit"
                memory={initialMemory}
              >
                <AgreementStep
                  order={order}
                  staff={staff}
                  channel={customerChannel}
                  onAction={act}
                />
                <DepositStep order={order} role={role} onAction={act} />
                {PREMIUM_ENABLED && staff && !staff.review && (
                  <PurchaseCredit
                    docketId={staff.docketId}
                    order={order}
                    role={role}
                    busy={staff.busy || staff.stale}
                  />
                )}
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

              {comms && (
                <FormSection id="files" title="Files" memory={initialMemory}>
                  {staff ? (
                    <Gallery msgs={order.msgs} now={now} />
                  ) : (
                    <p className="mut">
                      No files in this simulation. Upload is not prototyped.
                    </p>
                  )}
                </FormSection>
              )}

              <div className="foot">
                {order.stage === 3 && (!staff || purchases) && (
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
