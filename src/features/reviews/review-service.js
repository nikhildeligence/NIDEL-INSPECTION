/*
REVIEWS CONNECTION: talks to the review functions in
supabase/07-inspector-reviews.sql. The booking service and the public profile
include these methods, so screens that already have one of them can use it.
previewReviewService keeps reviews in memory for the development previews.
*/
import {
  CHANGE_DAYS,
  REPLY_LIMIT,
  REVIEW_LIMIT,
  displayName,
  reviewError,
  summarize,
} from "./review-model.js";

export function createReviewService(client) {
  const call = async (name, args) => {
    if (!client) throw new Error("Supabase is not connected.");
    const { data, error } = await client.rpc(name, args);
    if (error) throw new Error(reviewError(error));
    return data;
  };
  return {
    // Client and inspector of one inspection: its review, or null.
    myReview: (requestId) =>
      call("my_inspector_review", { inspection: requestId }),
    // Client: [{ request_id, rating }] for My inspections.
    myReviews: () => call("my_inspector_reviews"),
    saveReview: (requestId, rating, comment) =>
      call("save_inspector_review", {
        inspection: requestId,
        stars: rating,
        comment,
      }),
    deleteReview: (requestId) =>
      call("delete_inspector_review", { inspection: requestId }),
    // Inspector: every review about them, newest first.
    inspectorReviews: () => call("inspector_reviews_for_me"),
    replyToReview: (reviewId, text) =>
      call("reply_to_inspector_review", { review: reviewId, reply_text: text }),
    reportReview: (reviewId, reason) =>
      call("report_inspector_review", { review: reviewId, reason }),
    // Anyone: { reviews, has_more } for a public profile.
    publicReviews: (inspectorId, before = null, pageSize = 10) =>
      call("public_inspector_reviews", {
        profile_id: inspectorId,
        before,
        page_size: pageSize,
      }),
    // Anyone: [{ inspector_id, average, total, stars }].
    reviewSummaries: async (ids) =>
      ids?.length ? call("inspector_review_summary", { profile_ids: ids }) : [],
  };
}

/**
 * Reviews kept in memory (development previews), following the same rules.
 * who(): the person using the preview. requestFor(id): an inspection, so a
 * new review can check "Everything is OK" and fill in the public name.
 */
