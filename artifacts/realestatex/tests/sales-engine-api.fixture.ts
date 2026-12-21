import { useMutation, useQuery, type UseMutationOptions } from "@tanstack/react-query";
import type { CrmContactRecord, HomepageCatch, InnovationIntakeInput, InnovationIntakeResponse, SalesCampaignDraft, SalesCampaignDraftInput, SalesCampaignDraftUpdate, SalesContentType, SalesPartnerCategory, SalesPromotionDraftInput, VisitorIntentSummary } from "../../../lib/api-client-react/src/generated/api.schemas";
export * from "../../../lib/api-client-react/src/generated/api";
export * from "../../../lib/api-client-react/src/generated/api.schemas";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status = 500) {
    super(message);
    this.status = status;
  }
}

type TestAccount = { id: string; role: "admin" | "member"; tenantId: string };

export const getGetAccountQueryKey = () => ["/api/account"] as const;
export const getListHomepageCatchesQueryKey = () => ["/api/homepage/catches"] as const;

declare global {
  interface Window {
    __salesTestRole?: "admin" | "member";
  }
}

export function useGetAccount() {
  const account = (): TestAccount => ({
    id: "sales-engine-test-admin",
    role: window.__salesTestRole ?? "admin",
    tenantId: "00000000-0000-0000-0000-000000000001",
  });
  return useQuery({ queryKey: ["/api/account"], queryFn: async () => account(), initialData: account() });
}

export function useListHomepageCatches() {
  return useQuery<HomepageCatch[]>({
    queryKey: getListHomepageCatchesQueryKey(),
    queryFn: async () => [],
    initialData: [],
  });
}

export function usePostAssistantCoachMessage() {
  return {
    mutate: () => undefined,
    isPending: false,
    isError: false,
    error: null,
  };
}

declare global {
  interface Window {
    __salesTestNotes?: string[];
    __salesTestStatuses?: string[];
    __contentDraftRequests?: Array<{ leadId: string; contentType: SalesContentType; partnerContactId?: string; dealId?: string }>;
    __copiedContentDrafts?: string[];
    __crmRequests?: Array<{ method: string; url: string; status?: unknown; name?: unknown }>;
    __campaignDraftRequests?: Array<{ method: string; url: string; body?: Record<string, unknown> }>;
    __salesCampaignDrafts?: SalesCampaignDraft[];
  }
}

const leads = [
  {
    id: "00000000-0000-0000-0000-000000000101",
    name: "Voorbeeld lead",
    email: "lead@example.invalid",
    phone: null,
    company: "Voorbeeld BV",
    status: "new",
    segment: "huiseigenaar",
    platform: "realestatex",
    notes: null,
    leadScore: 60,
    createdAt: "2026-11-20T10:00:00.000Z",
    metadata: { source: "landing", interest: "Energierapport" },
  },
  {
    id: "00000000-0000-0000-0000-000000000102",
    name: "Gewonnen lead",
    email: "won@example.invalid",
    phone: null,
    company: null,
    status: "won",
    segment: "belegger",
    platform: "realestatex",
    notes: null,
    leadScore: 50,
    createdAt: "2026-11-19T10:00:00.000Z",
    metadata: { source: "innovation-center", interest: "Samenwerken" },
  },
];

const contacts: CrmContactRecord[] = [
  {
    contactId: "contact-early-adopter",
    type: "PARTNER",
    name: "Early adopter",
    company: "Innovator BV",
    status: "ACTIVE",
    partnerCategory: "warmtepompen",
    notes: "Beta-tester / early-adopter interesse: Ja\nPartnerinteresse: Ja",
    ownerId: "sales-engine-test-admin",
    createdAt: "2026-11-18T10:00:00.000Z",
    updatedAt: "2026-11-18T10:00:00.000Z",
  },
  {
    contactId: "contact-realtor",
    type: "MAKELAAR",
    name: "Makelaar",
    company: "Voorbeeld Makelaars",
    partnerCategory: "makelaar",
    status: "ACTIVE",
    ownerId: "sales-engine-test-admin",
    createdAt: "2026-11-18T10:00:00.000Z",
    updatedAt: "2026-11-18T10:00:00.000Z",
  },
  {
    contactId: "contact-legacy-partner",
    type: "PARTNER",
    name: "Bestaande CRM-partner",
    status: "ACTIVE",
    ownerId: "sales-engine-test-admin",
    createdAt: "2026-11-18T10:00:00.000Z",
    updatedAt: "2026-11-18T10:00:00.000Z",
  },
];

