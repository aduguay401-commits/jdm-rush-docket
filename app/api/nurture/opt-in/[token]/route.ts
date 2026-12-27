import { getAppBaseUrl } from "@/lib/urls";
import { readOffer } from "@/lib/nurture/activation";
import { trialEnabled } from "@/lib/nurture/trial";
import { weeklyCron } from "@/lib/nurture/weekly";
import { createServerClient } from "@/lib/supabase/server";
import { after, NextResponse } from "next/server";

import {
  checkNurtureTokenLookupRateLimit,
  getConsentRequestMeta,
  recordLeadOptIn,
} from "@/lib/nurture/consent";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

type OptInRouteContext = {
  params: Promise<{ token: string }>;
};

function redirectToPage(request: Request, token: string) {
  return NextResponse.redirect(
    new URL(
      `/nurture/opt-in/${encodeURIComponent(token)}`,
      trialEnabled() ? getAppBaseUrl() : request.url,
    ),
    303,
  );
}

export async function POST(request: Request, context: OptInRouteContext) {
  const { token } = await context.params;
  const allowed = checkNurtureTokenLookupRateLimit(
    "nurture-opt-in-post",
    request.headers,
  );

  if (trialEnabled()) {
    const problem = () =>
      NextResponse.redirect(
        new URL(
          `/nurture/opt-in/${encodeURIComponent(token)}?error=1`,
          getAppBaseUrl(),
        ),
        303,
      );
    if (
      !allowed ||
      request.headers.get("origin") !== new URL(getAppBaseUrl()).origin
    )
      return problem();
    const offer = await readOffer(token);
    if (!offer) return problem();
    if (!offer.active) {
      const meta = getConsentRequestMeta(request.headers);
      const { data, error } = await createServerClient().rpc(
        "start_free_trial",
        {
          p_token: token,
          p_ip: meta.ip_hash,
          p_agent: meta.user_agent,
        },
      );
      if (error || !data) return problem();
      // The durable due row survives a missed wake-up. SMTP is never called on GET.
      after(async () => {
        await weeklyCron(offer.id);
      });
    }
  } else if (allowed) {
    await recordLeadOptIn(token, getConsentRequestMeta(request.headers));
  }

  return redirectToPage(request, token);
}
