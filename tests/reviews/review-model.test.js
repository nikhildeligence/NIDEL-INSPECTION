import test from "node:test";
import assert from "node:assert/strict";
import {
  averageText,
  canChange,
  displayName,
  inReviewFilter,
  reviewError,
  reviewsText,
  starsText,
  summarize,
} from "../../src/features/reviews/review-model.js";
import {
  previewReviewService,
  sampleReviews,
} from "../../src/features/reviews/review-service.js";
import {
  badgeFor,
  eventName,
  inFilter,
  progressSteps,
} from "../../src/features/bookings/model/booking-model.js";
import { activityItems } from "../../src/features/top-menus/activity-feed.js";

const DAY = 24 * 60 * 60 * 1000;

test("words and numbers read naturally", () => {
  assert.equal(starsText(1), "1 star");
  assert.equal(starsText(4), "4 stars");
  assert.equal(reviewsText(1), "1 review");
  assert.equal(reviewsText(23), "23 reviews");
  assert.equal(averageText(4.75), "4.8");
  assert.equal(averageText("4"), "4.0");
  assert.equal(displayName("Jamie Chen"), "Jamie C.");
  assert.equal(displayName("  mary ann  de la cruz "), "mary C.");
  assert.equal(displayName("Cher"), "Cher");
  assert.equal(displayName(""), "Client");
});

test("the average and star counts leave hidden reviews out", () => {
  const s = summarize([
    { rating: 5 },
    { rating: 4 },
    { rating: 4 },
    { rating: 1, hidden: true },
  ]);
  assert.deepEqual(s, { average: 4.33, total: 3, stars: [1, 2, 0, 0, 0] });
  assert.deepEqual(summarize([]), {
    average: 0,
    total: 0,
    stars: [0, 0, 0, 0, 0],
  });
});

test("reviews can be changed for 30 days and filtered by stars", () => {
  const now = Date.now();
  assert.equal(
    canChange({ created_at: new Date(now - 29 * DAY).toISOString() }, now),
    true,
  );
  assert.equal(
    canChange({ created_at: new Date(now - 31 * DAY).toISOString() }, now),
    false,
  );
  assert.equal(canChange(null), false);
  assert.equal(inReviewFilter({ rating: 3 }, "low"), true);
  assert.equal(inReviewFilter({ rating: 4 }, "low"), false);
  assert.equal(inReviewFilter({ rating: 4 }, "4"), true);
  assert.equal(inReviewFilter({ rating: 2 }, "all"), true);
  assert.match(
    reviewError({
      message: "Could not find the function public.save_inspector_review",
    }),
    /07-inspector-reviews\.sql/,
  );
  assert.equal(
    reviewError({ message: "Choose 1 to 5 stars" }),
    "Choose 1 to 5 stars",
  );
});

test("after Everything is OK a client sees Review pending, then Reviewed", () => {
  const r = {
    status: "completed",
    client_done_at: "2026-12-05T15:00:00Z",
    client_id: "c",
    inspector_id: "i",
    inspector_name: "Alex Morgan",
    timezone: "America/Toronto",
    starts_at: "2026-12-01T15:00:00Z",
  };
  // Reviews not loaded (or not set up): as before.
  assert.equal(badgeFor(r, "c").key, "all_done");
  assert.equal(progressSteps(r).steps.length, 5);
  // Not rated yet.
  const pending = { ...r, my_review_rating: null };
  assert.deepEqual(badgeFor(pending, "c"), {
    key: "review_pending",
    label: "Review pending",
  });
  assert.equal(inFilter(pending, "review_pending"), true);
  let { steps, current } = progressSteps(pending);
  assert.equal(steps.length, 6);
  assert.equal(steps[5].label, "Review");
  assert.equal(steps[5].note, "Rate your inspector");
  assert.equal(current, 5);
  // Rated.
  const rated = { ...r, my_review_rating: 4 };
  assert.deepEqual(badgeFor(rated, "c"), {
    key: "reviewed",
    label: "Reviewed",
  });
  assert.equal(inFilter(rated, "review_pending"), false);
  ({ steps, current } = progressSteps(rated));
  assert.equal(steps[5].note, "You rated 4 stars");
  assert.equal(current, -1);
  // The inspector keeps "All done".
  assert.equal(badgeFor(pending, "i").key, "all_done");
  // Before the report the review step waits.
  const early = progressSteps({
    ...r,
    status: "confirmed",
    client_done_at: null,
    my_review_rating: null,
  });
  assert.equal(early.steps[5].note, "After everything is OK");
  assert.equal(
    inFilter(
      { ...r, status: "confirmed", my_review_rating: null },
      "review_pending",
    ),
    false,
  );
});

