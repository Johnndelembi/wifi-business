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
  if (file === "20261228120000_owner_voucher_transfers.sql")
    psql(["-f", "supabase/tests/voucher-transfer-upgrade-before.sql"]);
  psql(["--single-transaction", "-f", `supabase/migrations/${file}`]);
  if (file === "20261228120000_owner_voucher_transfers.sql")
    psql(["-f", "supabase/tests/voucher-transfer-upgrade-after.sql"]);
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
psql(["-f", "supabase/tests/portal-choice-visibility.sql"]);
psql(["-f", "supabase/tests/direct-inform.sql"]);
psql(["-f", "supabase/tests/device-signal-and-income.sql"]);
psql(["-f", "supabase/tests/overview-period-metrics.sql"]);
psql(["-f", "supabase/tests/agent-voucher-income.sql"]);
psql(["-f", "supabase/tests/free-time.sql"]);
psql(["-f", "supabase/tests/void-vouchers.sql"]);
psql(["-f", "supabase/tests/voucher-transfers.sql"]);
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

// Parallel requests for the same WiFi device must reserve only one free grant.
const freeRaceOwner = "83000000-0000-4000-8000-000000000001";
psql([
  "-c",
  `insert into auth.users(id,email,raw_user_meta_data)
    values('${freeRaceOwner}','free-race@example.invalid','{"name":"Free race fixture"}');`,
]);
const freeRaceAccount = psql([
  "-At",
  "-c",
  `select account_id from public.account_memberships where user_id='${freeRaceOwner}';`,
]);
psql([
  "-c",
  `update public.portal_settings set published=true where account_id='${freeRaceAccount}';
   insert into public.access_points(account_id,serial_number,registered_mac,name,ssid_name,status,
     controller_site_id,controller_mac,portal_applied_at,adoption_confirmed_at,setup_state)
   values('${freeRaceAccount}','FREE-RACE-FIXTURE-01','AA:00:00:00:00:80','Free race AP',
     'Race Guest','connected','race-site','AA:00:00:00:00:80',now(),now(),'adopted');
   insert into public.free_time_settings(account_id,enabled,duration_minutes,audience,repeat_days)
   values('${freeRaceAccount}',true,30,'new_only',7);`,
]);
async function freeRaceAttempt(token) {
  const sql = `begin; set local statement_timeout='5s';
    select set_config('request.jwt.claim.role','service_role',true);
    select public.claim_free_time('${freeRaceAccount}',decode(repeat('${token}',64),'hex'),
      '10:00:00:00:00:80','AA:00:00:00:00:80','192.0.2.80'::inet,'Race Guest',
      0::smallint,'race-site',1::bigint);
    select pg_sleep(0.15); commit;`;
  return new Promise((resolve) => {
    const child = spawn("psql", [...base, "-c", sql], { stdio: ["ignore", "pipe", "pipe"] });
    let error = "";
    child.stderr.on("data", (data) => {
      error += data;
    });
    child.on("exit", (code) => resolve({ code, error }));
  });
}
const freeRace = await Promise.all([freeRaceAttempt("c"), freeRaceAttempt("d")]);
if (
  freeRace.filter((result) => result.code === 0).length !== 1 ||
  freeRace.some((result) => /deadlock|statement timeout/i.test(result.error))
)
  throw new Error("Parallel free-time claims must reserve only one grant without deadlock.");
const freeRaceCount = psql([
  "-At",
  "-c",
  `select count(*) from public.free_time_claims where account_id='${freeRaceAccount}' and device_mac='10:00:00:00:00:80';`,
]);
if (freeRaceCount !== "1") throw new Error("Parallel free-time claims created extra grants.");
console.log("Concurrent free-time claims passed: one device received one grant.");

// Deletion and redemption lock the same unused voucher row; only one can commit.
const voidRaceOwner = "85000000-0000-4000-8000-000000000001";
psql([
  "-c",
  `insert into auth.users(id,email,raw_user_meta_data)
    values('${voidRaceOwner}','void-race@example.invalid','{"name":"Void race fixture"}');`,
]);
const voidRaceAccount = psql([
  "-At",
  "-c",
  `select account_id from public.account_memberships where user_id='${voidRaceOwner}';`,
]);
psql([
  "-c",
  `update public.portal_settings set published=true where account_id='${voidRaceAccount}';
   insert into public.voucher_packages(id,account_id,name,price_tzs,duration_minutes)
     values('85000000-0000-4000-8000-000000000002','${voidRaceAccount}','Race package',1000,60);
   insert into public.access_points(account_id,serial_number,registered_mac,name,ssid_name,status,
     controller_site_id,controller_mac,portal_applied_at,adoption_confirmed_at,setup_state)
   values('${voidRaceAccount}','VOID-RACE-FIXTURE-01','AA:00:00:00:00:85','Void race AP',
     'Race Guest','connected','void-race-site','AA:00:00:00:00:85',now(),now(),'adopted');
   select set_config('request.jwt.claim.role','service_role',false);
   select public.issue_voucher_batch('${voidRaceAccount}','${voidRaceOwner}',
     '85000000-0000-4000-8000-000000000003','85000000-0000-4000-8000-000000000002',
     jsonb_build_array(jsonb_build_object('digest',repeat('e',64),'ciphertext',repeat('x',80))));`,
]);
const voidRaceVoucher = psql([
  "-At",
  "-c",
  `select id from public.vouchers where account_id='${voidRaceAccount}' and code_digest=repeat('e',64);`,
]);
async function voidRaceAttempt(kind) {
  const command =
    kind === "delete"
      ? `select set_config('request.jwt.claim.role','authenticated',true);
       select set_config('request.jwt.claim.sub','${voidRaceOwner}',true);
       do $$ begin if not public.void_unused_voucher('${voidRaceVoucher}')
         then raise exception 'Delete lost race';end if;end;$$;`
      : `select set_config('request.jwt.claim.role','service_role',true);
       select public.redeem_voucher('${voidRaceAccount}',repeat('e',64),decode(repeat('e',64),'hex'),
         '10:00:00:00:00:85','AA:00:00:00:00:85','192.0.2.85'::inet,'Race Guest',
         0::smallint,'void-race-site',1::bigint);`;
  const sql = `begin; set local statement_timeout='5s'; ${command} select pg_sleep(0.15); commit;`;
  return new Promise((resolve) => {
    const child = spawn("psql", [...base, "-c", sql], { stdio: ["ignore", "pipe", "pipe"] });
    let error = "";
    child.stderr.on("data", (data) => {
      error += data;
    });
    child.on("exit", (code) => resolve({ code, error }));
  });
}
const voidRace = await Promise.all([voidRaceAttempt("delete"), voidRaceAttempt("redeem")]);
if (
  voidRace.filter((result) => result.code === 0).length !== 1 ||
  voidRace.some((result) => /deadlock|statement timeout/i.test(result.error))
)
  throw new Error(
    "Voucher deletion and redemption must admit exactly one winner without deadlock.",
  );
const voidRaceStatus = psql([
  "-At",
  "-c",
  `select status from public.vouchers where id='${voidRaceVoucher}';`,
]);
if (voidRaceStatus !== "void" && voidRaceStatus !== "redeeming")
  throw new Error("Voucher race left an invalid status.");
console.log("Concurrent voucher deletion passed: the code was either voided or redeemed once.");
