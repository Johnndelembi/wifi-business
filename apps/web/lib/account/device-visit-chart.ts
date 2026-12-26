const ZONE = "Africa/Dar_es_Salaam";
const dayFormatter = new Intl.DateTimeFormat("en", {
  timeZone: ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function dayKey(value: Date) {
  const parts = dayFormatter.formatToParts(value);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function deviceVisitBuckets(starts: string[], days: 7 | 30, now = new Date()) {
  const today = dayKey(now);
  const midnight = Date.parse(`${today}T00:00:00Z`);
  const buckets = Array.from({ length: days }, (_, index) => ({
    day: new Date(midnight - (days - 1 - index) * 86_400_000).toISOString().slice(0, 10),
    count: 0,
  }));
  const byDay = new Map(buckets.map((bucket) => [bucket.day, bucket]));
  for (const timestamp of starts) {
    const date = new Date(timestamp);
    if (Number.isNaN(date.getTime()) || date > now) continue;
    const bucket = byDay.get(dayKey(date));
    if (bucket) bucket.count += 1;
  }
  return buckets;
}
