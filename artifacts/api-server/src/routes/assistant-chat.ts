import { Router, type IRouter } from "express";
import { randomUUID } from "node:crypto";
import {
  AskAssistantBody,
  AskAssistantResponse,
  DeleteAssistantDocumentParams,
  IngestAssistantDocumentBody,
  IngestAssistantDocumentResponse,
  ListAssistantDocumentsResponse,
  RetrieveAssistantContextBody,
  RetrieveAssistantContextResponse,
  GetChatHistoryQueryParams,
  GetChatHistoryResponse,
  SendChatMessageBody,
  SendChatMessageResponse,
  StartChatBody,
  StartChatResponse,
  PostAssistantCoachMessageBody,
  PostAssistantCoachMessageResponse,
} from "@workspace/api-zod";
import {
  appendChatMessages,
  createChatSession,
  getChatSession,
  initialiseRealEstateStorage,
  storageMode,
  type ChatMessageRecord,
} from "../lib/realestatex-storage";
import {
  citationsFor,
  deleteDocument,
  ingestDocument,
  listDocuments,
  retrieveDocuments,
  retrieveDocumentsWithMetrics,
  type RagPassage,
} from "../lib/rag-storage";
import {
  forbidden,
  isAdministrator,
  requireAuthentication,
} from "../middlewares/authorization";
import { attachEnterpriseContext } from "../lib/enterprise-core-access";
import { adminAccessIdentity, isAdminAccessSession } from "../lib/admin-access";
import { createRateLimiter } from "../lib/rate-limiter";
import {
  coachRequestFailureLogFields,
  coachContextLogFields,
  coachCitationLogFields,
  coachConfigurationErrorCategory,
  coachErrorMessage,
  CoachProviderError,
  DEFAULT_COACH_MESSAGE_LIMIT,
  addCoachContextUnavailableNotice,
  retrieveCoachContext,
  generateCoachReply,
  readCoachSettings,
} from "../lib/coach-provider";

type ChatMessage = {
  role: "user" | "assistant";
  content: string;
  at: string;
};

type ChatSession = {
  sessionId: string;
  userId: string;
  createdAt: string;
  messages: ChatMessage[];
};

const router: IRouter = Router();
router.use((req, res, next) => {
  const coachRoute = req.method === "POST" && req.path.replace(/\/+$/u, "") === "/assistant/coach";
  const retrievalRoute = req.method === "POST" && req.path.replace(/\/+$/u, "") === "/assistant/retrieve";
  const documentRoute = req.path.replace(/\/+$/u, "") === "/assistant/documents" ||
    req.path.startsWith("/assistant/documents/");
  if ((coachRoute || retrievalRoute || documentRoute) && isAdminAccessSession(req)) { next(); return; }
  requireAuthentication(req, res, next);
});
router.use((req, res, next) => {
  const coachRoute = req.method === "POST" && req.path.replace(/\/+$/u, "") === "/assistant/coach";
  const retrievalRoute = req.method === "POST" && req.path.replace(/\/+$/u, "") === "/assistant/retrieve";
  const documentRoute = req.path.replace(/\/+$/u, "") === "/assistant/documents" ||
    req.path.startsWith("/assistant/documents/");
  if ((coachRoute || retrievalRoute || documentRoute) && isAdminAccessSession(req)) {
    const identity = adminAccessIdentity();
    req.enterpriseContext = {
      actorId: identity.actorId,
      tenantId: identity.tenantId,
      roles: ["Admin"],
      permissions: [],
      correlationId: randomUUID(),
    };
    next();
    return;
  }
  void attachEnterpriseContext(req, res, next);
});
router.use(async (_req, _res, next): Promise<void> => {
  try {
    await initialiseRealEstateStorage();
    next();
  } catch (error) {
    next(error);
  }
});

function now(): string {
  return new Date().toISOString();
}

const allowCoachMessage = createRateLimiter(12, 60_000);
const allowAssistantRequest = createRateLimiter(60, 60_000);

function getAssistantStorageIdentity(req: Parameters<typeof router.get>[1] extends never ? never : any) {
  const admin = isAdminAccessSession(req) ? adminAccessIdentity() : undefined;
  const ownerId = req.dbUser?.id ?? admin?.actorId;
  const tenantId = req.enterpriseContext?.tenantId ?? admin?.tenantId;
  return ownerId && tenantId ? { ownerId, tenantId } : undefined;
}

