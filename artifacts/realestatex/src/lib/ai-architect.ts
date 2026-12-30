export const AI_ARCHITECT_DISCLAIMER =
  "Conceptstudie, geen bouwtekening en geen vergunningadvies. Laat haalbaarheid altijd controleren door gemeente en een architect/constructeur.";

export const COMMON_AREA_PERCENT = 12;
export const COST_PER_USABLE_SQM_LOW = 900;
export const COST_PER_USABLE_SQM_HIGH = 1800;
export const MAX_ARCHITECT_UPLOAD_BYTES = 15 * 1024 * 1024;
export const MIN_COMPACT_UNIT_SQM = 35;

export type ArchitectWishPreset =
  | "owner_3x50"
  | "two_spacious"
  | "max_compact"
  | "care_ready";

export interface ArchitectInput {
  totalAreaSqm: number;
  floors?: number | null;
  budget?: number | null;
  preset: ArchitectWishPreset;
}

export interface ArchitectUnit {
  label: string;
  areaSqm: number;
  intendedUse: string;
}

export interface ArchitectVariant {
  id: string;
  title: string;
  units: ArchitectUnit[];
  allocatedAreaSqm: number;
  remainingUsableAreaSqm: number;
  fitScore: number;
  reasons: string[];
  estimatedCostLow: number;
  estimatedCostHigh: number;
  budgetStatus: "not_provided" | "within_range" | "over_range" | "overlaps";
}

export interface ArchitectResult {
  totalAreaSqm: number;
  commonAreaSqm: number;
  usableAreaSqm: number;
  commonAreaPercent: number;
  variants: ArchitectVariant[];
  notices: string[];
  emptyMessage: string | null;
  disclaimer: string;
}

export interface ArchitectFileLike {
  name: string;
  type: string;
  size: number;
}

export type ArchitectFileValidation =
  | { ok: true }
  | { ok: false; message: string };

const allowedFileTypes = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function roundEuro(value: number): number {
  return Math.round(value / 100) * 100;
}

function equalUnits(count: number, total: number, prefix: string, intendedUse: string): ArchitectUnit[] {
  const totalTenths = Math.max(0, Math.round(total * 10));
  const perUnitTenths = Math.floor(totalTenths / count);
  const remainingTenths = totalTenths - perUnitTenths * count;
  return Array.from({ length: count }, (_, index) => ({
    label: `${prefix} ${index + 1}`,
    areaSqm: (perUnitTenths + (index < remainingTenths ? 1 : 0)) / 10,
    intendedUse,
  }));
}

function createVariant(
  input: ArchitectInput,
  usableAreaSqm: number,
  draft: { id: string; title: string; units: ArchitectUnit[]; reasons: string[] },
): ArchitectVariant {
  const allocatedAreaSqm = round1(draft.units.reduce((sum, unit) => sum + unit.areaSqm, 0));
  const remainingUsableAreaSqm = round1(Math.max(0, usableAreaSqm - allocatedAreaSqm));
  const fitScore = usableAreaSqm > 0
    ? Math.max(0, Math.min(100, Math.round((allocatedAreaSqm / usableAreaSqm) * 100)))
    : 0;
  const estimatedCostLow = roundEuro(usableAreaSqm * COST_PER_USABLE_SQM_LOW);
  const estimatedCostHigh = roundEuro(usableAreaSqm * COST_PER_USABLE_SQM_HIGH);
  const budgetStatus = input.budget == null || !Number.isFinite(input.budget) || input.budget <= 0
    ? "not_provided"
    : input.budget >= estimatedCostHigh
      ? "within_range"
      : input.budget < estimatedCostLow
        ? "over_range"
        : "overlaps";
  return {
    ...draft,
    units: draft.units.map((unit) => ({ ...unit, areaSqm: round1(unit.areaSqm) })),
    allocatedAreaSqm,
    remainingUsableAreaSqm,
    fitScore,
    estimatedCostLow,
    estimatedCostHigh,
    budgetStatus,
  };
}

