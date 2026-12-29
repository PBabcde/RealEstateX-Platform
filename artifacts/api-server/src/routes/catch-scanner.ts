import { Router, type IRouter, type Request, type Response } from "express";
import { and, desc, eq, inArray, lt } from "drizzle-orm";
import {
  DEFAULT_TENANT_ID,
  catchScanCandidatesTable,
  catchScanRunsTable,
  catchScanSettingsTable,
  catchScanSourceRunsTable,
  catchScanSourcesTable,
  homepageCatchTable,
  requireDb,
} from "@workspace/db";
import {
  CreateCatchScannerCandidateBody,
  CreateCatchScannerSourceBody,
  ReviewDailyCatchCandidateBody,
  UpdateCatchScannerSourceBody,
  UpdateCatchScannerSourceParams,
  UpdateCatchScannerSettingsBody,
} from "@workspace/api-zod";
import { adminAccessIdentity, isAdminAccessSession } from "../lib/admin-access";
import { safeErrorDiagnosticFields } from "../lib/safe-error-diagnostics";
import {
  CATCH_SCANNER_TARGETS,
  DEFAULT_CATCH_SCANNER_DAILY_TARGET_COUNT,
  DEFAULT_CATCH_SCANNER_TARGET_IDS,
  buildUnpublishedCatchDraft,
  canManageCatchScanner,
  getAmsterdamDayKey,
  getCatchScannerTargetState,
  getCatchScannerTargetStatusAfterRun,
  getDailyCatchScannerTargets,
  isVerifiedPublicConnectorRegistration,
  isCatchScannerPermission,
  isCatchScannerSourceType,
  isCatchScannerTargetId,
  parseCleanHttpsUrl,
  scoreCatchScannerCandidate,
  validateCatchFeatureEvidence,
  validateScannerCandidate,
} from "../lib/catch-scanner";
import { prepareDailyCatchApproval, reviewDailyCatchCandidate } from "../lib/catch-approval-queue";
import { getConnectorSchedulerStatus } from "../lib/connector-scheduler";

const router: IRouter = Router();
const SETTINGS_ID = "default";

function pinActor(req: Request, res: Response): string | null {
  if (!canManageCatchScanner(isAdminAccessSession(req))) {
    res.status(403).json({ error: "PIN-beheerdersessie vereist." });
    return null;
  }
  return adminAccessIdentity().actorId;
}

function scannerUnavailable(req: Request, res: Response, error: unknown, stage: string): void {
  req.log?.error(
    {
      ...safeErrorDiagnosticFields(error, { stage, tenantPresent: true }),
      safeMessage: "Catch-scanner databasebewerking mislukt.",
    },
    "Catch scanner operation failed",
  );
  res.status(503).json({
    error: "De Catch-scanner kon de gegevens niet laden. Probeer het later opnieuw.",
    code: "CATCH_SCANNER_UNAVAILABLE",
  });
}

function safeSourceUrl(value: unknown): value is string {
  return Boolean(parseCleanHttpsUrl(value));
}

function targetLabel(targetId: string): string {
  return CATCH_SCANNER_TARGETS.find((target) => target.id === targetId)?.label ?? "Onbekend doel";
}

function sourceResponse(source: typeof catchScanSourcesTable.$inferSelect) {
  const permissionReady = (
    source.permissionStatus === "owner_confirmed" &&
    Boolean(parseCleanHttpsUrl(source.permissionEvidenceUrl))
  ) || (
    source.permissionStatus === "open_public_data" &&
    isVerifiedPublicConnectorRegistration({
      url: source.url,
      permissionEvidenceUrl: source.permissionEvidenceUrl,
      licenseTermsUrl: source.licenseTermsUrl,
    })
  );
  const credentialConfigured = Boolean(
    source.credentialEnvName && process.env[source.credentialEnvName]?.trim(),
  );
  const connectionStatus = source.connectorKind === "manual"
    ? "not_linked"
    : !permissionReady
      ? source.permissionStatus === "permission_requested"
        ? "permission_requested"
        : "permission_needed"
      : source.sourceType === "api" && !credentialConfigured
        ? "credential_missing"
        : "ready";
  return {
    id: source.id,
    name: source.name ?? null,
    url: source.url ?? null,
    sourceType: isCatchScannerSourceType(source.sourceType) ? source.sourceType : "manual",
    connectorKind: ["manual", "rss", "json_api", "realworks_json"].includes(source.connectorKind)
      ? source.connectorKind
      : "manual",
    permissionStatus: isCatchScannerPermission(source.permissionStatus)
      ? source.permissionStatus
      : "needs_permission",
    permissionEvidenceUrl: source.permissionEvidenceUrl ?? null,
    permissionRequestedAt: source.permissionRequestedAt?.toISOString() ?? null,
    permissionConfirmedAt: source.permissionConfirmedAt?.toISOString() ?? null,
    licenseTermsUrl: source.licenseTermsUrl ?? null,
    photoRightsStatus: source.photoRightsStatus === "yes" || source.photoRightsStatus === "no"
      ? source.photoRightsStatus
      : "unknown",
    credentialConfigured,
    targetIds: (source.targetIds ?? []).filter(isCatchScannerTargetId),
    connectionStatus,
    lastRunAt: source.lastRunAt?.toISOString() ?? null,
    lastRunStatus: source.lastRunStatus === "empty" || source.lastRunStatus === "failed" ||
      source.lastRunStatus === "completed" || source.lastRunStatus === "partial"
      ? source.lastRunStatus
      : source.lastRunStatus === "skipped"
        ? "skipped"
        : null,
    lastResultCount: source.lastResultCount ?? null,
    lastErrorCategory: source.lastErrorCategory ?? null,
    createdAt: source.createdAt.toISOString(),
    updatedAt: source.updatedAt.toISOString(),
  };
}