const analytics = {
  last24h: { pageViews: 12, sessions: 7 },
  activeSessions: 2,
  eventCounts: [
    { eventType: "page_view", platform: null, count: 12 },
    { eventType: "contribution_click", platform: "realestatex", count: 2 },
  ],
  contributionClicks: 2,
  topPages: [{ page: "/market", views: 5 }],
  tools: [{ tool: "Dealing Room", views: 3 }],
  recent: [{ page: "/market", eventType: "page_view", referrer: "example.org", timestamp: "2026-11-27T08:00:00.000Z" }],
  sourceStatus: {
    last24h: "available",
    activeSessions: "available",
    eventCounts: "available",
    contributionClicks: "available",
    topPages: "available",
    tools: "available",
    recent: "available",
  },
};

const intent: VisitorIntentSummary = {
  asOf: "2026-11-27T08:00:00.000Z",
  windowDays: 30,
  eventsCount: 3,
  uniqueVisitors: 2,
  uniqueInvestors: 1,
  leads: [
    { visitorId: "visitor-one", score: 80, intentLevel: "HIGH", eventCount: 2, lastSeen: "2026-11-27T07:00:00.000Z", viewedDealIds: ["deal-one"] },
    { visitorId: "visitor-two", score: 10, intentLevel: "LOW", eventCount: 1, lastSeen: "2026-11-27T06:00:00.000Z", viewedDealIds: [] },
  ],
  interactionCounts: { DEAL_VIEW: 1, ROI_CALCULATOR: 1, SUBSIDY_CALCULATOR: 0, PDF_DOWNLOAD: 1 },
};

