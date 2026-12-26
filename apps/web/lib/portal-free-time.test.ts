import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_FREE_TIME_OFFER_COPY,
  freeTimeDraftFromSettings,
  freeTimeOfferText,
  parseFreeTimeOfferCopy,
} from "./portal-free-time.ts";

test("offer copy accepts editable plain text and inserts the current duration", () => {
  const copy = parseFreeTimeOfferCopy({
    ...DEFAULT_FREE_TIME_OFFER_COPY,
    eyebrow: "  Welcome gift  ",
    title: "Enjoy {duration} today",
    claimLabel: "Connect me",
  });
  assert.equal(copy?.eyebrow, "Welcome gift");
  assert.equal(copy?.claimLabel, "Connect me");
  assert.equal(freeTimeOfferText(copy?.title ?? "", 10), "Enjoy 10 minutes today");
  assert.equal(freeTimeOfferText(copy?.title ?? "", 60), "Enjoy 1 hour today");
});

test("offer copy rejects blank, oversized, missing and control-character fields", () => {
  assert.equal(parseFreeTimeOfferCopy({ ...DEFAULT_FREE_TIME_OFFER_COPY, title: "  " }), null);
  assert.equal(
    parseFreeTimeOfferCopy({ ...DEFAULT_FREE_TIME_OFFER_COPY, description: "x".repeat(241) }),
    null,
  );
  assert.equal(parseFreeTimeOfferCopy({ eyebrow: "Only one field" }), null);
  assert.equal(
    parseFreeTimeOfferCopy({ ...DEFAULT_FREE_TIME_OFFER_COPY, claimLabel: "Claim\u0001now" }),
    null,
  );
});

test("new settings preview starts with the approved default offer", () => {
  const draft = freeTimeDraftFromSettings(null);
  assert.equal(draft.enabled, false);
  assert.equal(draft.durationMinutes, 30);
  assert.deepEqual(draft.copy, DEFAULT_FREE_TIME_OFFER_COPY);
});
