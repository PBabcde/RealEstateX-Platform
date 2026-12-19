import { tables } from './rent-tables.ts';
import type { RegionInput } from './geography.ts';

export interface RentInput extends RegionInput {
  monthlyRent: number;
  woonoppervlak?: number;
  energyLabel?: string;
}
export interface RentChange {
  effectiveDate: string;
  monthlyRent: number;
  reason: string;
  evidenceReference: string;
}
export interface RentContractHistory {
  signedDate: string;
  startDate: string;
  firstOccupancyDate: string;
  initialRent: number;
  changes: RentChange[];
  evidenceReviewed: true;
}
export interface RentProof {
  reference: string;
  bag: string;
  date: string;
  points: number;
  area: number;
  label: string;
  contractHistory?: RentContractHistory;
}
export type VerifyProof = (certificate: string) => RentProof | string;

const ACT_START = '2024-07-01';
const LEGACY_LOW_SEGMENT_START = '2025-07-01';

// Official historical liberalization thresholds. 1989–1993 used the dwelling's
// first-occupancy date; from 1994 the contract's commencement date applies.
const HISTORICAL_THRESHOLDS: Array<{ from: string; cents: number }> = [
  { from: '1994-01-01', cents: 43733 }, { from: '1995-01-01', cents: 45718 },
  { from: '1996-01-01', cents: 47553 }, { from: '1997-01-01', cents: 49235 },
  { from: '1998-01-01', cents: 49235 }, { from: '1999-01-01', cents: 50233 },
  { from: '2000-01-01', cents: 52139 }, { from: '2001-01-01', cents: 54136 },
  { from: '2002-01-01', cents: 56544 }, { from: '2003-01-01', cents: 58524 },
  { from: '2004-01-01', cents: 59754 }, { from: '2005-01-01', cents: 60472 },
  { from: '2006-01-01', cents: 61501 }, { from: '2007-01-01', cents: 62178 },
  { from: '2008-01-01', cents: 63173 }, { from: '2009-01-01', cents: 64753 },
  { from: '2010-01-01', cents: 64753 }, { from: '2011-01-01', cents: 65252 },
  { from: '2012-01-01', cents: 66466 }, { from: '2013-01-01', cents: 68102 },
  { from: '2014-01-01', cents: 69948 }, { from: '2015-01-01', cents: 71068 },
  { from: '2016-01-01', cents: 71068 }, { from: '2017-01-01', cents: 71068 },
  { from: '2018-01-01', cents: 71068 }, { from: '2019-01-01', cents: 72042 },
  { from: '2020-01-01', cents: 73714 }, { from: '2021-01-01', cents: 75233 },
  { from: '2022-01-01', cents: 76347 }, { from: '2023-01-01', cents: 80806 },
  { from: '2024-01-01', cents: 87966 },
];
const EARLY_OCCUPANCY_THRESHOLDS = [
  { from: '1989-07-01', cents: 34034 }, { from: '1990-07-01', cents: 35168 },
  { from: '1991-07-01', cents: 37210 }, { from: '1992-07-01', cents: 39271 },
  { from: '1993-07-01', cents: 41445 },
];
const POST_ACT_FREE_RENT_THRESHOLDS = [
  { from: '2024-07-01', cents: 115795 }, { from: '2025-01-01', cents: 118482 },
  { from: '2026-01-01', cents: 122807 }, { from: '2027-01-01', cents: 126332 },
];

function validDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value;
}

function cents(value: number): number | null {
  const amount = Math.round(value * 100);
  return Number.isSafeInteger(amount) && amount > 0 && amount / 100 === value ? amount : null;
}

function historicalLiberalizationLimit(startDate: string, firstOccupancyDate: string): number | null {
  if (startDate < '1994-01-01') {
    if (!validDate(firstOccupancyDate)) return null;
    return EARLY_OCCUPANCY_THRESHOLDS.filter(({ from }) => from <= firstOccupancyDate).at(-1)?.cents ?? null;
  }
  return HISTORICAL_THRESHOLDS.filter(({ from }) => from <= startDate).at(-1)?.cents ?? null;
}

