import { test } from "node:test";
import assert from "node:assert/strict";
import { behaviorLabels, previewTrustScores, trustBehaviors } from "../src/lib/trust.ts";

// Scoring itself is Python (ml/tests/test_trust_*.py). Here: the exported preview data the /admin page renders.
test("preview trust scores are flagged, simulated, sorted and carry no ground truth", () => {
  assert.ok(previewTrustScores.length > 10);
  for (const row of previewTrustScores) {
    assert.equal(row.needsReview, true);
    assert.equal(row.band, "review");
    assert.equal(row.demo, true);
    assert.equal(row.source, "simulator");
    assert.ok(row.score >= 50 && row.score <= 100);
    assert.ok(row.reasons.length > 0);
    assert.ok(row.behaviors.every(behavior => trustBehaviors.includes(behavior)));
    assert.ok(!("profile" in row));
    for (const key of Object.keys(row)) assert.doesNotMatch(key, /^(ban(ned)?|block(ed)?|suspend(ed)?|disabled?|hidden?|restrict(ed)?|actions?|autoBan)$/i);
  }
  const scores = previewTrustScores.map(row => row.score);
  assert.deepEqual(scores, [...scores].sort((a, b) => b - a));
  assert.equal(Object.keys(behaviorLabels).length, trustBehaviors.length);
});
