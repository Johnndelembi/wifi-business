import type { PortalThemeId } from "@/lib/portal-themes";

type AccountMembershipStatus = "active" | "removed";
type AccountRole = "owner" | "voucher_agent";
type PackageStatus = "active" | "paused";
type PaymentStatus = "created" | "pending" | "succeeded" | "failed" | "expired";
type AccessAuthorizationStatus = "pending_controller" | "online" | "failed";
type AccessPointStatus = "registered" | "connected" | "offline" | "needs_attention";
type PortalLogoPosition = "left" | "center" | "right" | "hidden";
type PortalTextAlignment = "left" | "center" | "right";
type PortalButtonShape = "square" | "soft" | "pill";
type PortalButtonLayout = "row" | "stack";

type TableDefinition<Row, Insert, Update> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

type VoucherPackageRow = {
  id: string;
  account_id: string;
  name: string;
  price_tzs: number;
  duration_minutes: number;
  device_limit: number;
  speed_limit_mbps: number | null;
  data_limit_mb: number | null;
  status: PackageStatus;
  created_at: string;
  updated_at: string;
};

type PortalSettingsRow = {
  business_name: string | null;
  support_phone: string | null;
  published_business_name: string | null;
  published_support_phone: string | null;
  account_id: string;
  theme_id: PortalThemeId;
  brand_mark: string;
  eyebrow_text: string;
  announcement_text: string;
  footer_note: string;
  logo_storage_path: string | null;
  logo_position: PortalLogoPosition;
  text_alignment: PortalTextAlignment;
  button_shape: PortalButtonShape;
  button_layout: PortalButtonLayout;
  button_text_colour: string | null;
  secondary_button_colour: string | null;
  secondary_button_text_colour: string | null;
  voucher_tab_label: string;
  buy_tab_label: string;
  connect_button_label: string;
  pay_button_label: string;
  retry_payment_label: string;
  new_voucher_label: string;
  choose_package_label: string;
  choose_another_package_label: string;
  welcome_title: string;
  welcome_message: string;
  background_colour: string;
  button_colour: string;
  show_vouchers: boolean;
  show_packages: boolean;
  published_welcome_title: string | null;
  published_theme_id: PortalThemeId | null;
  published_brand_mark: string | null;
  published_eyebrow_text: string | null;
  published_announcement_text: string | null;
  published_footer_note: string | null;
  published_logo_storage_path: string | null;
  published_logo_position: PortalLogoPosition | null;
  published_text_alignment: PortalTextAlignment | null;
  published_button_shape: PortalButtonShape | null;
  published_button_layout: PortalButtonLayout | null;
  published_button_text_colour: string | null;
  published_secondary_button_colour: string | null;
  published_secondary_button_text_colour: string | null;
  published_voucher_tab_label: string | null;
  published_buy_tab_label: string | null;
  published_connect_button_label: string | null;
  published_pay_button_label: string | null;
  published_retry_payment_label: string | null;
  published_new_voucher_label: string | null;
  published_choose_package_label: string | null;
  published_choose_another_package_label: string | null;
  published_welcome_message: string | null;
  published_background_colour: string | null;
  published_button_colour: string | null;
  published_show_vouchers: boolean | null;
  published_show_packages: boolean | null;
  published: boolean;
  published_at: string | null;
  updated_at: string;
};

type GuestDeviceSessionRow = {
  id: string;
  account_id: string;
  token_hash: string;
  access_point_reference: string | null;
  device_reference: string | null;
  omada_client_ip: string | null;
  omada_ssid_name: string | null;
  omada_radio_id: number | null;
  omada_site_id: string | null;
  omada_timestamp_ms: number | null;
  state: "checkout" | "paid" | "access_pending" | "online" | "expired";
  expires_at: string;
  controller_confirmed_at: string | null;
  controller_online: boolean;
  controller_seen_at: string | null;
  controller_rssi_dbm: number | null;
  controller_last_seen_at: string | null;
  access_method: "payment" | "voucher" | "binding" | "free_time";
  access_expires_at: string | null;
  created_at: string;
};