export async function customFetch<T = unknown>(url: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method ?? "GET").toUpperCase();
  if (method === "GET" && url === "/api/sales/leads") return structuredClone(leads) as T;
  if (method === "GET" && url === "/api/sales/analytics") {
    return structuredClone(window.__salesAnalyticsOverride ?? analytics) as T;
  }
  if (method === "GET" && url.startsWith("/api/visitor-intent/summary")) return intent as T;
  if (method === "GET" && url === "/api/crm/contacts") return structuredClone(contacts) as T;
  if (method === "GET" && url === "/api/sales/assistant") return [] as T;
  if (method === "GET" && url === "/api/sales/campaign-drafts") return structuredClone(window.__salesCampaignDrafts ?? []) as T;
  if (method === "GET" && url === "/api/sales/content-options") {
    return {
      partners: contacts.filter((contact) => contact.status === "ACTIVE" && contact.partnerCategory).map((contact) => ({
        contactId: contact.contactId, name: contact.name, company: contact.company ?? null,
        category: contact.partnerCategory as SalesPartnerCategory,
      })),
      deals: [{ dealId: "deal-approved", title: "Appartement centrum", region: "Utrecht", propertyType: "Appartement", energyLabel: "C", woonoppervlak: 74 }],
    } as T;
  }

  const body = typeof options.body === "string" ? JSON.parse(options.body) as Record<string, unknown> : {};
  if (method === "POST" && url === "/api/public/innovation-intake") {
    return {
      ok: true,
      recommendation: {
        title: "Eerste voorstel · Splitsen",
        summary: "Controleer eerst de haalbaarheid.",
        nextSteps: ["Controleer regels.", "Breng de indeling in kaart.", "Vraag deskundig advies."],
        disclaimer: "Geen taxatie of vergunningbeoordeling.",
      },
    } as T;
  }
  if (method === "POST" && url === "/api/sales/campaign-drafts") {
    window.__campaignDraftRequests ??= [];
    window.__campaignDraftRequests.push({ method, url, body: structuredClone(body) });
    const draft: SalesCampaignDraft = {
      id: "00000000-0000-0000-0000-000000000201",
      platform: "realestatex",
      targetSegment: String(body.targetSegment),
      channel: String(body.channel),
      targetType: String(body.targetType ?? "network_intro") as SalesCampaignDraft["targetType"],
      focusCircle: String(body.focusCircle ?? "concept_opportunities") as SalesCampaignDraft["focusCircle"],
      language: String(body.language ?? "nl") as SalesCampaignDraft["language"],
      title: String(body.title),
      summary: typeof body.summary === "string" ? body.summary : null,
      content: String(body.content),
      status: "draft",
      createdAt: new Date().toISOString(),
    };
    window.__salesCampaignDrafts ??= [];
    window.__salesCampaignDrafts.unshift(draft);
    return structuredClone(draft) as T;
  }
  if (method === "POST" && url === "/api/sales/promotion-drafts/generate") {
    window.__promotionRequests ??= [];
    window.__promotionRequests.push(structuredClone(body) as unknown as SalesPromotionDraftInput);
    const draft: SalesCampaignDraft = {
      id: `promotion-${window.__promotionRequests.length}`,
      platform: "realestatex",
      targetSegment: String(body.focusCircle),
      channel: body.targetType === "catch_of_the_day" ? "homepage" : String(body.targetType),
      targetType: body.targetType as SalesCampaignDraft["targetType"],
      focusCircle: body.focusCircle as SalesCampaignDraft["focusCircle"],
      language: body.language as SalesCampaignDraft["language"],
      title: "Illustratief concept",
      summary: "Illustratief concept; geen bestaand object.",
      content: "Dit is uitsluitend een testconcept.",
      status: "draft",
      createdAt: new Date().toISOString(),
    };
    window.__salesCampaignDrafts ??= [];
    window.__salesCampaignDrafts.unshift(draft);
    return structuredClone(draft) as T;
  }
  const savedDraftMatch = url.match(/^\/api\/sales\/campaign-drafts\/([^/]+)$/u);
  if (method === "PATCH" && savedDraftMatch) {
    window.__campaignDraftRequests ??= [];
    window.__campaignDraftRequests.push({ method, url, body: structuredClone(body) });
    const draft = window.__salesCampaignDrafts?.find((item) => item.id === decodeURIComponent(savedDraftMatch[1]));
    if (!draft) throw new ApiError("Campaign draft not found", 404);
    Object.assign(draft, body);
    return structuredClone(draft) as T;
  }
  const noteMatch = url.match(/^\/api\/sales\/leads\/([^/]+)\/notes$/u);
  if (method === "POST" && noteMatch) {
    const note = String(body.notes ?? "");
    window.__salesTestNotes ??= [];
    window.__salesTestNotes.push(note);
    return { id: "note-1", leadId: noteMatch[1], notes: note } as T;
  }
  const statusMatch = url.match(/^\/api\/sales\/leads\/([^/]+)$/u);
  if (method === "PATCH" && statusMatch) {
    window.__salesTestStatuses ??= [];
    window.__salesTestStatuses.push(String(body.status));
    const lead = leads.find((item) => item.id === statusMatch[1]);
    if (lead) lead.status = String(body.status);
    return lead as T;
  }
  const contentMatch = url.match(/^\/api\/sales\/leads\/([^/]+)\/content-draft$/u);
  if (method === "POST" && contentMatch) {
    const request = { leadId: contentMatch[1], ...body } as Window["__contentDraftRequests"][number];
    window.__contentDraftRequests ??= [];
    window.__contentDraftRequests.push(request);
    const partner = contacts.find((contact) => contact.contactId === body.partnerContactId);
    return {
      contentType: body.contentType,
      draft: "Concepttekst voor de geselecteerde doelgroep.",
      partnerCategory: partner?.partnerCategory ?? "warmtepompen",
      partnerName: partner?.name ?? null,
      dealTitle: body.contentType === "realtor_linkedin" ? "Appartement centrum" : null,
    } as T;
  }
  if (method === "POST" && url === "/api/crm/contacts") {
    window.__crmRequests ??= [];
    window.__crmRequests.push({ method, url, status: body.status, name: body.name, partnerCategory: body.partnerCategory });
    const contact: CrmContactRecord = {
      contactId: contacts.some((item) => item.contactId === "contact-created") ? "content-contact-created" : "contact-created",
      type: body.type as CrmContactRecord["type"],
      name: String(body.name),
      ...(typeof body.email === "string" ? { email: body.email } : {}),
      ...(typeof body.phone === "string" ? { phone: body.phone } : {}),
      ...(typeof body.company === "string" ? { company: body.company } : {}),
      ...(typeof body.partnerCategory === "string" ? { partnerCategory: body.partnerCategory as SalesPartnerCategory } : {}),
      status: "ACTIVE",
      ...(typeof body.notes === "string" ? { notes: body.notes } : {}),
      ownerId: "sales-engine-test-admin",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    contacts.unshift(contact);
    return contact as T;
  }
  const contactMatch = url.match(/^\/api\/crm\/contacts\/([^/]+)$/u);
  if (method === "PATCH" && contactMatch) {
    window.__crmRequests ??= [];
    window.__crmRequests.push({ method, url, status: body.status, name: body.name, partnerCategory: body.partnerCategory });
    const contact = contacts.find((item) => item.contactId === decodeURIComponent(contactMatch[1]));
    if (!contact) throw new ApiError("Contact not found", 404);
    Object.assign(contact, body, { updatedAt: new Date().toISOString() });
    return structuredClone(contact) as T;
  }
  throw new ApiError(`Unexpected test request: ${method} ${url}`, 404);
}