function candidateResponse(candidate: typeof catchScanCandidatesTable.$inferSelect) {
  return {
    id: candidate.id,
    targetId: isCatchScannerTargetId(candidate.targetId) ? candidate.targetId : "own",
    dayKey: candidate.dayKey,
    sourceId: candidate.sourceId ?? null,
    connectorRunId: candidate.connectorRunId ?? null,
    sourceName: candidate.sourceName,
    sourceUrl: candidate.sourceUrl,
    title: candidate.title,
    address: candidate.address ?? null,
    location: candidate.location ?? null,
    askingPrice: candidate.askingPrice ?? null,
    citationExcerpt: candidate.citationExcerpt,
    featureEvidence: candidate.featureEvidence && typeof candidate.featureEvidence === "object"
      ? candidate.featureEvidence
      : {},
    enrichmentEvidence: candidate.enrichmentEvidence && typeof candidate.enrichmentEvidence === "object"
      ? candidate.enrichmentEvidence
      : {},
    matchScore: candidate.matchScore ?? null,
    scoreCap: candidate.scoreCap ?? null,
    scoreCapReason: candidate.scoreCapReason ?? null,
    scoreExplanation: Array.isArray(candidate.scoreExplanation) ? candidate.scoreExplanation : [],
    scoreVersion: candidate.scoreVersion ?? null,
    dailySelectionDayKey: candidate.dailySelectionDayKey ?? null,
    selectionWhy: candidate.selectionWhy ?? null,
    riskNotes: Array.isArray(candidate.riskNotes) ? candidate.riskNotes : [],
    nextStep: candidate.nextStep ?? null,
    reviewStatus: candidate.reviewStatus as "not_selected" | "pending_approval" | "approved" | "rejected" | "skipped",
    reviewedAt: candidate.reviewedAt?.toISOString() ?? null,
    status: candidate.status === "published"
      ? "published" as const
      : candidate.status === "catch_draft"
        ? "catch_draft" as const
        : "concept" as const,
    catchId: candidate.catchId ?? null,
    createdAt: candidate.createdAt.toISOString(),
  };
}

