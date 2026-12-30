export type PortalChoice = "voucher" | "buy";

export function activePortalChoice(
  preferred: PortalChoice,
  showVouchers: boolean,
  showPackages: boolean,
): PortalChoice | null {
  if (preferred === "voucher" && showVouchers) return "voucher";
  if (preferred === "buy" && showPackages) return "buy";
  if (showVouchers) return "voucher";
  if (showPackages) return "buy";
  return null;
}