type FreeTimeSettingsRow = {
  account_id: string;
  enabled: boolean;
  duration_minutes: number;
  audience: "new_only" | "every_24_hours" | "returning_after_days";
  repeat_days: number;
  offer_eyebrow: string;
  offer_title: string;
  offer_description: string;
  claim_button_label: string;
  dismiss_button_label: string;
  updated_at: string;
};

type FreeTimeClaimRow = {
  id: string;
  account_id: string;
  device_session_id: string;
  device_mac: string;
  site_id: string;
  duration_minutes_snapshot: number;
  speed_limit_mbps_snapshot: number | null;
  data_limit_mb_snapshot: number | null;
  claimed_at: string;
};

type PaymentRow = {
  id: string;
  account_id: string;
  package_id: string | null;
  package_name_snapshot: string;
  duration_minutes_snapshot: number;
  amount_tzs: number;
  speed_limit_mbps_snapshot: number | null;
  data_limit_mb_snapshot: number | null;
  provider_fee_tzs: number;
  currency: "TZS";
  customer_phone: string;
  reference: string;
  provider_collection_id: string | null;
  provider_mode: "test" | "live";
  status: PaymentStatus;
  failure_code: string | null;
  device_session_id: string | null;
  created_by: string | null;
  paid_at: string | null;
  created_at: string;
  updated_at: string;
};

type AccessPointRow = {
  id: string;
  account_id: string;
  removed_at: string | null;
  removed_by: string | null;
  serial_number: string;
  model: string;
  name: string;
  ssid_name: string;
  firmware_version: string | null;
  region: string | null;
  registered_mac: string | null;
  inform_confirmed_at: string | null;
  adoption_username_ciphertext: string | null;
  adoption_password_ciphertext: string | null;
  adoption_started_at: string | null;
  adoption_confirmed_at: string | null;
  readoption_requested_at: string | null;
  serial_verified_at: string | null;
  setup_state:
    | "awaiting_inform"
    | "searching"
    | "needs_mac"
    | "needs_credentials"
    | "adopting"
    | "adopted"
    | "failed";
  provisioning_error: string | null;
  portal_applied_at: string | null;
  portal_applied_url: string | null;
  latest_firmware_version: string | null;
  firmware_checked_at: string | null;
  controller_wlan_id: string | null;
  controller_ssid_id: string | null;
  controller_portal_id: string | null;
  firmware_upgrade_target: string | null;
  firmware_upgrade_requested_at: string | null;
  firmware_release_notes: string | null;
  hardware_version: string | null;
  status: AccessPointStatus;
  controller_site_id: string | null;
  controller_mac: string | null;
  controller_device_id: string | null;
  last_seen_at: string | null;
  created_at: string;
  updated_at: string;
};

type DeviceAccessAuthorizationRow = {
  controller_cutoff_confirmed_at: string | null;
  binding_id: string | null;
  free_time_claim_id: string | null;
  revocation_requested_at: string | null;
  revocation_reason: "expired" | "owner" | null;
  revocation_attempted_at: string | null;
  controller_revoked_at: string | null;
  revocation_error: string | null;
  id: string;
  account_id: string;
  payment_id: string | null;
  voucher_id: string | null;
  access_expires_at: string | null;
  device_session_id: string;
  status: AccessAuthorizationStatus;
  payment_webhook_event_id: string | null;
  controller_reference: string | null;
  controller_attempted_at: string | null;
  created_at: string;
  controller_confirmed_at: string | null;
};

