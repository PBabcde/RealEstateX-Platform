export const CATCH_SCAN_QUEUE_STORAGE_KEY = "realestatex-catch-scan-queue-v1";

export const CATCH_SCAN_REGIONS = [
  { id: "gorinchem", label: "Gorinchem e.o. · startgebied", circle: "Ring 1" },
  { id: "gooi", label: "Het Gooi", circle: "Ring 2" },
  { id: "vlaanderen", label: "Vlaanderen", circle: "Ring 3" },
  { id: "portugal", label: "Portugal", circle: "Ring 3" },
  { id: "panama", label: "Panama stad/regio · middensegment", circle: "Ring 3" },
] as const;

export type CatchScanRegion = (typeof CATCH_SCAN_REGIONS)[number]["id"];
export type CatchScanSource = {
  id: string;
  label: string;
  url: string;
  permissionConfirmed: boolean;
};
export type CatchScanTask = {
  id: string;
  region: CatchScanRegion;
  criteria: string;
  sourceId: string | null;
  createdAt: string;
  status: "queued" | "manual-review-ready";
  highlightDraftId: string | null;
};
export type CatchHighlightDraft = {
  id: string;
  taskId: string;
  title: "";
  location: "";
  askingPrice: null;
  sourceId: string | null;
  status: "concept";
  createdAt: string;
};
export type CatchScanQueueState = {
  sources: CatchScanSource[];
  tasks: CatchScanTask[];
  drafts: CatchHighlightDraft[];
};

export const EMPTY_CATCH_SCAN_QUEUE: CatchScanQueueState = {
  sources: [],
  tasks: [],
  drafts: [],
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCatchScanRegion(value: unknown): value is CatchScanRegion {
  return CATCH_SCAN_REGIONS.some((region) => region.id === value);
}

export function isPermittedScanSource(input: {
  label: string;
  url: string;
  permissionConfirmed: boolean;
}): boolean {
  if (!input.label.trim() || !input.permissionConfirmed) return false;
  try {
    const parsed = new URL(input.url.trim());
    return parsed.protocol === "https:" && Boolean(parsed.hostname) &&
      !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

export function createCatchScanTask(input: {
  region: CatchScanRegion;
  criteria: string;
  sourceId?: string | null;
  sourcePermitted: boolean;
  id: string;
  createdAt: string;
}): CatchScanTask {
  const criteria = input.criteria.trim();
  if (!criteria || criteria.length > 300) {
    throw new Error("Criteria must contain 1 to 300 characters.");
  }
  return {
    id: input.id,
    region: input.region,
    criteria,
    sourceId: input.sourcePermitted ? input.sourceId ?? null : null,
    createdAt: input.createdAt,
    status: input.sourcePermitted && input.sourceId
      ? "manual-review-ready"
      : "queued",
    highlightDraftId: null,
  };
}

export function createCatchHighlightDraft(input: {
  task: CatchScanTask;
  id: string;
  createdAt: string;
}): CatchHighlightDraft {
  return {
    id: input.id,
    taskId: input.task.id,
    title: "",
    location: "",
    askingPrice: null,
    sourceId: input.task.sourceId,
    status: "concept",
    createdAt: input.createdAt,
  };
}

export function parseCatchScanQueue(raw: string | null): CatchScanQueueState {
  if (!raw) return EMPTY_CATCH_SCAN_QUEUE;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!isRecord(parsed)) return EMPTY_CATCH_SCAN_QUEUE;
    const sources = Array.isArray(parsed.sources) ? parsed.sources
      .filter((item): item is CatchScanSource => isRecord(item) &&
        typeof item.id === "string" && item.id.length <= 100 &&
        typeof item.label === "string" && item.label.length <= 120 &&
        typeof item.url === "string" && item.url.length <= 2048 &&
        item.permissionConfirmed === true &&
        isPermittedScanSource({
          label: item.label,
          url: item.url,
          permissionConfirmed: item.permissionConfirmed,
        }))
      .slice(0, 200) : [];
    const tasks = Array.isArray(parsed.tasks) ? parsed.tasks
      .filter((item): item is CatchScanTask => isRecord(item) &&
        typeof item.id === "string" && item.id.length <= 100 &&
        isCatchScanRegion(item.region) &&
        typeof item.criteria === "string" && item.criteria.length > 0 && item.criteria.length <= 300 &&
        (typeof item.sourceId === "string" || item.sourceId === null) &&
        typeof item.createdAt === "string" &&
        (item.status === "queued" || item.status === "manual-review-ready") &&
        (typeof item.highlightDraftId === "string" || item.highlightDraftId === null))
      .slice(0, 500) : [];
    const drafts = Array.isArray(parsed.drafts) ? parsed.drafts
      .filter((item): item is CatchHighlightDraft => isRecord(item) &&
        typeof item.id === "string" && item.id.length <= 100 &&
        typeof item.taskId === "string" && item.taskId.length <= 100 &&
        item.title === "" && item.location === "" && item.askingPrice === null &&
        (typeof item.sourceId === "string" || item.sourceId === null) &&
        item.status === "concept" && typeof item.createdAt === "string")
      .slice(0, 500) : [];
    return {
      sources,
      tasks,
      drafts,
    };
  } catch {
    return EMPTY_CATCH_SCAN_QUEUE;
  }
}
