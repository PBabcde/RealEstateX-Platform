import { geocode } from "../artifacts/api-server/src/lib/investment-geocode.ts";

type ExpectedEvidence = {
  address: string;
  status: "matched";
  source: "PDOK" | "Vlaanderen";
  municipality: string;
  reference: string;
  latitude: number;
  longitude: number;
};

const expectedEvidence: ExpectedEvidence[] = [
  {
    address: "Grote Markt 1, 4201 EA Gorinchem",
    status: "matched",
    source: "PDOK",
    municipality: "Gorinchem",
    reference: "0512200000024649",
    latitude: 51.82988629,
    longitude: 4.9751045,
  },
  {
    address: "Dudokpark 1, 1217 JE Hilversum",
    status: "matched",
    source: "PDOK",
    municipality: "Hilversum",
    reference: "0402200001578484",
    latitude: 52.2294016,
    longitude: 5.16920455,
  },
  {
    address: "Achterstraat 1, 3441 EG Woerden",
    status: "matched",
    source: "PDOK",
    municipality: "Woerden",
    reference: "0632200000999997",
    latitude: 52.0876543,
    longitude: 4.88538845,
  },
  {
    address: "Grote Markt 1, 2000 Antwerpen",
    status: "matched",
    source: "Vlaanderen",
    municipality: "Antwerpen",
    reference: "3738064",
    latitude: 51.22130528323424,
    longitude: 4.399158591501383,
  },
];

const expectedFields = [
  "address",
  "checkedAt",
  "latitude",
  "longitude",
  "municipality",
  "reference",
  "source",
  "status",
];

function display(value: unknown) {
  return JSON.stringify(value);
}

let failures = 0;

for (const expected of expectedEvidence) {
  const actual = await geocode(expected.address);
  const actualFields = Object.keys(actual).sort();
  const fieldChanges = actualFields.length === expectedFields.length &&
    actualFields.every((field, index) => field === expectedFields[index])
    ? []
    : [`antwoordvelden: verwacht [${expectedFields.join(", ")}], ontvangen [${actualFields.join(", ")}]`];
  const valueChanges = (Object.keys(expected) as (keyof ExpectedEvidence)[])
    .filter((field) => actual[field] !== expected[field])
    .map((field) => `${field}: verwacht ${display(expected[field])}, ontvangen ${display(actual[field])}`);
  const changes = [...fieldChanges, ...valueChanges];

  if (changes.length) {
    failures++;
    console.error(`WIJZIGING ${expected.address}`);
    for (const change of changes) console.error(`  - ${change}`);
  } else {
    console.log(`OK ${expected.address} (${expected.source}, ${expected.reference})`);
  }
}

if (failures) {
  console.error(`Live adresbroncontrole: ${failures} van ${expectedEvidence.length} referenties wijken af.`);
  process.exitCode = 1;
} else {
  console.log(`Live adresbroncontrole geslaagd: ${expectedEvidence.length} referenties komen overeen.`);
}
