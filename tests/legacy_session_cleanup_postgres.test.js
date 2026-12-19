import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { after, test } from "node:test";

const execFileAsync = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const databaseName = process.env.LEGACY_SESSION_CLEANUP_TEST_DATABASE;
const configuredDatabase = process.env.DATABASE_URL
  ? decodeURIComponent(new URL(process.env.DATABASE_URL).pathname.slice(1))
  : undefined;

if (
  !databaseName ||
  !/^legacy_session_cleanup_[a-f0-9]{32}$/u.test(databaseName) ||
  configuredDatabase !== databaseName
) {
  throw new Error(
    "Run through test:legacy-session-cleanup:postgres; only its disposable database is accepted.",
  );
}

let pool;

after(async () => {
  if (pool) await pool.end();
});

async function rows(query, parameters) {
  const result = await pool.query(query, parameters);
  return JSON.parse(JSON.stringify(result.rows));
}

async function tableSchema(tableName) {
  return {
    columns: await rows(
      `SELECT column_name, data_type, is_nullable, character_maximum_length,
              column_default, ordinal_position
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = $1
       ORDER BY ordinal_position`,
      [tableName],
    ),
    constraints: await rows(
      `SELECT conname AS name, contype AS type, pg_get_constraintdef(oid) AS definition
       FROM pg_constraint
       WHERE conrelid = ('public.' || $1::text)::regclass
       ORDER BY conname`,
      [tableName],
    ),
    indexes: await rows(
      `SELECT indexname, indexdef
       FROM pg_indexes
       WHERE schemaname = 'public' AND tablename = $1
       ORDER BY indexname`,
      [tableName],
    ),
  };
}

async function foreignKeyDefinitions() {
  return rows(
    `SELECT con.conname AS name,
            con.conrelid::regclass::text AS source_table,
            con.confrelid::regclass::text AS target_table,
            pg_get_constraintdef(con.oid) AS definition
     FROM pg_constraint AS con
     WHERE con.contype = 'f' AND con.connamespace = 'public'::regnamespace
     ORDER BY con.conname`,
  );
}

async function readPreservedState() {
  return {
    usersSchema: await tableSchema("users"),
    users: await rows(
      "SELECT to_jsonb(user_row) AS row FROM public.users AS user_row ORDER BY id",
    ),
    sessionSchema: await tableSchema("sessions"),
    sessionTriggers: await rows(
      `SELECT tgname AS name
       FROM pg_trigger
       WHERE tgrelid = 'public.sessions'::regclass
         AND NOT tgisinternal
       ORDER BY tgname`,
    ),
    foreignKeys: await foreignKeyDefinitions(),
    properties: await rows(
      "SELECT to_jsonb(property_row) AS row FROM public.properties AS property_row ORDER BY property_id",
    ),
    moduleData: await rows(
      `SELECT to_jsonb(module_row) AS row FROM public.module_data AS module_row
       ORDER BY tenant_id, module_name, data_key`,
    ),
    auditData: await rows(
      `SELECT to_jsonb(audit_row) AS row FROM public.audit_events AS audit_row
       ORDER BY tenant_id, sequence_id, event_id`,
    ),
  };
}

async function runCleanup(expectedRows, approvalReference = "TEST-77") {
  const cleanupScript = path.join(
    root,
    "scripts/src/legacy-session-cleanup.ts",
  );
  const tsx = path.join(root, "scripts/node_modules/.bin/tsx");
  const args = [
    cleanupScript,
    "apply",
    "--environment",
    "development",
    "--database",
    databaseName,
    "--expected-rows",
    String(expectedRows),
    "--approval-reference",
    approvalReference,
    "--confirm",
    `development/${databaseName}`,
  ];

  try {
    const { stdout, stderr } = await execFileAsync(tsx, args, {
      cwd: root,
      env: {
        ...process.env,
        DATABASE_URL: process.env.DATABASE_URL,
        REALESTATEX_DEPLOYMENT_ENV: "development",
      },
      maxBuffer: 16 * 1024 * 1024,
    });
    return { exitCode: 0, output: `${stdout}\n${stderr}` };
  } catch (error) {
    return {
      exitCode: typeof error.code === "number" ? error.code : 1,
      output: `${error.stdout ?? ""}\n${error.stderr ?? ""}\n${error.message}`,
    };
  }
}

