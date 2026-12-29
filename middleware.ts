import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function middleware(request: NextRequest) {
  // Old links must never load customer data, even for signed-in visitors.
  const path = request.nextUrl.pathname;
  if (/^\/(?:report|questions|api\/customer\/(?:report|questions|approve)|api\/cron\/follow-up|api\/admin\/remind|api\/agent\/rollback-research)(?:\/|$)/i.test(path)
      || /^\/agent\/docket\/[^/]+\/preview(?:\/|$)/i.test(path)) {
    const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer" };
    return path.startsWith("/api/")
      ? NextResponse.json({ error: "This link has been retired." }, { status: 410, headers })
      : new NextResponse("This link has been retired. Please reply to your JDM Rush email or contact support@jdmrushimports.ca.", { status: 410, headers });
  }
  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          supabaseResponse = NextResponse.next({
            request,
          });
          cookiesToSet.forEach(({ name, value, options }) => {
            supabaseResponse.cookies.set(name, value, options);
          });
          Object.entries(headers).forEach(([key, value]) => {
            supabaseResponse.headers.set(key, value);
          });
        },
      },
    }
  );

  const { data: { user } } = await supabase.auth.getUser();

  // Retired service-role handlers can bypass database read policies.
  const legacyApi = (path.startsWith("/api/agent/") &&
    path !== "/api/agent/pipeline" && !path.startsWith("/api/agent/pipeline/")) ||
    /^\/api\/admin\/dockets\//.test(path);
  const legacyPage = path.startsWith("/agent/docket/") || path.startsWith("/admin/dockets/");
  if (user && process.env.DOCKET_PIPELINE_ENABLED === "true" && (legacyApi || legacyPage)) {
    const { data } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
    if (data?.role !== "admin") {
      if (legacyPage && data?.role === "agent")
        return NextResponse.redirect(new URL("/agent/pipeline", request.url));
      return NextResponse.json({ error: "Unavailable" }, {
        status: 403, headers: { "Cache-Control": "private, no-store" },
      });
    }
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - image files
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif)$).*)",
  ],
};
