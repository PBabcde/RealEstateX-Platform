import { randomUUID } from "node:crypto";
import { and, desc, eq, gt, sql } from "drizzle-orm";
import {
  db,
  campaignDraftsTable,
  energyxSyncsTable,
  leadsTable,
  newsfeedPostsTable,
  pool,
  propertiesTable,
  trafficEventsTable,
  usersTable,
} from "@workspace/db";
import {
  listEntities,
  type CrmContactRecord,
  type DealRecord,
} from "./enterprise-modules";
import { isAIProviderConfigured } from "./ai-provider-config";
import { safeErrorDiagnosticFields } from "./safe-error-diagnostics";
import { logger } from "./logger";
import {
  aggregateControlRoomInsights,
  countValue,
  type ControlRoomInsights,
} from "./control-room-insights";

type ControlRoomStatus =
  | "active"
  | "available"
  | "unavailable"
  | "development"
  | "unknown";
export type ControlRoomSourceState = "available" | "unavailable";
export type ControlRoomSourceStatus = {
  accountCount: ControlRoomSourceState;
  propertyCount: ControlRoomSourceState;
  leads: ControlRoomSourceState;
  traffic: ControlRoomSourceState;
  recentAccounts: ControlRoomSourceState;
  syncedProperties: ControlRoomSourceState;
  deals: ControlRoomSourceState;
  contacts: ControlRoomSourceState;
  insightTraffic: ControlRoomSourceState;
  insightNewAccounts: ControlRoomSourceState;
  insightNews: ControlRoomSourceState;
  insightPromotions: ControlRoomSourceState;
};

export type ControlRoomEvent = {
  id: string;
  level: "error" | "warning" | "info";
  source: string;
  message: string;
  occurredAt: string;
};

export const CONTROL_ROOM_MODULE_REGISTRY: Array<{
  id: string;
  name: string;
  category: string;
  detail: string;
}> = [
  {
    id: "core",
    name: "Platform Core",
    category: "Platform",
    detail: "Authenticatie, tenantcontext en API-routering.",
  },
  {
    id: "realestatex",
    name: "RealEstateX",
    category: "Vastgoed",
    detail: "Objecten, portfolio-overzicht en rapportfuncties.",
  },
  {
    id: "calculators",
    name: "Rekentools",
    category: "Analyse",
    detail: "Waardering, verhuur en hypotheekberekeningen.",
  },
  {
    id: "reports",
    name: "Rapportages",
    category: "Analyse",
    detail: "RealEstateX-rapporten en PDF-export.",
  },
  {
    id: "property-transformer",
    name: "Property Transformer",
    category: "Transformatie",
    detail: "AI-beeldtransformaties.",
  },
  {
    id: "sales-crm",
    name: "Sales & CRM",
    category: "Relatiebeheer",
    detail: "Bestaande leads-, analytics- en CRM-routes.",
  },
  {
    id: "assistant",
    name: "AssistantX & RAG",
    category: "Assistent",
    detail: "Assistent en tenant-scoped documentopslag.",
  },
  {
    id: "energyx",
    name: "EnergyX",
    category: "Verduurzaming",
    detail: "Bestaande EnergyX-routes; deze module is hier niet aangepast.",
  },
  {
    id: "opportunity-engine",
    name: "Opportunity Engine",
    category: "Analyse",
    detail: "Bestaande object-, deal-, rapportage- en energiesignalen in één werkruimte.",
  },
  {
    id: "innovation-center",
    name: "Innovation Center",
    category: "Platformontwikkeling",
    detail: "Ideeën, feedback, beta- en partnerinteresse via bestaande CRM-opslag.",
  },
];

const MAX_EVENTS = 50;
const recentEvents: ControlRoomEvent[] = [];

export function recordControlRoomError(): void {
  recentEvents.unshift({
    id: randomUUID(),
    level: "error",
    source: "API",
    message: "Interne API-fout (500)",
    occurredAt: new Date().toISOString(),
  });
  recentEvents.length = Math.min(recentEvents.length, MAX_EVENTS);
}

