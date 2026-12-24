import { createClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

/** Server-only admin client. Never import this from a Client Component. */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secretKey) {
    throw new Error("Set SUPABASE_SECRET_KEY on the server to manage agent login accounts.");
  }
  return createClient<Database>(url, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
