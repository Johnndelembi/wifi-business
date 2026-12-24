"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "./database.types";
import { supabasePublicEnvironment } from "./env";

/** Cookie-backed Supabase client for browser components. */
export function createClient() {
  const { url, publishableKey } = supabasePublicEnvironment();
  return createBrowserClient<Database>(url, publishableKey, {
    auth: { experimental: { passkey: true } },
  });
}