type VoucherRow = {
  id: string;
  account_id: string;
  batch_id: string;
  created_by: string;
  code_digest: string;
  code_ciphertext: string;
  package_name_snapshot: string;
  duration_minutes_snapshot: number;
  price_tzs_snapshot: number;
  speed_limit_mbps_snapshot: number | null;
  data_limit_mb_snapshot: number | null;
  status: "unused" | "redeeming" | "used" | "void";
  device_session_id: string | null;
  redeemed_at: string | null;
  used_at: string | null;
  voided_at: string | null;
  voided_by: string | null;
  assigned_membership_id: string | null;
  assigned_at: string | null;
  assigned_by: string | null;
  created_at: string;
};
type VoucherTransferEventRow = {
  id: string;
  account_id: string;
  voucher_id: string;
  from_membership_id: string | null;
  to_membership_id: string;
  from_agent_name: string | null;
  to_agent_name: string;
  transferred_by: string;
  transferred_at: string;
};
type BatchRow = {
  id: string;
  account_id: string;
  request_id: string;
  package_id: string;
  created_by: string;
  quantity: number;
  created_at: string;
};
type DeviceSessionView = {
  controller_cutoff_confirmed_at: string | null;
  controller_revoked_at: string | null;
  revocation_requested_at: string | null;
  revocation_reason: "expired" | "owner" | null;
  revocation_error: string | null;
  id: string;
  account_id: string;
  device_reference: string | null;
  access_point_reference: string | null;
  omada_site_id: string | null;
  omada_ssid_name: string | null;
  access_method: "payment" | "voucher" | "binding" | "free_time";
  state: string;
  created_at: string;
  controller_confirmed_at: string | null;
  access_expires_at: string | null;
  connection_state: "online" | "offline" | "unknown";
  signal_dbm: number | null;
  last_seen_at: string | null;
  connection_checked_at: string | null;
  package_name: string | null;
  duration_minutes: number | null;
  access_point_name: string | null;
};

type DeviceBindingRow = {
  id: string;
  account_id: string;
  access_point_id: string;
  package_id: string;
  device_mac: string;
  device_ip: string;
  package_name_snapshot: string;
  duration_minutes_snapshot: number;
  price_tzs_snapshot: number;
  speed_limit_mbps_snapshot: number | null;
  data_limit_mb_snapshot: number | null;
  created_by: string;
  created_at: string;
  approved_by: string | null;
  approved_at: string | null;
  device_session_id: string | null;
};

