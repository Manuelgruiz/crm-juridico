import { createServerClient } from "@supabase/ssr";
import { io } from "next/cache";
import { cookies, headers } from "next/headers";
import { supabaseEnv } from "./env";

/** Supabase client for Server Components and Server Actions, bound to the request cookies. */
export async function createClient() {
  const env = supabaseEnv();
  if (!env) return null;

  const cookieStore = await cookies();
  // Supabase reads Date.now() to check token expiry; that must happen at request time, not prerender.
  await io();
  return createServerClient(env.url, env.anonKey, {
    // Session cookies are Secure whenever the site is served over HTTPS (Safari drops them on http://localhost).
    cookieOptions: { secure: (await headers()).get("x-forwarded-proto") === "https", sameSite: "lax" },
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server Components cannot set cookies; the proxy refreshes the session instead.
        }
      },
    },
  });
}