function compactDrafts(usable: number): Array<{ id: string; title: string; units: ArchitectUnit[]; reasons: string[] }> {
  const maxCount = Math.min(10, Math.floor(usable / MIN_COMPACT_UNIT_SQM));
  return [maxCount, maxCount - 1, maxCount - 2]
    .filter((count) => count >= 1)
    .map((count, index) => {
      const ratio = index === 0 ? 1 : index === 1 ? 0.92 : 0.84;
      const allocated = round1(usable * ratio);
      return {
        id: `compact-${count}-${index}`,
        title: index === 0 ? `Maximaal ${count} compacte eenheden` : `${count} compacte eenheden met meer restruimte`,
        units: equalUnits(count, allocated, "Eenheid", "Compacte verhuur/verkoop · maatvoering indicatief"),
        reasons: [
          `Verdeelt ${allocated.toLocaleString("nl-NL")} m² bruikbare ruimte over ${count} eenheden.`,
          `Minimale rekenmaat is ${MIN_COMPACT_UNIT_SQM} m² per eenheid; dit is geen wettelijke minimummaat.`,
        ],
      };
    });
}

export function generateArchitectVariants(input: ArchitectInput): ArchitectResult {
  const total = Number(input.totalAreaSqm);
  const emptyResult = (message: string): ArchitectResult => ({
    totalAreaSqm: Number.isFinite(total) && total > 0 ? round1(total) : 0,
    commonAreaSqm: 0,
    usableAreaSqm: 0,
    commonAreaPercent: COMMON_AREA_PERCENT,
    variants: [],
    notices: [],
    emptyMessage: message,
    disclaimer: AI_ARCHITECT_DISCLAIMER,
  });
  if (!Number.isFinite(total) || total <= 0) {
    return emptyResult("Vul eerst een positieve totale vloeroppervlakte in. Zonder m² is er geen eerlijke variantberekening.");
  }
  const commonAreaSqm = round1(total * COMMON_AREA_PERCENT / 100);
  const usableAreaSqm = round1(total - commonAreaSqm);
  if (usableAreaSqm < MIN_COMPACT_UNIT_SQM) {
    return {
      ...emptyResult(`Na ${COMMON_AREA_PERCENT}% rekenruimte voor algemene delen blijft ${usableAreaSqm.toLocaleString("nl-NL")} m² bruikbaar. Dat is kleiner dan de indicatieve ${MIN_COMPACT_UNIT_SQM} m² per compacte eenheid; er is geen splitsvariant gemaakt.`),
      commonAreaSqm,
      usableAreaSqm,
    };
  }

  const notices: string[] = [];
  const drafts: Array<{ id: string; title: string; units: ArchitectUnit[]; reasons: string[] }> = [];
  const compact = compactDrafts(usableAreaSqm);
  const twoSpacious = usableAreaSqm >= 70 ? {
    id: "two-spacious",
    title: "Twee ruime eenheden",
    units: equalUnits(2, round1(usableAreaSqm * 0.92), "Ruime eenheid", "Verhuur/verkoop · indeling onbekend"),
    reasons: ["Gebruikt 92% van de bruikbare ruimte en houdt restruimte voor een nadere indeling."],
  } : null;
  const threeBalanced = usableAreaSqm >= 105 ? {
    id: "three-balanced",
    title: "Drie gebalanceerde eenheden",
    units: equalUnits(3, round1(usableAreaSqm * 0.90), "Eenheid", "Verhuur/verkoop · indeling onbekend"),
    reasons: ["Gebruikt 90% van de bruikbare ruimte; keuken, sanitair en ontsluiting zijn niet ontworpen."],
  } : null;
  const ownThreeFits = usableAreaSqm >= 250;
  const ownThree = ownThreeFits ? {
    id: "own-100-plus-3x50",
    title: "Eigen wonen ≥100 m² + 3 × 50 m²",
    units: [
      { label: "Eigen woongedeelte", areaSqm: 100, intendedUse: "Eigen wonen · minimaal 100 m² gewenst" },
      { label: "Appartement 1", areaSqm: 50, intendedUse: "Verhuur/verkoop" },
      { label: "Appartement 2", areaSqm: 50, intendedUse: "Verhuur/verkoop" },
      { label: "Appartement 3", areaSqm: 50, intendedUse: "Verhuur/verkoop" },
    ],
    reasons: [`100 + 3 × 50 = 250 m²; beschikbare bruikbare ruimte is ${usableAreaSqm} m².`],
  } : null;

  if (input.preset === "owner_3x50") {
    if (ownThree) drafts.push(ownThree);
    else notices.push(`Eigen wonen ≥100 m² + 3 × 50 m² past niet: daarvoor is 250 m² bruikbaar nodig, na algemene ruimte resteert ${usableAreaSqm} m².`);
    if (twoSpacious) drafts.push(twoSpacious);
    if (threeBalanced) drafts.push(threeBalanced);
    drafts.push(...compact);
  } else if (input.preset === "two_spacious") {
    if (twoSpacious) drafts.push(twoSpacious);
    if (threeBalanced) drafts.push(threeBalanced);
    drafts.push(...compact);
    if (ownThree) drafts.push(ownThree);
  } else if (input.preset === "max_compact") {
    drafts.push(...compact);
    if (threeBalanced) drafts.push(threeBalanced);
    if (twoSpacious) drafts.push(twoSpacious);
    if (ownThree) drafts.push(ownThree);
  } else {
    const oneCareUnit = {
      id: "care-one",
      title: "Eén ruime, levensloopbestendige eenheid",
      units: equalUnits(1, round1(usableAreaSqm * 0.78), "Zorg-/woonunit", "Levensloopbestendig · niet bouwkundig getoetst"),
      reasons: ["Ruimte voor een mogelijke gelijkvloerse indeling; toegankelijkheid en draaicirkels zijn niet getoetst."],
    };
    drafts.push(oneCareUnit);
    if (twoSpacious) drafts.push({
      ...twoSpacious,
      id: "care-two",
      title: "Twee aanpasbare eenheden",
      reasons: ["Twee eenheden als scenario; toegankelijkheid, daglicht en sanitair zijn niet getoetst."],
    });
    if (threeBalanced) drafts.push({
      ...threeBalanced,
      id: "care-three",
      title: "Drie compacte zorg-/wooneenheden",
      reasons: ["Drie eenheden als scenario; zorggeschiktheid is niet vastgesteld."],
    });
    drafts.push(...compact);
  }

  const uniqueDrafts = [...new Map(drafts.map((draft) => [
    `${draft.units.length}:${draft.units.map((unit) => unit.areaSqm).join(",")}`,
    draft,
  ])).values()];
  const variants = uniqueDrafts
    .filter((draft) => {
      const area = draft.units.reduce((sum, unit) => sum + unit.areaSqm, 0);
      return area > 0 && area <= usableAreaSqm + 0.05 && draft.units.every((unit) => unit.areaSqm > 0);
    })
    .slice(0, 3)
    .map((draft) => createVariant(input, usableAreaSqm, {
      ...draft,
      reasons: [
        `Rekenruimte: ${COMMON_AREA_PERCENT}% algemene delen; ${usableAreaSqm} m² bruikbaar.`,
        ...draft.reasons,
        `Rest na deze indeling: ${round1(usableAreaSqm - draft.units.reduce((sum, unit) => sum + unit.areaSqm, 0))} m².`,
      ],
    }));
  if (variants.length < 3) {
    notices.push(`Er passen ${variants.length} bruikbare rekenvariant(en) met de indicatieve ondergrens van ${MIN_COMPACT_UNIT_SQM} m² per eenheid; er zijn geen kleinere varianten verzonnen.`);
  }
  if (input.floors && input.floors > 0) {
    notices.push(`${input.floors} bouwlaag/bouwlagen ingevoerd. Verdeling per verdieping en vluchtroutes zijn niet ontworpen.`);
  }
  return {
    totalAreaSqm: round1(total),
    commonAreaSqm,
    usableAreaSqm,
    commonAreaPercent: COMMON_AREA_PERCENT,
    variants,
    notices,
    emptyMessage: variants.length ? null : "Er past geen bruikbare variant met de gekozen rekenondergrens. Verlaag wensen of controleer de ingevoerde m².",
    disclaimer: AI_ARCHITECT_DISCLAIMER,
  };
}

export function validateArchitectUpload(file: ArchitectFileLike, rightsConfirmed: boolean): ArchitectFileValidation {
  if (!rightsConfirmed) return { ok: false, message: "Bevestig eerst dat je deze tekening of foto mag gebruiken." };
  if (!allowedFileTypes.has(file.type)) return { ok: false, message: "Kies een PDF, JPEG-, PNG-, WebP- of GIF-bestand." };
  if (file.size <= 0) return { ok: false, message: "Het bestand is leeg." };
  if (file.size > MAX_ARCHITECT_UPLOAD_BYTES) return { ok: false, message: "Het bestand is groter dan 15 MB." };
  return { ok: true };
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toLocaleString("nl-NL", { maximumFractionDigits: 1 })} KB`;
  return `${(bytes / (1024 * 1024)).toLocaleString("nl-NL", { maximumFractionDigits: 1 })} MB`;
}
