import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

const PORTAL_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const LOGO_NAME = /^[0-9a-f-]{36}\.(png|jpg|webp)$/;

function logoMime(path: string): string | null {
  if (path.endsWith(".png")) return "image/png";
  if (path.endsWith(".jpg")) return "image/jpeg";
  if (path.endsWith(".webp")) return "image/webp";
  return null;
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ portalId: string }> },
) {
  const { portalId } = await params;
  if (!PORTAL_ID.test(portalId)) return new Response(null, { status: 404 });

  const admin = createAdminClient();
  const { data: account, error: accountError } = await admin
    .from("accounts")
    .select("id,status")
    .eq("public_portal_id", portalId)
    .maybeSingle();
  if (accountError !== null || account === null || account.status !== "active")
    return new Response(null, { status: 404 });

  const { data: settings, error: settingsError } = await admin
    .from("portal_settings")
    .select("published,published_logo_storage_path")
    .eq("account_id", account.id)
    .maybeSingle();
  const path = settings?.published_logo_storage_path;
  if (settingsError !== null || settings?.published !== true || !path)
    return new Response(null, { status: 404 });
  const prefix = `${account.id}/`;
  if (!path.startsWith(prefix) || !LOGO_NAME.test(path.slice(prefix.length)))
    return new Response(null, { status: 404 });
  const mime = logoMime(path);
  if (mime === null) return new Response(null, { status: 404 });

  const { data: file, error: downloadError } = await admin.storage
    .from("portal-logos")
    .download(path);
  if (downloadError !== null || file === null) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(await file.arrayBuffer()), {
    headers: {
      "Content-Type": mime,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
