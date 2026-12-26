import { spawn, spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";

const connection = process.env.TEST_DATABASE_URL ?? "";
const url = new URL(connection);
if (
  !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
  url.pathname !== "/hashinet_test"
) {
  throw new Error("Database tests require a loopback PostgreSQL database named hashinet_test.");
}
const base = [connection, "-X", "-q", "-v", "ON_ERROR_STOP=1"];
function psql(args) {
  const result = spawnSync("psql", [...base, ...args], {
    encoding: "utf8",
    env: { ...process.env, PGOPTIONS: "-c client_min_messages=warning" },
  });
  if (result.status !== 0) throw new Error(result.stderr || "Database command failed.");
  return result.stdout.trim();
}
psql([
  "-c",
  "drop schema if exists private cascade; drop schema if exists public cascade; drop schema if exists auth cascade; drop schema if exists storage cascade; create schema public;",
]);
psql(["-f", "supabase/tests/bootstrap.sql"]);
for (const file of readdirSync("supabase/migrations")
  .filter((f) => f.endsWith(".sql"))
  .sort()) {
  if (file === "20261223200000_direct_inform_adoption.sql")
    psql([
      "-c",
      `insert into auth.users(id,email,raw_user_meta_data) values
      ('90000000-0000-4000-8000-000000000001','upgrade-fixture@example.invalid','{"name":"Fixture upgrade owner"}');
      insert into public.access_points(id,account_id,serial_number,device_key_ciphertext,controller_operation_id,status)
      select '90000000-0000-4000-8000-000000000002',account_id,'UPGRADE-FIXTURE-01','fixture-private-ciphertext','fixture-import-reference','needs_attention'
      from public.account_memberships where user_id='90000000-0000-4000-8000-000000000001';
      insert into public.network_operations(account_id,access_point_id,created_by,kind)
      select account_id,'90000000-0000-4000-8000-000000000002',user_id,'onboard' from public.account_memberships where user_id='90000000-0000-4000-8000-000000000001';`,
    ]);
  psql(["--single-transaction", "-f", `supabase/migrations/${file}`]);
  if (file === "20261223200000_direct_inform_adoption.sql")
    psql([
      "-c",
      `do $$ begin
      if not exists(select 1 from private.retired_ap_onboarding where access_point_id='90000000-0000-4000-8000-000000000002'
        and device_key_ciphertext='fixture-private-ciphertext' and controller_operation_id='fixture-import-reference')
        then raise exception 'Upgrade discarded encrypted setup data';end if;
      if not exists(select 1 from public.access_points where id='90000000-0000-4000-8000-000000000002' and registered_mac is null and status='registered')
        then raise exception 'Upgrade lost or invented AP identity';end if;
      if exists(select 1 from public.network_operations where access_point_id='90000000-0000-4000-8000-000000000002' and status<>'failed')
        then raise exception 'Old import survived as an active adoption job';end if;
      end;$$;
      delete from public.accounts where id in(select account_id from public.account_memberships where user_id='90000000-0000-4000-8000-000000000001');
      delete from auth.users where id='90000000-0000-4000-8000-000000000001';`,
    ]);
  console.log(`Migration passed: ${file}`);
}
psql(["-f", "supabase/tests/workspace.sql"]);
psql(["-f", "supabase/tests/portal-themes.sql"]);
psql(["-f", "supabase/tests/portal-composer-v3.sql"]);
psql(["-f", "supabase/tests/direct-inform.sql"]);
psql(["-f", "supabase/tests/device-signal-and-income.sql"]);
psql(["-f", "supabase/tests/revocation-and-bindings.sql"]);
psql(["-f", "supabase/tests/access-point-removal.sql"]);
psql(["-f", "supabase/tests/access-point-readoption.sql"]);
console.log(
  "Database contracts passed: issuance, retries, single use, controller proof, expiry and RLS.",
);
const account = psql([
  "-At",
  "-c",
  "select account_id from public.account_memberships where user_id = '10000000-0000-4000-8000-000000000001';",
]);
async function race(client, token) {
  const sql = `begin; select set_config('request.jwt.claim.role','service_role',false); select public.redeem_voucher('${account}', repeat('b',64),decode(repeat('${token}',64),'hex'),'10:00:00:00:00:0${client}','AA:00:00:00:00:01','192.0.2.${client}'::inet,'Fixture Guest',0::smallint,'fixture-site',1); select pg_sleep(0.2); commit;`;
  return new Promise((resolve) => {
    const process = spawn("psql", [...base, "-c", sql], { stdio: ["ignore", "pipe", "pipe"] });
    let error = "";
    process.stderr.on("data", (data) => {
      error += data;
    });
    process.on("exit", (code) => resolve({ code, error }));
  });
}
const results = await Promise.all([race(2, "2"), race(3, "3")]);
if (
  results.filter((r) => r.code === 0).length !== 1 ||
  results.filter((r) => r.code !== 0 && r.error.includes("already used")).length !== 1
) {
  throw new Error("Concurrent redemption must accept exactly one device.");
}
const count = psql([
  "-At",
  "-c",
  "select count(*) from public.device_access_authorizations a join public.vouchers v on v.id = a.voucher_id where v.code_digest = repeat('b',64);",
]);
if (count !== "1") throw new Error("Concurrent redemption created multiple access entitlements.");
console.log("Concurrent redemption passed: one device accepted, the other refused.");

// Exercise removal and worker admission on separate connections, rather than only simulating leases.
const removalOwner = "81000000-0000-4000-8000-000000000001";
psql([
  "-c",
  `insert into auth.users(id,email,raw_user_meta_data)
    values('${removalOwner}','removal-race@example.invalid','{"name":"Removal race fixture"}');`,
]);
const removalAccount = psql([
  "-At",
  "-c",
  `select account_id from public.account_memberships where user_id='${removalOwner}';`,
]);
const removalAp = psql([
  "-At",
  "-c",
  `insert into public.access_points(account_id,serial_number,registered_mac,name,ssid_name)
    values('${removalAccount}','REMOVALRACEFIXTURE01','AA:00:00:00:FE:01','Removal race fixture','Fixture race') returning id;`,
]);
const removalJob = psql([
  "-At",
  "-c",
  `insert into public.network_operations(account_id,access_point_id,created_by,kind)
    values('${removalAccount}','${removalAp}','${removalOwner}','sync') returning id;`,
]);
async function removalAttempt(command, role) {
  const sql = `begin; set local statement_timeout='5s';
    select set_config('request.jwt.claim.role','${role}',true);
    select set_config('request.jwt.claim.sub','${removalOwner}',true);
    ${command}; select pg_sleep(0.15); commit;`;
  return new Promise((resolve) => {
    const child = spawn("psql", [...base, "-c", sql], { stdio: ["ignore", "pipe", "pipe"] });
    let error = "";
    child.stderr.on("data", (data) => {
      error += data;
    });
    child.on("exit", (code) => resolve({ code, error }));
  });
}
const removalRace = await Promise.all([
  removalAttempt(`select public.remove_access_point('${removalAp}')`, "authenticated"),
  removalAttempt(
    `do $$ begin if public.claim_network_operation('${removalJob}') is null then raise exception 'Fixture mutation was not admitted';end if;end;$$`,
    "service_role",
  ),
]);
if (
  removalRace.filter((result) => result.code === 0).length !== 1 ||
  removalRace.some((result) => /deadlock|statement timeout/i.test(result.error))
)
  throw new Error(
    "Concurrent AP removal and controller mutation must admit one operation without deadlock.",
  );
const removalState = psql([
  "-At",
  "-c",
  `select count(*) from public.access_points ap join public.network_operations n on n.access_point_id=ap.id
    where ap.id='${removalAp}' and ap.removed_at is not null and n.status='running';`,
]);
if (removalState !== "0")
  throw new Error("A removed AP retained a newly admitted controller mutation.");
console.log(
  "Concurrent AP removal passed: one operation admitted, with no stale mutation or deadlock.",
);