function postActFreeRentLimit(startDate: string): number | null {
  return POST_ACT_FREE_RENT_THRESHOLDS.filter(({ from }) => from <= startDate).at(-1)?.cents ?? null;
}

function sameRentChanges(left: RentChange[], right: RentChange[]): boolean {
  return left.length === right.length && left.every((change, index) => {
    const attested = right[index]!;
    return change.effectiveDate === attested.effectiveDate && change.monthlyRent === attested.monthlyRent &&
      change.reason === attested.reason && change.evidenceReference === attested.evidenceReference;
  });
}

export function reviewRent(
  base: RentInput,
  circle: number | null,
  assessmentDate = '',
  certificate = '',
  verify?: VerifyProof,
  contract?: {
    signedDate?: string;
    startDate?: string;
    firstOccupancyDate?: string;
    initialRent?: number;
    changes?: RentChange[];
  },
) {
  const missing: string[] = [];
  const empty = { date: assessmentDate, missing, maximum: null, assessedRent: null, regime: 'Onbekend', points: null, reference: '' };
  if (circle === 3) return { ...empty, source: 'Vlaamse Basisregisters (adres)', status: 'Vlaanderen: WWS niet van toepassing; lokale huur niet getoetst' };
  const year = assessmentDate.slice(0, 4);
  const table = validDate(assessmentDate) ? tables[year] : undefined;
  const source = table?.source ?? 'https://www.huurcommissie.nl/support/huurprijscheck';
  if (!table) missing.push('Geldige WWS-peildatum (ondersteund: 2026 of 2027)');
  if (!circle || base.evidence?.source !== 'PDOK') missing.push('Bevestigd Nederlands BAG-adres in het werkgebied');
  const rent = cents(base.monthlyRent);
  if (rent === null) missing.push('Positieve kale huidige maandhuur in centen');
  const signedDate = contract?.signedDate ?? '';
  const startDate = contract?.startDate ?? '';
  const initialRent = contract?.initialRent;
  if (!validDate(signedDate)) missing.push('Geldige datum waarop het huurcontract is ondertekend');
  if (!validDate(startDate)) missing.push('Geldige ingangsdatum van het huurcontract');
  if (!validDate(signedDate) || !validDate(startDate)) {
    // The status cannot be inferred without both dates.
  } else {
    if (signedDate > startDate) missing.push('Ondertekeningsdatum mag niet na de ingangsdatum liggen');
    if ((signedDate < ACT_START) !== (startDate < ACT_START)) {
      missing.push('Contract ondertekend en ingegaan aan dezelfde kant van 1 juli 2024; afwijkende datums vragen juridische beoordeling');
    }
  }
  if (validDate(assessmentDate) && validDate(startDate) && assessmentDate < startDate) {
    missing.push('WWS-peildatum is niet vóór de ingangsdatum van het contract');
  }
  const initialRentCents = typeof initialRent === 'number' ? cents(initialRent) : null;
  if (initialRentCents === null) missing.push('Positieve oorspronkelijke kale aanvangshuur in centen');
  const postActInitialLimit = validDate(startDate) && startDate >= ACT_START ? postActFreeRentLimit(startDate) : null;
  if (validDate(signedDate) && signedDate >= ACT_START && postActInitialLimit === null) {
    missing.push('Historische vrijesectorgrens voor het startjaar van dit contract ontbreekt');
  }
  const firstOccupancyDate = contract?.firstOccupancyDate ?? '';
  const historicLimit = validDate(startDate) ? historicalLiberalizationLimit(startDate, firstOccupancyDate) : null;
  if (validDate(startDate) && startDate < '1994-01-01' && !validDate(firstOccupancyDate)) {
    missing.push('Eerste bewoningsdatum voor de historische liberalisatiegrens van 1989–1993');
  } else if (validDate(startDate) && validDate(firstOccupancyDate) && firstOccupancyDate > startDate) {
    missing.push('Eerste bewoning mag niet na de ingangsdatum van het contract liggen');
  } else if (validDate(startDate) && startDate < '1989-07-01') {
    missing.push('Historische contracten van vóór 1 juli 1989 zijn niet opgenomen in de liberalisatiegrenzen');
  } else if (validDate(startDate) && historicLimit === null) {
    missing.push('Historische liberalisatiegrens voor de eerste bewoning ontbreekt');
  }
  const changes = contract?.changes ?? [];
  let previousDate = startDate;
  let previousRent = initialRentCents;
  for (const change of changes) {
    const changeRent = cents(change.monthlyRent);
    if (!validDate(change.effectiveDate) || change.effectiveDate <= previousDate ||
        !validDate(assessmentDate) || change.effectiveDate > assessmentDate ||
        changeRent === null || !change.reason.trim() || !change.evidenceReference.trim()) {
      missing.push('Elke huurwijziging heeft een geldige latere datum, kale huur, reden en bewijsreferentie');
      break;
    }
    previousDate = change.effectiveDate;
    previousRent = changeRent;
  }
  if (rent !== null && previousRent !== rent) {
    missing.push('Huidige kale huur sluit aan op de oorspronkelijke huur en alle gedocumenteerde wijzigingen');
  }
  const proof = certificate && verify ? verify(certificate) : 'Ondertekend WWS-rapport voor zelfstandige woning zonder opslagen';
  if (typeof proof === 'string') {
    missing.push(proof, 'Gecontroleerde ruimten, installaties, energie, keuken, sanitair, buitenruimte, parkeren, WOZ-cap en bijzonderheden');
  } else {
    if (proof.date !== assessmentDate) missing.push('Rapport op WWS-peildatum');
    if (proof.bag !== base.evidence?.reference) missing.push('Rapport voor hetzelfde BAG-nummer');
    if (proof.area !== base.woonoppervlak || proof.label !== base.energyLabel) missing.push('Overeenkomend woonoppervlak en energielabel');
    const attested = proof.contractHistory;
    if (!attested?.evidenceReviewed || attested.signedDate !== signedDate || attested.startDate !== startDate ||
        attested.firstOccupancyDate !== firstOccupancyDate || attested.initialRent !== initialRent ||
        !sameRentChanges(changes, attested.changes ?? [])) {
      missing.push('Ondertekende controle van contract, oorspronkelijke aanvangshuur en bewijs van elke huurwijziging');
    }
  }
  if (!table || typeof proof === 'string' || missing.length) return { ...empty, source, status: 'Niet toetsbaar' };
  const points = proof.points;
  const beforeAct = signedDate < ACT_START;
  const startedFree = beforeAct
    ? initialRentCents! > historicLimit!
    : points >= 187 && initialRentCents! > postActInitialLimit!;
  const legacyHasTransitioned = beforeAct && startedFree && assessmentDate >= LEGACY_LOW_SEGMENT_START && points <= 143;
  const free = beforeAct
    ? startedFree && !legacyHasTransitioned
    : startedFree;
  const cap = table.cents[Math.max(40, points)-40];
  if (!free && cap === undefined) return { ...empty, source, status: 'Niet toetsbaar', missing: ['Puntental buiten de huurprijstabel'] };
  const allowed = free ? rent! : Math.min(rent!, cap!);
  const regime = free ? 'Vrije sector' : beforeAct ? 'Sociale huur' :
    points <= 143 || allowed <= table.cents[143 - 40]! ? 'Sociale huur' : 'Middenhuur';
  return { date: assessmentDate, source, missing, points, reference: proof.reference, regime, maximum: free ? null : cap! / 100,
    assessedRent: allowed / 100, status: allowed < rent! ? 'Boven maximum' : free ? 'Geen WWS-maximum' : 'Binnen maximum' };
}
