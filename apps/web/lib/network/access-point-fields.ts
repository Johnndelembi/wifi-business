export const ACCESS_POINT_FIELDS =
  "id, account_id, serial_number, registered_mac, inform_confirmed_at, adoption_started_at, adoption_confirmed_at, readoption_requested_at, serial_verified_at, setup_state, name, ssid_name, model, hardware_version, firmware_version, region, status, controller_site_id, controller_mac, controller_device_id, last_seen_at, created_at, updated_at, provisioning_error, portal_applied_at, latest_firmware_version, firmware_checked_at, firmware_release_notes, firmware_upgrade_target, firmware_upgrade_requested_at";

import type { Database } from "@/lib/supabase/database.types";
export type ManagedAccessPoint = Pick<
  Database["public"]["Tables"]["access_points"]["Row"],
  | "id"
  | "name"
  | "serial_number"
  | "registered_mac"
  | "inform_confirmed_at"
  | "adoption_started_at"
  | "adoption_confirmed_at"
  | "readoption_requested_at"
  | "serial_verified_at"
  | "setup_state"
  | "ssid_name"
  | "model"
  | "hardware_version"
  | "firmware_version"
  | "region"
  | "status"
  | "portal_applied_at"
  | "last_seen_at"
  | "provisioning_error"
  | "created_at"
>;
