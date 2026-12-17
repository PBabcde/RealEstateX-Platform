import assert from "node:assert/strict";
import { test } from "node:test";
import {
  addCoachContextUnavailableNotice,
  buildCoachMessages,
  generateWithOptionalCoachContext,
} from "../src/lib/coach-provider.ts";

test("coach still generates an answer when document retrieval fails", async () => {
  const retrievalError = new Error("private storage detail");
  let generatedWith;
  const result = await generateWithOptionalCoachContext(
    async () => {
      throw retrievalError;
    },
    async (passages, availability) => {
      generatedWith = { passages, availability };
      return { answer: "Een voorzichtige algemene uitleg.", sources: [] };
    },
  );

  assert.deepEqual(generatedWith, {
    passages: [],
    availability: "unavailable",
  });
  assert.equal(result.availability, "unavailable");
  assert.equal(result.contextError, retrievalError);
  assert.equal(result.result.answer, "Een voorzichtige algemene uitleg.");
});

test("successful empty retrieval remains distinct from retrieval failure", async () => {
  const result = await generateWithOptionalCoachContext(
    async () => [],
    async (_passages, availability) => availability,
  );

  assert.equal(result.availability, "empty");
  assert.equal(result.result, "empty");
  assert.equal("contextError" in result, false);
});

test("coach prompt states when document retrieval was unavailable", () => {
  const [system] = buildCoachMessages("Wat kan ik doen?", [], "unavailable");

  assert.match(system.content, /documentophaling is tijdelijk niet beschikbaar/iu);
  assert.match(system.content, /wek niet de indruk dat je de documenten hebt gecontroleerd/iu);
  assert.doesNotMatch(system.content, /Geen relevante documentfragmenten gevonden/iu);
});

test("context warning is explicit and stays within the response limit", () => {
  const answer = addCoachContextUnavailableNotice("A".repeat(6_000));

  assert.match(answer, /^Ik kon de documentbronnen tijdelijk niet ophalen/iu);
  assert.ok(answer.length <= 6_000);
});
