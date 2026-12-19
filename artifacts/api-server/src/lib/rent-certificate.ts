import { createPublicKey, verify } from 'node:crypto';
import { z } from 'zod';
import type { VerifyProof } from '@workspace/investment-policy';

// The independent reviewer certifies the final WWS result, including rounding and WOZ cap.
// Neither deal input nor the indicative calculator is a trusted source of points.
const report = z.object({
  scope: z.literal('NL-WWS-independent-standard-v2'),
  reference: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._/-]{2,63}$/),
  bag: z.string().regex(/^\d{16}$/),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  points: z.number().int().min(0).max(250),
  area: z.number().positive().finite(),
  label: z.string().regex(/^(A\+{0,4}|[B-G])$/),
  woz: z.number().positive().finite(),
  rooms: z.literal(true), installations: z.literal(true), energy: z.literal(true),
  kitchen: z.literal(true), sanitary: z.literal(true), outdoor: z.literal(true),
  parking: z.literal(true), shared: z.literal(true), wozCap: z.literal(true),
  noExceptionsOrSurcharges: z.literal(true),
  contractHistory: z.object({
    signedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    firstOccupancyDate: z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.literal('')]),
    initialRent: z.number().positive().finite(),
    changes: z.array(z.object({
      effectiveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      monthlyRent: z.number().positive().finite(),
      reason: z.string().trim().min(1).max(300),
      evidenceReference: z.string().trim().min(1).max(120),
    }).strict()).max(100),
    evidenceReviewed: z.literal(true),
  }).strict(),
}).strict();

function revokedReportReferences(): Set<string> {
  return new Set(
    (process.env.WWS_REVOKED_REPORT_REFERENCES ?? "")
      .split(",")
      .map(reference => reference.trim())
      .filter(Boolean),
  );
}

export const verifyRentCertificate: VerifyProof = certificate => {
  const invalid = 'Geldig ondertekend en volledig WWS-rapport';
  const pem = process.env.WWS_REVIEW_PUBLIC_KEY;
  if (!pem) return 'Verificatiesleutel van de WWS-beoordelaar niet ingesteld';
  try {
    if (certificate.length > 4096 || !/^[\w-]+\.[\w-]{86}$/.test(certificate)) return invalid;
    const [body, signature] = certificate.split('.');
    const key = createPublicKey(pem);
    const bytes = Buffer.from(signature!, 'base64url');
    if (key.asymmetricKeyType !== 'ed25519' || bytes.toString('base64url') !== signature ||
      !verify(null, Buffer.from(body!), key, bytes)) return invalid;
    const parsed = report.safeParse(JSON.parse(Buffer.from(body!, 'base64url').toString('utf8')));
    if (!parsed.success) return invalid;
    if (revokedReportReferences().has(parsed.data.reference)) {
      return `WWS-rapport ${parsed.data.reference} is ingetrokken`;
    }
    return parsed.data;
  } catch { return invalid; }
};