async function loadDashboard(req: Request, res: Response): Promise<void> {
  try {
    const { db } = requireDb();
    const dayKey = getAmsterdamDayKey();
    await prepareDailyCatchApproval(dayKey);
    const [settingsRows, sources, runs, candidates, archiveCandidates, dailySelection] = await Promise.all([
      db.select().from(catchScanSettingsTable).where(
        and(
          eq(catchScanSettingsTable.id, SETTINGS_ID),
          eq(catchScanSettingsTable.tenantId, DEFAULT_TENANT_ID),
        ),
      ).limit(1),
      db.select().from(catchScanSourcesTable)
        .where(eq(catchScanSourcesTable.tenantId, DEFAULT_TENANT_ID))
        .orderBy(desc(catchScanSourcesTable.createdAt)),
      db.select().from(catchScanRunsTable)
        .where(eq(catchScanRunsTable.tenantId, DEFAULT_TENANT_ID))
        .orderBy(desc(catchScanRunsTable.startedAt))
        .limit(100),
      db.select().from(catchScanCandidatesTable)
        .where(and(
          eq(catchScanCandidatesTable.tenantId, DEFAULT_TENANT_ID),
          eq(catchScanCandidatesTable.dayKey, dayKey),
        ))
        .limit(100),
      db.select().from(catchScanCandidatesTable)
        .where(and(
          eq(catchScanCandidatesTable.tenantId, DEFAULT_TENANT_ID),
          lt(catchScanCandidatesTable.dayKey, dayKey),
        ))
        .orderBy(desc(catchScanCandidatesTable.createdAt))
        .limit(250),
      db.select().from(catchScanCandidatesTable)
        .where(and(
          eq(catchScanCandidatesTable.tenantId, DEFAULT_TENANT_ID),
          eq(catchScanCandidatesTable.dailySelectionDayKey, dayKey),
          eq(catchScanCandidatesTable.reviewStatus, "pending_approval"),
        ))
        .limit(1),
    ]);

    const settings = settingsRows[0];
    const enabledTargetIds = (settings?.enabledTargetIds ?? DEFAULT_CATCH_SCANNER_TARGET_IDS)
      .filter(isCatchScannerTargetId);
    const dailyTargetCount = settings?.dailyTargetCount ?? DEFAULT_CATCH_SCANNER_DAILY_TARGET_COUNT;
    const latestRunByTarget = new Map<string, typeof runs[number]>();
    for (const run of runs) {
      if (!latestRunByTarget.has(run.targetId)) latestRunByTarget.set(run.targetId, run);
    }
    const targetStatuses = CATCH_SCANNER_TARGETS.map((target) => {
      const matchingSources = sources.filter((source) => (source.targetIds ?? []).includes(target.id));
      const sourceStateInputs = matchingSources.map((source) => ({
        permissionStatus: isCatchScannerPermission(source.permissionStatus)
          ? source.permissionStatus
          : "needs_permission",
        targetIds: source.targetIds ?? [],
        url: source.url,
        publicDataVerified: source.permissionStatus === "open_public_data" &&
          isVerifiedPublicConnectorRegistration({
            url: source.url,
            permissionEvidenceUrl: source.permissionEvidenceUrl,
            licenseTermsUrl: source.licenseTermsUrl,
          }),
      }));
      const latestRun = latestRunByTarget.get(target.id);
      const resolved = getCatchScannerTargetStatusAfterRun(target.id, sourceStateInputs, latestRun ?? null);
      const { state, explanation } = resolved;
      return {
        id: target.id,
        label: target.label,
        state,
        sourceCount: matchingSources.length,
        resultCount: resolved.resultCount,
        explanation,
        lastRunAt: latestRun?.completedAt?.toISOString() ?? latestRun?.startedAt.toISOString() ?? null,
        lastErrorCategory: state === "connector_unavailable"
          ? "connector_not_configured"
          : state === "permission_needed"
            ? "permission_unconfirmed"
            : state === "failed"
              ? "scan_failed"
              : null,
      };
    });
    const byScoreAndFreshness = (a: typeof candidates[number], b: typeof candidates[number]) =>
      (b.matchScore ?? -1) - (a.matchScore ?? -1) || b.createdAt.getTime() - a.createdAt.getTime();
    const today = candidates
      .filter((candidate) => candidate.status === "concept" || candidate.status === "catch_draft")
      .sort(byScoreAndFreshness)
      .slice(0, 3);
    const dailyTopCatch = dailySelection[0] ?? null;

    res.json({
      dayKey,
      dailyTargetIds: getDailyCatchScannerTargets(dayKey, enabledTargetIds, dailyTargetCount),
      settings: { enabledTargetIds, dailyTargetCount },
      targets: targetStatuses,
      sources: sources.map(sourceResponse),
      dailyCandidates: today.map(candidateResponse),
      archiveCandidates: archiveCandidates.map(candidateResponse),
      dailyTopCatch: dailyTopCatch ? candidateResponse(dailyTopCatch) : null,
      scheduler: getConnectorSchedulerStatus(),
    });
  } catch (error) {
    scannerUnavailable(req, res, error, "catch-scanner.dashboard");
  }
}

router.get("/admin/catch-scanner", (req, res): void => {
  if (!pinActor(req, res)) return;
  void loadDashboard(req, res);
});

