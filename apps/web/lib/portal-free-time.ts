import { formatDuration } from "./money.ts";
import type { Database } from "@/lib/supabase/database.types";

export type FreeTimeOfferCopy = {
  eyebrow: string;
  title: string;
  description: string;
  claimLabel: string;
  dismissLabel: string;
};

export type FreeTimeSettingsSnapshot = Pick<
  Database["public"]["Tables"]["free_time_settings"]["Row"],
  | "enabled"
  | "duration_minutes"
  | "audience"
  | "repeat_days"
  | "offer_eyebrow"
  | "offer_title"
  | "offer_description"
  | "claim_button_label"
  | "dismiss_button_label"
>;

export type FreeTimeDraft = {
  enabled: boolean;
  durationMinutes: number;
  audience: FreeTimeSettingsSnapshot["audience"];
  repeatDays: number;
  copy: FreeTimeOfferCopy;
};

export const DEFAULT_FREE_TIME_OFFER_COPY: FreeTimeOfferCopy = {
  eyebrow: "Complimentary WiFi",
  title: "{duration} of free access",
  description:
    "Claim this offer for the device connected to this WiFi. You can also continue with a voucher or package.",
  claimLabel: "Claim free time",
  dismissLabel: "Not now",
};

const LIMITS: Record<keyof FreeTimeOfferCopy, number> = {
  eyebrow: 50,
  title: 100,
  description: 240,
  claimLabel: 50,
  dismissLabel: 50,
};

export function parseFreeTimeOfferCopy(value: unknown): FreeTimeOfferCopy | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const source = value as Record<string, unknown>;
  const result: Record<string, string> = {};
  for (const [key, limit] of Object.entries(LIMITS)) {
    const raw = source[key];
    if (typeof raw !== "string") return null;
    const text = raw.trim();
    if (
      text.length === 0 ||
      text.length > limit ||
      [...text].some((character) => {
        const code = character.charCodeAt(0);
        return code < 32 && code !== 9 && code !== 10 && code !== 13;
      })
    )
      return null;
    result[key] = text;
  }
  return result as FreeTimeOfferCopy;
}

export function freeTimeOfferText(template: string, minutes: number) {
  return template.replaceAll("{duration}", formatDuration(minutes));
}

export function freeTimeDraftFromSettings(
  settings: FreeTimeSettingsSnapshot | null,
): FreeTimeDraft {
  const defaults = DEFAULT_FREE_TIME_OFFER_COPY;
  return {
    enabled: settings?.enabled ?? false,
    durationMinutes: settings?.duration_minutes ?? 30,
    audience: settings?.audience ?? "new_only",
    repeatDays: settings?.repeat_days ?? 7,
    copy:
      parseFreeTimeOfferCopy({
        eyebrow: settings?.offer_eyebrow ?? defaults.eyebrow,
        title: settings?.offer_title ?? defaults.title,
        description: settings?.offer_description ?? defaults.description,
        claimLabel: settings?.claim_button_label ?? defaults.claimLabel,
        dismissLabel: settings?.dismiss_button_label ?? defaults.dismissLabel,
      }) ?? defaults,
  };
}
