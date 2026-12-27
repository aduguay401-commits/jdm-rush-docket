"use client";

import { useLayoutEffect, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { parseOffer } from "@/lib/pipeline/purchaseRules";
import { ago } from "@/lib/pipeline/time";
import type {
  Approval,
  Attachment,
  Channel,
  Message,
  Offer,
  Order,
} from "@/lib/pipeline/types";
import { Icon } from "./Icons";

/** Channels that carry attachments, offers and agreements. SMS is text only. */
export type CustomerChannel = Exclude<Channel, "Note" | "SMS">;

/** An approval request being written. Values stay as typed until it is sent. */
export interface OfferDraft {
  open: boolean;
  /** Someone changed it, so it must not be dropped without asking. */
  touched: boolean;
  vehicle: string;
  identifier: string;
  method: "" | Offer["method"];
  jpy: string;
  /** Local date and time from the browser input. */
  expires: string;
  photo: Attachment | null;
  uploading: boolean;
}

export type OfferChange = Partial<Omit<OfferDraft, "uploading">>;

const PHOTO = /^image\/(jpeg|png)$/;
const yen = (jpy: number) => `¥${jpy.toLocaleString("en-CA")} JPY`;
const priceLabel = (method: Offer["method"]) =>
  method === "auction" ? "Maximum bid" : "Fixed dealer price";
const localTime = (iso: string) =>
  new Date(iso).toLocaleString("en-CA", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });

/** Only the same vehicle can reuse a JPY quote. Landed budgets are CAD. */
export function startOffer(order: Order): OfferDraft {
  const prior = order.approval;
  const previous = prior && prior.vehicle === order.selected &&
    prior.status !== "lost" && prior.status !== "superseded" ? prior : undefined;
  return {
    open: true,
    touched: false,
    vehicle: order.selected.trim() || order.vehicle.trim(),
    identifier: previous?.identifier ?? "",
    method: previous?.method ?? "",
    jpy: previous ? String(previous.jpy) : "",
    expires: "",
    photo: null,
    uploading: false,
  };
}

/** Returns the exact offer to send, or what still needs fixing. */
export function readOffer(draft: OfferDraft, now: number): Offer | string {
  if (draft.uploading) return "Wait for the photo to finish uploading.";
  if (!draft.vehicle.trim()) return "Enter the exact vehicle.";
  if (!draft.identifier.trim()) return "Enter the vehicle identifier.";
  if (!draft.method) return "Choose auction or dealer.";
  const digits = draft.jpy.trim().replace(/^¥\s*/, "");
  if (!/^(\d+|\d{1,3}(,\d{3})+)$/.test(digits))
    return "Enter the JPY amount as a whole number.";
  const expiry = draft.expires ? new Date(draft.expires).getTime() : null;
  if (expiry !== null && !(expiry > now))
    return "Choose an expiry in the future, or leave it empty.";
  return (
    parseOffer(
      {
        vehicle: draft.vehicle,
        identifier: draft.identifier,
        method: draft.method,
        jpy: Number(digits.replaceAll(",", "")),
        ...(draft.photo ? { photoId: draft.photo.id } : {}),
        ...(expiry !== null ? { expiresAt: new Date(expiry).toISOString() } : {}),
      },
      now,
    ) ?? "Check the vehicle, identifier and amount."
  );
}

export function approvalState(
  approval: Approval,
  now: number,
): { label: string; tone: "ok" | "wait" | "bad" } {
  switch (approval.status) {
    case "authorized":
      return { label: "Authorized", tone: "ok" };
    case "declined":
      return { label: "Declined", tone: "bad" };
    case "lost":
      return { label: "Auction lost", tone: "wait" };
    case "superseded":
      return { label: "No longer valid", tone: "wait" };
    case "pending":
      return approval.expiresAt && Date.parse(approval.expiresAt) <= now
        ? { label: "Link expired", tone: "bad" }
        : { label: "Awaiting customer", tone: "wait" };
  }
}

function Terms({ offer }: { offer: Offer }) {
  return (
    <dl className="terms">
      <dt>Vehicle</dt>
      <dd>{offer.vehicle}</dd>
      <dt>Identifier</dt>
      <dd>{offer.identifier}</dd>
      <dt>Method</dt>
      <dd>{offer.method === "auction" ? "Auction" : "Dealer"}</dd>
      <dt>{priceLabel(offer.method)}</dt>
      <dd>
        <strong>{yen(offer.jpy)}</strong>
      </dd>
      {offer.expiresAt && (
        <>
          <dt>Respond by</dt>
          <dd>{localTime(offer.expiresAt)}</dd>
        </>
      )}
    </dl>
  );
}