router.put("/admin/catch-scanner/settings", async (req, res): Promise<void> => {
  const actorId = pinActor(req, res);
  if (!actorId) return;
  const parsed = UpdateCatchScannerSettingsBody.safeParse(req.body);
  if (!parsed.success || parsed.data.enabledTargetIds.some((target) => !isCatchScannerTargetId(target))) {
    res.status(400).json({ error: "Controleer de geselecteerde scan-doelen en het aantal dagelijkse doelen." });
    return;
  }
  try {
    const { db } = requireDb();
    const [saved] = await db.insert(catchScanSettingsTable).values({
      id: SETTINGS_ID,
      tenantId: DEFAULT_TENANT_ID,
      enabledTargetIds: [...new Set(parsed.data.enabledTargetIds)],
      dailyTargetCount: parsed.data.dailyTargetCount,
      updatedBy: actorId,
      updatedAt: new Date(),
    }).onConflictDoUpdate({
      target: catchScanSettingsTable.id,
      set: {
        enabledTargetIds: [...new Set(parsed.data.enabledTargetIds)],
        dailyTargetCount: parsed.data.dailyTargetCount,
        updatedBy: actorId,
        updatedAt: new Date(),
      },
    }).returning();
    res.json({ enabledTargetIds: (saved?.enabledTargetIds ?? []).filter(isCatchScannerTargetId), dailyTargetCount: saved?.dailyTargetCount ?? DEFAULT_CATCH_SCANNER_DAILY_TARGET_COUNT });
  } catch (error) {
    scannerUnavailable(req, res, error, "catch-scanner.settings-save");
  }
});

router.post("/admin/catch-scanner/sources", async (req, res): Promise<void> => {
  const actorId = pinActor(req, res);
  if (!actorId) return;
  const parsed = CreateCatchScannerSourceBody.safeParse(req.body);
  if (
    !parsed.success ||
    !safeSourceUrl(parsed.data.url) ||
    !isCatchScannerSourceType(parsed.data.sourceType) ||
    !isCatchScannerPermission(parsed.data.permissionStatus) ||
    parsed.data.permissionStatus === "open_public_data" ||
    parsed.data.targetIds.some((target) => !isCatchScannerTargetId(target))
  ) {
    res.status(400).json({ error: "Bron vereist een HTTPS-adres, geldig bron-type, toestemmingstatus en scan-doel." });
    return;
  }
  const connectorKind = parsed.data.connectorKind ?? (
    parsed.data.sourceType === "rss" ? "rss" :
      parsed.data.sourceType === "manual" ? "manual" :
        "json_api"
  );
  if (
    (connectorKind === "rss" && parsed.data.sourceType !== "rss") ||
    (connectorKind === "json_api" && !["api", "open_data"].includes(parsed.data.sourceType)) ||
    (connectorKind === "realworks_json" && parsed.data.sourceType !== "api") ||
    (parsed.data.permissionStatus === "owner_confirmed" && connectorKind !== "manual" &&
      !safeSourceUrl(parsed.data.permissionEvidenceUrl)) ||
    (parsed.data.licenseTermsUrl !== undefined && parsed.data.licenseTermsUrl !== null &&
      !safeSourceUrl(parsed.data.licenseTermsUrl)) ||
    (parsed.data.sourceType === "api" && !parsed.data.credentialEnvName?.trim())
  ) {
    res.status(400).json({ error: "Controleer connector-type, toestemmingsbewijs en de naam van de credential-omgevingsvariabele." });
    return;
  }
  try {
    const { db } = requireDb();
    const [created] = await db.insert(catchScanSourcesTable).values({
      tenantId: DEFAULT_TENANT_ID,
      name: parsed.data.name.trim(),
      url: new URL(parsed.data.url).toString(),
      sourceType: parsed.data.sourceType,
      connectorKind,
      credentialEnvName: parsed.data.credentialEnvName?.trim() || null,
      permissionEvidenceUrl: parsed.data.permissionEvidenceUrl
        ? new URL(parsed.data.permissionEvidenceUrl).toString()
        : null,
      licenseTermsUrl: parsed.data.licenseTermsUrl
        ? new URL(parsed.data.licenseTermsUrl).toString()
        : null,
      photoRightsStatus: parsed.data.photoRightsStatus ?? "unknown",
      permissionRequestedAt: parsed.data.permissionStatus === "permission_requested" ? new Date() : null,
      permissionConfirmedAt: parsed.data.permissionStatus === "owner_confirmed" ? new Date() : null,
      permissionConfirmedBy: parsed.data.permissionStatus === "owner_confirmed" ? actorId : null,
      permissionStatus: parsed.data.permissionStatus,
      targetIds: [...new Set(parsed.data.targetIds)],
      createdBy: actorId,
    }).returning();
    if (!created) {
      res.status(503).json({ error: "De bron kon niet worden opgeslagen." });
      return;
    }
    res.status(201).json(sourceResponse(created));
  } catch (error) {
    const code = error && typeof error === "object" ? (error as { code?: unknown }).code : undefined;
    if (code === "23505") {
      res.status(409).json({ error: "Deze bron is al geregistreerd." });
      return;
    }
    scannerUnavailable(req, res, error, "catch-scanner.source-create");
  }
});

