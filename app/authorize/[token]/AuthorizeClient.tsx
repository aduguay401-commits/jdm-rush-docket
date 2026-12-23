"use client";

import { useEffect, useRef, useState } from "react";

import type { Offer } from "@/lib/pipeline/types";

import styles from "./authorize.module.css";

type Decision = "authorized" | "declined";

type AuthorizeClientProps = {
  token: string;
  id: string;
  vehicle: string;
  identifier: string;
  method: Offer["method"];
  price: string;
  hasPhoto: boolean;
  expires: string | null;
};

const UNCONFIRMED =
  "We couldn't confirm that your response was recorded. Check your connection and try again, or contact us.";

export function AuthorizeClient({
  token,
  id,
  vehicle,
  identifier,
  method,
  price,
  hasPhoto,
  expires,
}: AuthorizeClientProps) {
  const [pending, setPending] = useState<Decision | null>(null);
  const [decided, setDecided] = useState<Decision | null>(null);
  const [error, setError] = useState("");
  const [photoFailed, setPhotoFailed] = useState(false);
  const locked = useRef(false);
  const resultRef = useRef<HTMLHeadingElement>(null);

  const auction = method === "auction";
  const endpoint = `/api/customer/authorization/${encodeURIComponent(token)}`;

  useEffect(() => {
    if (decided) resultRef.current?.focus();
  }, [decided]);

  async function decide(decision: Decision) {
    // The ref blocks a second tap that lands before the disabled state renders.
    if (locked.current) return;
    locked.current = true;
    setPending(decision);
    setError("");

    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, decision }),
        cache: "no-store",
        referrerPolicy: "no-referrer",
      });
      const result = (await response.json()) as { ok?: boolean; error?: string } | null;

      if (response.ok && result?.ok === true) {
        setDecided(decision);
        return;
      }
      setError(result?.error || UNCONFIRMED);
    } catch {
      setError(UNCONFIRMED);
    }

    locked.current = false;
    setPending(null);
  }

  if (decided) {
    const authorized = decided === "authorized";
    return (
      <section className={styles.panel}>
        <p className={styles.eyebrow}>Response recorded</p>
        <h1 className={styles.title} ref={resultRef} tabIndex={-1}>
          {authorized ? (auction ? "Bid authorized" : "Purchase authorized") : "Offer declined"}
        </h1>
        <p className={styles.copy}>
          {!authorized
            ? `You declined the offer for ${vehicle}. We will not proceed with it.`
            : auction
              ? `You authorized JDM Rush Imports to bid up to ${price} on ${vehicle}.`
              : `You authorized JDM Rush Imports to purchase ${vehicle} for ${price}.`}
        </p>
        <p className={styles.contact}>
          We will follow up in our conversation. You can close this page.
        </p>
      </section>
    );
  }

  return (
    <article className={styles.panel} aria-busy={pending !== null}>
      <p className={styles.eyebrow}>Your approval is requested</p>
      <h1 className={styles.title}>{vehicle}</h1>

      {hasPhoto &&
        (photoFailed ? (
          <p className={styles.photoError}>The photo could not be loaded.</p>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            className={styles.photo}
            src={`${endpoint}/photo`}
            alt={vehicle}
            referrerPolicy="no-referrer"
            ref={(node) => {
              // Catches a load failure that happened before hydration.
              if (node?.complete && node.naturalWidth === 0) setPhotoFailed(true);
            }}
            onError={() => setPhotoFailed(true)}
          />
        ))}

      <dl className={styles.details}>
        <div className={styles.price}>
          <dt>{auction ? "Maximum bid" : "Fixed dealer price"}</dt>
          <dd>{price}</dd>
        </div>
        <div>
          <dt>Method</dt>
          <dd>{auction ? "Auction" : "Dealer"}</dd>
        </div>
        <div>
          <dt>Vehicle identifier</dt>
          <dd>{identifier}</dd>
        </div>
        {expires && (
          <div>
            <dt>Respond by</dt>
            <dd>{expires}</dd>
          </div>
        )}
      </dl>

      <p className={styles.copy}>
        {auction
          ? `By selecting Authorize Bid, you allow JDM Rush Imports to bid up to ${price} on this vehicle.`
          : `By selecting Authorize Purchase, you allow JDM Rush Imports to purchase this vehicle for ${price}.`}
      </p>

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}

      <div className={styles.actions}>
        <button
          type="button"
          className={styles.primary}
          disabled={pending !== null}
          onClick={() => decide("authorized")}
        >
          {pending === "authorized"
            ? "Submitting…"
            : auction
              ? "Authorize Bid"
              : "Authorize Purchase"}
        </button>
        <button
          type="button"
          className={styles.secondary}
          disabled={pending !== null}
          onClick={() => decide("declined")}
        >
          {pending === "declined" ? "Submitting…" : "Decline"}
        </button>
      </div>
    </article>
  );
}
