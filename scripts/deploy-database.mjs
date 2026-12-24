import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";

if (!process.env.SUPABASE_DB_URL) process.loadEnvFile("apps/web/.env.local");
const connection = process.env.SUPABASE_DB_URL ?? "";
if (connection === "") throw new Error("Set SUPABASE_DB_URL in apps/web/.env.local.");
const url = new URL(connection),
  project = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").hostname.split(".")[0];
const user = decodeURIComponent(url.username);
if (
  !url.hostname.includes("supabase") ||
  (!user.endsWith(`.${project}`) && url.hostname !== `db.${project}.supabase.co`)
)
  throw new Error("The database target does not match the configured Supabase project.");
const env = {
  ...process.env,
  PGHOST: url.hostname,
  PGPORT: url.port || "5432",
  PGDATABASE: url.pathname.slice(1) || "postgres",
  PGUSER: user,
  PGPASSWORD: decodeURIComponent(url.password),
  PGSSLMODE: "verify-full",
  PGSSLROOTCERT: process.env.SUPABASE_DB_CA_CERT_FILE ?? process.env.PGSSLROOTCERT ?? "system",
  PGCONNECT_TIMEOUT: "10",
};
function sql(input) {
  const result = spawnSync(
    "psql",
    ["-X", "-q", "-A", "-t", "--no-password", "-v", "ON_ERROR_STOP=1"],
    { input, encoding: "utf8", env, maxBuffer: 2_097_152 },
  );
  if (result.status !== 0) throw new Error(result.stderr || "Database command failed.");
  return result.stdout.trim();
}
const applied = new Set(
  sql("select version from supabase_migrations.schema_migrations order by version;").split("\n"),
);
for (const file of readdirSync("supabase/migrations")
  .filter((f) => /^\d+_.+\.sql$/.test(f))
  .sort()) {
  const version = file.split("_")[0];
  if (applied.has(version)) continue;
  const name = file.slice(version.length + 1, -4),
    body = readFileSync(`supabase/migrations/${file}`, "utf8");
  if (body.includes("$hashinet_migration_body$"))
    throw new Error("Reserved migration quoting token.");
  sql(
    `begin;select pg_advisory_xact_lock(hashtextextended('hashinet:migrations',0));\n${body}\ninsert into supabase_migrations.schema_migrations(version,name,statements) values('${version}','${name.replaceAll("'", "''")}',array[$hashinet_migration_body$${body}$hashinet_migration_body$]);commit;`,
  );
  console.log(`Applied migration: ${file}`);
}
console.log("Supabase migrations match the local migration history.");