export type Database = {
  public: {
    Tables: {
      device_bindings: TableDefinition<
        DeviceBindingRow,
        Partial<DeviceBindingRow>,
        Partial<DeviceBindingRow>
      >;
      agent_identity_reservations: TableDefinition<
        {
          user_id: string;
          account_id: string;
          created_by: string;
          email: string;
          expires_at: string;
          created_at: string;
        },
        { user_id: string; account_id: string; created_by: string; email: string },
        Record<string, never>
      >;
      profiles: {
        Row: {
          id: string;
          email: string | null;
          phone: string | null;
          full_name: string;
          avatar_url: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          email?: string | null;
          phone?: string | null;
          full_name?: string;
          avatar_url?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          email?: string | null;
          phone?: string | null;
          full_name?: string;
          avatar_url?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      accounts: {
        Row: {
          id: string;
          name: string;
          public_portal_id: string;
          status: "active" | "closed";
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          public_portal_id?: string;
          status?: "active" | "closed";
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          name?: string;
          status?: "active" | "closed";
          updated_at?: string;
        };
        Relationships: [];
      };
      account_memberships: {
        Row: {
          id: string;
          account_id: string;
          user_id: string;
          role: AccountRole;
          status: AccountMembershipStatus;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          account_id: string;
          user_id: string;
          role: AccountRole;
          status?: AccountMembershipStatus;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          role?: AccountRole;
          status?: AccountMembershipStatus;
          updated_at?: string;
        };
        Relationships: [];
      };
      voucher_packages: TableDefinition<
        VoucherPackageRow,
        {
          id?: string;
          account_id: string;
          name: string;
          price_tzs: number;
          duration_minutes: number;
          speed_limit_mbps?: number | null;
          data_limit_mb?: number | null;
          device_limit?: number;
          status?: PackageStatus;
          created_at?: string;
          updated_at?: string;
        },
        {
          name?: string;
          price_tzs?: number;
          duration_minutes?: number;
          speed_limit_mbps?: number | null;
          data_limit_mb?: number | null;
          device_limit?: number;
          status?: PackageStatus;
          updated_at?: string;
        }
      >;
      access_points: TableDefinition<
        AccessPointRow,
        Partial<AccessPointRow>,
        Partial<AccessPointRow>
      >;
      portal_settings: TableDefinition<
        PortalSettingsRow,
        Partial<PortalSettingsRow>,
        Partial<PortalSettingsRow>
      >;
      free_time_settings: TableDefinition<
        FreeTimeSettingsRow,
        Partial<FreeTimeSettingsRow>,
        Partial<FreeTimeSettingsRow>
      >;
      free_time_claims: TableDefinition<
        FreeTimeClaimRow,
        Partial<FreeTimeClaimRow>,
        Partial<FreeTimeClaimRow>
      >;
      guest_device_sessions: TableDefinition<
        GuestDeviceSessionRow,
        Partial<GuestDeviceSessionRow>,
        Partial<GuestDeviceSessionRow>
      >;
      account_daily_data_usage: TableDefinition<
        {
          account_id: string;
          day: string;
          download_bytes: number;
          upload_bytes: number;
          first_observed_at: string;
          last_observed_at: string;
        },
        Record<string, never>,
        Record<string, never>
      >;
      payments: TableDefinition<PaymentRow, Partial<PaymentRow>, Partial<PaymentRow>>;
      device_access_authorizations: TableDefinition<
        DeviceAccessAuthorizationRow,
        Partial<DeviceAccessAuthorizationRow>,
        Partial<DeviceAccessAuthorizationRow>
      >;
      vouchers: TableDefinition<VoucherRow, Partial<VoucherRow>, Partial<VoucherRow>>;
      voucher_batches: TableDefinition<BatchRow, Partial<BatchRow>, Partial<BatchRow>>;
      voucher_transfer_events: TableDefinition<
        VoucherTransferEventRow,
        Record<string, never>,
        Record<string, never>
      >;
      network_operations: TableDefinition<
        {
          id: string;
          account_id: string;
          access_point_id: string;
          created_by: string;
          kind: "onboard" | "sync" | "firmware_check" | "firmware_upgrade" | "refresh_clients";
          status: "queued" | "running" | "waiting" | "succeeded" | "failed";
          payload: Record<string, unknown>;
          attempts: number;
          message: string | null;
          lease_id: string | null;
          lease_until: string | null;
          next_attempt_at: string;
          created_at: string;
          updated_at: string;
        },
        {
          account_id: string;
          access_point_id: string;
          created_by: string;
          kind: "refresh_clients" | "sync";
          payload: Record<string, unknown>;
        },
        {
          status?: string;
          message?: string | null;
          lease_id?: string | null;
          lease_until?: string | null;
          next_attempt_at?: string;
          updated_at?: string;
        }
      >;
      account_network_sites: TableDefinition<
        {
          account_id: string;
          controller_site_id: string | null;
          status: "pending" | "ready" | "needs_attention";
          updated_at: string;
          device_username: string | null;
          device_password_ciphertext: string | null;
          hotspot_operator_id: string | null;
          hotspot_operator_name: string | null;
          hotspot_password_ciphertext: string | null;
        },
        {
          account_id: string;
          controller_site_id?: string | null;
          status?: string;
          device_username?: string;
          device_password_ciphertext?: string;
          hotspot_operator_name?: string;
          hotspot_password_ciphertext?: string;
        },
        {
          controller_site_id?: string | null;
          status?: string;
          updated_at?: string;
          hotspot_operator_id?: string | null;
        }
      >;
      nurupay_webhook_events: TableDefinition<
        {
          event_id: string;
          event_type: string;
          provider_collection_id: string;
          reference: string;
          amount_tzs: number;
          provider_fee_tzs: number;
          currency: string;
          provider_mode: "test" | "live";
          processed_at: string;
        },
        Record<string, unknown>,
        Record<string, unknown>
      >;
    };
    Views: {
      account_device_sessions: { Row: DeviceSessionView; Relationships: [] };
      account_device_bindings: {
        Row: DeviceBindingRow & {
          access_point_name: string;
          session_state: string | null;
          connection_state: string | null;
          access_expires_at: string | null;
          controller_confirmed_at: string | null;
          signal_dbm: number | null;
          controller_revoked_at: string | null;
        };
        Relationships: [];
      };
      account_guest_history: {
        Row: {
          account_id: string;
          device_reference: string;
          visits: number;
          last_visit_at: string;
          first_visit_at: string;
          mobile_number: string | null;
          total_paid_tzs: number;
        };
        Relationships: [];
      };

      account_transactions: {
        Row: {
          id: string;
          account_id: string;
          transaction_type: "payment";
          amount_tzs: number;
          provider_fee_tzs: number;
          status: string;
          created_at: string;
          description: string;
          counterparty: string | null;
          reference: string | null;
        };
        Relationships: [];
      };
    };
    Functions: {
      void_unused_voucher: { Args: { target_voucher_id: string }; Returns: boolean };
      transfer_unused_vouchers: {
        Args: { target_agent_membership_id: string; target_voucher_ids: string[] };
        Returns: number;
      };
      available_free_time: {
        Args: {
          target_account_id: string;
          target_site_id: string;
          target_client_mac: string;
          target_ap_mac: string;
          target_ssid_name: string;
        };
        Returns: number | null;
      };
      claim_free_time: {
        Args: {
          target_account_id: string;
          target_token_hash: string;
          target_client_mac: string;
          target_ap_mac: string;
          target_client_ip: string;
          target_ssid_name: string;
          target_radio_id: number;
          target_site_id: string;
          target_timestamp_ms: number;
        };
        Returns: string;
      };
      remove_access_point: { Args: { target_access_point_id: string }; Returns: boolean };
      save_device_binding: {
        Args: {
          target_access_point_id: string;
          target_package_id: string;
          target_mac: string;
          target_ip: string;
        };
        Returns: string;
      };
      activate_device_binding: {
        Args: { target_binding_id: string; target_radio_id: number };
        Returns: string;
      };
      claim_guest_controller_operation: {
        Args: { target_device_session_id: string; target_kind: "authorize" | "revoke" };
        Returns: string | null;
      };
      release_guest_controller_operation: {
        Args: { target_device_session_id: string; target_lease_id: string };
        Returns: boolean;
      };
      confirm_guest_revocation: {
        Args: { target_device_session_id: string; target_lease_id: string };
        Returns: boolean;
      };
      request_guest_revocation: { Args: { target_device_session_id: string }; Returns: boolean };
      record_controller_clients: {
        Args: {
          target_access_point_id: string;
          target_observed_at: string;
          target_clients: {
            mac: string;
            ssid: string;
            rssiDbm: number | null;
            authStatus: number | null;
            downloadBytes: number | null;
            uploadBytes: number | null;
          }[];
        };
        Returns: number;
      };
      record_guest_traffic: {
        Args: {
          target_access_point_id: string;
          target_observed_at: string;
          target_clients: {
            mac: string;
            ssid: string;
            rssiDbm: number | null;
            authStatus: number | null;
            downloadBytes: number | null;
            uploadBytes: number | null;
          }[];
        };
        Returns: number;
      };
      register_inform_access_point: {
        Args: {
          target_account_id: string;
          target_user_id: string;
          target_serial: string;
          target_mac: string | null;
          target_name: string;
          target_ssid: string;
        };
        Returns: string;
      };
      prepare_inform_adoption: {
        Args: {
          target_access_point_id: string;
          target_account_id: string;
          target_user_id: string;
          target_username_ciphertext: string | null;
          target_password_ciphertext: string | null;
          target_inform_confirmed: boolean;
        };
        Returns: boolean;
      };
      prepare_access_point_readoption: {
        Args: {
          target_access_point_id: string;
          target_account_id: string;
          target_user_id: string;
          target_controller_site_id: string;
          target_controller_mac: string;
          target_username_ciphertext: string;
          target_password_ciphertext: string;
          target_inform_confirmed: boolean;
        };
        Returns: boolean;
      };
      advance_access_point_readoption: {
        Args: {
          target_access_point_id: string;
          target_account_id: string;
          target_requested_at: string;
          target_operation_id: string;
          target_lease_id: string;
          target_step: "started" | "confirmed";
        };
        Returns: boolean;
      };
      search_account_transactions: {
        Args: {
          target_search: string;
          target_status: string;
          target_from: string | null;
          target_to: string | null;
          target_offset: number;
        };
        Returns: Database["public"]["Views"]["account_transactions"]["Row"][];
      };

      enqueue_network_operation: {
        Args: {
          target_access_point_id: string;
          target_kind: string;
          target_payload: Record<string, unknown>;
        };
        Returns: string;
      };
      claim_network_operation: {
        Args: { target_operation_id: string };
        Returns: Record<string, unknown> | null;
      };

      issue_voucher_batch: {
        Args: {
          target_account_id: string;
          target_user_id: string;
          target_request_id: string;
          target_package_id: string;
          target_entries: { digest: string; ciphertext: string }[];
        };
        Returns: string;
      };
      redeem_voucher: {
        Args: {
          target_account_id: string;
          target_code_digest: string;
          target_token_hash: string;
          target_client_mac: string;
          target_ap_mac: string;
          target_client_ip: string;
          target_ssid_name: string;
          target_radio_id: number;
          target_site_id: string;
          target_timestamp_ms: number;
        };
        Returns: string;
      };
      owner_overview: { Args: Record<string, never>; Returns: Record<string, unknown> };
      owner_period_metrics: {
        Args: { target_period: "day" | "week" | "month" };
        Returns: Record<string, unknown>;
      };
      agent_voucher_income: {
        Args: { target_period: "day" | "week" | "month" };
        Returns: Record<string, unknown>;
      };
      save_account_profile: {
        Args: { target_full_name: string; target_business_name: string };
        Returns: boolean;
      };
      set_voucher_agent_access: {
        Args: { target_membership_id: string; target_active: boolean };
        Returns: boolean;
      };

      list_voucher_agents: {
        Args: Record<string, never>;
        Returns: {
          membership_id: string;
          user_id: string;
          full_name: string;
          email: string | null;
          status: AccountMembershipStatus;
          created_at: string;
        }[];
      };
      save_owner_portal: {
        Args: {
          target_account_id: string;
          target_business_name: string;
          target_support_phone: string | null;
          target_welcome_title: string;
          target_welcome_message: string;
          target_background_colour: string;
          target_button_colour: string;
          target_show_packages: boolean;
          target_action: "save" | "publish" | "unpublish";
        };
        Returns: boolean;
      };
      save_owner_portal_v2: {
        Args: {
          target_account_id: string;
          target_business_name: string;
          target_support_phone: string | null;
          target_welcome_title: string;
          target_welcome_message: string;
          target_background_colour: string;
          target_button_colour: string;
          target_show_packages: boolean;
          target_action: "save" | "publish" | "unpublish";
          target_theme_id: PortalThemeId;
          target_brand_mark: string;
          target_eyebrow_text: string;
          target_announcement_text: string;
          target_footer_note: string;
        };
        Returns: boolean;
      };
      save_owner_portal_v3: {
        Args: {
          target_account_id: string;
          target_business_name: string;
          target_support_phone: string | null;
          target_welcome_title: string;
          target_welcome_message: string;
          target_background_colour: string;
          target_button_colour: string;
          target_show_packages: boolean;
          target_action: "save" | "publish" | "unpublish";
          target_theme_id: PortalThemeId;
          target_brand_mark: string;
          target_eyebrow_text: string;
          target_announcement_text: string;
          target_footer_note: string;
          target_logo_position: PortalLogoPosition;
          target_text_alignment: PortalTextAlignment;
          target_button_shape: PortalButtonShape;
          target_button_layout: PortalButtonLayout;
          target_button_text_colour: string | null;
          target_secondary_button_colour: string | null;
          target_secondary_button_text_colour: string | null;
          target_voucher_tab_label: string;
          target_buy_tab_label: string;
          target_connect_button_label: string;
          target_pay_button_label: string;
          target_retry_payment_label: string;
          target_new_voucher_label: string;
          target_choose_package_label: string;
          target_choose_another_package_label: string;
        };
        Returns: boolean;
      };
      save_owner_portal_v4: {
        Args: Database["public"]["Functions"]["save_owner_portal_v3"]["Args"] & {
          target_show_vouchers: boolean;
        };
        Returns: boolean;
      };
      apply_nurupay_webhook: {
        Args: {
          target_event_id: string;
          target_event_type: string;
          target_payment_id: string;
          target_collection_id: string;
          target_reference: string;
          target_amount_tzs: number;
          target_provider_fee_tzs: number;
          target_currency: string;
          target_provider_mode: "test" | "live";
          target_failure_code: string | null;
        };
        Returns: boolean;
      };
      confirm_device_access: {
        Args: { target_authorization_id: string; target_controller_reference: string };
        Returns: boolean;
      };
      claim_device_access_attempt: {
        Args: { target_authorization_id: string };
        Returns: boolean;
      };
      reserve_public_checkout_attempt: {
        Args: { target_account_id: string; target_phone_hash: string };
        Returns: boolean;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
