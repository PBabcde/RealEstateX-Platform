import { generateKeyPairSync, sign } from 'node:crypto';
const {privateKey, publicKey} = generateKeyPairSync('ed25519');
process.env.WWS_REVIEW_PUBLIC_KEY = publicKey.export({format:'pem', type:'spki'});
export function certificate(overrides = {}) {
  const body = Buffer.from(JSON.stringify({scope:'NL-WWS-independent-standard-v2',
    reference:'TEST-123', bag:'0512200000024649', date:'2026-12-01', points:187, area:80,
    label:'A', woz:200000, rooms:true, installations:true, energy:true, kitchen:true,
    sanitary:true, outdoor:true, parking:true, shared:true, wozCap:true,
    noExceptionsOrSurcharges:true,
    contractHistory:{signedDate:'2026-11-20',startDate:'2026-12-01',firstOccupancyDate:'',initialRent:1250,
      changes:[],evidenceReviewed:true},
    ...overrides})).toString('base64url');
  return `${body}.${sign(null,Buffer.from(body),privateKey).toString('base64url')}`;
}
