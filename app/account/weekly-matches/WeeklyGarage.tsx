"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { EmptyState, StatusPill } from "@/app/account/_components/garage-ui";
import { BillingSummary } from "./BillingSummary";
import { MatchCard } from "./MatchCard";
import { SearchCard } from "./SearchCard";
import { SearchForm } from "./SearchForm";
import {
  errorMessage,
  request,
  searchSummary,
  searchTitle,
  type Criteria,
  type PremiumAction,
  type PremiumData,
} from "./premium";
import {
  bodyText,
  card,
  eyebrow,
  primaryButton,
  quietButton,
  secondaryButton,
  sectionTitle,
} from "./styles";

const PAGE_SIZE = 12;

type Editor =
  | { mode: "create"; key: string; initial?: Criteria }
  | { mode: "edit"; id: string };

export default function WeeklyGarage() {
  const [data, setData] = useState<PremiumData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ error: boolean; text: string } | null>(
    null,
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [savedOnly, setSavedOnly] = useState(false);
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [readyIds, setReadyIds] = useState<string[]>([]);
  const latestLoad = useRef(0);

  const load = useCallback(async () => {
    const current = ++latestLoad.current;
    try {
      const next = await request<PremiumData>("/api/premium");
      if (current !== latestLoad.current) return;
      setData(next);
      setLoadError(null);
    } catch (error) {
      if (current === latestLoad.current) setLoadError(errorMessage(error));
    }
  }, []);

  useEffect(() => {
    void load();
    // Coming back from Stripe can restore this page from the browser cache mid-action.
    const restore = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      setBusy(null);
      void load();
    };
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, [load]);

  useEffect(() => {
    if (!notice || notice.error) return;
    const timer = window.setTimeout(() => setNotice(null), 6000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  async function mutate(key: string, body: PremiumAction, success?: string) {
    setBusy(key);
    setNotice(null);
    try {
      await request<unknown>("/api/premium", body);
      await load();
      if (success) setNotice({ error: false, text: success });
      return true;
    } catch (error) {
      setNotice({ error: true, text: errorMessage(error) });
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function setupPayment(searchId: string) {
    setBusy(`setup:${searchId}`);
    setNotice(null);
    try {
      const { url } = await request<{ url?: string }>(
        "/api/premium/billing/setup",
        { searchId, consent: true },
      );
      if (!url || new URL(url).origin !== "https://checkout.stripe.com")
        throw new Error("We couldn't open payment setup. Please try again.");
      window.location.assign(url);
    } catch (error) {
      setNotice({ error: true, text: errorMessage(error) });
      setBusy(null);
    }
  }

  async function markReady(id: string) {
    if (await mutate(`ready:${id}`, { action: "ready", id }))
      setReadyIds((current) => [...current, id]);
  }

  if (!data) {
    return loadError ? (
      <div role="alert">
        <EmptyState
          title="Weekly Matches didn't load"
          body={loadError}
          action={
            <button
              type="button"
              onClick={() => {
                setLoadError(null);
                void load();
              }}
              className={secondaryButton}
            >
              Try again
            </button>
          }
        />
      </div>
    ) : (
      <div role="status" className="grid gap-4">
        <span className="sr-only">Loading your weekly matches</span>
        {[0, 1, 2].map((item) => (
          <div
            key={item}
            className={`${card} h-36 motion-safe:animate-pulse`}
          />
        ))}
      </div>
    );
  }

  const matches = savedOnly
    ? data.history.filter((match) => match.favourite)
    : data.history;
  const openCreate = (key = "new", initial?: Criteria) =>
    setEditor({ mode: "create", key, initial });

  return (
    <div className="grid min-w-0 gap-10 pb-20">
      <section className={`${card} p-5 sm:p-6`}>
        <p className={eyebrow}>Weekly Matches</p>
        <h2 className="mt-2 text-[28px] font-black leading-tight tracking-tight text-white sm:text-[34px]">
          Your next car, found weekly
        </h2>
        <p className={`${bodyText} mt-3 max-w-[560px]`}>
          Tell us what you want. We search every week and send cars that fit,
          priced landed in Canada.
        </p>
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => openCreate()}
          className={`${primaryButton} mt-5 w-full sm:w-auto`}
        >
          Add a vehicle search
        </button>
      </section>

      {loadError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-x-4 border border-amber-400/25 px-5 py-3"
        >
          <p className="text-[13px] text-amber-400">
            This page may be out of date. {loadError}
          </p>
          <button
            type="button"
            onClick={() => void load()}
            className={quietButton}
          >
            Refresh
          </button>
        </div>
      )}

      <section aria-labelledby="weekly-searches">
        <h2 id="weekly-searches" className={sectionTitle}>
          Your searches
        </h2>
        <div className="mt-4 grid gap-4">
          {editor?.mode === "create" && (
            <SearchForm
              key={editor.key}
              title="Add a vehicle search"
              submitLabel="Save search"
              initial={editor.initial}
              busy={busy !== null}
              saving={busy === "create"}
              onClose={() => setEditor(null)}
              onSubmit={async (criteria) => {
                const message = data.billingEnabled
                  ? "Search saved. Set up payment to start it."
                  : "Search saved.";
                if (
                  await mutate(
                    "create",
                    { action: "create", criteria },
                    message,
                  )
                )
                  setEditor(null);
              }}
            />
          )}

          {data.trials.map((trial) => (
            <article key={trial.id} className={`${card} p-5 sm:p-6`}>
              <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
                <h3 className="min-w-0 break-words text-[18px] font-black leading-tight text-white">
                  {searchTitle(trial.criteria)}
                </h3>
                <StatusPill>
                  {trial.status === "complete"
                    ? "Trial complete"
                    : trial.status === "cancelled"
                      ? "Trial cancelled"
                      : trial.status === "review"
                        ? "Trial on hold"
                        : "Free trial"}
                </StatusPill>
              </div>
              <p className={`${bodyText} mt-2 break-words`}>
                {searchSummary(trial.criteria)}
              </p>
              <p className="mt-3 text-[13px] font-bold text-white/80">
                {trial.edition > 0
                  ? `Weekly email ${trial.edition}`
                  : "First weekly email coming up"}{" "}
                · Free, no automatic upgrade
              </p>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => openCreate(trial.id, trial.criteria)}
                className={`${quietButton} mt-2`}
              >
                Continue with Premium
              </button>
            </article>
          ))}

          {data.searches.map((search) =>
            editor?.mode === "edit" && editor.id === search.id ? (
              <SearchForm
                key={search.id}
                title="Edit search"
                submitLabel="Save changes"
                initial={search.criteria}
                busy={busy !== null}
                saving={busy === `edit:${search.id}`}
                onClose={() => setEditor(null)}
                onSubmit={async (criteria) => {
                  if (
                    await mutate(
                      `edit:${search.id}`,
                      { action: "edit", id: search.id, criteria },
                      "Search updated.",
                    )
                  ) {
                    setEditor(null);
                  }
                }}
              />
            ) : (
              <SearchCard
                key={search.id}
                search={search}
                billingEnabled={data.billingEnabled}
                creditCents={data.billing.creditCents}
                busy={busy}
                onEdit={() => setEditor({ mode: "edit", id: search.id })}
                onCancel={() =>
                  mutate(
                    `cancel:${search.id}`,
                    { action: "cancel", id: search.id },
                    "Cancellation saved.",
                  )
                }
                onResume={() =>
                  void mutate(
                    `resume:${search.id}`,
                    { action: "resume", id: search.id },
                    "Search updated.",
                  )
                }
                onSetup={() => void setupPayment(search.id)}
              />
            ),
          )}

          {!editor &&
            data.searches.length === 0 &&
            data.trials.length === 0 && (
              <EmptyState
                title="No searches yet"
                body="Add the car you're looking for and we'll start watching for it."
              />
            )}
        </div>
      </section>

      <section aria-labelledby="weekly-history">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="weekly-history" className={sectionTitle}>
            Your matches
          </h2>
          {data.history.length > 0 && (
            <div
              role="group"
              aria-label="Filter matches"
              className="flex border border-white/[0.14]"
            >
              {[false, true].map((saved) => (
                <button
                  key={String(saved)}
                  type="button"
                  aria-pressed={savedOnly === saved}
                  onClick={() => {
                    setSavedOnly(saved);
                    setVisible(PAGE_SIZE);
                  }}
                  className={`min-h-11 px-4 text-[13px] font-bold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#E55125] ${
                    savedOnly === saved
                      ? "bg-white text-black"
                      : "text-white/60 hover:text-white"
                  }`}
                >
                  {saved ? "Saved" : "All"}
                </button>
              ))}
            </div>
          )}
        </div>

        {matches.length > 0 ? (
          <>
            <p className={`${bodyText} mt-2`}>
              Prices are estimates from the date shown. Ask us to confirm
              availability.
            </p>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {matches.slice(0, visible).map((match) => (
                <MatchCard
                  key={match.id}
                  match={match}
                  busy={busy}
                  ready={readyIds.includes(match.id)}
                  onFavourite={() =>
                    void mutate(`favourite:${match.id}`, {
                      action: "favourite",
                      id: match.id,
                    })
                  }
                  onReady={() => void markReady(match.id)}
                />
              ))}
            </div>
            {matches.length > visible && (
              <button
                type="button"
                onClick={() => setVisible((count) => count + PAGE_SIZE)}
                className={`${secondaryButton} mt-4 w-full sm:w-auto`}
              >
                Show more
              </button>
            )}
          </>
        ) : (
          <div className="mt-4">
            {savedOnly ? (
              <EmptyState
                title="Nothing saved yet"
                body="Tap the heart on a match to keep it here."
              />
            ) : (
              <EmptyState
                title="No matches yet"
                body="Cars we find for you will appear here, and stay here."
              />
            )}
          </div>
        )}
      </section>

      <BillingSummary data={data} />

      {notice && (
        <div
          role={notice.error ? "alert" : "status"}
          className={`fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-[480px] items-center justify-between gap-4 border bg-[#111111] py-2 pl-5 pr-3 shadow-2xl ${
            notice.error ? "border-amber-400/50" : "border-white/20"
          }`}
        >
          <p
            className={`min-w-0 break-words text-[13px] font-bold ${notice.error ? "text-amber-400" : "text-white"}`}
          >
            {notice.text}
          </p>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className={`${quietButton} shrink-0 px-2`}
          >
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
}
