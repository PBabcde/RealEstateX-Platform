import { randomUUID } from "node:crypto";
import type { InvestmentAssumptions, AddressEvidence } from "@workspace/investment-policy";
import { propertyRevision } from "./investment-geocode";
import { and, eq, like, inArray } from "drizzle-orm";
import { db } from "@workspace/db";
import { moduleDataTable, propertiesTable } from "@workspace/db/schema";
import {
  registerTrustMetadata,
  recordAuditEvent,
} from "./enterprise-core";
import { calculateDealScore, type DealScore } from "./deal-score";
import type { NeighborhoodSentimentSnapshot } from "./sentiment-engine";
import type { VisitorIntentEvent } from "./visitor-intelligence";
import { analyseEnergy, type EnergyAnalysis } from "./energy-analysis";
import {
  calculateNetRoi,
  calculateSubsidies,
  type SubsidyTrigger,
} from "./subsidy-engine";

type PropertyLocation = {
  address?: string;
  evidence?: AddressEvidence;
  propertyRevision?: string;
};

export type DealRecord = PropertyLocation & {
  investmentAssumptions?: InvestmentAssumptions;
  dealId: string;
  propertyId: string;
  title: string;
  region: string;
  propertyType: string;
  energyLabel: string;
  woonoppervlak: number;
  askingPrice: number;
  renovationCost: number;
  expectedValue: number;
  monthlyRent: number;
  municipality?: string;
  status: "DRAFT" | "REVIEW" | "GO" | "HOLD" | "REJECT";
  ownerId: string;
  score: DealScore;
  gutFeeling?: {
    score: number;
    confidence: number;
    summary: string;
    sourceCount: number;
    region: string;
    observedAt: string;
    staleAt: string;
  };
  createdAt: string;
  updatedAt: string;
};

export type TrainingScenarioRecord = PropertyLocation & {
  investmentAssumptions?: InvestmentAssumptions;
  scenarioId: string;
  propertyId: string;
  title: string;
  region: string;
  propertyType: string;
  energyLabel: string;
  woonoppervlak: number;
  askingPrice: number;
  renovationCost: number;
  expectedValue: number;
  monthlyRent: number;
  municipality?: string | null;
  status: "DRAFT" | "READY" | "PROMOTED";
  qualityGatePassed: boolean;
  score: DealScore;
  gutFeeling?: NeighborhoodSentimentSnapshot;
  promotedDealId?: string | null;
  ownerId: string;
  createdAt: string;
  updatedAt: string;
};

export type VisitorIntentEventRecord = VisitorIntentEvent & {
  consentAt: string;
  actorId: string;
};

export type InvestorRecord = {
  investorId: string;
  name: string;
  email: string;
  company?: string;
  riskProfile: "LOW" | "MEDIUM" | "HIGH";
  budgetMin: number;
  budgetMax: number;
  preferredRegions: string[];
  interests: string[];
  ownerId: string;
  createdAt: string;
  updatedAt: string;
};

export type CoInvestmentCommitmentRecord = {
  commitmentId: string;
  dealId: string;
  investorId: string;
  investorName: string;
  company?: string;
  committedAmount: number;
  createdAt: string;
  updatedAt: string;
};

export type CrmContactRecord = {
  contactId: string;
  type: "INVESTOR" | "MAKELAAR" | "PARTNER";
  name: string;
  email?: string;
  phone?: string;
  company?: string;
  status: "ACTIVE" | "INACTIVE";
  notes?: string;
  partnerCategory?: "warmtepompen" | "airco" | "buy_to_let" | "makelaar" | "adviseur" | "vve" | "investeerder" | "overig";
  ownerId: string;
  createdAt: string;
  updatedAt: string;
};

export type CrmActivityRecord = {
  activityId: string;
  contactId: string;
  kind: "NOTE" | "CALL" | "EMAIL" | "MEETING";
  summary: string;
  occurredAt: string;
  actorId: string;
  ownerId: string;
  createdAt: string;
};

type EnterpriseEntity =
  | DealRecord
  | InvestorRecord
  | CrmContactRecord
  | CrmActivityRecord
  | TrainingScenarioRecord
  | VisitorIntentEventRecord
  | NeighborhoodSentimentSnapshot
  | CoInvestmentCommitmentRecord;
type EntityKind =
  | "deal"
  | "investor"
  | "crm-contact"
  | "crm-activity"
  | "training-scenario"
  | "visitor-intent-event"
  | "neighborhood-sentiment"
  | "co-investment-commitment";
const moduleName = "EnterpriseModulesX";

function requireDatabase() {
  if (!db) {
    throw new Error(
      "PostgreSQL is required for tenant-safe Enterprise modules. Set DATABASE_URL before using Fase 2-8 APIs.",
    );
  }
  return db;
}