async function cleanupAttempt(approvalReference) {
  const attempts = await rows(
    `SELECT target_environment, target_database, approval_reference,
            reviewed_count, observed_count, outcome, attempted_at
     FROM public.session_cleanup_attempts
     WHERE approval_reference = $1
     ORDER BY attempted_at DESC, attempt_id DESC
     LIMIT 1`,
    [approvalReference],
  );
  assert.equal(
    attempts.length,
    1,
    `expected one durable cleanup attempt for ${approvalReference}`,
  );
  return attempts[0];
}

function startCleanup(expectedRows, applicationName, lockTimeoutMs) {
  const cleanupScript = path.join(
    root,
    "scripts/src/legacy-session-cleanup.ts",
  );
  const tsx = path.join(root, "scripts/node_modules/.bin/tsx");
  const args = [
    cleanupScript,
    "apply",
    "--environment",
    "development",
    "--database",
    databaseName,
    "--expected-rows",
    String(expectedRows),
    "--approval-reference",
    "TEST-77",
    "--confirm",
    `development/${databaseName}`,
  ];
  const databaseUrl = new URL(process.env.DATABASE_URL);
  databaseUrl.searchParams.set("application_name", applicationName);

  let child;
  const result = new Promise((resolve) => {
    child = execFile(
      tsx,
      args,
      {
        cwd: root,
        env: {
          ...process.env,
          DATABASE_URL: databaseUrl.toString(),
          REALESTATEX_DEPLOYMENT_ENV: "development",
          ...(lockTimeoutMs === undefined
            ? {}
            : {
                REALESTATEX_SESSION_CLEANUP_LOCK_TIMEOUT_MS: String(
                  lockTimeoutMs,
                ),
              }),
        },
        maxBuffer: 16 * 1024 * 1024,
      },
      (error, stdout, stderr) => {
        resolve({
          exitCode: error
            ? typeof error.code === "number"
              ? error.code
              : 1
            : 0,
          output: `${stdout ?? ""}\n${stderr ?? ""}\n${error?.message ?? ""}`,
        });
      },
    );
  });
  return { result, cancel: () => child.kill("SIGTERM") };
}

async function waitForCleanupLock(applicationName) {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const activity = await rows(
      `SELECT wait_event_type, query
       FROM pg_stat_activity
       WHERE datname = current_database() AND application_name = $1`,
      [applicationName],
    );
    if (
      activity.some(
        (row) =>
          row.wait_event_type === "Lock" &&
          row.query.toLowerCase().includes("lock table public.sessions"),
      )
    ) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(
    `Cleanup did not visibly wait for the sessions table lock (${applicationName}).`,
  );
}