router.patch("/admin/catch-scanner/sources/:id", async (req, res): Promise<void> => {
  const actorId = pinActor(req, res);
  if (!actorId) return;
  const params = UpdateCatchScannerSourceParams.safeParse(req.params);
  const parsed = UpdateCatchScannerSourceBody.safeParse(req.body);
  if (!params.success || !parsed.success || Object.keys(parsed.data).length === 0) {
    res.status(400).json({ error: "Controleer de bronwijziging." });
    return;
  }
  if (
    parsed.data.permissionStatus !== undefined &&
    !isCatchScannerPermission(parsed.data.permissionStatus)
  ) {
    res.status(400).json({ error: "Ongeldige toestemmingstatus." });
    return;
  }
  if (
    parsed.data.targetIds !== undefined &&
    (parsed.data.targetIds.length === 0 || parsed.data.targetIds.some((target) => !isCatchScannerTargetId(target)))
  ) {
    res.status(400).json({ error: "Selecteer minimaal één geldig scan-doel." });
    return;
  }
  if (
    parsed.data.credentialEnvName !== undefined &&
    parsed.data.credentialEnvName !== null &&
    !/^[A-Z_][A-Z0-9_]{0,127}$/u.test(parsed.data.credentialEnvName.trim())
  ) {
    res.status(400).json({ error: "Vul alleen de naam van een omgevingsvariabele in, nooit de geheime waarde." });
    return;
  }
  if (
    parsed.data.licenseTermsUrl !== undefined &&
    parsed.data.licenseTermsUrl !== null &&
    !safeSourceUrl(parsed.data.licenseTermsUrl)
  ) {
    res.status(400).json({ error: "Licentie- en voorwaardenlinks moeten geldige HTTPS-links zijn." });
    return;
  }
  if (
    parsed.data.photoRightsStatus !== undefined &&
    !["yes", "no", "unknown"].includes(parsed.data.photoRightsStatus)
  ) {
    res.status(400).json({ error: "Kies ja, nee of onbekend voor fotorechten." });
    return;
  }
  try {
    const { db } = requireDb();
    const [existingSource] = await db.select().from(catchScanSourcesTable).where(and(
      eq(catchScanSourcesTable.id, params.data.id),
      eq(catchScanSourcesTable.tenantId, DEFAULT_TENANT_ID),
    )).limit(1);
    if (!existingSource) {
      res.status(404).json({ error: "Bron niet gevonden." });
      return;
    }
    if (parsed.data.permissionStatus === "open_public_data" &&
      !isVerifiedPublicConnectorRegistration({
        url: existingSource.url,
        permissionEvidenceUrl: parsed.data.permissionEvidenceUrl ?? existingSource.permissionEvidenceUrl,
        licenseTermsUrl: parsed.data.licenseTermsUrl ?? existingSource.licenseTermsUrl,
      })) {
      res.status(400).json({ error: "Alleen de vaste officiële openbare bronnen kunnen deze status gebruiken." });
      return;
    }
    if (
      parsed.data.permissionStatus === "owner_confirmed" &&
      existingSource.connectorKind !== "manual" &&
      !safeSourceUrl(parsed.data.permissionEvidenceUrl ?? existingSource.permissionEvidenceUrl)
    ) {
      res.status(400).json({ error: "Een bron voor geautomatiseerde verwerking vereist een HTTPS-link naar het toestemmingsbewijs." });
      return;
    }
    const [updated] = await db.update(catchScanSourcesTable).set({
      ...(parsed.data.permissionStatus ? { permissionStatus: parsed.data.permissionStatus } : {}),
      ...(parsed.data.permissionEvidenceUrl !== undefined
        ? { permissionEvidenceUrl: parsed.data.permissionEvidenceUrl ? new URL(parsed.data.permissionEvidenceUrl).toString() : null }
        : {}),
      ...(parsed.data.licenseTermsUrl !== undefined
        ? { licenseTermsUrl: parsed.data.licenseTermsUrl ? new URL(parsed.data.licenseTermsUrl).toString() : null }
        : {}),
      ...(parsed.data.photoRightsStatus !== undefined
        ? { photoRightsStatus: parsed.data.photoRightsStatus }
        : {}),
      ...(parsed.data.credentialEnvName !== undefined
        ? { credentialEnvName: parsed.data.credentialEnvName?.trim() || null }
        : {}),
      ...(parsed.data.permissionStatus === "owner_confirmed"
        ? { permissionConfirmedAt: new Date(), permissionConfirmedBy: actorId }
        : {}),
      ...(parsed.data.permissionStatus === "permission_requested"
        ? { permissionRequestedAt: new Date() }
        : {}),
      ...(parsed.data.permissionStatus === "revoked"
        ? { permissionConfirmedAt: null, permissionConfirmedBy: null }
        : {}),
      ...(parsed.data.targetIds ? { targetIds: [...new Set(parsed.data.targetIds)] } : {}),
      updatedAt: new Date(),
      updatedBy: actorId,
    }).where(and(
      eq(catchScanSourcesTable.id, params.data.id),
      eq(catchScanSourcesTable.tenantId, DEFAULT_TENANT_ID),
    )).returning();
    if (!updated) {
      res.status(404).json({ error: "Bron niet gevonden." });
      return;
    }
    res.json(sourceResponse(updated));
  } catch (error) {
    scannerUnavailable(req, res, error, "catch-scanner.source-update");
  }
});

