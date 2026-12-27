export type VoucherDateType = "created" | "used";

export type VoucherDateFilter = {
  dateType: VoucherDateType;
  from: string | null;
  to: string | null;
};

function boundary(value: unknown, end: boolean): string | null | false {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const calendarDay = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(calendarDay.getTime()) || calendarDay.toISOString().slice(0, 10) !== value)
    return false;
  const localMidnight = new Date(`${value}T00:00:00+03:00`);
  return new Date(localMidnight.getTime() + (end ? 86_400_000 : 0)).toISOString();
}

/** Parse inclusive calendar dates in Africa/Dar_es_Salaam into UTC query boundaries. */
export function parseVoucherDateFilter(
  dateTypeValue: unknown,
  fromValue: unknown,
  toValue: unknown,
): VoucherDateFilter | null {
  const dateType =
    dateTypeValue === null || dateTypeValue === undefined || dateTypeValue === ""
      ? "created"
      : dateTypeValue;
  if (dateType !== "created" && dateType !== "used") return null;
  const from = boundary(fromValue, false);
  const to = boundary(toValue, true);
  if (from === false || to === false || (from !== null && to !== null && from >= to)) return null;
  return { dateType, from, to };
}
