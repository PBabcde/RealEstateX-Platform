import type { CatchScannerSource, CatchScannerTargetId } from "@workspace/api-client-react";

export type CatchScannerTargetOption = {
  id: CatchScannerTargetId;
  label: string;
};

export function getCatchScannerSourceOptions(sources: CatchScannerSource[]) {
  return sources.map((source) => ({
    source,
    permissionLabel: source.permissionStatus === "open_public_data"
      ? "officiële openbare data"
      : source.permissionStatus === "owner_confirmed"
      ? "toestemming bevestigd"
      : source.permissionStatus === "revoked"
        ? "toestemming ingetrokken"
        : source.permissionStatus === "permission_requested"
          ? "toestemming aangevraagd"
          : "toestemming nodig",
    connectionLabel: source.connectionStatus === "not_linked"
      ? "niet gekoppeld"
      : source.connectionStatus === "ready"
        ? "toestemming en configuratie aanwezig; endpoint nog niet bewezen"
        : source.connectionStatus === "permission_needed"
          ? "toestemmingsbewijs nodig"
          : source.connectionStatus === "permission_requested"
            ? "toestemming aangevraagd; bron inactief"
          : source.connectionStatus === "credential_missing"
            ? "credential ontbreekt"
            : source.connectionStatus,
  }));
}

export function getCatchScannerSourceTargets(
  source: CatchScannerSource | undefined,
  availableTargets: CatchScannerTargetOption[],
): CatchScannerTargetOption[] {
  if (!source) return [];
  return availableTargets.filter((target) => source.targetIds.includes(target.id));
}

export function getCatchScannerSourceSelection(
  sourceId: string,
  sources: CatchScannerSource[],
  availableTargets: CatchScannerTargetOption[],
): { sourceId: string; targetId: CatchScannerTargetId | null } {
  const source = sources.find((item) => item.id === sourceId);
  const eligibleTargets = getCatchScannerSourceTargets(source, availableTargets);
  return {
    sourceId: source?.id ?? "",
    targetId: eligibleTargets[0]?.id ?? null,
  };
}