router.post("/admin/catch-scanner/runs", async (req, res): Promise<void> => {
  const actorId = pinActor(req, res);
  if (!actorId) return;
  try {
    const { db } = requireDb();
    const settingsRows = await db.select().from(catchScanSettingsTable).where(
      and(
        eq(catchScanSettingsTable.id, SETTINGS_ID),
        eq(catchScanSettingsTable.tenantId, DEFAULT_TENANT_ID),
      ),
    ).limit(1);
    const enabledTargetIds = (settingsRows[0]?.enabledTargetIds ?? DEFAULT_CATCH_SCANNER_TARGET_IDS)
      .filter(isCatchScannerTargetId);
    const dayKey = getAmsterdamDayKey();
    const targetIds = getDailyCatchScannerTargets(
      dayKey,
      enabledTargetIds,
      settingsRows[0]?.dailyTargetCount ?? DEFAULT_CATCH_SCANNER_DAILY_TARGET_COUNT,
    );
    const sourceRows = await db.select().from(catchScanSourcesTable)
      .where(eq(catchScanSourcesTable.tenantId, DEFAULT_TENANT_ID));
    const completedAt = new Date();
    const response = [];
    for (const targetId of targetIds) {
      const matchingSources = sourceRows.filter((source) => (source.targetIds ?? []).includes(targetId));
      const state = getCatchScannerTargetState(targetId, matchingSources.map((source) => ({
        permissionStatus: isCatchScannerPermission(source.permissionStatus)
          ? source.permissionStatus
          : "needs_permission",
        targetIds: source.targetIds ?? [],
        url: source.url,
        publicDataVerified: source.permissionStatus === "open_public_data" &&
          isVerifiedPublicConnectorRegistration({
            url: source.url,
            permissionEvidenceUrl: source.permissionEvidenceUrl,
            licenseTermsUrl: source.licenseTermsUrl,
          }),
      })));
      const [run] = await db.insert(catchScanRunsTable).values({
        tenantId: DEFAULT_TENANT_ID,
        targetId,
        dayKey,
        status: "skipped",
        sourceCount: matchingSources.length,
        resultCount: 0,
        explanation: state.explanation,
        startedAt: completedAt,
        completedAt,
        createdBy: actorId,
      }).returning();
      if (run && matchingSources.length) {
        await db.insert(catchScanSourceRunsTable).values(matchingSources.map((source) => {
          const permissionConfirmed = source.permissionStatus === "owner_confirmed";
          return {
            tenantId: DEFAULT_TENANT_ID,
            runId: run.id,
            sourceId: source.id,
            sourceName: source.name ?? "Onbekende bron",
            sourceUrl: source.url ?? "",
            targetId,
            status: permissionConfirmed ? "connector_unavailable" : "permission_needed",
            resultCount: 0,
            errorCategory: permissionConfirmed ? "connector_not_configured" : "permission_unconfirmed",
            durationMs: 0,
          };
        }));
        await db.update(catchScanSourcesTable).set({
          lastRunAt: completedAt,
          lastRunStatus: "skipped",
          lastResultCount: 0,
          lastErrorCategory: state.state === "connector_unavailable"
            ? "connector_not_configured"
            : "permission_unconfirmed",
          updatedAt: completedAt,
        }).where(and(
          eq(catchScanSourcesTable.tenantId, DEFAULT_TENANT_ID),
          inArray(catchScanSourcesTable.id, matchingSources.map((source) => source.id)),
        ));
      }
      response.push({
        id: targetId,
        label: targetLabel(targetId),
        state: state.state,
        sourceCount: matchingSources.length,
        resultCount: 0,
        explanation: state.explanation,
        lastRunAt: completedAt.toISOString(),
        lastErrorCategory: state.state === "connector_unavailable"
          ? "connector_not_configured"
          : state.state === "permission_needed"
            ? "permission_unconfirmed"
            : null,
      });
    }
    res.status(201).json(response);
  } catch (error) {
    scannerUnavailable(req, res, error, "catch-scanner.run");
  }
});

