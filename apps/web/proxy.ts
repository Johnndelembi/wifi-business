import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";
import type { Database } from "@/lib/supabase/database.types";
import { hasSupabasePublicEnvironment, supabasePublicEnvironment } from "@/lib/supabase/env";

export async function proxy(request: NextRequest) {
  if (
    request.nextUrl.pathname === "/api/webhooks/nurupay" ||
    request.nextUrl.pathname === "/api/jobs/network" ||
    request.nextUrl.pathname.startsWith("/api/public/") ||
    request.nextUrl.pathname.startsWith("/wifi/")
  ) {
    return NextResponse.next({ request });
  }
  if (!hasSupabasePublicEnvironment()) return NextResponse.next({ request });

  const { url, publishableKey } = supabasePublicEnvironment();
  let response = NextResponse.next({ request });
  const supabase = createServerClient<Database>(url, publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  await supabase.auth.getClaims();
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
