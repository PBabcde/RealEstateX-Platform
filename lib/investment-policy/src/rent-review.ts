import { tables } from './rent-tables.ts';
import type { RegionInput } from './geography.ts';

export interface RentInput extends RegionInput {
  monthlyRent: number;
  woonoppervlak?: number;
  energyLabel?: string;
}
export interface RentProof {
  reference: string;
  bag: string;
  date: string;
  points: number;
  area: number;
  label: string;
}
export type VerifyProof = (certificate: string) => RentProof | string;

export function reviewRent(base: RentInput, circle: number | null, date = '', certificate = '', verify?: VerifyProof) {
  const missing: string[] = [];
  const empty = { date, missing, maximum: null, assessedRent: null, regime: 'Onbekend', points: null, reference: '' };
  if (circle === 3) return { ...empty, source: 'Vlaamse Basisregisters (adres)', status: 'Vlaanderen: WWS niet van toepassing; lokale huur niet getoetst' };
  const year = date.slice(0,4);
  const table = /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) &&
    new Date(date).toISOString().slice(0,10) === date ? tables[year] : undefined;
  const source = table?.source ?? 'https://www.huurcommissie.nl/support/huurprijscheck';
  if (!table) missing.push('Geldige ingangsdatum nieuw contract (2026 of 2027)');
  if (!circle || base.evidence?.source !== 'PDOK') missing.push('Bevestigd Nederlands BAG-adres in het werkgebied');
  const rent = Math.round(base.monthlyRent * 100);
  if (!Number.isSafeInteger(rent) || rent <= 0 || rent / 100 !== base.monthlyRent) missing.push('Positieve kale maandhuur in centen');
  const proof = certificate && verify ? verify(certificate) : 'Ondertekend WWS-rapport voor zelfstandige woning zonder opslagen';
  if (typeof proof === 'string') {
    missing.push(proof, 'Gecontroleerde ruimten, installaties, energie, keuken, sanitair, buitenruimte, parkeren, WOZ-cap en bijzonderheden');
  } else {
    if (proof.date !== date) missing.push('Rapport op ingangsdatum');
    if (proof.bag !== base.evidence?.reference) missing.push('Rapport voor hetzelfde BAG-nummer');
    if (proof.area !== base.woonoppervlak || proof.label !== base.energyLabel) missing.push('Overeenkomend woonoppervlak en energielabel');
  }
  if (!table || typeof proof === 'string' || missing.length) return { ...empty, source, status: 'Niet toetsbaar' };
  const points = proof.points;
  const free = points >= 187 && rent > table.cents[186-40]!;
  const cap = table.cents[Math.max(40, points)-40];
  if (!free && cap === undefined) return { ...empty, source, status: 'Niet toetsbaar', missing: ['Puntental buiten de huurprijstabel'] };
  const allowed = free ? rent : Math.min(rent, cap!);
  const regime = free ? 'Vrije sector' : allowed <= table.cents[143-40]! ? 'Sociale huur' : 'Middenhuur';
  return { date, source, missing, points, reference: proof.reference, regime, maximum: free ? null : cap! / 100,
    assessedRent: allowed / 100, status: allowed < rent ? 'Boven maximum' : free ? 'Geen WWS-maximum' : 'Binnen maximum' };
}
