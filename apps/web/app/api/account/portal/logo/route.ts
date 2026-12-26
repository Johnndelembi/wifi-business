import { randomUUID } from "node:crypto";
import { getOwnerContext } from "@/lib/account/owner";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

const BUCKET = "portal-logos";
const MAX_LOGO_BYTES = 500_000;
const MIME_TO_EXTENSION = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
} as const;

function imageType(bytes: Uint8Array): keyof typeof MIME_TO_EXTENSION | null {
  if (
    bytes.length >= 24 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a &&
    bytes[12] === 0x49 &&
    bytes[13] === 0x48 &&
    bytes[14] === 0x44 &&
    bytes[15] === 0x52
  )
    return "image/png";
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
    return "image/jpeg";
  if (
    bytes.length >= 16 &&
    String.fromCharCode(...bytes.subarray(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.subarray(8, 12)) === "WEBP" &&
    String.fromCharCode(...bytes.subarray(12, 15)) === "VP8"
  )
    return "image/webp";
  return null;
}

function mimeForPath(path: string): string | null {
  if (path.endsWith(".png")) return "image/png";
  if (path.endsWith(".jpg")) return "image/jpeg";
  if (path.endsWith(".webp")) return "image/webp";
  return null;
}

async function removeUnusedLogo(
  admin: ReturnType<typeof createAdminClient>,
  accountId: string,
  oldPath: string | null,
) {
  if (oldPath === null || !oldPath.startsWith(`${accountId}/`)) return;
  const { data: current } = await admin
    .from("portal_settings")
    .select("logo_storage_path,published_logo_storage_path")
    .eq("account_id", accountId)
    .maybeSingle();
  if (
    current !== null &&
    current.logo_storage_path !== oldPath &&
    current.published_logo_storage_path !== oldPath
  ) {
    await admin.storage.from(BUCKET).remove([oldPath]);
  }
}

export async function POST(request: Request) {
  const owner = await getOwnerContext();
  if (owner === null)
    return Response.json({ error: "Sign in as the account owner." }, { status: 403 });

  const length = Number(request.headers.get("content-length"));
  if (Number.isFinite(length) && length > 1_000_000)
    return Response.json({ error: "Choose a logo smaller than 500 KB." }, { status: 413 });
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("multipart/form-data;"))
    return Response.json({ error: "Upload a PNG, JPEG or WebP logo." }, { status: 400 });
  const body = await request.formData().catch(() => null);
  const logo = body?.get("logo");
  if (!(logo instanceof File) || logo.size < 1 || logo.size > MAX_LOGO_BYTES)
    return Response.json({ error: "Choose a logo smaller than 500 KB." }, { status: 400 });

  const bytes = new Uint8Array(await logo.arrayBuffer());
  const detectedMime = imageType(bytes);
  if (detectedMime === null || detectedMime !== logo.type)
    return Response.json({ error: "Upload a valid PNG, JPEG or WebP image." }, { status: 400 });

  const admin = createAdminClient();
  const { data: settings, error: readError } = await admin
    .from("portal_settings")
    .select("logo_storage_path")
    .eq("account_id", owner.accountId)
    .single();
  if (readError !== null || settings === null)
    return Response.json({ error: "Could not load portal settings." }, { status: 503 });

  const path = `${owner.accountId}/${randomUUID()}.${MIME_TO_EXTENSION[detectedMime]}`;
  const bucket = admin.storage.from(BUCKET);
  const { error: uploadError } = await bucket.upload(path, bytes, {
    contentType: detectedMime,
    cacheControl: "3600",
    upsert: false,
  });
  if (uploadError !== null)
    return Response.json({ error: "Could not upload logo. Try again." }, { status: 503 });

  let update = admin
    .from("portal_settings")
    .update({ logo_storage_path: path })
    .eq("account_id", owner.accountId);
  update =
    settings.logo_storage_path === null
      ? update.is("logo_storage_path", null)
      : update.eq("logo_storage_path", settings.logo_storage_path);
  const { data: saved, error: saveError } = await update.select("logo_storage_path").maybeSingle();
  if (saveError !== null || saved === null) {
    await bucket.remove([path]);
    return Response.json(
      { error: saveError ? "Could not save logo. Try again." : "Logo changed. Try again." },
      { status: saveError ? 503 : 409 },
    );
  }
  try {
    await removeUnusedLogo(admin, owner.accountId, settings.logo_storage_path);
  } catch {
    // The committed draft remains usable if cleanup temporarily fails.
  }
  return Response.json(
    { uploaded: true, previewUrl: `/api/account/portal/logo?v=${encodeURIComponent(path)}` },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

export async function GET() {
  const owner = await getOwnerContext();
  if (owner === null)
    return Response.json({ error: "Sign in as the account owner." }, { status: 403 });

  const admin = createAdminClient();
  const { data: settings, error } = await admin
    .from("portal_settings")
    .select("logo_storage_path")
    .eq("account_id", owner.accountId)
    .single();
  if (error !== null || settings === null)
    return Response.json({ error: "Could not load portal settings." }, { status: 503 });
  const path = settings.logo_storage_path;
  if (path === null || !path.startsWith(`${owner.accountId}/`))
    return Response.json({ error: "No draft logo is set." }, { status: 404 });
  const mime = mimeForPath(path);
  if (mime === null) return Response.json({ error: "No draft logo is set." }, { status: 404 });
  const { data: file, error: downloadError } = await admin.storage.from(BUCKET).download(path);
  if (downloadError !== null || file === null)
    return Response.json({ error: "Could not load logo." }, { status: 503 });
  return new Response(new Uint8Array(await file.arrayBuffer()), {
    headers: {
      "Content-Type": mime,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function DELETE() {
  const owner = await getOwnerContext();
  if (owner === null)
    return Response.json({ error: "Sign in as the account owner." }, { status: 403 });

  const admin = createAdminClient();
  const { data: settings, error } = await admin
    .from("portal_settings")
    .select("logo_storage_path")
    .eq("account_id", owner.accountId)
    .single();
  if (error !== null || settings === null)
    return Response.json({ error: "Could not load portal settings." }, { status: 503 });
  const path = settings.logo_storage_path;
  if (path === null) return Response.json({ removed: false });
  const { data: saved, error: saveError } = await admin
    .from("portal_settings")
    .update({ logo_storage_path: null })
    .eq("account_id", owner.accountId)
    .eq("logo_storage_path", path)
    .select("logo_storage_path")
    .maybeSingle();
  if (saveError !== null || saved === null)
    return Response.json({ error: "Could not remove logo. Try again." }, { status: 409 });
  try {
    await removeUnusedLogo(admin, owner.accountId, path);
  } catch {
    // The draft clear remains saved if storage cleanup temporarily fails.
  }
  return Response.json({ removed: true }, { headers: { "Cache-Control": "private, no-store" } });
}