type SourceResult<T> = { value: T; status: ControlRoomSourceState };
type DiagnosticLogger = (fields: Record<string, unknown>, message: string) => void;

async function safely<T>(
  stage: string,
  fallback: T,
  action: () => Promise<T>,
  tenantId: string,
  logFailure: DiagnosticLogger = (fields, message) => logger.warn(fields, message),
): Promise<SourceResult<T>> {
  const startedAt = Date.now();
  try {
    return { value: await action(), status: "available" };
  } catch (error) {
    logFailure(
      safeErrorDiagnosticFields(error, {
        stage: `control_room.${stage}`,
        durationMs: Date.now() - startedAt,
        tenantPresent: Boolean(tenantId),
      }),
      "Control Room data source unavailable",
    );
    return { value: fallback, status: "unavailable" };
  }
}

export async function loadControlRoomInsightsWithStatus(
  database: NonNullable<typeof db>,
  tenantId: string,
  logFailure?: DiagnosticLogger,
): Promise<{
  insights: ControlRoomInsights;
  sourceStatus: Pick<
    ControlRoomSourceStatus,
    "insightTraffic" | "insightNewAccounts" | "insightNews" | "insightPromotions"
  >;
}> {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const [eventCounts, newAccountRows, newsRows, promotionCounts] = await Promise.all([
    safely("insight_traffic", null, () =>
      database
        .select({
          eventType: trafficEventsTable.eventType,
          platform: trafficEventsTable.platform,
          count: sql<number>`count(*)::int`,
        })
        .from(trafficEventsTable)
        .where(
          and(
            eq(trafficEventsTable.tenantId, tenantId),
            gt(trafficEventsTable.timestamp, since),
          ),
        )
        .groupBy(trafficEventsTable.eventType, trafficEventsTable.platform),
      tenantId,
      logFailure,
    ),
    safely("insight_new_accounts", null, () =>
      database
        .select({ count: sql<number>`count(*)::int` })
        .from(usersTable)
        .where(
          and(
            eq(usersTable.tenantId, tenantId),
            gt(usersTable.createdAt, since),
          ),
        ),
      tenantId,
      logFailure,
    ),
    safely("insight_news", null, () =>
      database
        .select({
          published: sql<number>`count(*) filter (where ${newsfeedPostsTable.isPublished} = true)::int`,
          drafts: sql<number>`count(*) filter (where ${newsfeedPostsTable.isPublished} = false)::int`,
        })
        .from(newsfeedPostsTable),
      tenantId,
      logFailure,
    ),
    safely("insight_promotions", null, () =>
      database
        .select({
          status: campaignDraftsTable.status,
          count: sql<number>`count(*)::int`,
        })
        .from(campaignDraftsTable)
        .where(eq(campaignDraftsTable.tenantId, tenantId))
        .groupBy(campaignDraftsTable.status),
      tenantId,
      logFailure,
    ),
  ]);

  return {
    insights: aggregateControlRoomInsights({
      eventCounts: eventCounts.value,
      newAccounts: countValue(newAccountRows.value),
      newsCounts: newsRows.value?.[0] ?? null,
      promotionCounts: promotionCounts.value,
    }),
    sourceStatus: {
      insightTraffic: eventCounts.status,
      insightNewAccounts: newAccountRows.status,
      insightNews: newsRows.status,
      insightPromotions: promotionCounts.status,
    },
  };
}

export async function loadControlRoomInsights(
  database: NonNullable<typeof db>,
  tenantId: string,
): Promise<ControlRoomInsights> {
  return (await loadControlRoomInsightsWithStatus(database, tenantId)).insights;
}

