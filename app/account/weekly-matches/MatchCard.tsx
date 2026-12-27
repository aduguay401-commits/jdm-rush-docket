"use client";

import { useState } from "react";
import {
  SUPPORT_EMAIL,
  formatCad,
  formatDate,
  formatKm,
  type PremiumMatch,
} from "./premium";
import { bodyText, card, primaryButton, secondaryButton } from "./styles";

export function MatchCard({
  match,
  busy,
  ready,
  onFavourite,
  onReady,
}: {
  match: PremiumMatch;
  busy: string | null;
  ready: boolean;
  onFavourite: () => void;
  onReady: () => void;
}) {
  const [photoFailed, setPhotoFailed] = useState(false);
  const { vehicle, reference } = match;
  const title = [vehicle.year, vehicle.make, vehicle.model, vehicle.trim]
    .filter(Boolean)
    .join(" ");
  const specs = [
    vehicle.km != null ? formatKm(vehicle.km) : null,
    vehicle.colour,
  ]
    .filter(Boolean)
    .join(" · ");
  const enquiry = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`Enquiry: ${title} (${reference})`)}&body=${encodeURIComponent(
    `Hi JDM Rush,\n\nI'd like to know more about this car.\n\n${title}\nReference: ${reference}\n`,
  )}`;

  return (
    <article className={`${card} flex min-w-0 flex-col`} aria-label={title}>
      {!photoFailed && !match.id.startsWith("trial-") && (
        // Session-protected photo route, so the Next image optimizer can't fetch it.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={`/api/premium/photo/${encodeURIComponent(match.id)}`}
          alt={title}
          loading="lazy"
          onError={() => setPhotoFailed(true)}
          className="aspect-[4/3] w-full bg-[#0a0a0a] object-cover"
        />
      )}

      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-start justify-between gap-3">
          <h3 className="min-w-0 break-words text-[18px] font-black leading-tight text-white">
            {title}
          </h3>
          <button
            type="button"
            aria-label={`Save ${title}`}
            aria-pressed={match.favourite}
            disabled={busy !== null}
            onClick={onFavourite}
            className={`-mr-2 -mt-2 flex h-11 w-11 shrink-0 items-center justify-center transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#E55125] disabled:cursor-not-allowed ${
              busy === `favourite:${match.id}` ? "opacity-40" : ""
            } ${match.favourite ? "text-[#E55125]" : "text-white/50 hover:text-white"}`}
          >
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill={match.favourite ? "currentColor" : "none"}
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinejoin="round"
              aria-hidden
            >
              <path d="M12 20.5S3.5 15.6 3.5 9.4A4.6 4.6 0 0 1 12 7a4.6 4.6 0 0 1 8.5 2.4c0 6.2-8.5 11.1-8.5 11.1z" />
            </svg>
          </button>
        </div>

        {specs && <p className={`${bodyText} mt-1`}>{specs}</p>}
        <p className="mt-4 text-[20px] font-black leading-tight text-white">
          {formatCad(vehicle.deliveredCad)}
        </p>
        <p className={`${bodyText} mt-1`}>
          Estimated, delivered to {vehicle.destination}
        </p>
        <p className="mb-5 mt-3 break-words text-[12px] leading-relaxed text-white/50">
          {[formatDate(match.occurred_at), `Ref ${reference}`]
            .filter(Boolean)
            .join(" · ")}
        </p>

        <div className="mt-auto grid gap-3">
          {ready ? (
            <p className="flex min-h-12 items-center text-[13px] font-bold text-emerald-300">
              Thanks. The JDM Rush team will follow up.
            </p>
          ) : (
            <button
              type="button"
              disabled={busy !== null}
              onClick={onReady}
              className={primaryButton}
            >
              {busy === `ready:${match.id}`
                ? "Sending…"
                : "I'm ready to buy now"}
            </button>
          )}
          <a href={enquiry} className={secondaryButton}>
            Enquire
          </a>
        </div>
      </div>
    </article>
  );
}
