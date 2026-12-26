import { getOwnerContext, record } from "@/lib/account/owner";
import { parseFreeTimeOfferCopy } from "@/lib/portal-free-time";
import { isMissingSchemaObject } from "@/lib/supabase/schema-errors";

const AUDIENCES = ["new_only", "every_24_hours", "returning_after_days"] as const;

export async function PATCH(request: Request) {
  const owner = await getOwnerContext();
  if (owner === null)
    return Response.json({ error: "Sign in as the account owner." }, { status: 403 });
  if (Number(request.headers.get("content-length") ?? 0) > 4096)
    return Response.json({ error: "Request is too large." }, { status: 413 });
  const raw = await request.text();
  if (Buffer.byteLength(raw) > 4096)
    return Response.json({ error: "Request is too large." }, { status: 413 });
  let body: Record<string, unknown> | null = null;
  try {
    body = record(JSON.parse(raw) as unknown);
  } catch {
    body = null;
  }
  const duration = body?.durationMinutes;
  const days = body?.repeatDays;
  const audience = body?.audience;
  const offerCopy = body?.offerCopy === undefined ? null : parseFreeTimeOfferCopy(body.offerCopy);
  if (
    typeof body?.enabled !== "boolean" ||
    !Number.isInteger(duration) ||
    typeof duration !== "number" ||
    duration < 1 ||
    duration > 10080 ||
    !Number.isInteger(days) ||
    typeof days !== "number" ||
    days < 1 ||
    days > 365 ||
    typeof audience !== "string" ||
    !AUDIENCES.includes(audience as (typeof AUDIENCES)[number]) ||
    (body?.offerCopy !== undefined && offerCopy === null)
  ) {
    return Response.json(
      { error: "Choose a valid duration, audience and offer wording." },
      { status: 400 },
    );
  }
  const { error } = await owner.supabase.from("free_time_settings").upsert({
    account_id: owner.accountId,
    enabled: body.enabled,
    duration_minutes: duration,
    audience: audience as (typeof AUDIENCES)[number],
    repeat_days: days,
    ...(offerCopy === null
      ? {}
      : {
          offer_eyebrow: offerCopy.eyebrow,
          offer_title: offerCopy.title,
          offer_description: offerCopy.description,
          claim_button_label: offerCopy.claimLabel,
          dismiss_button_label: offerCopy.dismissLabel,
        }),
  });
  if (error && isMissingSchemaObject(error))
    return Response.json({ error: "Free time settings are not installed yet." }, { status: 503 });
  if (error) return Response.json({ error: "Could not save free time settings." }, { status: 503 });
  return Response.json({ saved: true }, { headers: { "Cache-Control": "private, no-store" } });
}