interface ApprovalStepProps {
  order: Order;
  now: number;
  busy: boolean;
  thumb: (file: Attachment) => ReactNode;
  onLost: (approvalId: string) => void;
}

export function ApprovalStep({
  order,
  now,
  busy,
  thumb,
  onLost,
}: ApprovalStepProps) {
  const { approval } = order;
  if (!approval) return null;
  const { label, tone } = approvalState(approval, now);
  const live = approval.status === "pending" || approval.status === "authorized";
  return (
    <div className="step">
      <div className="line">
        <strong>Customer approval</strong>
        <span className={`state ${tone}`}>
          {tone === "ok" && <Icon name="check" />}
          {label}
        </span>
      </div>
      {approval.photoId && (
        <div className="offer-photo" key={approval.photoId}>
          {thumb({
            id: approval.photoId,
            name: "",
            size: 0,
            mime: "image/jpeg",
          })}
        </div>
      )}
      <Terms offer={approval} />
      <p className="mut">
        Requested {ago(approval.requestedAt, now)}
        {approval.decidedAt !== undefined &&
          ` · Customer responded ${ago(approval.decidedAt, now)}`}
      </p>
      {live && order.stage === 3 && (
        <p className="mut">
          Changing the selected vehicle, name, email or phone cancels this
          approval.
        </p>
      )}
      {order.purchases &&
        approval.status === "authorized" &&
        approval.method === "auction" &&
        order.stage === 3 &&
        order.archived === null && (
          <div className="acts">
            <button
              type="button"
              disabled={busy}
              onClick={() => onLost(approval.id)}
            >
              Mark auction lost
            </button>
          </div>
        )}
    </div>
  );
}

interface InviteProps {
  channel: CustomerChannel;
  busy: boolean;
  onInvite: (channel: CustomerChannel) => void;
}

export function InviteControls({ channel, busy, onInvite }: InviteProps) {
  const [picked, setPicked] = useState<CustomerChannel | null>(null);
  const through = picked ?? channel;
  return (
    <div className="acts invite">
      <select
        aria-label="Send agreement through"
        value={through}
        disabled={busy}
        onChange={(event) => setPicked(event.target.value as CustomerChannel)}
      >
        <option>WhatsApp</option>
        <option>Email</option>
      </select>
      <button type="button" disabled={busy} onClick={() => onInvite(through)}>
        Send agreement + deposit instructions
      </button>
    </div>
  );
}

interface OfferFormProps {
  order: Order;
  draft: OfferDraft;
  channel: CustomerChannel;
  busy: boolean;
  thumb: (file: Attachment) => ReactNode;
  onChannel: (channel: CustomerChannel) => void;
  /** Null discards the draft. */
  onChange: (change: OfferChange | null) => void;
  onPhoto: (file: File) => void;
  onSend: () => void;
}

function photosIn(msgs: Message[], chosen: Attachment | null): Attachment[] {
  const photos = new Map<string, Attachment>();
  if (chosen) photos.set(chosen.id, chosen);
  for (const message of [...msgs].sort((a, b) => b.at - a.at))
    for (const file of message.files ?? [])
      if (PHOTO.test(file.mime)) photos.set(file.id, file);
  return [...photos.values()];
}

