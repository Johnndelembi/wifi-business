"use client";

import { useState } from "react";
import { freeTimeDraftFromSettings, type FreeTimeSettingsSnapshot } from "@/lib/portal-free-time";
import type { Database } from "@/lib/supabase/database.types";
import { FreeTimeSettings } from "./free-time-settings";
import { PortalEditor } from "./portal-editor";

type Settings = Database["public"]["Tables"]["portal_settings"]["Row"];
type Package = Database["public"]["Tables"]["voucher_packages"]["Row"];

export function PortalWorkspace({
  initialSettings,
  initialFreeTime,
  freeTimeInstalled,
  packages,
  publicUrl,
}: {
  initialSettings: Settings;
  initialFreeTime: FreeTimeSettingsSnapshot | null;
  freeTimeInstalled: boolean;
  packages: Package[];
  publicUrl: string;
}) {
  const [freeTime, setFreeTime] = useState(() => freeTimeDraftFromSettings(initialFreeTime));
  return (
    <>
      <PortalEditor
        initialSettings={initialSettings}
        freeTime={freeTime}
        packages={packages}
        publicUrl={publicUrl}
      />
      <FreeTimeSettings draft={freeTime} onChange={setFreeTime} installed={freeTimeInstalled} />
    </>
  );
}
