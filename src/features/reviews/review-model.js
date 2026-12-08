/*
INSPECTOR REVIEWS: words, limits and small helpers shared by the review
screens (supabase/07-inspector-reviews.sql has the rules that count).
A client rates the inspector 1-5 stars, with an optional comment, after
confirming "Everything is OK". They can change or delete it for 30 days.
*/
export const RATING_WORDS = [
  "Choose a rating",
  "Poor",
  "Fair",
  "Good",
  "Very good",
  "Excellent",
];
export const REVIEW_LIMIT = 1000;
export const REPLY_LIMIT = 600;
export const CHANGE_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;

export const starsText = (n) => `${n} ${n === 1 ? "star" : "stars"}`;
export const firstName = (name) =>
  String(name || "")
    .trim()
    .split(/\s+/)[0] || "your inspector";

// The client can still change or delete the review.
export const canChange = (review, now = Date.now()) =>
  !!review && now - Date.parse(review.created_at) < CHANGE_DAYS * DAY;

// "Jamie Chen" -> "Jamie C." (the same rule as the database; used by previews).
export function displayName(fullName) {
  const parts = String(fullName || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length > 1)
    return `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
  return parts[0] || "Client";
}

// Average, total and counts of 5, 4, 3, 2 and 1 star reviews.
export function summarize(reviews) {
  const shown = (reviews || []).filter((r) => !r.hidden);
  const stars = [5, 4, 3, 2, 1].map(
    (n) => shown.filter((r) => r.rating === n).length,
  );
  const total = shown.length;
  const average = total
    ? Math.round((shown.reduce((s, r) => s + r.rating, 0) / total) * 100) / 100
    : 0;
  return { average, total, stars };
}

export const averageText = (average) =>
  (Math.round(Number(average || 0) * 10) / 10).toFixed(1);

export const reviewsText = (total) =>
  `${total} ${total === 1 ? "review" : "reviews"}`;

// "Dec 8, 2026" and "Dec 2026".
export const reviewDate = (iso) =>
  new Date(iso).toLocaleDateString("en-CA", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
export const reviewMonth = (iso) =>
  new Date(iso).toLocaleDateString("en-CA", {
    month: "short",
    year: "numeric",
  });

// Filters on the public profile.
export const REVIEW_FILTERS = [
  ["all", "All reviews"],
  ["5", "5 stars"],
  ["4", "4 stars"],
  ["low", "3 stars and below"],
];
export const inReviewFilter = (review, filter) =>
  filter === "all" ||
  (filter === "low" ? review.rating <= 3 : review.rating === Number(filter));

// Supabase answers, in plain words for the person.
export function reviewError(e) {
  const m = String(e?.message || e || "");
  if (
    /inspector_review|review_display_name/i.test(m) &&
    /does not exist|schema cache|could not find/i.test(m)
  )
    return "Reviews are not set up yet. Run supabase/07-inspector-reviews.sql in Supabase.";
  if (/failed to fetch|network/i.test(m))
    return "We couldn't reach NiDel. Check your connection and try again.";
  return m || "Something went wrong. Please try again.";
}