export function previewReviewService({
  seed = [],
  who = () => "preview",
  requestFor = () => null,
} = {}) {
  const day = 24 * 60 * 60 * 1000;
  let count = 0;
  let reviews = seed.map((r) => ({
    id: "preview-review-" + ++count,
    body: "",
    reply: "",
    replied_at: null,
    hidden: false,
    reported_at: null,
    reviewer_city: "",
    service: "",
    updated_at: r.created_at,
    ...r,
  }));
  const copy = (v) => (v == null ? null : structuredClone(v));
  const personal = ({ client_id, inspector_id, report_reason, ...rest }) =>
    rest;
  const shown = ({
    client_id,
    inspector_id,
    report_reason,
    reported_at,
    hidden,
    request_id,
    address,
    ...rest
  }) => rest;
  const find = (requestId) => reviews.find((r) => r.request_id === requestId);
  return {
    myReview: async (requestId) => {
      const v = find(requestId);
      return v && [v.client_id, v.inspector_id].includes(who())
        ? copy(personal({ ...v, reported_at: undefined }))
        : null;
    },
    myReviews: async () =>
      reviews
        .filter((r) => r.client_id === who())
        .map((r) => ({ request_id: r.request_id, rating: r.rating })),
    saveReview: async (requestId, rating, comment = "") => {
      const r = requestFor(requestId);
      const words = String(comment).trim();
      if (!r || r.client_id !== who())
        throw new Error("Only the client of this inspection can review it");
      if (r.status !== "completed" || !r.client_done_at)
        throw new Error(
          "You can rate your inspector after you confirm everything is OK",
        );
      if (!(rating >= 1 && rating <= 5)) throw new Error("Choose 1 to 5 stars");
      if (words.length > REVIEW_LIMIT)
        throw new Error("Keep your review to 1000 characters");
      const now = new Date().toISOString();
      let v = find(requestId);
      if (v) {
        if (Date.now() - Date.parse(v.created_at) > CHANGE_DAYS * day)
          throw new Error("Reviews can be changed for 30 days after posting");
        Object.assign(v, { rating, body: words, updated_at: now });
      } else {
        v = {
          id: "preview-review-" + ++count,
          request_id: requestId,
          client_id: r.client_id,
          inspector_id: r.inspector_id,
          rating,
          body: words,
          reviewer_name: displayName(r.client_name),
          reviewer_city: r.details?.city || "",
          service: (r.details?.services || []).join(" + "),
          reply: "",
          replied_at: null,
          hidden: false,
          reported_at: null,
          address: r.details?.address || "",
          created_at: now,
          updated_at: now,
        };
        reviews = [v, ...reviews];
      }
      return copy(personal({ ...v, reported_at: undefined }));
    },
    deleteReview: async (requestId) => {
      const v = find(requestId);
      if (!v || v.client_id !== who()) throw new Error("Review not found");
      reviews = reviews.filter((r) => r !== v);
      return true;
    },
    inspectorReviews: async () =>
      copy(
        reviews
          .filter((r) => r.inspector_id === who())
          .sort((a, b) => b.created_at.localeCompare(a.created_at))
          .map(personal),
      ),
    replyToReview: async (reviewId, text) => {
      const v = reviews.find((r) => r.id === reviewId);
      const words = String(text || "").trim();
      if (!v || v.inspector_id !== who()) throw new Error("Review not found");
      if (words.length > REPLY_LIMIT)
        throw new Error("Keep your reply to 600 characters");
      Object.assign(v, {
        reply: words,
        replied_at: words ? new Date().toISOString() : null,
      });
      return copy(personal(v));
    },
    reportReview: async (reviewId, reason) => {
      const v = reviews.find((r) => r.id === reviewId);
      const why = String(reason || "").trim();
      if (!v || v.inspector_id !== who()) throw new Error("Review not found");
      if (why.length < 5 || why.length > 500)
        throw new Error("Tell us why in 5 to 500 characters");
      Object.assign(v, {
        reported_at: new Date().toISOString(),
        report_reason: why,
      });
      return copy(personal(v));
    },
    publicReviews: async (inspectorId, before = null, pageSize = 10) => {
      const list = reviews
        .filter(
          (r) =>
            r.inspector_id === inspectorId &&
            !r.hidden &&
            (!before || r.created_at < before),
        )
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
      return {
        reviews: copy(list.slice(0, pageSize).map(shown)),
        has_more: list.length > pageSize,
      };
    },
    reviewSummaries: async (ids) =>
      (ids || [])
        .map((id) => ({
          inspector_id: id,
          ...summarize(reviews.filter((r) => r.inspector_id === id)),
        }))
        .filter((s) => s.total > 0),
  };
}

// Sample reviews for previews (the same people as the other preview data).
export function sampleReviews(inspectorId, clientId = "preview-client") {
  const ago = (days) =>
    new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  return [
    {
      request_id: "preview-done-1",
      client_id: clientId,
      inspector_id: inspectorId,
      rating: 5,
      body: "Alex was thorough and explained every issue clearly while we walked through the house. The report was ready the next morning and easy to read.",
      reviewer_name: "Jamie C.",
      reviewer_city: "Toronto",
      service: "Pre-purchase home inspection",
      address: "48 Maple Avenue",
      created_at: ago(1),
    },
    {
      request_id: "preview-done-2",
      client_id: "preview-client-2",
      inspector_id: inspectorId,
      rating: 4,
      body: "Very knowledgeable and patient with our questions. Arrived about 20 minutes late, but called ahead to let us know.",
      reviewer_name: "Maria L.",
      reviewer_city: "Mississauga",
      service: "Condo inspection",
      address: "12 Elm Court",
      reply: "Thanks, Maria! Sorry about the traffic that morning.",
      replied_at: ago(15),
      created_at: ago(16),
    },
    {
      request_id: "preview-done-3",
      client_id: "preview-client-3",
      inspector_id: inspectorId,
      rating: 3,
      body: "The inspection itself was good, but I expected more photos of the roof flashing in the report.",
      reviewer_name: "David K.",
      reviewer_city: "Toronto",
      service: "Roof inspection",
      address: "5 Oak Street",
      reply:
        "Thanks for the honest feedback, David. I now add close-up photos of flashing to every roof report.",
      replied_at: ago(54),
      created_at: ago(55),
    },
  ];
}
