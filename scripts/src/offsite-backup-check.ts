import fs from "node:fs/promises";
import { constants as fsConstants } from "node:fs";
import path from "node:path";

export type OffsiteBackupCheckStatus =
  | "ok"
  | "not_configured"
  | "invalid_location"
  | "path_unavailable";

export type OffsiteBackupCheckResult = {
  variableName: "REALESTATEX_OFFSITE_BACKUP_DIR";
  configured: boolean;
  accessible: boolean;
  status: OffsiteBackupCheckStatus;
  message: string;
};

export type OffsiteBackupCheckOptions = {
  workspaceRoot: string;
  backupDirectory: string;
};

function isInsideOrEqual(parentDir: string, candidateDir: string): boolean {
  const relative = path.relative(parentDir, candidateDir);
  return (
    relative === "" ||
    (!relative.startsWith("..") && !path.isAbsolute(relative))
  );
}

export async function checkOffsiteBackupDirectory(
  env: NodeJS.ProcessEnv = process.env,
  options: OffsiteBackupCheckOptions,
): Promise<OffsiteBackupCheckResult> {
  const rawValue = (
    env.REALESTATEX_OFFSITE_BACKUP_DIR ??
    env.REALESTATEX_BACKUP_REMOTE_DIR ??
    ""
  ).trim();

  if (!rawValue) {
    return {
      variableName: "REALESTATEX_OFFSITE_BACKUP_DIR",
      configured: false,
      accessible: false,
      status: "not_configured",
      message:
        "REALESTATEX_OFFSITE_BACKUP_DIR is niet geconfigureerd. Herstelcheck veilig gestopt zonder backup of wijzigingen.",
    };
  }

  const resolvedDirectory = path.resolve(rawValue);
  if (
    isInsideOrEqual(options.backupDirectory, resolvedDirectory) ||
    isInsideOrEqual(options.workspaceRoot, resolvedDirectory)
  ) {
    return {
      variableName: "REALESTATEX_OFFSITE_BACKUP_DIR",
      configured: true,
      accessible: false,
      status: "invalid_location",
      message:
        "REALESTATEX_OFFSITE_BACKUP_DIR is geconfigureerd, maar verwijst naar een ongeldige locatie binnen de lokale backup- of applicatiemap.",
    };
  }

  try {
    const stat = await fs.stat(resolvedDirectory);
    if (!stat.isDirectory()) {
      return {
        variableName: "REALESTATEX_OFFSITE_BACKUP_DIR",
        configured: true,
        accessible: false,
        status: "path_unavailable",
        message:
          "REALESTATEX_OFFSITE_BACKUP_DIR is geconfigureerd, maar het pad is geen bereikbare map.",
      };
    }
    await fs.access(resolvedDirectory, fsConstants.R_OK);
  } catch {
    return {
      variableName: "REALESTATEX_OFFSITE_BACKUP_DIR",
      configured: true,
      accessible: false,
      status: "path_unavailable",
      message:
        "REALESTATEX_OFFSITE_BACKUP_DIR is geconfigureerd, maar het pad bestaat niet of is niet bereikbaar.",
    };
  }

  return {
    variableName: "REALESTATEX_OFFSITE_BACKUP_DIR",
    configured: true,
    accessible: true,
    status: "ok",
    message:
      "REALESTATEX_OFFSITE_BACKUP_DIR is geconfigureerd en het pad is bereikbaar.",
  };
}
