import type { PropertyRecord } from "./realestatex-storage";
import { addressEvidenceChanged, propertyAddress, verifyRegion, type AddressEvidence } from '@workspace/investment-policy';
import { z } from 'zod';

const bag = z.object({ response: z.object({numFound: z.number(), docs: z.array(z.object({
  bron: z.literal('BAG'), type: z.literal('adres'), weergavenaam: z.string(), gemeentenaam: z.string(),
  nummeraanduiding_id: z.string().regex(/^\d{16}$/), centroide_ll: z.string(),
}))}) });
const flanders = z.object({LocationResult: z.array(z.object({
  LocationType: z.string(), FormattedAddress: z.string(), Municipality: z.string().optional(),
  ID: z.number().int().positive().optional(),
  Location: z.object({Lat_WGS84: z.number(), Lon_WGS84: z.number()}).optional(),
}))});
const normalize = (value: string) => value.normalize('NFC').trim().toLowerCase()
  .replace(/,\s*/g, ' ').replace(/\s+/g, ' ').replace(/(\d{4}) ([a-z]{2}) /, '$1$2 ');

export async function geocode(address: string, request = fetch): Promise<AddressEvidence> {
  const result: AddressEvidence = {address, checkedAt: new Date().toISOString(), status: 'unknown', source: 'none'};
  const query = normalize(address);
  const parts = /^.+ (\d+)[\w-]* (\d{4})([a-z]{2})? (\p{L}.*|'.+)$/u.exec(query);
  if (!parts || address.length > 240) return result;
  const [, house, digits, letters] = parts;
  result.source = letters ? 'PDOK' : 'Vlaanderen';
  const url = new URL(letters ? 'https://api.pdok.nl/bzk/locatieserver/search/v3_1/free' : 'https://geo.api.vlaanderen.be/geolocation/v4/Location');
  url.searchParams.set('q', query);
  if (letters) {
    for (const filter of ['type:adres', `postcode:${digits}${letters.toUpperCase()}`, `huisnummer:${house}`]) url.searchParams.append('fq', filter);
    url.searchParams.set('rows', '50');
  }
  try {
    const response = await request(url, {signal: AbortSignal.timeout(5000), redirect: 'error'});
    if (!response.ok) throw new Error('Geocoder unavailable');
    const data = await response.json();
    let match: AddressEvidence;
    if (letters) {
      const {docs, numFound} = bag.parse(data).response;
      const hits = docs.filter(d => normalize(d.weergavenaam) === query);
      if (numFound !== docs.length || hits.length !== 1) return result;
      const hit = hits[0]!;
      const point = /^POINT\((\d+\.\d+) (\d+\.\d+)\)$/.exec(hit.centroide_ll);
      if (!point) return result;
      match = {...result, status: 'matched', reference: hit.nummeraanduiding_id, municipality: hit.gemeentenaam,
        latitude: Number(point[2]), longitude: Number(point[1])};
    } else {
      const hits = flanders.parse(data).LocationResult.filter(d => normalize(d.FormattedAddress) === query);
      const hit = hits[0];
      if (hits.length !== 1 || !hit?.LocationType.startsWith('basisregisters_huisnummer_') || !hit.ID || !hit.Location) return result;
      match = {...result, status: 'matched', reference: String(hit.ID), municipality: hit.Municipality,
        latitude: hit.Location.Lat_WGS84, longitude: hit.Location.Lon_WGS84};
    }
    return verifyRegion({address, evidence: match, radiusKm: 60}).distanceKm === null ? result : match;
  } catch {
    return {...result, status: 'unavailable'};
  }
}

export function propertyRevision(p: Pick<PropertyRecord, 'propertyId' | 'adres' | 'postcode' | 'plaats' | 'updatedAt'>) {
  return JSON.stringify([p.propertyId, p.adres, p.postcode, p.plaats, p.updatedAt]);
}

export async function checkLocation(property: PropertyRecord, enabled: boolean, previousEvidence?: AddressEvidence) {
  if (!enabled) return {address: undefined, evidence: undefined, propertyRevision: undefined};
  const address = propertyAddress(property);
  const evidence = await geocode(address);
  const checkedEvidence: AddressEvidence = addressEvidenceChanged(previousEvidence, evidence)
    ? {...evidence, status: 'changed'}
    : evidence;
  return {
    address,
    evidence: checkedEvidence,
    propertyRevision: propertyRevision(property),
  };
}
