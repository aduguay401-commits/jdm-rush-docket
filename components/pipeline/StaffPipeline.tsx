"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import type { StaffRecord, StaffSnapshot } from "@/lib/pipeline/contract";
import { applyAction } from "@/lib/pipeline/logic";
import type {
  Action,
  Attachment,
  Channel,
  Edits,
  Order,
  Role,
} from "@/lib/pipeline/types";
import HeldMessages from "./HeldMessages";
import Board from "./Board";
import type { StaffMark } from "./Board";
import Drawer, {
  FILES_ENDPOINT,
  MAX_ATTACHED,
  SMS_MAX,
  canText,
} from "./Drawer";
import type { StaffDraft, StaffDrawer } from "./Drawer";
import { IconSprite } from "./Icons";
import { readOffer, startOffer } from "./PurchaseControls";
import type {
  CustomerChannel,
  OfferChange,
  OfferDraft,
} from "./PurchaseControls";
import "./pipeline.css";

const ENDPOINT = "/api/agent/pipeline";
const EDIT_DELAY = 1500;
const TIMEOUT = 30_000;
const UPLOAD_TIMEOUT = 120_000;

type FieldKey = keyof Edits;

const LABELS: Record<FieldKey, string> = {
  name: "Name",
  email: "Email",
  phone: "Phone",
  vehicle: "Primary vehicle",
  alts: "Alternatives",
  city: "City",
  province: "Province / state",
  country: "Country",
  street: "Street",
  postal: "Postal / ZIP",
  unit: "Unit",
  target: "Target delivered CAD",
  max: "Maximum delivered CAD",
  timeline: "Timeline",
  notes: "Requirements",
  selected: "Vehicle",
};

interface Draft extends StaffDraft {
  /**
   * The last customer send tried from this draft. The same content keeps its id,
   * so trying again after a lost response cannot send it twice.
   */
  request?: { id: string; text: string; fileIds: string[] };
}

/** An approval request keeps its id while its content is the same, like a message. */
interface PendingOffer extends OfferDraft {
  request?: { id: string; key: string };
}

interface Entry {
  /** Stable for the life of the page, whatever id the server sends. */
  id: number;
  docketId: string;
  record: StaffRecord;
  /** Edited values as typed. A value stays here until the drawer closes or the server differs. */
  drafts: Edits;
  /** Edits whose outcome is not confirmed yet. */
  sent: Edits | null;
  saving: boolean;
  /** A discrete action (move, note, deposit...) is waiting for the server. */
  busy: boolean;
  /** The server has a newer version that has not been loaded yet. */
  stale: boolean;
  /** Fields that both this person and someone else changed. */
  conflicts: FieldKey[];
  error: string;
  /** Unsent messages, one per channel. */
  compose: Record<Channel, Draft>;
  /** Unsent approval request. */
  offer: PendingOffer | null;
  /** The last agreement send tried, reused when the same send is tried again. */
  invite: { id: string; channel: CustomerChannel } | null;
}

interface State {
  entries: Entry[];
  role: Role;
  now: number;
  selected: number | null;
  status: string;
  failed: boolean;
}

type Reply =
  | { kind: "saved"; record: StaffRecord }
  | { kind: "conflict" | "unknown" | "rejected"; message: string };

const keysOf = (fields: Edits) => Object.keys(fields) as FieldKey[];
const clean = (value: string | string[]) =>
  Array.isArray(value)
    ? value.map((item) => item.trim()).filter(Boolean)
    : value.trim();
const wire = (value: string | string[] | undefined) =>
  value === undefined ? undefined : JSON.stringify(clean(value));
const show = (value: string | string[] | undefined) =>
  [value ?? ""].flat().filter(Boolean).join(", ") || "(empty)";

function pick(fields: Edits, keep: (key: FieldKey) => boolean): Edits {
  return Object.fromEntries(
    Object.entries(fields).filter(([key]) => keep(key as FieldKey)),
  );
}

