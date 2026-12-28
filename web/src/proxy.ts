import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseEnv } from "@/lib/supabase/env";

const PUBLIC_PATHS = ["/login"];

/**
 * Refreshes the Supabase session cookies on every request and keeps signed-out
 * visitors on the login page. The API still verifies every token on its own.
 */
export async function proxy(request: NextRequest) {
  const isPublic = PUBLIC_PATHS.includes(request.nextUrl.pathname);
  const env = supabaseEnv();
  if (!env) {
    return isPublic ? NextResponse.next() : redirectTo(request, "/login");
  }

  let response = NextResponse.next({ request });
  const supabase = createServerClient(env.url, env.anonKey, {
    // Session cookies are Secure whenever the site is served over HTTPS (Safari drops them on http://localhost).
    cookieOptions: { secure: isHttps(request), sameSite: "lax" },
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
        // Supabase asks that responses carrying auth cookies are never cached.
        for (const [key, value] of Object.entries(headers ?? {})) response.headers.set(key, value);
      },
    },
  });

  let signedIn = false;
  try {
    const { data } = await supabase.auth.getClaims();
    signedIn = Boolean(data?.claims?.sub);
  } catch {
    signedIn = false;
  }

  if (!signedIn && !isPublic) return redirectTo(request, "/login", response);
  if (signedIn && isPublic) return redirectTo(request, "/", response);
  return response;
}

/** Redirects while keeping any session cookies and headers Supabase refreshed on `from`. */
function isHttps(request: NextRequest) {
  return request.nextUrl.protocol === "https:" || request.headers.get("x-forwarded-proto") === "https";
}

function redirectTo(request: NextRequest, pathname: string, from?: NextResponse) {
  const url = request.nextUrl.clone();
  url.pathname = pathname;
  url.search = "";
  const redirect = NextResponse.redirect(url);
  if (from) {
    for (const cookie of from.cookies.getAll()) redirect.cookies.set(cookie);
    const cacheControl = from.headers.get("Cache-Control");
    if (cacheControl) redirect.headers.set("Cache-Control", cacheControl);
  }
  return redirect;
}

export const config = {
  // Only framework assets skip the guard; every app route, whatever its extension, is checked.
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