router.post("/admin/catch-scanner/candidates", async (req, res): Promise<void> => {
  const actorId = pinActor(req, res);
  if (!actorId) return;
  const parsed = CreateCatchScannerCandidateBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Vul titel, bronverwijzing en citaat aan." });
    return;
  }
  if (!isCatchScannerTargetId(parsed.data.targetId)) {
    res.status(400).json({ error: "Ongeldig scan-doel." });
    return;
  }
  try {
    const { db } = requireDb();
    const [source] = await db.select().from(catchScanSourcesTable).where(and(
      eq(catchScanSourcesTable.id, parsed.data.sourceId),
      eq(catchScanSourcesTable.tenantId, DEFAULT_TENANT_ID),
    )).limit(1);
    if (!source) {
      res.status(400).json({ error: "Kies een geregistreerde bron." });
      return;
    }
    const checked = validateScannerCandidate(parsed.data, {
      id: source.id,
      name: source.name,
      url: source.url,
      permissionStatus: source.permissionStatus,
      targetIds: source.targetIds ?? [],
      publicDataVerified: source.permissionStatus === "open_public_data" &&
        isVerifiedPublicConnectorRegistration({
          url: source.url,
          permissionEvidenceUrl: source.permissionEvidenceUrl,
          licenseTermsUrl: source.licenseTermsUrl,
        }),
    });
    if (!checked.ok) {
      res.status(400).json({
        error: checked.error === "source_not_confirmed"
          ? "Bevestig eerst dat de bron volgens de voorwaarden gebruikt mag worden."
          : checked.error === "source_url_host_mismatch"
            ? "De objectlink moet bij dezelfde geregistreerde bron horen."
            : checked.error === "source_target_mismatch"
              ? "Deze bron is niet voor dit scan-doel geregistreerd."
              : "Controleer de HTTPS-bronlink en de verplichte objectgegevens.",
      });
      return;
    }
    const score = scoreCatchScannerCandidate(parsed.data);
    const [created] = await db.insert(catchScanCandidatesTable).values({
      tenantId: DEFAULT_TENANT_ID,
      sourceId: source.id,
      targetId: parsed.data.targetId,
      dayKey: getAmsterdamDayKey(),
      sourceName: source.name!,
      sourceUrl: checked.sourceUrl,
      sourceUrlKey: checked.sourceUrlKey,
      title: parsed.data.title.trim(),
      address: parsed.data.address?.trim() || null,
      normalizedAddress: checked.normalizedAddress,
      location: parsed.data.location?.trim() || null,
      askingPrice: parsed.data.askingPrice ?? null,
      citationExcerpt: parsed.data.citationExcerpt.trim(),
      featureEvidence: parsed.data.featureEvidence ?? {},
      matchScore: score.matchScore,
      scoreCap: score.scoreCap,
      scoreCapReason: score.scoreCapReason,
      scoreExplanation: score.scoreExplanation,
      scoreVersion: score.scoreVersion,
      status: "concept",
      createdBy: actorId,
    }).returning();
    if (!created) {
      res.status(503).json({ error: "Het concept kon niet worden opgeslagen." });
      return;
    }
    res.status(201).json(candidateResponse(created));
  } catch (error) {
    const code = error && typeof error === "object" ? (error as { code?: unknown }).code : undefined;
    if (code === "23505") {
      res.status(409).json({ error: "Een concept met deze bronlink of dit adres bestaat al." });
      return;
    }
    scannerUnavailable(req, res, error, "catch-scanner.candidate-create");
  }
});