function unsaved(entry: Entry): FieldKey[] {
  return keysOf(entry.drafts).filter(
    (key) => wire(entry.drafts[key]) !== wire(entry.record.order[key]),
  );
}

/** Takes a server record without losing edits, and finds edits that collide with it. */
function accept(entry: Entry, incoming: StaffRecord, saved?: Edits): Entry {
  if (incoming.revision < entry.record.revision) return entry;
  const before = entry.record.order;
  const order = { ...incoming.order, id: entry.id };
  const conflicts: FieldKey[] = [];
  const drafts = pick(entry.drafts, (key) => {
    const mine = wire(entry.drafts[key]);
    const theirs = wire(order[key]);
    const sent = wire(entry.sent?.[key]);
    if (mine === theirs) return true;
    // Not an edit, or the server stored its own form of the value just saved.
    if (sent === undefined ? mine === wire(before[key]) : false) return false;
    if (saved && key in saved) return mine !== wire(saved[key]);
    if (
      entry.conflicts.includes(key) ||
      (theirs !== wire(before[key]) && theirs !== sent)
    )
      conflicts.push(key);
    return true;
  });
  return { ...entry, record: { ...incoming, order }, drafts, conflicts };
}

const EMPTY: Draft = { text: "", files: [], uploading: 0 };

const composing = (entry: Entry) =>
  Boolean(entry.offer?.touched || entry.offer?.uploading) ||
  Object.values(entry.compose).some(
    (draft) => draft.text.trim() || draft.files.length || draft.uploading,
  );

/** Removes what was sent and keeps anything written or attached since. */
function sentFrom(draft: Draft, text: string, fileIds: string[]): Draft {
  return {
    ...draft,
    text: draft.text.trim() === text ? "" : draft.text,
    files: draft.files.filter((file) => !fileIds.includes(file.id)),
    request: undefined,
  };
}

/** Clears a message or approval draft whose send was stored although its response was lost. */
function settle(entry: Entry): Entry {
  const compose = { ...entry.compose };
  for (const channel of ["Email", "WhatsApp", "SMS"] as const) {
    const { request: tried } = compose[channel];
    if (
      tried &&
      entry.record.order.msgs.some((message) => message.messageId === tried.id)
    )
      compose[channel] = sentFrom(compose[channel], tried.text, tried.fileIds);
  }
  const asked = entry.offer?.request?.id;
  const { approval, msgs } = entry.record.order;
  const stored =
    asked !== undefined &&
    (approval?.id === asked || msgs.some((message) => message.messageId === asked));
  return { ...entry, compose, offer: stored ? null : entry.offer };
}

const reachesCustomer = (action: Action) =>
  action.type === "retry" ||
  (action.type === "weekly" && action.invite) ||
  action.type === "invite" ||
  action.type === "offer" ||
  (action.type === "send" && action.channel !== "Note");

/** Describes a customer send from the delivery state the server returned. */
function delivery(order: Order, action: Action): string {
  const out = order.msgs.filter((message) => message.dir === "out");
  const id =
    action.type === "retry"
      ? action.messageId
      : action.type === "send" ||
          action.type === "invite" ||
          action.type === "weekly" ||
          action.type === "offer"
        ? action.requestId
        : undefined;
  const message = out.find((m) => id && m.messageId === id) ?? out.at(-1);
  const channel = message?.channel ?? "Message";
  switch (message?.deliveryStatus) {
    case "sent":
      return `${channel} sent.`;
    case "failed":
      return `${channel} was not sent. Retry it from the conversation.`;
    case "unknown":
      return `${channel} delivery is not confirmed.`;
    default:
      return `${channel} saved. Waiting to send.`;
  }
}

