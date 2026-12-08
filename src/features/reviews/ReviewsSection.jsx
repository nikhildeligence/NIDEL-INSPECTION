/*
REVIEWS ON THE PUBLIC PROFILE: the average, how many reviews have each star
count, filters and the reviews themselves (10 at a time) with the inspector's
replies. Only clients with a completed inspection can review, so every review
is marked "Verified inspection". summary: { average, total, stars } or null.
*/
import "./reviews.css";
import React, { useEffect, useState } from "react";
import { Stars } from "./Stars.jsx";
import {
  REVIEW_FILTERS,
  averageText,
  firstName,
  inReviewFilter,
  reviewMonth,
  reviewsText,
  starsText,
} from "./review-model.js";

export default function ReviewsSection({ inspectorId, name, summary, api }) {
  const [reviews, setReviews] = useState([]),
    [more, setMore] = useState(false),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [filter, setFilter] = useState("all");

  async function load(before = null) {
    setLoading(true);
    setError("");
    try {
      const page = await api.publicReviews(inspectorId, before, 10);
      setReviews((list) =>
        before ? [...list, ...page.reviews] : page.reviews,
      );
      setMore(page.has_more);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload for another inspector
  }, [inspectorId, api]);

  const total = summary?.total || 0;
  const shown = reviews.filter((r) => inReviewFilter(r, filter));
  return (
    <section
      id="reviews"
      className="ip-card rv-public"
      aria-labelledby="rv-public-title"
    >
      <h2 id="rv-public-title">Reviews</h2>
      <p className="ip-muted">
        Only clients who completed an inspection with {firstName(name)} through
        NiDel can leave a review.
      </p>
      {total > 0 ? (
        <div className="rv-summary">
          <div className="rv-summary-score">
            <strong>{averageText(summary.average)}</strong>
            <Stars
              value={Number(summary.average)}
              size={18}
              label={`${averageText(summary.average)} out of 5 stars`}
            />
            <span>
              {total === 1 ? "1 verified review" : `${total} verified reviews`}
            </span>
          </div>
          <dl className="rv-bars">
            {summary.stars.map((count, i) => (
              <div key={i}>
                <dt>{starsText(5 - i)}</dt>
                <dd>
                  <span className="rv-bar">
                    <span style={{ width: `${(count / total) * 100}%` }} />
                  </span>
                  <span>{count}</span>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      ) : (
        !loading &&
        !error &&
        !reviews.length && (
          <p className="rv-empty">
            No reviews yet. Clients can rate {firstName(name)} after a completed
            inspection.
          </p>
        )
      )}
      {error && (
        <p className="rv-error" role="alert">
          {error}
        </p>
      )}
      {reviews.length > 0 && (
        <div className="rv-filters" role="group" aria-label="Show reviews">
          {REVIEW_FILTERS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      <div className="rv-list">
        {shown.map((r) => (
          <article key={r.id}>
            <div className="rv-list-head">
              <span className="rv-person">
                <span className="rv-initial" aria-hidden="true">
                  {r.reviewer_name?.[0] || "C"}
                </span>
                <span>
                  <strong>
                    {[r.reviewer_name, r.reviewer_city]
                      .filter(Boolean)
                      .join(", ")}
                  </strong>
                  <small>
                    {[r.service, reviewMonth(r.created_at)]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                </span>
              </span>
              <span className="rv-verified">Verified inspection</span>
            </div>
            <Stars
              value={r.rating}
              size={16}
              label={`${r.rating} out of 5 stars`}
            />
            {r.body && <p className="rv-body">{r.body}</p>}
            {r.reply && (
              <div className="rv-reply">
                <strong>Response from {name}</strong>
                <p>{r.reply}</p>
              </div>
            )}
          </article>
        ))}
        {reviews.length > 0 && !shown.length && (
          <p className="rv-empty">No reviews with this rating yet.</p>
        )}
      </div>
      {loading && (
        <p role="status" className="ip-muted">
          Loading reviews…
        </p>
      )}
      {more && !loading && (
        <button
          type="button"
          className="rv-secondary rv-more"
          onClick={() => load(reviews[reviews.length - 1]?.created_at)}
        >
          Show more reviews
        </button>
      )}
      {total > 0 && (
        <p className="rv-footnote">
          {reviewsText(total)}. Every review is shown; NiDel only removes
          reviews that break its rules.
        </p>
      )}
    </section>
  );
}