test("PostgreSQL cleanup keeps active/grace sessions and customer data, and rolls back a stale preview", async () => {
  const { requireDb } = await import("../lib/db/src/index.ts");
  pool = requireDb().pool;

  await pool.query(
    `INSERT INTO public.tenants (id, name, is_personal)
     VALUES ('00000000-0000-0000-0000-000000000001', 'Cleanup test tenant', true)`,
  );
  await pool.query(
    `INSERT INTO public.users (id, email, first_name, last_name, tenant_id)
     VALUES ('cleanup-test-user', 'cleanup-test@example.invalid', 'Cleanup', 'Test',
             '00000000-0000-0000-0000-000000000001')`,
  );
  await pool.query(
    `INSERT INTO public.properties
       (property_id, owner_id, adres, type, bouwjaar, woonoppervlak, energielabel, kenmerken)
     VALUES ('cleanup-test-property', 'cleanup-test-user', 'Testlaan 1', 'Appartement',
             1999, 80, 'C', '{"source":"integration-test"}'::jsonb)`,
  );
  await pool.query(
    `INSERT INTO public.module_data (tenant_id, module_name, data_key, data, source_file)
     VALUES ('00000000-0000-0000-0000-000000000001', 'CleanupTest', 'customer-record',
             '{"customer":"preserve-me"}'::jsonb, 'cleanup-test.json')`,
  );
  await pool.query(
    `INSERT INTO public.audit_events
       (event_id, tenant_id, sequence_id, previous_hash, event_hash, action,
        entity_type, entity_id, actor_id, metadata)
     VALUES ('cleanup-test-audit', '00000000-0000-0000-0000-000000000001',
             1, NULL, 'cleanup-test-hash', 'cleanup.test.seeded',
             'property', 'cleanup-test-property', 'cleanup-test-user',
             '{"preserve":true}'::jsonb)`,
  );
  await pool.query(
    `INSERT INTO public.sessions (sid, sess, expire)
     VALUES
       ('active-session', '{"access_token":"keep-active"}'::jsonb,
        (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') + INTERVAL '1 day'),
       ('grace-session', '{"user":{"id":"grace-user"}}'::jsonb,
        (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') - INTERVAL '29 days'),
       ('near-boundary-session', '{"user":{"id":"recently-expired"}}'::jsonb,
        (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') - INTERVAL '29 days 23 hours'),
       ('old-token-session', '{"refresh_token":"expired"}'::jsonb,
        (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') - INTERVAL '31 days'),
       ('old-session-without-token', '{"user":{"id":"old-user"}}'::jsonb,
        (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') - INTERVAL '90 days')`,
  );

  const initialSessions = await rows(
    "SELECT to_jsonb(session_row) AS row FROM public.sessions AS session_row ORDER BY sid",
  );
  assert.equal(initialSessions.length, 5);

  const baseline = await readPreservedState();
  assert.ok(
    baseline.foreignKeys.some(
      (foreignKey) =>
        foreignKey.source_table === "users" &&
        foreignKey.target_table === "tenants",
    ),
    "fixture should include the users-to-tenants foreign key",
  );
  assert.equal(
    baseline.foreignKeys.some(
      (foreignKey) =>
        foreignKey.source_table === "sessions" ||
        foreignKey.target_table === "sessions",
    ),
    false,
    "session cleanup fixture must not add a session foreign key",
  );
  assert.deepEqual(
    baseline.sessionTriggers,
    [],
    "session cleanup fixture must not add a user-defined session trigger",
  );
  assert.deepEqual(
    baseline.sessionSchema.columns.map((column) => [
      column.column_name,
      column.data_type,
      column.is_nullable,
    ]),
    [
      ["sid", "character varying", "NO"],
      ["sess", "jsonb", "NO"],
      ["expire", "timestamp without time zone", "NO"],
    ],
  );

  await pool.query(
    `CREATE TABLE public.session_cleanup_reference_fixture (
       session_sid varchar PRIMARY KEY REFERENCES public.sessions(sid)
     )`,
  );
  await pool.query(
    `INSERT INTO public.session_cleanup_reference_fixture (session_sid)
     VALUES ('active-session')`,
  );
  try {
    const blockedByForeignKey = await runCleanup(2);
    assert.notEqual(blockedByForeignKey.exitCode, 0, blockedByForeignKey.output);
    assert.match(
      blockedByForeignKey.output,
      /foreign keys: 1; user triggers: 0/u,
    );
    assert.match(blockedByForeignKey.output, /No rows were deleted/u);
    assert.deepEqual(
      await rows(
        "SELECT to_jsonb(session_row) AS row FROM public.sessions AS session_row ORDER BY sid",
      ),
      initialSessions,
      "a real foreign key referencing sessions must block cleanup without deleting any session",
    );
  } finally {
    await pool.query("DROP TABLE public.session_cleanup_reference_fixture");
  }

  try {
    await pool.query(
      `CREATE TABLE public.session_cleanup_owned_reference_fixture (
         sid varchar PRIMARY KEY
       )`,
    );
    await pool.query(
      `INSERT INTO public.session_cleanup_owned_reference_fixture (sid)
       SELECT sid FROM public.sessions`,
    );
    await pool.query(
      `ALTER TABLE public.sessions
       ADD CONSTRAINT sessions_cleanup_owned_reference_fk
       FOREIGN KEY (sid)
       REFERENCES public.session_cleanup_owned_reference_fixture (sid)`,
    );

    const sessionsOwnedForeignKeys = await foreignKeyDefinitions();
    assert.ok(
      sessionsOwnedForeignKeys.some(
        (foreignKey) =>
          foreignKey.source_table === "sessions" &&
          foreignKey.target_table === "session_cleanup_owned_reference_fixture",
      ),
      "the PostgreSQL catalog should report a foreign key owned by sessions",
    );
    assert.deepEqual(
      (await tableSchema("sessions")).columns,
      baseline.sessionSchema.columns,
      "adding a session foreign key must not change the expected session columns",
    );

    const blockedByOwnedForeignKey = await runCleanup(2);
    assert.notEqual(
      blockedByOwnedForeignKey.exitCode,
      0,
      blockedByOwnedForeignKey.output,
    );
    assert.match(
      blockedByOwnedForeignKey.output,
      /foreign keys: 1; user triggers: 0/u,
    );
    assert.match(blockedByOwnedForeignKey.output, /No rows were deleted/u);
    assert.deepEqual(
      await rows(
        "SELECT to_jsonb(session_row) AS row FROM public.sessions AS session_row ORDER BY sid",
      ),
      initialSessions,
      "a foreign key owned by sessions must block cleanup without changing any session row",
    );
  } finally {
    await pool.query(
      `ALTER TABLE public.sessions
       DROP CONSTRAINT IF EXISTS sessions_cleanup_owned_reference_fk`,
    );
    await pool.query(
      "DROP TABLE IF EXISTS public.session_cleanup_owned_reference_fixture",
    );
  }
  assert.deepEqual(
    await rows(
      "SELECT to_jsonb(session_row) AS row FROM public.sessions AS session_row ORDER BY sid",
    ),
    initialSessions,
    "removing the owned-foreign-key fixture must leave every session row unchanged",
  );
  assert.equal(
    (
      await rows(
        "SELECT to_regclass('public.session_cleanup_owned_reference_fixture') AS fixture",
      )
    )[0].fixture,
    null,
    "the owned-foreign-key fixture table must be removed",
  );

  await pool.query(
    `CREATE FUNCTION public.session_cleanup_test_trigger()
     RETURNS trigger
     LANGUAGE plpgsql
     AS $$
     BEGIN
       RETURN OLD;
     END;
     $$`,
  );
  await pool.query(
    `CREATE TRIGGER session_cleanup_test_trigger
     BEFORE DELETE ON public.sessions
     FOR EACH ROW
     EXECUTE FUNCTION public.session_cleanup_test_trigger()`,
  );
  try {
    const blockedByTrigger = await runCleanup(2);
    assert.notEqual(blockedByTrigger.exitCode, 0, blockedByTrigger.output);
    assert.match(
      blockedByTrigger.output,
      /foreign keys: 0; user triggers: 1/u,
    );
    assert.match(blockedByTrigger.output, /No rows were deleted/u);
    assert.deepEqual(
      await rows(
        "SELECT to_jsonb(session_row) AS row FROM public.sessions AS session_row ORDER BY sid",
      ),
      initialSessions,
      "a real user-defined sessions trigger must block cleanup without deleting any session",
    );
  } finally {
    await pool.query("DROP TRIGGER session_cleanup_test_trigger ON public.sessions");
    await pool.query("DROP FUNCTION public.session_cleanup_test_trigger()");
  }

  assert.deepEqual(await readPreservedState(), baseline);

  const stalePreview = await runCleanup(1, "TEST-STALE");
  assert.notEqual(stalePreview.exitCode, 0, stalePreview.output);
  assert.match(
    stalePreview.output,
    /Preview changed: expected 1 eligible row\(s\), found 2/u,
  );
  const staleAttempt = await cleanupAttempt("TEST-STALE");
  assert.deepEqual(
    {
      target_environment: staleAttempt.target_environment,
      target_database: staleAttempt.target_database,
      approval_reference: staleAttempt.approval_reference,
      reviewed_count: staleAttempt.reviewed_count,
      observed_count: staleAttempt.observed_count,
      outcome: staleAttempt.outcome,
    },
    {
      target_environment: "development",
      target_database: databaseName,
      approval_reference: "TEST-STALE",
      reviewed_count: 1,
      observed_count: 2,
      outcome: "rejected",
    },
  );
  assert.ok(Number.isFinite(Date.parse(staleAttempt.attempted_at)));
  assert.doesNotMatch(
    JSON.stringify(staleAttempt),
    /active-session|old-token-session|keep-active|refresh_token/u,
    "operational cleanup records must not contain session IDs or payloads",
  );
  assert.deepEqual(
    await rows(
      "SELECT to_jsonb(session_row) AS row FROM public.sessions AS session_row ORDER BY sid",
    ),
    initialSessions,
    "a preview-count mismatch must roll back without deleting any session",
  );
  assert.deepEqual(await readPreservedState(), baseline);

  const lockHolder = await pool.connect();
  await lockHolder.query("BEGIN");
  await lockHolder.query(
    "LOCK TABLE public.sessions IN ACCESS EXCLUSIVE MODE",
  );
  const timeoutApplicationName = "legacy-session-cleanup-timeout-test";
  const timedOutApply = startCleanup(2, timeoutApplicationName, 300);
  let lockHolderTransactionOpen = true;
  try {
    await waitForCleanupLock(timeoutApplicationName);
    const timeoutResult = await timedOutApply.result;
    assert.notEqual(timeoutResult.exitCode, 0, timeoutResult.output);
    assert.match(
      timeoutResult.output,
      /Timed out waiting 300 ms for the public\.sessions table lock/u,
    );
    assert.match(
      timeoutResult.output,
      /transaction was rolled back; no sessions were deleted/u,
    );
  } finally {
    if (lockHolderTransactionOpen) {
      await lockHolder.query("ROLLBACK");
    }
    lockHolder.release();
  }
  assert.deepEqual(
    await rows(
      "SELECT to_jsonb(session_row) AS row FROM public.sessions AS session_row ORDER BY sid",
    ),
    initialSessions,
    "a timed-out lock wait must leave every session row untouched",
  );

  const concurrentWriter = await pool.connect();
  await concurrentWriter.query("BEGIN");
  await concurrentWriter.query(
    `INSERT INTO public.sessions (sid, sess, expire)
     VALUES ('racing-old-session', '{"user":{"id":"concurrent-user"}}'::jsonb,
             (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') - INTERVAL '31 days')`,
  );

  const applicationName = "legacy-session-cleanup-race-test";
  const concurrentApply = startCleanup(2, applicationName);
  let writerTransactionOpen = true;
  try {
    await waitForCleanupLock(applicationName);
    await concurrentWriter.query("COMMIT");
    writerTransactionOpen = false;

    const raceResult = await concurrentApply.result;
    assert.notEqual(raceResult.exitCode, 0, raceResult.output);
    assert.match(
      raceResult.output,
      /Preview changed: expected 2 eligible row\(s\), found 3/u,
    );

    assert.deepEqual(
      (await rows("SELECT sid FROM public.sessions ORDER BY sid")).map(
        (row) => row.sid,
      ),
      [
        "active-session",
        "grace-session",
        "near-boundary-session",
        "old-session-without-token",
        "old-token-session",
        "racing-old-session",
      ],
      "apply must reject the newly eligible session without deleting any row",
    );
  } finally {
    if (writerTransactionOpen) {
      concurrentApply.cancel();
      await concurrentApply.result;
      await concurrentWriter.query("ROLLBACK");
    }
    concurrentWriter.release();
  }

  await pool.query(
    `CREATE TABLE public.session_cleanup_unrelated_trigger_fixture (
       fixture_id integer PRIMARY KEY,
       note text NOT NULL
     )`,
  );
  await pool.query(
    `INSERT INTO public.session_cleanup_unrelated_trigger_fixture
       (fixture_id, note)
     VALUES (1, 'preserve fixture row')`,
  );
  await pool.query(
    `CREATE FUNCTION public.session_cleanup_unrelated_trigger()
     RETURNS trigger
     LANGUAGE plpgsql
     AS $$
     BEGIN
       RETURN OLD;
     END;
     $$`,
  );
  await pool.query(
    `CREATE TRIGGER session_cleanup_unrelated_trigger
     BEFORE DELETE ON public.session_cleanup_unrelated_trigger_fixture
     FOR EACH ROW
     EXECUTE FUNCTION public.session_cleanup_unrelated_trigger()`,
  );
  try {
    assert.deepEqual(
      await rows(
        `SELECT tgname AS name
         FROM pg_trigger
         WHERE tgrelid = 'public.session_cleanup_unrelated_trigger_fixture'::regclass
           AND NOT tgisinternal`,
      ),
      [{ name: "session_cleanup_unrelated_trigger" }],
      "the fixture must have a user-defined trigger on a table unrelated to sessions",
    );

    const approvedApply = await runCleanup(3, "TEST-SUCCESS");
    assert.equal(approvedApply.exitCode, 0, approvedApply.output);
    assert.match(
      approvedApply.output,
      /Deleted 3 expired legacy session row\(s\)/u,
    );
    const successfulAttempt = await cleanupAttempt("TEST-SUCCESS");
    assert.deepEqual(
      {
        target_environment: successfulAttempt.target_environment,
        target_database: successfulAttempt.target_database,
        approval_reference: successfulAttempt.approval_reference,
        reviewed_count: successfulAttempt.reviewed_count,
        observed_count: successfulAttempt.observed_count,
        outcome: successfulAttempt.outcome,
      },
      {
        target_environment: "development",
        target_database: databaseName,
        approval_reference: "TEST-SUCCESS",
        reviewed_count: 3,
        observed_count: 3,
        outcome: "succeeded",
      },
    );
    assert.ok(Number.isFinite(Date.parse(successfulAttempt.attempted_at)));
    assert.doesNotMatch(
      JSON.stringify(successfulAttempt),
      /active-session|old-token-session|keep-active|refresh_token/u,
      "operational cleanup records must not contain session IDs or payloads",
    );

    assert.deepEqual(
      await rows(
        `SELECT fixture_id, note
         FROM public.session_cleanup_unrelated_trigger_fixture`,
      ),
      [{ fixture_id: 1, note: "preserve fixture row" }],
      "cleanup must not modify the unrelated trigger fixture",
    );
  } finally {
    await pool.query(
      `DROP TRIGGER IF EXISTS session_cleanup_unrelated_trigger
       ON public.session_cleanup_unrelated_trigger_fixture`,
    );
    await pool.query(
      "DROP TABLE IF EXISTS public.session_cleanup_unrelated_trigger_fixture",
    );
    await pool.query(
      "DROP FUNCTION IF EXISTS public.session_cleanup_unrelated_trigger()",
    );
  }
  assert.equal(
    (
      await rows(
        `SELECT to_regclass('public.session_cleanup_unrelated_trigger_fixture')
         AS fixture`,
      )
    )[0].fixture,
    null,
    "the unrelated trigger fixture table must be removed",
  );
  assert.equal(
    (
      await rows(
        `SELECT to_regprocedure('public.session_cleanup_unrelated_trigger()')
         AS fixture_function`,
      )
    )[0].fixture_function,
    null,
    "the unrelated trigger fixture function must be removed",
  );

  const remainingSessions = await rows(
    "SELECT sid FROM public.sessions ORDER BY sid",
  );
  assert.deepEqual(
    remainingSessions.map((row) => row.sid),
    ["active-session", "grace-session", "near-boundary-session"],
  );
  assert.deepEqual(
    await readPreservedState(),
    baseline,
    "cleanup must leave user records, constraints, schemas, application rows, and audit rows unchanged",
  );
});
