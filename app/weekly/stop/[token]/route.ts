import { getAppBaseUrl } from "@/lib/urls";
import { createServerClient } from "@/lib/supabase/server";
type Ctx = { params: Promise<{ token: string }> };
function page(text: string, button = false, status = 200) {
  return new Response(
    `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Weekly Matches | JDM Rush Imports</title><body style="margin:12vh auto;max-width:32rem;padding:24px;background:black;color:white;font:18px/1.5 system-ui"><strong style="color:#ff805a">JDM RUSH IMPORTS</strong><h1>Weekly Matches</h1><p>${text}</p>${button ? '<form method="post"><button style="padding:14px;background:#e55125;color:black;font:inherit;font-weight:bold;border:0">Unsubscribe</button></form>' : ""}</body></html>`,
    {
      status,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "referrer-policy": "no-referrer",
        "X-Robots-Tag": "noindex",
        "Content-Security-Policy":
          "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'",
      },
    },
  );
}
export function GET() {
  return page(
    "Stop Weekly Matches for this email address. Paid searches will not renew. A final fee may still apply for matches already delivered. Unused credit expires when your last paid search ends by choice.",
    true,
  );
}
export async function POST(req: Request, { params }: Ctx) {
  const { token } = await params;
  const origin = req.headers.get("origin");
  if (origin && origin !== new URL(getAppBaseUrl()).origin)
    return new Response(null, { status: 403 });
  if (!/^[0-9a-f-]{36}$/i.test(token))
    return page("This link is invalid.", false, 404);
  const { data, error } = await createServerClient().rpc(
    "premium_unsubscribe",
    { p_token: token },
  );
  return error || !data
    ? page(
        "We couldn't complete your request. Please contact support@jdmrushimports.ca.",
        false,
        503,
      )
    : page("You’re unsubscribed from Weekly Matches.");
}
