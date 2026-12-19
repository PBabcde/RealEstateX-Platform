import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { checkOffsiteBackupDirectory } from "../scripts/src/offsite-backup-check.ts";

const execFileAsync = promisify(execFile);
const workspaceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const backupDirectory = path.join(workspaceRoot, "backups", "realestateX");
const tsxBin = path.join(workspaceRoot, "scripts", "node_modules", ".bin", "tsx");
const opsScript = path.join(workspaceRoot, "scripts", "src", "realestatex-ops.ts");

async function runRestoreCheckCli(envOverrides) {
  const env = {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    ...envOverrides,
  };
  try {
    const result = await execFileAsync(tsxBin, [opsScript, "restore-check"], {
      cwd: workspaceRoot,
      env,
    });
    return { exitCode: 0, stdout: result.stdout, stderr: result.stderr };
  } catch (error) {
    return {
      exitCode: typeof error.code === "number" ? error.code : 1,
      stdout: error.stdout ?? "",
      stderr: error.stderr ?? "",
    };
  }
}

test("restore-check reports not_configured safely when REALESTATEX_OFFSITE_BACKUP_DIR is unset", async () => {
  const result = await checkOffsiteBackupDirectory({}, { workspaceRoot, backupDirectory });
  assert.equal(result.variableName, "REALESTATEX_OFFSITE_BACKUP_DIR");
  assert.equal(result.configured, false);
  assert.equal(result.accessible, false);
  assert.equal(result.status, "not_configured");
  assert.match(result.message, /niet geconfigureerd/iu);

  const cli = await runRestoreCheckCli({});
  assert.equal(cli.exitCode, 1);
  const parsed = JSON.parse(cli.stdout.trim());
  assert.equal(parsed.configured, false);
  assert.equal(parsed.accessible, false);
  assert.equal(parsed.status, "not_configured");
  assert.match(parsed.message, /niet geconfigureerd/iu);
});

test("restore-check ignores the legacy directory when the dedicated variable is absent or empty", async () => {
  const legacyDirectory = path.join(
    os.tmpdir(),
    `rex-legacy-offsite-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );
  const envCases = [
    { REALESTATEX_BACKUP_REMOTE_DIR: legacyDirectory },
    {
      REALESTATEX_BACKUP_REMOTE_DIR: legacyDirectory,
      REALESTATEX_OFFSITE_BACKUP_DIR: "",
    },
  ];

  for (const env of envCases) {
    const result = await checkOffsiteBackupDirectory(env, {
      workspaceRoot,
      backupDirectory,
    });
    assert.equal(result.configured, false);
    assert.equal(result.accessible, false);
    assert.equal(result.status, "not_configured");
    assert.ok(!result.message.includes(legacyDirectory));

    const cli = await runRestoreCheckCli(env);
    assert.equal(cli.exitCode, 1);
    assert.ok(!cli.stdout.includes(legacyDirectory));
    assert.ok(!cli.stderr.includes(legacyDirectory));
    const parsed = JSON.parse(cli.stdout.trim());
    assert.equal(parsed.configured, false);
    assert.equal(parsed.accessible, false);
    assert.equal(parsed.status, "not_configured");
  }
});

test("restore-check reports path_unavailable safely without leaking the configured path", async () => {
  const missingPath = path.join(os.tmpdir(), `rex-missing-offsite-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  const result = await checkOffsiteBackupDirectory(
    { REALESTATEX_OFFSITE_BACKUP_DIR: missingPath },
    { workspaceRoot, backupDirectory },
  );
  assert.equal(result.configured, true);
  assert.equal(result.accessible, false);
  assert.equal(result.status, "path_unavailable");
  assert.ok(!result.message.includes(missingPath), "Path value must never appear in messages");

  const cli = await runRestoreCheckCli({ REALESTATEX_OFFSITE_BACKUP_DIR: missingPath });
  assert.equal(cli.exitCode, 1);
  assert.ok(!cli.stdout.includes(missingPath), "Path value must never appear in stdout");
  assert.ok(!cli.stderr.includes(missingPath), "Path value must never appear in stderr");
  const parsed = JSON.parse(cli.stdout.trim());
  assert.equal(parsed.configured, true);
  assert.equal(parsed.accessible, false);
  assert.equal(parsed.status, "path_unavailable");
});

test("restore-check reports ok for an accessible external directory without writing or leaking the path", async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "rex-offsite-check-"));
  try {
    const result = await checkOffsiteBackupDirectory(
      { REALESTATEX_OFFSITE_BACKUP_DIR: tempDir },
      { workspaceRoot, backupDirectory },
    );
    assert.equal(result.configured, true);
    assert.equal(result.accessible, true);
    assert.equal(result.status, "ok");
    assert.ok(!result.message.includes(tempDir), "Path value must never appear in messages");

    const cli = await runRestoreCheckCli({ REALESTATEX_OFFSITE_BACKUP_DIR: tempDir });
    assert.equal(cli.exitCode, 0);
    assert.ok(!cli.stdout.includes(tempDir), "Path value must never appear in stdout");
    assert.ok(!cli.stderr.includes(tempDir), "Path value must never appear in stderr");
    const parsed = JSON.parse(cli.stdout.trim());
    assert.equal(parsed.configured, true);
    assert.equal(parsed.accessible, true);
    assert.equal(parsed.status, "ok");

    const entries = await fs.readdir(tempDir);
    assert.deepEqual(entries, [], "restore-check must not create or overwrite files");
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
});

test("restore-check rejects a directory inside the application runtime without leaking the path", async () => {
  const insideWorkspace = path.join(workspaceRoot, "tmp-forbidden-offsite");
  const result = await checkOffsiteBackupDirectory(
    { REALESTATEX_OFFSITE_BACKUP_DIR: insideWorkspace },
    { workspaceRoot, backupDirectory },
  );
  assert.equal(result.configured, true);
  assert.equal(result.accessible, false);
  assert.equal(result.status, "invalid_location");
  assert.ok(!result.message.includes(insideWorkspace), "Path value must never appear in messages");
});
