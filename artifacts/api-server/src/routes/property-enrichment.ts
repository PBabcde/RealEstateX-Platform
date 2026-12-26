import { createHash } from "node:crypto";
import { Router, type IRouter, type Request, type Response } from "express";
import {
  LookupPropertyEnrichmentBody,
  LookupPropertyEnrichmentResponse,
} from "@workspace/api-zod";
import { createRateLimiter } from "../lib/rate-limiter";
import { lookupPropertyEnrichment, type PropertyEnrichmentResponse as EnrichmentResponse } from "../lib/property-enrichment";

type Lookup = (query: string) => Promise<EnrichmentResponse>;

export function createPropertyEnrichmentRouter(options: {
  lookup?: Lookup;
  allowRequest?: (key: string) => boolean;
} = {}): IRouter {
  const router: IRouter = Router();
  const lookup = options.lookup ?? lookupPropertyEnrichment;
  const allowRequest = options.allowRequest ?? createRateLimiter(12, 60_000);

  router.post("/property-enrichment/lookup", async (req: Request, res: Response): Promise<void> => {
    const parsed = LookupPropertyEnrichmentBody.safeParse(req.body);
    if (!parsed.success || !parsed.data.query.trim()) {
      res.status(400).json({ error: "Vul een adres, straat, plaats of streek in." });
      return;
    }

    const remoteAddress = req.ip || req.socket.remoteAddress || "unknown";
    const rateKey = createHash("sha256").update(remoteAddress).digest("hex");
    if (!allowRequest(rateKey)) {
      res.setHeader("Retry-After", "60");
      res.status(429).json({ error: "Te veel adrescontroles. Probeer het over een minuut opnieuw." });
      return;
    }

    res.setHeader("Cache-Control", "no-store");
    try {
      res.json(LookupPropertyEnrichmentResponse.parse(await lookup(parsed.data.query)));
    } catch {
      // Do not log request content or upstream URLs, which may contain the address.
      res.status(503).json({
        error: "Adresverrijking is tijdelijk niet beschikbaar. Probeer het later opnieuw.",
        code: "PROPERTY_ENRICHMENT_UNAVAILABLE",
      });
    }
  });

  return router;
}

export default createPropertyEnrichmentRouter();
