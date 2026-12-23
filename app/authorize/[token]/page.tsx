import type { Metadata } from "next";

import { publicOffer } from "@/lib/pipeline/purchaseServer";
import type { Approval } from "@/lib/pipeline/types";

import styles from "./authorize.module.css";
import { AuthorizeClient } from "./AuthorizeClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Vehicle Authorization | JDM Rush Imports",
  description: "Review and respond to your vehicle offer.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

type AuthorizePageProps = {
  params: Promise<{ token: string }>;
};

export default async function AuthorizePage({ params }: AuthorizePageProps) {
  const { token } = await params;
  let approval: Approval | null = null;
  let failed = false;

  try {
    approval = await publicOffer(token);
  } catch {
    failed = true;
  }

  return (
    <main className={styles.page}>
      <div className={styles.shell}>
        <header className={styles.header}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className={styles.logo} src="/pipeline/logo.png" alt="JDM Rush Imports" />
        </header>
        {approval?.status === "pending" ? (
          <AuthorizeClient
            token={token}
            id={approval.id}
            vehicle={approval.vehicle}
            identifier={approval.identifier}
            method={approval.method}
            price={`¥${approval.jpy.toLocaleString("en-CA")} JPY`}
            hasPhoto={Boolean(approval.photoId)}
            expires={approval.expiresAt ? formatExpiry(approval.expiresAt) : null}
          />
        ) : (
          <section className={styles.panel}>
            <h1 className={styles.title}>
              {failed ? "We couldn't load this offer" : "This link is unavailable"}
            </h1>
            <p className={styles.copy}>
              {failed
                ? "Please reload the page in a moment."
                : "It may have expired, already been used, or been replaced by a newer offer. If you still need to respond, ask us for a new link."}
            </p>
            <Contact />
          </section>
        )}
      </div>
    </main>
  );
}

function Contact() {
  return (
    <p className={styles.contact}>
      Questions? Reply to our conversation or email{" "}
      <a href="mailto:support@jdmrushimports.ca">support@jdmrushimports.ca</a>.
    </p>
  );
}

function formatExpiry(iso: string) {
  return new Intl.DateTimeFormat("en-CA", {
    dateStyle: "long",
    timeStyle: "long",
    timeZone: "America/Toronto",
  }).format(new Date(iso));
}