test("review lines in activity and the bell", () => {
  assert.equal(eventName("review_posted"), "left a review");
  assert.equal(eventName("review_replied"), "replied to the review");
  const request = {
    client_id: "c",
    inspector_id: "i",
    client_name: "Jamie Chen",
    inspector_name: "Alex Morgan",
    address: "48 Maple Avenue",
  };
  const items = activityItems(
    [
      {
        id: 1,
        request_id: "r",
        actor_id: "c",
        action: "review_posted",
        note: "5 stars",
        created_at: "2026-12-08T10:00:00Z",
        request,
      },
      {
        id: 2,
        request_id: "r",
        actor_id: "i",
        action: "review_replied",
        note: "Thank you!",
        created_at: "2026-12-08T11:00:00Z",
        request,
      },
    ],
    { userId: "i", role: "inspector" },
  );
  assert.equal(items.length, 1);
  assert.equal(items[0].text, "left you a review");
  assert.equal(items[0].note, "5 stars");
  assert.equal(items[0].kind, "review");
});

test("the preview service follows the same rules", async () => {
  let me = "client";
  const requests = {
    done: {
      id: "done",
      client_id: "client",
      inspector_id: "insp",
      client_name: "Jamie Chen",
      status: "completed",
      client_done_at: "2026-12-05T00:00:00Z",
      details: { city: "Toronto", services: ["Roof inspection"] },
    },
    open: {
      id: "open",
      client_id: "client",
      inspector_id: "insp",
      client_name: "Jamie Chen",
      status: "completed",
      client_done_at: null,
      details: {},
    },
  };
  const api = previewReviewService({
    seed: sampleReviews("insp"),
    who: () => me,
    requestFor: (id) => requests[id],
  });
  await assert.rejects(() => api.saveReview("open", 5), /everything is OK/);
  await assert.rejects(() => api.saveReview("done", 0), /1 to 5/);
  const v = await api.saveReview("done", 5, " Great ");
  assert.equal(v.reviewer_name, "Jamie C.");
  assert.equal(v.reviewer_city, "Toronto");
  assert.equal(v.body, "Great");
  assert.deepEqual(await api.myReviews(), [{ request_id: "done", rating: 5 }]);
  me = "insp";
  const mine = await api.inspectorReviews();
  assert.equal(mine.length, 4);
  const replied = await api.replyToReview(mine[0].id, "Thank you!");
  assert.equal(replied.reply, "Thank you!");
  await assert.rejects(() => api.reportReview(mine[0].id, "no"), /5 to 500/);
  const page = await api.publicReviews("insp", null, 2);
  assert.equal(page.reviews.length, 2);
  assert.equal(page.has_more, true);
  assert.equal(page.reviews[0].client_id, undefined);
  const [summary] = await api.reviewSummaries(["insp", "nobody"]);
  assert.equal(summary.total, 4);
  assert.deepEqual(summary.stars, [2, 1, 1, 0, 0]);
  me = "client";
  assert.equal(await api.deleteReview("done"), true);
  assert.equal(await api.myReview("done"), null);
});
