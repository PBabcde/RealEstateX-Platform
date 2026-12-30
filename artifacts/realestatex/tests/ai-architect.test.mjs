import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  AI_ARCHITECT_DISCLAIMER,
  COMMON_AREA_PERCENT,
  COST_PER_USABLE_SQM_HIGH,
  COST_PER_USABLE_SQM_LOW,
  MAX_ARCHITECT_UPLOAD_BYTES,
  generateArchitectVariants,
  validateArchitectUpload,
} from "../src/lib/ai-architect.ts";

describe("AI-architect rule-based split concepts", () => {
  it("deducts common area and keeps every generated unit within usable square metres", () => {
    for (const preset of ["owner_3x50", "two_spacious", "max_compact", "care_ready"]) {
      const result = generateArchitectVariants({ totalAreaSqm: 290, preset });
      assert.equal(result.commonAreaPercent, COMMON_AREA_PERCENT);
      assert.equal(result.usableAreaSqm, 255.2);
      assert.equal(result.variants.length, 3);
      for (const variant of result.variants) {
        const sum = variant.units.reduce((total, unit) => total + unit.areaSqm, 0);
        assert.ok(sum <= result.usableAreaSqm + 0.05, `${preset}: ${sum} exceeds ${result.usableAreaSqm}`);
        assert.equal(variant.allocatedAreaSqm, Math.round(sum * 10) / 10);
        assert.ok(variant.fitScore >= 0 && variant.fitScore <= 100);
        assert.ok(variant.reasons.some((reason) => reason.includes("algemene delen")));
      }
    }
  });

  it("includes the 100 plus 3x50 preset only when 250 usable square metres fit", () => {
    const fits = generateArchitectVariants({ totalAreaSqm: 285, preset: "owner_3x50" });
    const exact = fits.variants.find((variant) => variant.id === "own-100-plus-3x50");
    assert.ok(exact);
    assert.deepEqual(exact.units.map((unit) => unit.areaSqm), [100, 50, 50, 50]);
    assert.equal(exact.allocatedAreaSqm, 250);

    const tooSmall = generateArchitectVariants({ totalAreaSqm: 250, preset: "owner_3x50" });
    assert.equal(tooSmall.variants.some((variant) => variant.id === "own-100-plus-3x50"), false);
    assert.ok(tooSmall.notices.some((notice) => notice.includes("250 m² bruikbaar nodig")));
  });

  it("returns a plain, honest empty state when no compact unit fits", () => {
    const result = generateArchitectVariants({ totalAreaSqm: 30, preset: "max_compact" });
    assert.equal(result.variants.length, 0);
    assert.match(result.emptyMessage ?? "", /kleiner dan de indicatieve 35 m²/u);
    assert.equal(result.usableAreaSqm, 26.4);
  });

  it("calculates the published EUR-per-square-metre assumption and budget comparison", () => {
    const result = generateArchitectVariants({ totalAreaSqm: 100, budget: 100000, preset: "two_spacious" });
    const variant = result.variants[0];
    assert.ok(variant);
    assert.equal(variant.estimatedCostLow, Math.round(result.usableAreaSqm * COST_PER_USABLE_SQM_LOW / 100) * 100);
    assert.equal(variant.estimatedCostHigh, Math.round(result.usableAreaSqm * COST_PER_USABLE_SQM_HIGH / 100) * 100);
    assert.equal(variant.budgetStatus, "overlaps");
  });

  it("keeps the required disclaimer on empty and generated results", () => {
    assert.match(AI_ARCHITECT_DISCLAIMER, /geen bouwtekening en geen vergunningadvies/u);
    assert.equal(generateArchitectVariants({ totalAreaSqm: 0, preset: "care_ready" }).disclaimer, AI_ARCHITECT_DISCLAIMER);
    assert.equal(generateArchitectVariants({ totalAreaSqm: 200, preset: "care_ready" }).disclaimer, AI_ARCHITECT_DISCLAIMER);
  });

  it("validates upload type, size and explicit rights confirmation", () => {
    const png = { name: "floorplan.png", type: "image/png", size: 1024 };
    assert.deepEqual(validateArchitectUpload(png, true), { ok: true });
    assert.match(validateArchitectUpload(png, false).ok ? "" : validateArchitectUpload(png, false).message, /mag gebruiken/u);
    assert.match(validateArchitectUpload({ ...png, type: "text/plain" }, true).ok ? "" : validateArchitectUpload({ ...png, type: "text/plain" }, true).message, /PDF/u);
    assert.match(validateArchitectUpload({ ...png, size: MAX_ARCHITECT_UPLOAD_BYTES + 1 }, true).ok ? "" : validateArchitectUpload({ ...png, size: MAX_ARCHITECT_UPLOAD_BYTES + 1 }, true).message, /15 MB/u);
    assert.match(validateArchitectUpload({ ...png, size: 0 }, true).ok ? "" : validateArchitectUpload({ ...png, size: 0 }, true).message, /leeg/u);
  });
});