declare global {
  interface Window {
    __innovationIntakeRequests?: InnovationIntakeInput[];
    __promotionRequests?: SalesPromotionDraftInput[];
  }
}

export function useSubmitInnovationIntake(options?: { mutation?: UseMutationOptions<InnovationIntakeResponse, Error, { data: InnovationIntakeInput }> }) {
  return useMutation<InnovationIntakeResponse, Error, { data: InnovationIntakeInput }>({
    mutationFn: ({ data }: { data: InnovationIntakeInput }) => {
      window.__innovationIntakeRequests ??= [];
      window.__innovationIntakeRequests.push(structuredClone(data));
      return customFetch<InnovationIntakeResponse>("/api/public/innovation-intake", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
    },
    ...options?.mutation,
  });
}

export const getListSalesCampaignDraftsQueryKey = () => ["/api/sales/campaign-drafts"] as const;
export const getGetHomepageNewsfeedQueryKey = () => ["/api/homepage/newsfeed"] as const;
export const getGetHomepageCatchOfTheDayQueryKey = () => ["/api/homepage/catch-of-the-day"] as const;

export function useListSalesCampaignDrafts() {
  return useQuery({
    queryKey: getListSalesCampaignDraftsQueryKey(),
    queryFn: () => customFetch<SalesCampaignDraft[]>("/api/sales/campaign-drafts"),
  });
}

export function useCreateSalesCampaignDraft(options?: { mutation?: UseMutationOptions<SalesCampaignDraft, Error, { data: SalesCampaignDraftInput }> }) {
  return useMutation<SalesCampaignDraft, Error, { data: SalesCampaignDraftInput }>({
    mutationFn: ({ data }) =>
      customFetch<SalesCampaignDraft>("/api/sales/campaign-drafts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      }),
    ...options?.mutation,
  });
}

export function useGenerateSalesPromotionDraft(options?: { mutation?: UseMutationOptions<SalesCampaignDraft, Error, { data: SalesPromotionDraftInput }> }) {
  return useMutation<SalesCampaignDraft, Error, { data: SalesPromotionDraftInput }>({
    mutationFn: ({ data }) =>
      customFetch<SalesCampaignDraft>("/api/sales/promotion-drafts/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      }),
    ...options?.mutation,
  });
}

export function useUpdateSalesCampaignDraft(options?: { mutation?: UseMutationOptions<SalesCampaignDraft, Error, { draftId: string; data: SalesCampaignDraftUpdate }> }) {
  return useMutation<SalesCampaignDraft, Error, { draftId: string; data: SalesCampaignDraftUpdate }>({
    mutationFn: ({ draftId, data }) =>
      customFetch<SalesCampaignDraft>(`/api/sales/campaign-drafts/${encodeURIComponent(draftId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      }),
    ...options?.mutation,
  });
}