export async function getControlRoomSnapshot(tenantId: string) {
  const generatedAt = new Date().toISOString();
  const database = db;
  let databaseConnected = false;

  if (pool && database) {
    const startedAt = Date.now();
    try {
      await pool.query("SELECT 1");
      databaseConnected = true;
    } catch (error) {
      databaseConnected = false;
      logger.warn(
        safeErrorDiagnosticFields(error, {
          stage: "control_room.database_connection",
          durationMs: Date.now() - startedAt,
          tenantPresent: Boolean(tenantId),
        }),
        "Control Room database connection unavailable",
      );
    }
  }

  const databaseStatus: ControlRoomStatus = databaseConnected
    ? "active"
    : "unavailable";
  const openAiConfigured = isAIProviderConfigured();
  const clerkConfigured = Boolean(
    process.env.CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY,
  );

  let accountCount: number | null = null;
  let propertyCount: number | null = null;
  let leadsCount: number | null = null;
  let traffic: { pageViews: number; sessions: number } | null = null;
  let recentAccounts: Array<{
    id: string;
    email: string | null;
    role: string;
    createdAt: string;
  }> | null = null;
  let syncedProperties: number | null = null;
  let deals: DealRecord[] | null = null;
  let contacts: CrmContactRecord[] | null = null;
  let insights: ControlRoomInsights | null = null;
  const sourceStatus: ControlRoomSourceStatus = {
    accountCount: "unavailable",
    propertyCount: "unavailable",
    leads: "unavailable",
    traffic: "unavailable",
    recentAccounts: "unavailable",
    syncedProperties: "unavailable",
    deals: "unavailable",
    contacts: "unavailable",
    insightTraffic: "unavailable",
    insightNewAccounts: "unavailable",
    insightNews: "unavailable",
    insightPromotions: "unavailable",
  };

  if (databaseConnected && database) {
    const [
      accountResult,
      propertyResult,
      leadsResult,
      trafficResult,
      recentAccountsResult,
      syncedPropertiesResult,
      dealsResult,
      contactsResult,
      insightsResult,
    ] = await Promise.all([
      safely<number | null>("account_count", null, async () => {
            const rows = await database
              .select({ count: sql<number>`count(*)::int` })
              .from(usersTable)
              .where(eq(usersTable.tenantId, tenantId));
            return countValue(rows);
          }, tenantId),
      safely<number | null>("property_count", null, async () => {
            const rows = await database
              .select({ count: sql<number>`count(distinct ${propertiesTable.propertyId})::int` })
              .from(propertiesTable)
              .innerJoin(usersTable, eq(propertiesTable.ownerId, usersTable.id))
              .where(eq(usersTable.tenantId, tenantId));
            return countValue(rows);
          }, tenantId),
      safely<number | null>("leads", null, async () => {
            const rows = await database
              .select({ count: sql<number>`count(*)::int` })
              .from(leadsTable)
              .where(eq(leadsTable.tenantId, tenantId));
            return countValue(rows);
          }, tenantId),
      safely<{ pageViews: number; sessions: number } | null>("traffic", null, async () => {
            const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
            const [row] = await database
              .select({
                pageViews:
                  sql<number>`count(*) filter (where ${trafficEventsTable.eventType} = 'page_view')::int`,
                sessions:
                  sql<number>`count(distinct ${trafficEventsTable.sessionId})::int`,
              })
              .from(trafficEventsTable)
              .where(
                and(
                  eq(trafficEventsTable.tenantId, tenantId),
                  gt(trafficEventsTable.timestamp, since),
                ),
              );
            return {
              pageViews: row?.pageViews ?? 0,
              sessions: row?.sessions ?? 0,
            };
          }, tenantId),
      safely<Array<{
              id: string;
              email: string | null;
              role: string;
              createdAt: string;
            }> | null>("recent_accounts", null, async () => {
            const rows = await database
              .select({
                id: usersTable.id,
                email: usersTable.email,
                role: usersTable.role,
                createdAt: usersTable.createdAt,
              })
              .from(usersTable)
              .where(eq(usersTable.tenantId, tenantId))
              .orderBy(desc(usersTable.createdAt))
              .limit(8);
            return rows.map((row) => ({
              ...row,
              createdAt: row.createdAt.toISOString(),
            }));
          }, tenantId),
      safely<number | null>("synced_properties", null, async () => {
            const rows = await database
              .select({ count: sql<number>`count(*)::int` })
              .from(energyxSyncsTable)
              .innerJoin(
                usersTable,
                eq(energyxSyncsTable.ownerId, usersTable.id),
              )
              .where(eq(usersTable.tenantId, tenantId));
            return countValue(rows);
          }, tenantId),
      safely<DealRecord[] | null>("deals", null, () =>
          listEntities<DealRecord>("deal", tenantId),
        tenantId),
      safely<CrmContactRecord[] | null>("contacts", null, () =>
          listEntities<CrmContactRecord>("crm-contact", tenantId),
        tenantId),
      loadControlRoomInsightsWithStatus(database, tenantId),
    ]);

    accountCount = accountResult.value;
    propertyCount = propertyResult.value;
    leadsCount = leadsResult.value;
    traffic = trafficResult.value;
    recentAccounts = recentAccountsResult.value;
    syncedProperties = syncedPropertiesResult.value;
    deals = dealsResult.value;
    contacts = contactsResult.value;
    insights = insightsResult.insights;
    Object.assign(sourceStatus, {
      accountCount: accountResult.status,
      propertyCount: propertyResult.status,
      leads: leadsResult.status,
      traffic: trafficResult.status,
      recentAccounts: recentAccountsResult.status,
      syncedProperties: syncedPropertiesResult.status,
      deals: dealsResult.status,
      contacts: contactsResult.status,
      ...insightsResult.sourceStatus,
    });
  }

  const alerts: string[] = [];
  if (!databaseConnected) {
    alerts.push("PostgreSQL is niet bereikbaar; database-afhankelijke totalen zijn niet beschikbaar.");
  }
  if (!clerkConfigured) {
    alerts.push("De Clerk-configuratie is niet volledig beschikbaar.");
  }
  if (!openAiConfigured) {
    alerts.push("Externe AI is niet geconfigureerd; de assistent gebruikt beperkte ingebouwde antwoorden.");
  }
  alerts.push("Build-, test- en publicatiestatus worden niet door de app-runtime aangeleverd.");
  alerts.push("Actieve gebruikers en Clerk-sessies worden niet door de app gemeten.");
  if (recentEvents.length > 0) {
    alerts.push("API-foutmeldingen worden alleen tijdelijk in het geheugen van dit proces bewaard.");
  }

  const services = [
    {
      id: "api",
      name: "RealEstateX API",
      status: "active" as const,
      detail: "Deze statusaanvraag is door de API verwerkt.",
    },
    {
      id: "database",
      name: "PostgreSQL",
      status: databaseStatus,
      detail: databaseConnected
        ? "Verbinding gecontroleerd met SELECT 1."
        : "Geen actieve PostgreSQL-verbinding bevestigd.",
    },
    {
      id: "clerk",
      name: "Clerk-authenticatie",
      status: clerkConfigured ? ("active" as const) : ("unavailable" as const),
      detail: clerkConfigured
        ? "Configuratie aanwezig; actieve sessies worden niet gemeten."
        : "Vereiste configuratie ontbreekt of is niet beschikbaar.",
    },
    {
      id: "external-ai",
      name: "Externe AI-provider",
      status: openAiConfigured ? ("available" as const) : ("unavailable" as const),
      detail: openAiConfigured
        ? "Providerconfiguratie aanwezig; runtime-beschikbaarheid niet apart getest."
        : "Geen providerconfiguratie vastgesteld.",
    },
  ];

  const modules = CONTROL_ROOM_MODULE_REGISTRY.map((module) => {
    let status: ControlRoomStatus = "active";
    let detail = module.detail;
    if (module.id === "property-transformer") {
      status = openAiConfigured ? "available" : "unavailable";
      detail = openAiConfigured
        ? "AI-providerinstellingen zijn aanwezig; afzonderlijke generatie is niet getest."
        : "Voor beeldtransformaties is de externe AI-provider niet geconfigureerd.";
    } else if (module.id === "realestatex" && !databaseConnected) {
      status = "unavailable";
      detail = "De vastgoedroutes bestaan, maar de database is niet beschikbaar.";
    } else if (module.id === "reports" && !databaseConnected) {
      status = "unavailable";
      detail = "Rapportages zijn afhankelijk van vastgoeddata; de database is niet beschikbaar.";
    } else if (module.id === "sales-crm" && !databaseConnected) {
      status = "unavailable";
    } else if (module.id === "energyx") {
      status = databaseConnected ? "available" : "unavailable";
      detail = databaseConnected
        ? "Bestaande EnergyX-routes zijn beschikbaar; deze module is hier niet aangepast."
        : "De EnergyX-routes bestaan, maar opslag is niet beschikbaar; deze module is hier niet aangepast.";
    } else if (module.id === "innovation-center") {
      status = databaseConnected ? "active" : "unavailable";
      detail = databaseConnected
        ? "Inzendingen worden opgeslagen in het bestaande tenantgebonden CRM."
        : "De Innovation Center-pagina is beschikbaar, maar CRM-opslag is niet beschikbaar.";
    } else if (module.id === "opportunity-engine" && !databaseConnected) {
      status = "unavailable";
      detail = "De Opportunity Engine gebruikt bestaande vastgoed- en dealgegevens; databaseopslag is niet beschikbaar.";
    }
    return { ...module, status, detail };
  });

  return {
    generatedAt,
    platform: {
      status: "active" as const,
      environment: process.env.NODE_ENV ?? "unknown",
      runtime: `Node.js ${process.version}`,
      uptimeSeconds: Math.floor(process.uptime()),
      build: "unknown" as const,
      tests: "unknown" as const,
      deployment: "unknown" as const,
      alerts,
    },
    api: {
      status: "active" as const,
      health: "active" as const,
      services,
    },
    database: {
      status: databaseStatus,
      connection: databaseConnected
        ? "PostgreSQL-verbinding actief"
        : "Geen actieve PostgreSQL-verbinding",
      accountCount,
      propertyCount,
    },
    authentication: {
      status: clerkConfigured ? ("active" as const) : ("unavailable" as const),
      provider: "Clerk",
      login: clerkConfigured ? ("active" as const) : ("unavailable" as const),
      activeSessions: null,
      detail: "De app gebruikt Clerk; actuele sessies zijn niet beschikbaar als meetbron.",
    },
    ai: {
      status: "available" as const,
      assistant: "active" as const,
      rag: "active" as const,
      externalProvider: openAiConfigured
        ? ("available" as const)
        : ("unavailable" as const),
      detail:
        "AssistantX gebruikt tenant-scoped document retrieval en ingebouwde antwoorden; de externe providerstatus is apart vermeld.",
    },
    modules,
    events: [...recentEvents],
    accounts: {
      total: accountCount,
      activeUsers: null,
      recent: recentAccounts ?? [],
    },
    salesCrm: {
      status: databaseConnected ? ("active" as const) : ("unavailable" as const),
      leads: leadsCount,
      deals: deals?.length ?? null,
      contacts: contacts?.length ?? null,
      pageViews24h: traffic?.pageViews ?? null,
      sessions24h: traffic?.sessions ?? null,
    },
    energyx: {
      status: databaseConnected
        ? ("available" as const)
        : ("unavailable" as const),
      syncedProperties,
      detail: "Bestaande EnergyX-status, zonder wijzigingen aan de module.",
    },
    realEstateX: {
      status: databaseConnected ? ("active" as const) : ("unavailable" as const),
      properties: propertyCount,
      reports: databaseConnected
        ? ("available" as const)
        : ("unavailable" as const),
      calculators: "available" as const,
      transformations: openAiConfigured
        ? ("available" as const)
        : ("unavailable" as const),
    },
    insights: {
      periodHours: 24,
      pageViews: insights?.pageViews ?? null,
      calculatorCompletions: insights?.calculatorCompletions ?? null,
      coachOpened: insights?.coachOpened ?? null,
      coachMessages: insights?.coachMessages ?? null,
      contributionClicks: insights?.contributionClicks ?? null,
      newAccounts: insights?.newAccounts ?? null,
      publishedNews: insights?.publishedNews ?? null,
      draftNews: insights?.draftNews ?? null,
      promotionDrafts: insights?.promotionDrafts ?? null,
      approvedPromotions: insights?.approvedPromotions ?? null,
      archivedPromotions: insights?.archivedPromotions ?? null,
    },
    sourceStatus,
  };
}