router.use((req, res, next) => {
  const actor = req.dbUser?.id ?? (isAdminAccessSession(req) ? adminAccessIdentity().actorId : req.ip);
  if (!allowAssistantRequest(actor || "unknown")) {
    res.status(429).json({ error: "Je verstuurt te veel assistentverzoeken. Wacht even en probeer het opnieuw." });
    return;
  }
  next();
});

router.post("/assistant/coach", async (req, res): Promise<void> => {
  const parsed = PostAssistantCoachMessageBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: `Voer een vraag in van 1 tot ${DEFAULT_COACH_MESSAGE_LIMIT} tekens.`, code: "INVALID_INPUT" });
    return;
  }
  const message = parsed.data.message.trim();
  if (!message) {
    res.status(400).json({ error: `Voer een vraag in van 1 tot ${DEFAULT_COACH_MESSAGE_LIMIT} tekens.`, code: "INVALID_INPUT" });
    return;
  }
  const ownerId = req.dbUser?.id ?? (isAdminAccessSession(req) ? adminAccessIdentity().actorId : undefined);
  if (!ownerId || !req.enterpriseContext) {
    res.status(401).json({ error: "Meld je aan of open de geldige admin-sessie om de modelcoach te gebruiken." });
    return;
  }
  if (!allowCoachMessage(ownerId)) {
    res.status(429).json({
      error: "Je hebt de tijdelijke limiet voor modelcoachvragen bereikt. Probeer het over een minuut opnieuw.",
      code: "RATE_LIMITED",
    });
    return;
  }
  const settings = readCoachSettings();
  const sensitiveValues = [message];
  if (!settings.configured) {
    const category = coachConfigurationErrorCategory(settings.configurationError);
    req.log?.warn(
      coachRequestFailureLogFields(
        new CoachProviderError(category, { errorType: "CoachConfigurationError" }),
        process.env,
        sensitiveValues,
      ),
      "Model coach request failed",
    );
    res.status(503).json({ error: coachErrorMessage(category), code: category.toUpperCase() });
    return;
  }
  let failureStage: "provider_request" | "response_validation" = "provider_request";
  try {
    const context = await retrieveCoachContext(
      () => retrieveDocumentsWithMetrics(
        ownerId,
        message,
        req.enterpriseContext!.tenantId,
        4,
      ),
    );
    const requestMetadata = {
      tenantPresent: Boolean(req.enterpriseContext?.tenantId),
      ownerPresent: Boolean(ownerId),
      databaseUrlConfigured: storageMode === "postgres",
    };
    const contextFields = coachContextLogFields(
      context,
      storageMode,
      requestMetadata,
    );
    if (context.availability === "unavailable") {
      req.log?.warn(contextFields, "Model coach context retrieval failed");
    } else {
      req.log?.info(contextFields, "Model coach context retrieval completed");
    }
    const { passages } = context;
    sensitiveValues.push(
      ...passages.flatMap(({ filename, text }) => [filename, text]),
    );
    const result = await generateCoachReply(
      message,
      passages,
      settings,
      {},
      context.availability,
    );
    req.log?.info(
      coachCitationLogFields(context, result.sources.length, requestMetadata),
      "Model coach citation mapping completed",
    );
    failureStage = "response_validation";
    const response = PostAssistantCoachMessageResponse.parse(result);
    res.json({
      ...response,
      answer: addCoachContextUnavailableNotice(
        response.answer,
        context.availability,
      ),
    });
  } catch (error) {
    const fields = {
      ...coachRequestFailureLogFields(error, process.env, sensitiveValues),
      ...(error instanceof CoachProviderError
        ? {}
        : {
            category: "provider_unavailable" as const,
            reason_code: "provider_error" as const,
          }),
      failure_stage: error instanceof CoachProviderError
        ? "provider_request"
        : failureStage,
    };
    const category = fields.category;
    req.log?.warn(fields, "Model coach request failed");
    const status =
      category === "not_configured" ||
      category === "invalid_configuration" ||
      category === "invalid_api_key"
      ? 503
      : category === "rate_limited" ? 429 : 502;
    res.status(status).json({
      error: coachErrorMessage(category),
      code: category.toUpperCase(),
    });
  }
});