/** Takes the composer's place while an approval request is written and reviewed. */
export function OfferForm({
  order,
  draft,
  channel,
  busy,
  thumb,
  onChannel,
  onChange,
  onPhoto,
  onSend,
}: OfferFormProps) {
  const [review, setReview] = useState<Offer | null>(null);
  const [problem, setProblem] = useState("");
  const reviewedAt = useRef(0);
  const vehicleRef = useRef<HTMLInputElement>(null);
  const reviewRef = useRef<HTMLDivElement>(null);
  const photoRef = useRef<HTMLInputElement>(null);
  const active = order.stage === 3 && order.archived === null;
  const replaced =
    order.approval?.status === "authorized"
      ? "current authorization"
      : order.approval?.status === "pending"
        ? "request the customer has now"
        : "";

  useLayoutEffect(() => {
    (review ? reviewRef : vehicleRef).current?.focus();
  }, [review]);

  function change(fields: OfferChange) {
    setProblem("");
    const changedVehicle = fields.vehicle !== undefined || fields.identifier !== undefined;
    onChange({
      ...(changedVehicle ? { photo: null } : {}),
      ...(changedVehicle || fields.method !== undefined ? { jpy: "" } : {}),
      ...fields,
      touched: true,
    });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (review) return;
    const offer = readOffer(draft, Date.now());
    if (typeof offer === "string") return setProblem(offer);
    setProblem("");
    reviewedAt.current = event.timeStamp;
    setReview(offer);
  }

  return (
    <form id="offer" noValidate onSubmit={submit}>
      <div className="line">
        <strong>{review ? "Review before sending" : "Request approval"}</strong>
        <select
          aria-label="Send approval request through"
          value={channel}
          disabled={busy}
          onChange={(event) => onChannel(event.target.value as CustomerChannel)}
        >
          <option>WhatsApp</option>
          <option>Email</option>
        </select>
      </div>
      {review ? (
        <div
          ref={reviewRef}
          tabIndex={-1}
          role="group"
          aria-label="Approval request to send"
          className="offer-review"
        >
          {draft.photo && (
            <div className="offer-photo">{thumb(draft.photo)}</div>
          )}
          <Terms offer={review} />
          <p className="mut">
            {order.name} receives a private link to authorize or decline.
            {order.rush && " Sending pauses Rush."}
          </p>
          {replaced && <p className="warn">This replaces the {replaced}.</p>}
        </div>
      ) : (
        <fieldset className="fields" disabled={busy}>
          <label className="wide">
            Exact vehicle
            <input
              ref={vehicleRef}
              value={draft.vehicle}
              maxLength={500}
              onChange={(event) => change({ vehicle: event.target.value })}
            />
          </label>
          <label className="wide">
            Vehicle identifier
            <input
              value={draft.identifier}
              maxLength={200}
              placeholder="Chassis, lot or stock number"
              onChange={(event) => change({ identifier: event.target.value })}
            />
          </label>
          <label>
            Method
            <select
              value={draft.method}
              onChange={(event) =>
                change({ method: event.target.value as OfferDraft["method"] })
              }
            >
              <option value="">Choose…</option>
              <option value="auction">Auction</option>
              <option value="dealer">Dealer</option>
            </select>
          </label>
          <label>
            {draft.method ? priceLabel(draft.method) : "Amount"} (JPY)
            <input
              inputMode="numeric"
              autoComplete="off"
              value={draft.jpy}
              maxLength={20}
              onChange={(event) => change({ jpy: event.target.value })}
            />
          </label>
          <label className="wide">
            Expires (optional, your local time)
            <input
              type="datetime-local"
              value={draft.expires}
              onChange={(event) => change({ expires: event.target.value })}
            />
          </label>
          <div className="wide" role="group" aria-label="Photo (optional)">
            <span className="mut">Photo (optional)</span>
            <div className="photos">
              {photosIn(order.msgs, draft.photo).map((file) => {
                const chosen = draft.photo?.id === file.id;
                return (
                  <button
                    key={file.id}
                    type="button"
                    aria-pressed={chosen}
                    aria-label={`Use ${file.name}`}
                    title={file.name}
                    disabled={draft.uploading}
                    onClick={() => change({ photo: chosen ? null : file })}
                  >
                    {thumb(file)}
                    {chosen && <Icon name="check" />}
                  </button>
                );
              })}
              <input
                ref={photoRef}
                type="file"
                accept=".jpg,.jpeg,.png"
                hidden
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (!file) return;
                  if (!PHOTO.test(file.type))
                    return setProblem("Choose a JPEG or PNG photo.");
                  setProblem("");
                  onPhoto(file);
                }}
              />
              <button
                type="button"
                className="add"
                title="JPEG or PNG, up to 3 MB."
                disabled={draft.uploading}
                onClick={() => photoRef.current?.click()}
              >
                <Icon name="plus" />
                {draft.uploading ? "Uploading…" : "Upload"}
              </button>
            </div>
          </div>
        </fieldset>
      )}
      {(problem || !active) && (
        <p className="warn" role="alert">
          <Icon name="alert" />
          {problem || "Approval requests need an Active Order."}
        </p>
      )}
      <div className="line">
        {review ? (
          <button
            key="edit"
            type="button"
            disabled={busy}
            onClick={() => setReview(null)}
          >
            Edit
          </button>
        ) : (
          <span className="acts">
            <button
              key="back"
              type="button"
              onClick={() =>
                onChange(
                  draft.touched || draft.uploading ? { open: false } : null,
                )
              }
            >
              Back to message
            </button>
            {draft.touched && (
              <button
                key="discard"
                type="button"
                disabled={busy || draft.uploading}
                onClick={() => onChange(null)}
              >
                Discard
              </button>
            )}
          </span>
        )}
        {review ? (
          <button
            key="send"
            type="button"
            className="primary"
            disabled={busy || !active}
            onClick={(event) => {
              // The second click of a double click on Review must not send.
              if (event.timeStamp - reviewedAt.current > 600) onSend();
            }}
          >
            <Icon name="send" />
            Send {channel} request
          </button>
        ) : (
          <button
            key="review"
            className="primary"
            disabled={busy || draft.uploading || !active}
          >
            Review
          </button>
        )}
      </div>
    </form>
  );
}
