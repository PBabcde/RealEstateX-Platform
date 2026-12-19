/** See REGIONS.md for policy boundaries, reference point and source limitations. */
export const gooi = ['Hilversum', 'Gooise Meren', 'Huizen', 'Blaricum', 'Laren', 'Wijdemeren'];
export const transition = ['Woerden', 'Bodegraven-Reeuwijk', 'Alphen aan den Rijn', 'De Ronde Venen'];
export const ADDRESS_EVIDENCE_VALIDITY_DAYS = 90;
const ADDRESS_EVIDENCE_VALIDITY_MS = ADDRESS_EVIDENCE_VALIDITY_DAYS * 24 * 60 * 60 * 1000;
export interface AddressEvidence {
  address: string;
  status: 'matched' | 'unknown' | 'unavailable' | 'changed';
  source: 'PDOK' | 'Vlaanderen' | 'none';
  checkedAt: string;
  municipality?: string;
  reference?: string;
  latitude?: number;
  longitude?: number;
}
export interface RegionInput {
  address?: string;
  evidence?: AddressEvidence;
  radiusKm?: number;
}
export function addressEvidenceExpiresAt(evidence: Pick<AddressEvidence, 'checkedAt'>): number | null {
  const checkedAt = Date.parse(evidence.checkedAt);
  return Number.isFinite(checkedAt) ? checkedAt + ADDRESS_EVIDENCE_VALIDITY_MS : null;
}
export function isAddressEvidenceExpired(evidence: Pick<AddressEvidence, 'checkedAt'>, now = Date.now()): boolean {
  const expiresAt = addressEvidenceExpiresAt(evidence);
  return expiresAt === null || now >= expiresAt;
}
export function addressEvidenceChanged(previous: AddressEvidence | undefined, current: AddressEvidence): boolean {
  if (!previous || previous.status !== 'matched' || current.status !== 'matched' ||
      previous.address !== current.address || previous.source !== current.source) return false;
  return previous.reference !== current.reference ||
    previous.municipality !== current.municipality ||
    previous.latitude !== current.latitude ||
    previous.longitude !== current.longitude;
}
export function distanceFromGorinchem(latitude: number, longitude: number) {
  const rad = Math.PI / 180;
  const origin = 51.82988629;
  const a = Math.sin((latitude - origin) * rad / 2) ** 2 +
    Math.cos(origin * rad) * Math.cos(latitude * rad) * Math.sin((longitude - 4.9751045) * rad / 2) ** 2;
  return 2 * 6371.0088 * Math.asin(Math.sqrt(a));
}
export function verifyRegion({address, evidence: e, radiusKm}: RegionInput): {
  circle: 1 | 2 | 3 | null; distanceKm: number | null; detail: string;
} {
  const fail = (detail: string) => ({circle: null, distanceKm: null, detail});
  if (!e) return fail('Geen adrescontrole. Controleer via PDOK/BAG of Vlaamse Basisregisters.');
  if (!address?.trim() || e.address !== address) return fail('Objectadres gewijzigd of ontbreekt. Controleer opnieuw.');
  if (e.status === 'changed') return fail('Brongegevens voor dit adres zijn gewijzigd sinds de vorige controle. Controleer opnieuw om de nieuwe brongegevens te beoordelen.');
  const source = e.source === 'PDOK' ? 'PDOK/BAG' : e.source === 'Vlaanderen' ? 'Vlaamse Basisregisters' : 'Geen bron';
  if (e.status === 'unavailable') return fail(`${source} niet bereikbaar. Probeer opnieuw.`);
  const {latitude, longitude, municipality, reference} = e;
  const nl = e.source === 'PDOK';
  if (e.status !== 'matched' || (!nl && e.source !== 'Vlaanderen') ||
      typeof latitude !== 'number' || typeof longitude !== 'number' ||
      !(latitude >= (nl ? 50.7 : 50.65) && latitude <= (nl ? 53.6 : 51.52) && longitude >= (nl ? 3.3 : 2.5) && longitude <= (nl ? 7.3 : 5.95)) ||
      !municipality?.trim() || !reference || !Number.isFinite(Date.parse(e.checkedAt))) {
    return fail(`${source}: geen uniek volledig adres. Controleer straat, huisnummer, postcode en plaats.`);
  }
  const expiresAt = addressEvidenceExpiresAt(e);
  if (expiresAt === null || isAddressEvidenceExpired(e)) {
    return fail(`Adrescontrole verlopen op ${expiresAt === null ? 'onbekende datum' : new Date(expiresAt).toISOString().slice(0, 10)}. De controle is ${ADDRESS_EVIDENCE_VALIDITY_DAYS} dagen geldig; toets het adres opnieuw.`);
  }
  if (radiusKm === undefined || !(radiusKm >= 50 && radiusKm <= 60) || !Number.isFinite(radiusKm)) return fail('Ongeldige straal (50-60 km).');
  const distanceKm = distanceFromGorinchem(latitude, longitude);
  const second = gooi.includes(municipality) || transition.includes(municipality);
  const circle = !nl ? 3 : second ? 2 : distanceKm <= radiusKm ? 1 : null;
  const area = !nl ? 'Vlaanderen' : second ? (gooi.includes(municipality) ? 'Het Gooi' : 'Randstad-transitiezone') : `straal ${radiusKm} km`;
  return {circle, distanceKm, detail: `${source} ${reference} (${e.checkedAt.slice(0,10)}): ${address}, gemeente ${municipality}. Geldig tot ${new Date(expiresAt).toISOString().slice(0, 10)} (${ADDRESS_EVIDENCE_VALIDITY_DAYS} dagen). ${circle ? `Cirkel ${circle}` : 'Buiten de cirkels'} (${area}). Hemelsbreed ca. ${distanceKm.toFixed(3)} km tot Gorinchem (adrespunt, bolmodel; geen perceelmeting).`};
}
export const classifyRegion = (input: RegionInput) => verifyRegion(input).circle;

/** Dossiers may store the postcode and town separately or in the address line.
 * Never discard a conflicting field in favour of a successful geocoder hit. */
export function propertyAddress(property?: {adres: string; postcode?: string | null; plaats?: string | null}) {
  if (!property) return '';
  let line = property.adres.trim();
  const town = property.plaats?.trim();
  const postcode = property.postcode?.replace(/\s/g, '').toUpperCase();
  if (!town && !postcode) return line;
  if (town && line.toLowerCase().endsWith(' ' + town.toLowerCase())) {
    line = line.slice(0, -town.length).trim().replace(/,$/, '');
  }
  if (postcode) {
    const embedded = /^(.*?\d[\w-]*),?\s+(\d{4}(?:\s?[A-Za-z]{2})?)(?:\s+(.+))?$/.exec(line);
    if (embedded) {
      if (embedded[2]!.replace(/\s/g, '').toUpperCase() !== postcode || (town && embedded[3])) return '';
    } else {
      line += `, ${postcode}`;
    }
  }
  return town ? `${line} ${town}` : line;
}