function assistantReply(question: string): {
  intent: string;
  answer: string;
  nextSteps: string[];
} {
  const normalized = question.toLowerCase();
  if (normalized.includes("huur")) {
    return {
      intent: "huur",
      answer: "Ik kan huur, kosten en rendement naast elkaar zetten.",
      nextSteps: [
        "Vul de huurprijs en vaste kosten in",
        "Vergelijk het rendement met je financiering",
      ],
    };
  }
  if (normalized.includes("financier") || normalized.includes("hypotheek")) {
    return {
      intent: "financiering",
      answer: "Ik kan een financieringsscenario doorrekenen.",
      nextSteps: [
        "Bepaal eigen geld en lening",
        "Vergelijk rente en maandlasten",
      ],
    };
  }
  if (normalized.includes("waarde") || normalized.includes("waardering")) {
    return {
      intent: "waardering",
      answer: "Ik kan een indicatieve waardering opzetten.",
      nextSteps: [
        "Controleer woonoppervlak en energielabel",
        "Vergelijk met actuele marktdata",
      ],
    };
  }
  if (normalized.includes("duurzaam") || normalized.includes("isolat")) {
    return {
      intent: "verduurzaming",
      answer: "Ik kan maatregelen en subsidies voor verduurzaming ordenen.",
      nextSteps: [
        "Bepaal de huidige energieprestatie",
        "Scan relevante subsidies per regio",
      ],
    };
  }
  return {
    intent: "vastgoed",
    answer: "Ik help je deze vastgoedvraag stap voor stap te verhelderen.",
    nextSteps: [
      "Beschrijf het object of de deal",
      "Kies een scenario om door te rekenen",
    ],
  };
}

function assistantResponse(question: string, passages: RagPassage[]) {
  const citations = citationsFor(passages);
  const reply = assistantReply(question);
  return {
    status: "ok" as const,
    module: "AssistantX",
    ...reply,
    answer: passages.length
      ? `${reply.answer} Volgens ${citations.map((citation) => citation.citationId).join(", ")}: ${passages[0].text.slice(0, 500)}`
      : "Ik kan dit niet betrouwbaar beantwoorden: er is geen toegestane, relevante documentbron gevonden.",
    contextUsed: passages.length > 0,
    citations,
    missingSources: passages.length === 0,
    ragReady: true,
  };
}

router.post("/assistant/ask", async (req, res): Promise<void> => {
  const body = AskAssistantBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: body.error.message });
    return;
  }
  const passages = await retrieveDocuments(
    req.dbUser!.id,
    body.data.question,
    req.enterpriseContext!.tenantId,
  );
  res.json(
    AskAssistantResponse.parse(assistantResponse(body.data.question, passages)),
  );
});

router.get("/assistant/documents", async (req, res): Promise<void> => {
  const identity = getAssistantStorageIdentity(req);
  if (!identity) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  const documents = await listDocuments(
    identity.ownerId,
    identity.tenantId,
  );
  res.json(ListAssistantDocumentsResponse.parse({ status: "ok", documents }));
});

router.post("/assistant/documents", async (req, res): Promise<void> => {
  const identity = getAssistantStorageIdentity(req);
  if (!identity) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  const body = IngestAssistantDocumentBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: body.error.message });
    return;
  }
  try {
    const document = await ingestDocument({
      ownerId: identity.ownerId,
      tenantId: identity.tenantId,
      filename: body.data.filename,
      content: body.data.content,
      contentType: body.data.contentType,
      documentType: body.data.documentType,
      retentionDays: body.data.retentionDays,
    });
    res
      .status(201)
      .json(IngestAssistantDocumentResponse.parse({ status: "ok", document }));
  } catch (error) {
    req.log?.warn({
      stage: "rag_document_ingest",
      category: "document_rejected",
      errorName: error instanceof Error ? error.name : "Error",
      tenantPresent: Boolean(identity.tenantId),
      documentCount: 0,
    }, "RAG document ingestion rejected");
    res.status(400).json({ error: "Het document kon niet worden verwerkt. Controleer bestandstype en inhoud." });
  }
});

router.delete(
  "/assistant/documents/:documentId",
  async (req, res): Promise<void> => {
    const params = DeleteAssistantDocumentParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    const identity = getAssistantStorageIdentity(req);
    if (!identity) {
      res.status(401).json({ error: "Authentication required" });
      return;
    }
    const deleted = await deleteDocument(
      identity.ownerId,
      params.data.documentId,
      identity.tenantId,
    );
    if (!deleted) {
      res.status(404).json({ error: "Document not found" });
      return;
    }
    res.status(204).send();
  },
);

