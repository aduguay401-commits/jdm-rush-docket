"use client";

import { useState } from "react";
import { AuthPageShell } from "@/app/account/_components/AuthPageShell";

export function Confirm({ token }: { token: string }) {
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");
  async function confirm() {
    setState("sending");
    try {
      const response = await fetch("/api/nurture/ready/" + token, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: true }),
        redirect: "error",
      });
      setState(response.ok && (await response.json()).confirmed === true ? "done" : "error");
    } catch {
      setState("error");
    }
  }

  return (
    <div aria-live="polite">
      {state === "done" ? (
        <AuthPageShell title="Thanks, we’ve got it." subtitle="Our team will follow up with you directly.">
          <a href="https://jdmrushimports.ca" className="block text-center text-white underline">Return to JDM Rush</a>
        </AuthPageShell>
      ) : (
        <AuthPageShell title="Ready to buy?" subtitle="Our team will contact you about your search. This isn’t a purchase commitment.">
          <button type="button" disabled={state === "sending"} onClick={confirm}
            className="w-full bg-[#E55125] px-4 py-4 font-bold text-black hover:brightness-110 disabled:opacity-70">
            {state === "sending" ? "Confirming…" : "Yes, contact me"}
          </button>
          {state === "error" && (
            <p role="alert" className="mt-5 text-center text-white">
              We couldn’t confirm your request. Try again or{" "}
              <a href="mailto:support@jdmrushimports.ca" className="underline">email us</a>.
            </p>
          )}
        </AuthPageShell>
      )}
    </div>
  );
}
