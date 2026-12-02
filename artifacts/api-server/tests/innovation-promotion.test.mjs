import assert from "node:assert/strict";
import { test } from "node:test";
import { buildInnovationRecommendation } from "../src/lib/innovation-intake.ts";
import { fallbackPromotionDraft } from "../src/lib/promotion-drafts.ts";
import { isIndependentAccessRequest } from "../src/lib/admin-access.ts";

const roles = ["particulier", "belegger_ontwikkelaar", "zakelijke_partner"];
const circles = ["concept_opportunities", "flitsen", "splitsen", "transformeren", "verhuur_verbouwing"];

test("the public intake endpoint is allowed without Clerk authentication", () => {
  assert.equal(
    isIndependentAccessRequest({ method: "POST", path: "/api/public/innovation-intake" }),
    true,
  );
});

test("every intake role and focus circle returns actionable Dutch guidance", () => {
  for (const role of roles) {
    for (const focusCircle of circles) {
      const recommendation = buildInnovationRecommendation(role, focusCircle);
      assert.ok(recommendation.title);
      assert.match(recommendation.summary, /verstandige start/u);
      assert.equal(recommendation.nextSteps.length, 3);
      assert.match(recommendation.disclaimer, /geen taxatie/u);
    }
  }
});

test("promotion templates cover all formats, focus circles, and languages", () => {
  for (const targetType of ["newsfeed", "catch_of_the_day", "network_intro"]) {
    for (const focusCircle of circles) {
      for (const language of ["nl", "en"]) {
        const draft = fallbackPromotionDraft({ targetType, focusCircle, language });
        assert.ok(draft.title);
        assert.ok(draft.summary);
        assert.ok(draft.content);
        assert.equal(draft.generationSource, "template");
        if (targetType === "catch_of_the_day") {
          assert.match(draft.summary, /illustratief|illustrative/iu);
          assert.match(draft.content, /geen bestaand woningaanbod|not an existing property offer/iu);
        }
      }
    }
  }
});