async function request(url: string, init: RequestInit, timeout = TIMEOUT) {
  const response = await fetch(url, {
    ...init,
    cache: "no-store",
    signal: AbortSignal.timeout(timeout),
  });
  const body = (await response.json().catch(() => null)) as {
    error?: unknown;
    record?: StaffRecord;
    records?: StaffRecord[];
    role?: Role;
    file?: Attachment;
  } | null;
  return { response, body };
}

async function patch(role: Role, record: StaffRecord, action: Action): Promise<Reply> {
  const lost = {
    kind: "unknown",
    message: "Could not confirm the save. Checking the latest version.",
  } as const;
  try {
    const { response, body } = await request(ENDPOINT, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "X-Pipeline-Role": role },
      body: JSON.stringify({
        docketId: record.docketId,
        revision: record.revision,
        action,
      }),
    });
    if (response.ok)
      return body?.record?.docketId === record.docketId
        ? { kind: "saved", record: body.record }
        : lost;
    if (response.status === 409)
      return {
        kind: "conflict",
        message:
          "A team member updated this order first. Loading the latest version. Check it, then try again.",
      };
    if (response.status >= 500) return lost;
    return {
      kind: "rejected",
      message:
        typeof body?.error === "string" && body.error
          ? body.error
          : "The change was not accepted.",
    };
  } catch {
    return lost;
  }
}

/** Uploads one file and returns it, or the reason it was refused. */
async function upload(
  role: Role,
  docketId: string,
  file: File,
): Promise<Attachment | string> {
  const form = new FormData();
  form.set("docketId", docketId);
  form.set("file", file);
  try {
    const { response, body } = await request(
      FILES_ENDPOINT,
      { method: "POST", headers: { "X-Pipeline-Role": role }, body: form },
      UPLOAD_TIMEOUT,
    );
    if (response.ok && body?.file?.id) return body.file;
    if (typeof body?.error === "string" && body.error) return body.error;
    if (response.status === 413) return "The file is too large.";
  } catch {
    // Reported below with every other failure.
  }
  return "The upload failed. Try again.";
}

/** Holds server records, unsaved work and one ordered write queue per docket. */
class Session {
  private state: State;
  private listeners = new Set<() => void>();
  private queues = new Map<string, Promise<unknown>>();
  private timers = new Map<string, ReturnType<typeof setTimeout>>();
  private loading = false;
  private loadAgain = false;

