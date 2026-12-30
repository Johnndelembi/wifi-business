const MISSING_SCHEMA_CODES = new Set([
  "42P01",
  "42703",
  "42883",
  "PGRST202",
  "PGRST204",
  "PGRST205",
]);

export function isMissingSchemaObject(error: { code: string } | null) {
  return error !== null && MISSING_SCHEMA_CODES.has(error.code);
}
