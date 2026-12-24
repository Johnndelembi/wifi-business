/** Accepts common Tanzanian mobile formats and returns the E.164 number used by Supabase Auth. */
export function normalizeTanzaniaPhone(value: string): string | null {
  const digits = value.trim().replace(/\D/g, "");
  if (/^255[67]\d{8}$/.test(digits)) return `+${digits}`;
  if (/^0[67]\d{8}$/.test(digits)) return `+255${digits.slice(1)}`;
  return null;
}