  constructor(initial: StaffSnapshot, now: number) {
    this.state = {
      entries: initial.records.map((record, index) =>
        this.entry(record, index + 1),
      ),
      role: initial.role,
      now,
      selected: null,
      status: "",
      failed: false,
    };
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  snapshot = () => this.state;

  private entry(record: StaffRecord, id: number): Entry {
    return {
      id,
      docketId: record.docketId,
      record: { ...record, order: { ...record.order, id } },
      drafts: {},
      sent: null,
      saving: false,
      busy: false,
      stale: false,
      conflicts: [],
      error: "",
      compose: { Email: EMPTY, WhatsApp: EMPTY, SMS: EMPTY, Note: EMPTY },
      offer: null,
      invite: null,
    };
  }

  private set(change: Partial<State>) {
    this.state = { ...this.state, ...change };
    this.listeners.forEach((listener) => listener());
  }

  private find(docketId: string) {
    return this.state.entries.find((entry) => entry.docketId === docketId);
  }

  private byId(id: number) {
    return this.state.entries.find((entry) => entry.id === id);
  }

  private update(docketId: string, change: (entry: Entry) => Partial<Entry>) {
    this.set({
      entries: this.state.entries.map((entry) =>
        entry.docketId === docketId ? { ...entry, ...change(entry) } : entry,
      ),
    });
  }

  private say(status: string, failed = false) {
    this.set({ status, failed });
  }

  private enqueue<T>(docketId: string, task: () => Promise<T>): Promise<T> {
    const next = (this.queues.get(docketId) ?? Promise.resolve()).then(task);
    this.queues.set(
      docketId,
      next.catch(() => undefined),
    );
    return next;
  }

  private schedule(docketId: string, delay = EDIT_DELAY) {
    clearTimeout(this.timers.get(docketId));
    this.timers.set(
      docketId,
      setTimeout(() => {
        this.timers.delete(docketId);
        void this.enqueue(docketId, () => this.save(docketId));
      }, delay),
    );
  }

  tick = () => this.set({ now: Date.now() });
  dismiss = () => this.say("");

  hasUnsaved = () =>
    this.state.entries.some(
      (entry) =>
        entry.saving ||
        entry.busy ||
        composing(entry) ||
        unsaved(entry).length > 0,
    );

  flush = () => {
    for (const docketId of [...this.timers.keys()]) this.schedule(docketId, 0);
  };

  open = (id: number) => {
    const entry = this.byId(id);
    if (!entry) return;
    this.set({ selected: id, status: "", failed: false });
    const { reviewed, unread, archived } = entry.record.order;
    if (archived === null && (!reviewed || unread > 0))
      void this.act(id, { type: "read" });
  };

  /** Opens the record an alert link points to, or says why it cannot. */
  focus = (docketId: string) => {
    const entry = this.find(docketId.toLowerCase());
    if (entry) this.open(entry.id);
    else
      this.say(
        "The linked record was removed or is not available to this account.",
        true,
      );
  };

  close = () => {
    const entry = this.state.entries.find((e) => e.id === this.state.selected);
    this.set({ selected: null, status: "", failed: false });
    if (!entry) return;
    const keep = unsaved(entry);
    this.update(entry.docketId, (e) => ({
      drafts: pick(
        e.drafts,
        (key) => keep.includes(key) || e.sent?.[key] !== undefined,
      ),
    }));
    if (this.timers.has(entry.docketId)) this.schedule(entry.docketId, 0);
  };

  private draft(
    docketId: string,
    channel: Channel,
    change: (draft: Draft) => Partial<Draft>,
  ) {
    this.update(docketId, ({ compose }) => ({
      compose: {
        ...compose,
        [channel]: { ...compose[channel], ...change(compose[channel]) },
      },
    }));
  }

  write = (id: number, channel: Channel, text: string) => {
    const entry = this.byId(id);
    if (entry) this.draft(entry.docketId, channel, () => ({ text }));
  };

  detach = (id: number, channel: Channel, fileId: string) => {
    const entry = this.byId(id);
    if (entry)
      this.draft(entry.docketId, channel, ({ files }) => ({
        files: files.filter((file) => file.id !== fileId),
      }));
  };

  attach = async (id: number, channel: CustomerChannel, picked: File[]) => {
    const entry = this.byId(id);
    if (!entry || !picked.length) return;
    const { docketId } = entry;
    const draft = entry.compose[channel];
    if (draft.files.length + draft.uploading + picked.length > MAX_ATTACHED)
      return this.say(`Attach up to ${MAX_ATTACHED} files per message.`, true);
    this.say("");
    this.draft(docketId, channel, ({ uploading }) => ({
      uploading: uploading + picked.length,
    }));
    const failures: string[] = [];
    for (const file of picked) {
      const result = await upload(this.state.role, docketId, file);
      if (typeof result === "string") failures.push(`${file.name}: ${result}`);
      this.draft(docketId, channel, ({ files, uploading }) => ({
        uploading: uploading - 1,
        files: typeof result === "string" ? files : [...files, result],
      }));
    }
    if (failures.length) this.say(failures.join(" "), true);
  };

  send = (id: number, channel: Channel): Promise<boolean> => {
    const entry = this.byId(id);
    if (!entry) return Promise.resolve(false);
    const draft = entry.compose[channel];
    const text = draft.text.trim();
    if (channel === "Note") return this.act(id, { type: "send", channel, text });
    if (channel === "SMS" && (!canText(view(entry)) || text.length > SMS_MAX)) {
      this.say(
        text.length > SMS_MAX
          ? `Keep SMS messages to ${SMS_MAX} characters.`
          : "SMS is not available for this order.",
        true,
      );
      return Promise.resolve(false);
    }
    if (draft.uploading) {
      this.say("Wait for the upload to finish.", true);
      return Promise.resolve(false);
    }
    const fileIds = draft.files.map((file) => file.id);
    const tried =
      draft.request?.text === text &&
      draft.request.fileIds.join() === fileIds.join()
        ? draft.request
        : { id: crypto.randomUUID(), text, fileIds };
    this.draft(entry.docketId, channel, () => ({ request: tried }));
    return this.act(id, {
      type: "send",
      channel,
      text,
      requestId: tried.id,
      ...(fileIds.length ? { fileIds } : {}),
    });
  };

  editOffer = (id: number, change: OfferChange | null) => {
    const entry = this.byId(id);
    if (entry)
      this.update(entry.docketId, (e) => ({
        offer: change && { ...(e.offer ?? startOffer(view(e))), ...change },
      }));
  };

  offerPhoto = async (id: number, file: File) => {
    const entry = this.byId(id);
    if (!entry?.offer || entry.offer.uploading) return;
    const { docketId } = entry;
    const change = (fields: Partial<OfferDraft>) =>
      this.update(docketId, ({ offer }) => ({
        offer: offer && { ...offer, ...fields },
      }));
    this.say("");
    change({ uploading: true });
    const result = await upload(this.state.role, docketId, file);
    if (typeof result === "string") {
      change({ uploading: false });
      this.say(`${file.name}: ${result}`, true);
    } else change({ uploading: false, touched: true, photo: result });
  };

  sendOffer = (id: number, channel: CustomerChannel): Promise<boolean> => {
    const entry = this.byId(id);
    if (!entry?.offer) return Promise.resolve(false);
    const offer = readOffer(entry.offer, Date.now());
    if (typeof offer === "string") {
      this.say(offer, true);
      return Promise.resolve(false);
    }
    const key = JSON.stringify([channel, offer]);
    const { request: last } = entry.offer;
    const tried = last?.key === key ? last : { id: crypto.randomUUID(), key };
    this.update(entry.docketId, (e) => ({
      offer: e.offer && { ...e.offer, request: tried },
    }));
    return this.act(id, { type: "offer", channel, requestId: tried.id, offer });
  };

  invite = (id: number, channel: CustomerChannel): Promise<boolean> => {
    const entry = this.byId(id);
    if (!entry) return Promise.resolve(false);
    const tried =
      entry.invite?.channel === channel
        ? entry.invite
        : { id: crypto.randomUUID(), channel };
    this.update(entry.docketId, () => ({ invite: tried }));
    return this.act(id, { type: "invite", channel, requestId: tried.id });
  };

  /** Resolves true once the server has stored the action. */
  act = async (id: number, action: Action): Promise<boolean> => {
    const entry = this.byId(id);
    if (!entry) return false;
    const { docketId } = entry;
    if (action.type === "edit") {
      this.update(docketId, (e) => ({
        drafts: { ...e.drafts, ...action.fields },
      }));
      this.schedule(docketId);
      return true;
    }
    const reading = action.type === "read";
    if (!reading) {
      if (entry.busy) {
        this.say("Still saving the last change.", true);
        return false;
      }
      // The server decides. This gives an immediate reason for a change it would refuse.
      const order = view(entry);
      const expected = applyAction(order, action, this.state.role, Date.now());
      if (expected.order === order) {
        this.say(expected.status, true);
        return false;
      }
      this.set({ status: "", failed: false });
      this.update(docketId, () => ({ busy: true }));
    }
    const saved = await this.enqueue(docketId, () =>
      this.perform(docketId, action),
    );
    if (!reading) this.update(docketId, () => ({ busy: false }));
    return saved;
  };

  private async perform(docketId: string, action: Action): Promise<boolean> {
    // Reading and restoring do not depend on edits, and edits need a restored order.
    const alone = action.type === "read" || action.type === "restore";
    if (!alone && !(await this.save(docketId, true))) {
      this.say(
        "Your order edits are not saved yet, so this change was not made.",
        true,
      );
      return false;
    }
    const entry = this.find(docketId);
    if (!entry) return false;
    if (entry.stale) {
      this.say("Loading the latest version. Try again in a moment.", true);
      void this.reload();
      return false;
    }
    const reply = await patch(this.state.role, entry.record, action);
    if (reply.kind !== "saved") {
      // Nobody asked for the automatic read, so it only triggers the reload.
      if (action.type !== "read")
        this.say(
          reply.kind === "unknown" && reachesCustomer(action)
            ? "Could not confirm whether the message was sent. Checking the latest version."
            : reply.message,
          true,
        );
      if (reply.kind !== "rejected") {
        this.update(docketId, () => ({ stale: true }));
        void this.reload();
      }
      return false;
    }
    const status = reachesCustomer(action)
      ? delivery(reply.record.order, action)
      : applyAction(entry.record.order, action, this.state.role, Date.now())
          .status;
    this.update(docketId, (e) => accept(e, reply.record));
    if (action.type === "send")
      this.draft(docketId, action.channel, (draft) =>
        sentFrom(draft, action.text, action.fileIds ?? []),
      );
    if (action.type === "offer")
      this.update(docketId, ({ offer }) => ({
        offer: offer?.request?.id === action.requestId ? null : offer,
      }));
    if (action.type === "invite") this.update(docketId, () => ({ invite: null }));
    const { selected } = this.state;
    this.set({
      now: Date.now(),
      selected:
        action.type === "archive" && selected === entry.id ? null : selected,
      ...(action.type === "read" ? {} : { status, failed: false }),
    });
    const after = this.find(docketId);
    if (action.type === "restore" && after && unsaved(after).length)
      this.schedule(docketId, 0);
    return true;
  }

  /** Sends pending edits as one change. With `all`, repeats until nothing is left. */
  private async save(docketId: string, all = false): Promise<boolean> {
    for (;;) {
      const entry = this.find(docketId);
      if (!entry) return false;
      const keys = unsaved(entry);
      if (!keys.length) {
        if (entry.error) this.update(docketId, () => ({ error: "" }));
        return true;
      }
      if (entry.stale || entry.conflicts.length) return false;
      const fields: Edits = Object.fromEntries(
        keys.map((key) => [key, clean(entry.drafts[key] ?? "")]),
      );
      this.update(docketId, () => ({ saving: true, sent: fields, error: "" }));
      const reply = await patch(this.state.role, entry.record, { type: "edit", fields });
      if (reply.kind === "saved") {
        this.update(docketId, (e) => ({
          ...accept(e, reply.record, fields),
          saving: false,
          sent: null,
        }));
        if (all) continue;
        return true;
      }
      const uncertain = reply.kind === "unknown";
      this.update(docketId, (e) => ({
        saving: false,
        // An unconfirmed save may have landed, so the reload must recognise it.
        sent: uncertain ? e.sent : null,
        stale: reply.kind !== "rejected",
        error: reply.kind === "conflict" ? "" : reply.message,
      }));
      if (this.state.selected !== entry.id)
        this.say(`Edits to ${entry.record.order.name} are not saved.`, true);
      if (reply.kind !== "rejected") void this.reload();
      return false;
    }
  }

  reload = async () => {
    this.loadAgain = true;
    if (this.loading) return;
    this.loading = true;
    try {
      while (this.loadAgain) {
        this.loadAgain = false;
        const { response, body } = await request(ENDPOINT, {});
        if (this.loadAgain) continue;
        if (!response.ok || !Array.isArray(body?.records))
          throw new Error("Snapshot unavailable");
        if (body.role !== this.state.role) {
          this.say(
            "The signed-in staff account changed. Reload the page before continuing.",
            true,
          );
          return;
        }
        this.adopt(body.records);
      }
    } catch {
      this.say("Could not load the latest version. Your work is kept.", true);
    } finally {
      this.loading = false;
    }
  };

  private adopt(records: StaffRecord[]) {
    const incoming = new Map(records.map((r) => [r.docketId, r]));
    const resume: string[] = [];
    const entries: Entry[] = [];
    for (const entry of this.state.entries) {
      const record = incoming.get(entry.docketId);
      incoming.delete(entry.docketId);
      if (!record) {
        // Keep a missing docket only while it still holds someone's work.
        if (
          entry.id === this.state.selected ||
          entry.busy ||
          entry.saving ||
          composing(entry) ||
          unsaved(entry).length
        )
          entries.push({
            ...entry,
            error: "This order is no longer available. Copy anything you need.",
          });
        continue;
      }
      // A background refresh can overlap a write. Let the write response
      // reconcile its own drafts before adopting any subsequent snapshot.
      if (entry.saving || (entry.busy && !entry.stale)) {
        entries.push(entry);
        continue;
      }
      const next = settle(accept(entry, record));
      if (entry.stale) {
        next.stale = false;
        next.sent = null;
        const left = unsaved(next);
        if (!left.length) next.error = "";
        else if (!next.conflicts.length) {
          if (next.record.revision > entry.record.revision) {
            next.error = "";
            resume.push(entry.docketId);
          } else if (!next.error) {
            next.error = "Your edits are not saved. Try again.";
          } else {
            next.error = "Could not save your edits. Try again.";
          }
        } else next.error = "";
      }
      entries.push(next);
    }
    let id = Math.max(0, ...this.state.entries.map((entry) => entry.id));
    for (const record of incoming.values())
      entries.push(this.entry(record, ++id));
    this.set({ entries, now: Date.now() });
    // Nobody else touched the edited fields, so the edits can go on top.
    for (const docketId of resume) this.schedule(docketId, 0);
  }

  retry = (id: number) => {
    const entry = this.byId(id);
    if (!entry) return;
    if (entry.stale) void this.reload();
    else this.schedule(entry.docketId, 0);
  };

  keepMine = (id: number) => {
    const entry = this.byId(id);
    if (!entry) return;
    this.update(entry.docketId, () => ({ conflicts: [] }));
    this.schedule(entry.docketId, 0);
  };

  useSaved = (id: number) => {
    const entry = this.byId(id);
    if (!entry) return;
    this.update(entry.docketId, (e) => ({
      drafts: pick(e.drafts, (key) => !e.conflicts.includes(key)),
      conflicts: [],
    }));
    this.schedule(entry.docketId, 0);
  };
}

function view(entry: Entry): Order {
  return { ...entry.record.order, ...entry.drafts };
}

function saveLine(entry: Entry): string {
  if (entry.saving) return "Saving edits…";
  if (!unsaved(entry).length) return "Edits save automatically.";
  if (entry.stale || entry.conflicts.length || entry.error)
    return "Some edits are not saved.";
  return "Unsaved edits. Saving shortly.";
}

export default function StaffPipeline({
  initial,
  initialTime,
}: {
  initial: StaffSnapshot;
  initialTime: number;
}) {
  const [session] = useState(() => new Session(initial, initialTime));
  const { entries, role, now, selected, status, failed } = useSyncExternalStore(
    session.subscribe,
    session.snapshot,
    session.snapshot,
  );
  const orders = useMemo(() => entries.map(view), [entries]);
  const marks = useMemo(
    () =>
      new Map<number, StaffMark>(
        entries.map((entry) => [
          entry.id,
          {
            review: entry.record.review,
            unsaved: unsaved(entry).length > 0,
            busy: entry.busy,
          },
        ]),
      ),
    [entries],
  );
  const active = entries.find((entry) => entry.id === selected);
  const activeOrder = orders.find((order) => order.id === selected);
  const opener = useRef<number | null>(null);

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") void session.reload();
    };
    const timer = window.setInterval(() => {
      session.tick();
      refresh();
    }, 30_000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    const warn = (event: BeforeUnloadEvent) => {
      if (!session.hasUnsaved()) return;
      session.flush();
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("beforeunload", warn);
      session.flush();
    };
  }, [session]);

  useEffect(() => {
    const url = new URL(window.location.href);
    const focus = url.searchParams.get("focus");
    if (focus === null) return;
    // Cleared first, so a reload does not open the record again.
    url.searchParams.delete("focus");
    window.history.replaceState(
      window.history.state,
      "",
      url.pathname + url.search + url.hash,
    );
    session.focus(focus);
  }, [session]);

  useEffect(() => {
    // A failure stays visible while the drawer that caused it is open.
    if (!status || (failed && selected !== null)) return;
    const timer = window.setTimeout(session.dismiss, 7000);
    return () => window.clearTimeout(timer);
  }, [session, status, failed, selected]);

  useEffect(() => {
    if (selected !== null) {
      opener.current = selected;
    } else if (opener.current !== null) {
      const button = document.querySelector<HTMLElement>(
        `[data-open="${opener.current}"]`,
      );
      (button ?? document.getElementById("archiveToggle"))?.focus();
      opener.current = null;
    }
  }, [selected]);

  const staff: StaffDrawer | null = active
    ? {
        docketId: active.docketId,
        emailBlocked: initial.emailBlocked,
        review: active.record.review,
        drafts: active.compose,
        onDraft: (channel, text) => session.write(active.id, channel, text),
        onAttach: (channel, files) =>
          void session.attach(active.id, channel, files),
        onDetach: (channel, fileId) =>
          session.detach(active.id, channel, fileId),
        onSend: (channel) => void session.send(active.id, channel),
        offer: active.offer,
        onOffer: (change) => session.editOffer(active.id, change),
        onOfferPhoto: (file) => void session.offerPhoto(active.id, file),
        onSendOffer: (channel) => void session.sendOffer(active.id, channel),
        onInvite: (channel) => void session.invite(active.id, channel),
        busy: active.busy,
        saveLine: saveLine(active),
        stale: active.stale,
        error: active.error,
        conflicts: active.conflicts.map((key) => ({
          label: LABELS[key],
          saved: show(active.record.order[key]),
          mine: show(active.drafts[key]),
        })),
        onRetry: () => session.retry(active.id),
        onWeeklyCancelled: session.reload,
        onKeepMine: () => session.keepMine(active.id),
        onUseSaved: () => session.useSaved(active.id),
      }
    : null;

  return (
    <div className="pipeline staff">
      <IconSprite />
      <nav className="staff-links" aria-label="Staff account">
        {role === "Adam" && <Link href="/admin/agents">Manage agents</Link>}
        <button type="button" onClick={async () => {
          const { error } = await createBrowserSupabaseClient().auth.signOut({ scope: "local" });
          if (error) window.alert("Sign out failed. Please try again.");
          else window.location.replace("/agent/login");
        }}>Sign out</button>
      </nav>
      {initial.comms && <HeldMessages role={role} onResolved={session.reload} />}
      <Board
        orders={orders}
        role={role}
        now={now}
        status={status}
        staff={marks}
        onOpen={session.open}
        onAction={session.act}
      />
      {active && activeOrder && staff && (
        <Drawer
          key={active.id}
          order={activeOrder}
          role={role}
          now={now}
          status={status}
          staff={staff}
          onAction={(action) => void session.act(active.id, action)}
          onClose={session.close}
        />
      )}
    </div>
  );
}