router.post("/admin/catch-scanner/candidates/:id/catch-draft", async (req, res): Promise<void> => {
  const actorId = pinActor(req, res);
  if (!actorId) return;
  const params = UpdateCatchScannerSourceParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "Ongeldig concept-id." });
    return;
  }
  try {
    const { db } = requireDb();
    const result = await db.transaction(async (tx) => {
      const [candidate] = await tx.select().from(catchScanCandidatesTable).where(and(
        eq(catchScanCandidatesTable.id, params.data.id),
        eq(catchScanCandidatesTable.tenantId, DEFAULT_TENANT_ID),
      )).limit(1);
      if (!candidate) return { state: "missing" as const };
      if (candidate.status !== "concept") return { state: "already-converted" as const };
      if (!isCatchScannerTargetId(candidate.targetId)) return { state: "invalid-target" as const };
      const draft = buildUnpublishedCatchDraft({
        candidate: {
          targetId: candidate.targetId,
          title: candidate.title,
          address: candidate.address,
          location: candidate.location,
          askingPrice: candidate.askingPrice,
          citationExcerpt: candidate.citationExcerpt,
          featureEvidence: candidate.featureEvidence && typeof candidate.featureEvidence === "object"
            ? candidate.featureEvidence
            : {},
          sourceName: candidate.sourceName,
          sourceUrl: candidate.sourceUrl,
        },
        actorId,
      });
      const [createdCatch] = await tx.insert(homepageCatchTable).values({
        title: draft.title,
        address: draft.address,
        summary: draft.summary,
        location: draft.location,
        searchRing: draft.searchRing,
        ring3Region: draft.ring3Region,
        askingPrice: draft.askingPrice,
        featureEvidence: draft.featureEvidence,
        sourceLabel: draft.sourceLabel,
        sourceUrl: draft.sourceUrl,
        detailUrl: draft.detailUrl,
        isActive: false,
        publishedAt: null,
        createdBy: actorId,
      }).returning({ id: homepageCatchTable.id });
      if (!createdCatch) return { state: "create-failed" as const };
      const [updated] = await tx.update(catchScanCandidatesTable).set({
        status: "catch_draft",
        catchId: createdCatch.id,
      }).where(and(
        eq(catchScanCandidatesTable.id, candidate.id),
        eq(catchScanCandidatesTable.tenantId, DEFAULT_TENANT_ID),
        eq(catchScanCandidatesTable.status, "concept"),
      )).returning();
      if (!updated) throw new Error("Scanner candidate changed during draft creation");
      return { state: "created" as const, candidate: updated };
    });
    if (result.state === "missing") {
      res.status(404).json({ error: "Concept niet gevonden." });
      return;
    }
    if (result.state === "already-converted") {
      res.status(409).json({ error: "Dit concept staat al op de Catch-werklijst." });
      return;
    }
    if (result.state !== "created") {
      res.status(409).json({ error: "Dit concept kan niet als Catch-concept worden klaargezet." });
      return;
    }
    res.json(candidateResponse(result.candidate));
  } catch (error) {
    scannerUnavailable(req, res, error, "catch-scanner.catch-draft");
  }
});

router.post("/admin/catch-scanner/candidates/:id/review", async (req, res): Promise<void> => {
  const actorId = pinActor(req, res);
  if (!actorId) return;
  const params = UpdateCatchScannerSourceParams.safeParse(req.params);
  const parsed = ReviewDailyCatchCandidateBody.safeParse(req.body);
  if (!params.success || !parsed.success) {
    res.status(400).json({ error: "Ongeldige keuze voor de dagelijkse Catch." });
    return;
  }
  try {
    const result = await reviewDailyCatchCandidate({
      id: params.data.id,
      decision: parsed.data.decision,
      actorId,
    });
    if (result.state === "missing") {
      res.status(404).json({ error: "Dagelijkse Catch niet gevonden." });
      return;
    }
    if (result.state === "not_pending") {
      res.status(409).json({ error: "Deze Catch is niet meer in afwachting van goedkeuring." });
      return;
    }
    if (result.state === "score_invalid") {
      res.status(409).json({ error: "Deze Catch heeft geen geldige positieve score van de huidige scoreversie." });
      return;
    }
    if (result.state === "source_invalid") {
      res.status(409).json({ error: "Publiceren vereist nog geldige bron- en kenmerkevidence; er is niets gepubliceerd." });
      return;
    }
    if (result.state === "limit_reached") {
      res.status(409).json({ error: "Er kunnen maximaal drie gepubliceerde Catches tegelijk actief zijn." });
      return;
    }
    if (result.state === "create_failed") {
      res.status(503).json({ error: "De Catch kon niet worden gepubliceerd; er is geen goedkeuring opgeslagen." });
      return;
    }
    res.json(candidateResponse(result.candidate));
  } catch (error) {
    scannerUnavailable(req, res, error, "catch-scanner.daily-catch-review");
  }
});

export default router;
