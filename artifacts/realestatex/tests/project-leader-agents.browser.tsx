import { useState } from "react";
import { createRoot } from "react-dom/client";
import type { HomepageCatch } from "@workspace/api-client-react";
import { attemptProjectLeaderGeneration, type ProjectLeaderReport } from "../src/lib/ai-project-leader-agents";
import { ProjectLeaderAgentsPanel } from "../src/components/project-leader-agents-panel";

const candidate: HomepageCatch = {
  id: "browser-catch",
  title: "Testpand in Gorinchem",
  address: "Teststraat 24, Gorinchem",
  summary: "Bestaand Catch-veld",
  location: "Gorinchem",
  searchRing: "ring1",
  ring3Region: null,
  ownerEntered: true,
  propertyType: "Gemengd wonen en werken",
  transformationPotential: "Transformatie te onderzoeken",
  askingPrice: 650_000,
  grossYieldPercent: null,
  energyLabel: null,
  offeringType: null,
  floorAreaSqm: 290,
  unitCount: null,
  ownerUseAreaSqm: null,
  monthlyRent: null,
  wwsPoints: null,
  permitStatus: "not_checked",
  renovationCost: null,
  monumentStatus: null,
  vacancyStatus: null,
  availabilityTiming: null,
  sourceLabel: "Handmatige Catch-invoer",
  sourceUrl: "https://example.test/catch",
  publishedAt: "2027-01-01T00:00:00.000Z",
  detailUrl: null,
  isActive: true,
  createdAt: "2027-01-01T00:00:00.000Z",
  updatedAt: "2027-01-01T00:00:00.000Z",
};

function Fixture() {
  const [selectedCandidate, setSelectedCandidate] = useState<HomepageCatch | null>(candidate);
  const [intake, setIntake] = useState(candidate.address);
  const [report, setReport] = useState<ProjectLeaderReport | null>(null);
  const [generating, setGenerating] = useState(false);
  const [feedback, setFeedback] = useState<{ state: "success" | "error"; message: string } | null>(null);

  function generate() {
    setGenerating(true);
    setFeedback(null);
    window.setTimeout(() => {
      const outcome = attemptProjectLeaderGeneration(selectedCandidate, intake, report);
      setReport(outcome.report);
      setFeedback({ state: outcome.ok ? "success" : "error", message: outcome.message });
      setGenerating(false);
    }, 30);
  }

  return <>
    <ProjectLeaderAgentsPanel
      candidate={selectedCandidate}
      intake={intake}
      onIntakeChange={setIntake}
      onGenerate={generate}
      generating={generating}
      feedback={feedback}
      report={report}
    />
    <button type="button" onClick={() => setSelectedCandidate(null)} data-testid="button-fixture-remove-candidate">Test: verwijder selectie</button>
    <button type="button" onClick={() => setIntake("")} data-testid="button-fixture-clear-intake">Test: wis intake</button>
  </>;
}

createRoot(document.getElementById("root")!).render(<Fixture />);
