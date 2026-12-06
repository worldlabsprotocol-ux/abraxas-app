import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import pg from "pg";

const url = new URL(process.env.TOKEN_TRUST_QUOTA_TEST_DATABASE_URL ?? "");
assert.equal(url.protocol, "postgresql:");
assert.equal(url.hostname, "127.0.0.1");
assert.equal(url.pathname, "/token_trust_quota_test");
assert.equal(url.search, "");
const admin = new pg.Client({ connectionString: url.href });
const pools = Array.from({ length: 2 }, () => new pg.Pool({
  connectionString: url.href, max: 12, options: "-c role=token_trust_quota_executor",
}));
const query = "SELECT * FROM token_trust_quota.reserve()";
const reserve = async (index) => (await pools[index % pools.length].query(query)).rows[0];

try {
  await admin.connect();
  await admin.query("CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;");
  await admin.query(await readFile(new URL("./token_trust_quota.sql", import.meta.url), "utf8"));
  const transaction = await pools[0].connect();
  try {
    await transaction.query("BEGIN");
    assert.equal((await transaction.query(query)).rows[0].allowed, true);
    await transaction.query("ROLLBACK");
  } finally {
    transaction.release();
  }
  assert.equal((await admin.query("SELECT cardinality(reservations) AS size FROM token_trust_quota.budget")).rows[0].size, 0);
  const concurrent = await Promise.all(Array.from({ length: 24 }, (_, index) => reserve(index)));
  assert.equal(concurrent.filter((r) => r.allowed).length, 10);
  assert(concurrent.filter((r) => !r.allowed).every((r) => r.retry_after_sec >= 1 && r.retry_after_sec <= 60));
  assert.equal((await admin.query("SELECT cardinality(reservations) AS size FROM token_trust_quota.budget")).rows[0].size, 10);

  await admin.query(`UPDATE token_trust_quota.budget SET reservations =
    ARRAY(SELECT clock_timestamp() - interval '2 hours' FROM generate_series(1, 49))`);
  const daily = await Promise.all([reserve(0), reserve(1)]);
  assert.equal(daily.filter((r) => r.allowed).length, 1);
  assert(daily.some((r) => !r.allowed && r.retry_after_sec > 60));
  assert.equal((await admin.query("SELECT cardinality(reservations) AS size FROM token_trust_quota.budget")).rows[0].size, 50);

  await admin.query(`UPDATE token_trust_quota.budget SET reservations =
    ARRAY(SELECT clock_timestamp() - interval '24 hours 1 minute' FROM generate_series(1, 50))`);
  assert.equal((await reserve(0)).allowed, true);
  assert.equal((await admin.query("SELECT cardinality(reservations) AS size FROM token_trust_quota.budget")).rows[0].size, 1);
  for (const role of ["anon", "authenticated", "service_role"]) {
    await admin.query(`SET ROLE ${role}`);
    await assert.rejects(admin.query(query), { code: "42501" });
    await admin.query("RESET ROLE");
  }
  await assert.rejects(pools[0].query("SELECT * FROM token_trust_quota.budget"), { code: "42501" });
  console.log("PASS: concurrent instances, rolling limits, retry, bounded storage and grants");
} finally {
  await Promise.all(pools.map((pool) => pool.end()));
  await admin.end();
}