router.post("/assistant/retrieve", async (req, res): Promise<void> => {
  const body = RetrieveAssistantContextBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: body.error.message });
    return;
  }
  const adminIdentity = isAdminAccessSession(req) ? adminAccessIdentity() : undefined;
  const ownerId = req.dbUser?.id ?? adminIdentity?.actorId;
  const tenantId = req.enterpriseContext?.tenantId ?? adminIdentity?.tenantId;
  if (!ownerId || !tenantId) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  const context = await retrieveCoachContext(() =>
    retrieveDocumentsWithMetrics(ownerId, body.data.query, tenantId, body.data.topK),
  );
  const diagnostics = coachContextLogFields(context, storageMode, {
    tenantPresent: Boolean(tenantId),
    ownerPresent: Boolean(ownerId),
    databaseUrlConfigured: storageMode === "postgres",
  });
  if (context.availability === "unavailable") {
    req.log?.warn(diagnostics, "Assistant document retrieval unavailable");
    res.status(503).json({
      error: "De documentbronnen zijn tijdelijk niet bereikbaar. Probeer het later opnieuw.",
      code: "RAG_RETRIEVAL_UNAVAILABLE",
    });
    return;
  }
  req.log?.info(diagnostics, "Assistant document retrieval completed");
  res.json(
    RetrieveAssistantContextResponse.parse({
      status: "ok",
      passages: context.passages,
      citations: citationsFor(context.passages),
      missingSources: context.availability === "empty",
    }),
  );
});

router.post("/chat/start", async (req, res): Promise<void> => {
  const body = StartChatBody.safeParse(req.body ?? {});
  if (!body.success) {
    res.status(400).json({ error: body.error.message });
    return;
  }
  const sessionId = `chat-${randomUUID()}`;
  const session: ChatSession = {
    sessionId,
    userId: req.dbUser!.id,
    createdAt: now(),
    messages: [],
  };
  await createChatSession(session, req.enterpriseContext!.tenantId);
  res
    .status(201)
    .json(
      StartChatResponse.parse({ status: "ok", module: "ChatBoxX", sessionId }),
    );
});

router.post("/chat/send", async (req, res): Promise<void> => {
  const body = SendChatMessageBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: body.error.message });
    return;
  }
  const session = await getChatSession(
    body.data.sessionId,
    undefined,
    req.enterpriseContext!.tenantId,
  );
  if (!session) {
    res.status(404).json({ error: "Chat session not found" });
    return;
  }
  if (!isAdministrator(req) && session.userId !== req.dbUser!.id) {
    forbidden(res);
    return;
  }
  const passages = await retrieveDocuments(
    req.dbUser!.id,
    body.data.message,
    req.enterpriseContext!.tenantId,
  );
  const reply = assistantResponse(body.data.message, passages);
  const updated = await appendChatMessages(
    body.data.sessionId,
    [
      { role: "user", content: body.data.message, at: now() },
      { role: "assistant", content: reply.answer, at: now() },
    ],
    isAdministrator(req) ? undefined : req.dbUser!.id,
    req.enterpriseContext!.tenantId,
  );
  if (!updated) {
    res.status(404).json({ error: "Chat session not found" });
    return;
  }
  res.json(
    SendChatMessageResponse.parse({
      status: "ok",
      module: "ChatBoxX",
      sessionId: body.data.sessionId,
      reply,
    }),
  );
});

router.get("/chat/history", async (req, res): Promise<void> => {
  const query = GetChatHistoryQueryParams.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: query.error.message });
    return;
  }
  const session = await getChatSession(
    query.data.sessionId,
    undefined,
    req.enterpriseContext!.tenantId,
  );
  if (!session) {
    res.status(404).json({ error: "Chat session not found" });
    return;
  }
  if (!isAdministrator(req) && session.userId !== req.dbUser!.id) {
    forbidden(res);
    return;
  }
  res.json(
    GetChatHistoryResponse.parse({
      status: "ok",
      module: "ChatBoxX",
      sessionId: query.data.sessionId,
      messages: session.messages,
    }),
  );
});

export default router;
