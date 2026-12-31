import { useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import type { HomepageCatch } from "@workspace/api-client-react";
import {
  analyzePremiumCatch,
  EMPTY_PREMIUM_INPUTS,
  type PremiumInputs,
} from "../src/lib/ai-project-leader-premium";
import { AiProjectleiderPremiumView } from "../src/pages/ai-projectleider-premium-view";
import "../src/index.css";

const candidate: HomepageCatch = {
  id: "daily-catch-1",
  title: "Dagelijkse top Catch",
  address: "Teststraat 1",
  summary: "Browserfixture; geen productiegegeven.",
  location: "Gorinchem",
  searchRing: "ring1",
  ring3Region: null,
  ownerEntered: true,
  askingPrice: 650_000,
  floorAreaSqm: 290,
  energyLabel: null,
  permitStatus: "not_checked",
  renovationCost: null,
  sourceLabel: "Browserfixture",
  sourceUrl: "https://example.test/catch/daily-1",
  isActive: true,
  createdAt: "2026-12-31T00:00:00.000Z",
  updatedAt: "2026-12-31T00:00:00.000Z",
};

function Harness() {
  const [inputs, setInputs] = useState<PremiumInputs>({ ...EMPTY_PREMIUM_INPUTS });
  const result = useMemo(() => analyzePremiumCatch(candidate, inputs), [inputs]);
  return <AiProjectleiderPremiumView
    candidate={candidate}
    mode="ready"
    onBack={() => undefined}
    inputs={inputs}
    onInputChange={(name, value) => setInputs((current) => ({ ...current, [name]: value }))}
    result={result}
  />;
}

createRoot(document.getElementById("root")!).render(<Harness />);
