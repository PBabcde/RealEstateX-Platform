import { useState } from "react";
import { createRoot } from "react-dom/client";
import type { HomepageCatch } from "@workspace/api-client-react";
import { HiddenOpportunityFilterChips } from "../src/components/hidden-opportunity-filter-chips";
import { HiddenOpportunityPanel } from "../src/components/hidden-opportunity-panel";
import {
  scoreHiddenOpportunity,
  type HiddenOpportunityFilterId,
} from "../src/lib/hidden-opportunity-score";
import "../src/index.css";

const candidate: HomepageCatch = {
  id: "fixture-hidden-opportunity",
  title: "Testschool met gemengde bestemming",
  address: "Fixturestraat 1",
  summary: "Browserfixture; geen productieobject.",
  location: "Gorinchem",
  searchRing: "ring1",
  ring3Region: null,
  ownerEntered: true,
  propertyType: "School",
  transformationPotential: null,
  askingPrice: 500_000,
  energyLabel: "F",
  vacancyStatus: null,
  sourceLabel: "Fixturebron",
  sourceUrl: "https://example.test/fixture",
  featureEvidence: {
    floor_area: {
      value: "147 m²",
      sourceUrl: "https://example.test/fixture",
      citationExcerpt: "Fixturecitaat: de gebruiksoppervlakte bedraagt 147 vierkante meter.",
    },
    plot_area_sqm: {
      value: "1.200 m² perceel",
      sourceUrl: "https://example.test/fixture",
      citationExcerpt: "Fixturecitaat: de perceeloppervlakte is 1.200 vierkante meter.",
    },
  },
  isActive: false,
  publishedAt: null,
  createdAt: "2027-01-01T00:00:00.000Z",
  updatedAt: "2027-01-01T00:00:00.000Z",
};

function Harness() {
  const [selected, setSelected] = useState<HiddenOpportunityFilterId>("all");
  const [sortByPotential, setSortByPotential] = useState(false);
  const assessment = scoreHiddenOpportunity(candidate);
  return <main className="mx-auto max-w-5xl space-y-5 p-4">
    <HiddenOpportunityFilterChips
      selected={selected}
      onSelect={setSelected}
      sortByPotential={sortByPotential}
      onSortByPotentialChange={setSortByPotential}
    />
    <p data-testid="text-hidden-opportunity-filter-state">Filter: {selected} · potentie eerst: {String(sortByPotential)}</p>
    <HiddenOpportunityPanel candidate={candidate} assessment={assessment} showSourceCategories />
  </main>;
}

createRoot(document.getElementById("root")!).render(<Harness />);