function dataKey(kind: EntityKind, id: string): string {
  return `${kind}:${id}`;
}

function entityId(kind: EntityKind, entity: EnterpriseEntity): string {
  if (kind === "deal") return (entity as DealRecord).dealId;
  if (kind === "investor") return (entity as InvestorRecord).investorId;
  if (kind === "crm-activity") return (entity as CrmActivityRecord).activityId;
  if (kind === "training-scenario") return (entity as TrainingScenarioRecord).scenarioId;
  if (kind === "visitor-intent-event") return (entity as VisitorIntentEventRecord).eventId;
  if (kind === "neighborhood-sentiment") {
    return (entity as NeighborhoodSentimentSnapshot).snapshotId;
  }
  if (kind === "co-investment-commitment") {
    return (entity as CoInvestmentCommitmentRecord).commitmentId;
  }
  return (entity as CrmContactRecord).contactId;
}

function entityType(kind: EntityKind): string {
  if (kind === "crm-contact") return "crm_contact";
  if (kind === "training-scenario") return "training_scenario";
  if (kind === "visitor-intent-event") return "visitor_intent_event";
  if (kind === "neighborhood-sentiment") return "neighborhood_sentiment";
  if (kind === "co-investment-commitment") return "co_investment_commitment";
  return kind;
}

async function listFromJson<T>(kind: EntityKind, tenantId: string): Promise<T[]> {
  const { readModuleData } = await import("./realestatex-storage");
  return readModuleData<T[]>(`${kind}.json`, [], tenantId);
}

async function writeJsonCollection<T>(
  kind: EntityKind,
  tenantId: string,
  values: T[],
): Promise<void> {
  const { writeModuleData } = await import("./realestatex-storage");
  await writeModuleData(`${kind}.json`, values, tenantId);
}

// No saved decision is authoritative after the linked object is changed or removed.
async function currentLocations<T extends EnterpriseEntity>(kind: EntityKind, values: T[]): Promise<T[]> {
  if (kind !== 'deal' && kind !== 'training-scenario') return values;
  const records = values as (DealRecord | TrainingScenarioRecord)[];
  const ids = [...new Set(records.filter(r => r.evidence).map(r => r.propertyId))];
  const revisions = new Map<string, string>();
  if (ids.length && db) {
    const {propertyId, adres, postcode, plaats, updatedAt} = propertiesTable;
    const rows = await db.select({propertyId, adres, postcode, plaats, updatedAt}).from(propertiesTable)
      .where(inArray(propertyId, ids));
    for (const row of rows) revisions.set(row.propertyId, propertyRevision({...row, updatedAt: row.updatedAt.toISOString()}));
  } else if (ids.length) {
    const {loadProperties} = await import('./realestatex-storage');
    const properties = await loadProperties();
    for (const id of ids) if (properties[id]) revisions.set(id, propertyRevision(properties[id]));
  }
  return records.map(record => {
    if (record.evidence && (!record.propertyRevision || revisions.get(record.propertyId) !== record.propertyRevision)) {
      record.address = undefined;
      record.propertyRevision = undefined;
      record.evidence = {address: '', source: 'none', status: 'changed', checkedAt: ''};
    }
    return (kind === 'deal' ? enrichDeal(record as DealRecord).deal : record) as T;
  });
}

export async function listEntities<T extends EnterpriseEntity>(
  kind: EntityKind,
  tenantId: string,
): Promise<T[]> {
  const database = db;
  if (!database) return currentLocations(kind, await listFromJson<T>(kind, tenantId));
  const rows = await database
    .select({ data: moduleDataTable.data })
    .from(moduleDataTable)
    .where(
      and(
        eq(moduleDataTable.tenantId, tenantId),
        eq(moduleDataTable.moduleName, moduleName),
        like(moduleDataTable.dataKey, `${kind}:%`),
      ),
    );
  return currentLocations(kind, rows.map(row => row.data as T));
}

export async function getEntity<T extends EnterpriseEntity>(
  kind: EntityKind,
  id: string,
  tenantId: string,
): Promise<T | undefined> {
  const database = db;
  if (!database) {
    const values = await listFromJson<T>(kind, tenantId);
    const item = values.find((value) => entityId(kind, value) === id);
    return item && (await currentLocations(kind, [item]))[0];
  }
  const [row] = await database
    .select({ data: moduleDataTable.data })
    .from(moduleDataTable)
    .where(
      and(
        eq(moduleDataTable.tenantId, tenantId),
        eq(moduleDataTable.moduleName, moduleName),
        eq(moduleDataTable.dataKey, dataKey(kind, id)),
      ),
    )
    .limit(1);
  return row ? (await currentLocations(kind, [row.data as T]))[0] : undefined;
}

export async function saveEntity<T extends EnterpriseEntity>(
  kind: EntityKind,
  value: T,
  tenantId: string,
  actorId: string,
  action: "created" | "updated",
): Promise<T> {
  const id = entityId(kind, value);
  if (!id) throw new Error("Enterprise entity requires a stable ID.");
  const database = db;
  if (!database) {
    const values = await listFromJson<T>(kind, tenantId);
    const next = values.filter((item) => entityId(kind, item) !== id);
    next.push(value);
    await writeJsonCollection(kind, tenantId, next);
  } else {
    await requireDatabase()
      .insert(moduleDataTable)
      .values({
        tenantId,
        moduleName,
        dataKey: dataKey(kind, id),
        data: value as Record<string, unknown>,
        sourceFile: `${kind}.json`,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [
          moduleDataTable.tenantId,
          moduleDataTable.moduleName,
          moduleDataTable.dataKey,
        ],
        set: {
          data: value as Record<string, unknown>,
          sourceFile: `${kind}.json`,
          updatedAt: new Date(),
        },
      });
  }
  await registerTrustMetadata({
    tenantId,
    entityType: entityType(kind),
    entityId: id,
    sourceClass: "CANONICAL",
    sourceBoundary: `enterprise:${kind}`,
    sourceReference: `${kind}.json`,
    content: value,
  });
  await recordAuditEvent({
    tenantId,
    actorId,
    action: `enterprise.${kind}.${action}`,
    entityType: entityType(kind),
    entityId: id,
    metadata: { module: moduleName },
  });
  return value;
}

export async function deleteEntity(
  kind: EntityKind,
  id: string,
  tenantId: string,
  actorId: string,
): Promise<boolean> {
  const existing = await getEntity(kind, id, tenantId);
  if (!existing) return false;
  if (db) {
    await requireDatabase()
      .delete(moduleDataTable)
      .where(
        and(
          eq(moduleDataTable.tenantId, tenantId),
          eq(moduleDataTable.moduleName, moduleName),
          eq(moduleDataTable.dataKey, dataKey(kind, id)),
        ),
      );
  } else {
    const values = await listFromJson<EnterpriseEntity>(kind, tenantId);
    await writeJsonCollection(
      kind,
      tenantId,
      values.filter((value) => entityId(kind, value) !== id),
    );
  }
  await recordAuditEvent({
    tenantId,
    actorId,
    action: `enterprise.${kind}.deleted`,
    entityType: entityType(kind),
    entityId: id,
    metadata: { module: moduleName },
  });
  return true;
}

export function enrichDeal(deal: DealRecord): {
  deal: DealRecord;
  energy: EnergyAnalysis;
  subsidies: { triggers: SubsidyTrigger[]; totalEstimatedAmount: number };
  netRoi: ReturnType<typeof calculateNetRoi>;
} {
  const energy = analyseEnergy({
    heatPumpCosts: deal.investmentAssumptions?.heatPumpCosts,
    pvCosts: deal.investmentAssumptions?.pvCosts,
    energyLabel: deal.energyLabel,
    woonoppervlak: deal.woonoppervlak,
    renovationCost: deal.renovationCost,
    expectedValue: deal.expectedValue,
  });
  const subsidies = calculateSubsidies({
    renovationCost: deal.renovationCost,
    energy,
    municipality: deal.municipality,
  });
  const netRoi = calculateNetRoi({
    acquisitionCosts: deal.investmentAssumptions?.acquisitionCosts,
    heatPumpCosts: deal.investmentAssumptions?.heatPumpCosts,
    pvCosts: deal.investmentAssumptions?.pvCosts,
    askingPrice: deal.askingPrice,
    renovationCost: deal.renovationCost,
    expectedValue: energy.revisedValue,
    subsidyAmount: subsidies.totalEstimatedAmount,
  });
  const score = calculateDealScore({
    address: deal.address, evidence: deal.evidence,
    woonoppervlak: deal.woonoppervlak, energyLabel: deal.energyLabel,
    investmentAssumptions: deal.investmentAssumptions,
    askingPrice: deal.askingPrice,
    renovationCost: deal.renovationCost,
    expectedValue: energy.revisedValue,
    monthlyRent: deal.monthlyRent,
    energyScore: energy.labelScore,
    subsidyAmount: subsidies.totalEstimatedAmount,
    gutFeelingScore: deal.gutFeeling?.score,
    gutFeelingConfidence: deal.gutFeeling?.confidence,
  });
  return {
    deal: { ...deal, score, status: deal.status === "GO" && !score.assessment?.eligible ? "HOLD" : deal.status },
    energy,
    subsidies,
    netRoi,
  };
}

export function createId(): string {
  return randomUUID();
}