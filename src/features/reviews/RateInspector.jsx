/*
RATE YOUR INSPECTOR: the card a client sees on their inspection page after
confirming "Everything is OK". 1-5 stars and an optional comment; once posted
it shows the review (and the inspector's reply), which the client can change
or delete for 30 days. onReview(review | null) tells the page, so the
progress and badge show "Review pending" or "Reviewed".
*/
import "./reviews.css";
import React, { useEffect, useState } from "react";
import { Stars, StarPicker } from "./Stars.jsx";
import {
  RATING_WORDS,
  REVIEW_LIMIT,
  canChange,
  displayName,
  firstName,
  reviewDate,
  starsText,
} from "./review-model.js";

export default function RateInspector({ request: r, api, onReview }) {
  const inspector = firstName(r.inspector_name);
  const shownAs = [displayName(r.client_name), r.details?.city]
    .filter(Boolean)
    .join(", ");
  const [review, setReview] = useState(undefined),
    [editing, setEditing] = useState(false),
    [later, setLater] = useState(false),
    [rating, setRating] = useState(0),
    [text, setText] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [deleting, setDeleting] = useState(false),
    [justPosted, setJustPosted] = useState(false);

  useEffect(() => {
    let live = true;
    api
      .myReview(r.id)
      .then((v) => {
        if (!live) return;
        setReview(v || null);
        onReview?.(v || null);
      })
      .catch((e) => live && setError(e.message));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once per inspection
  }, [r.id, api]);

  function edit() {
    setRating(review.rating);
    setText(review.body || "");
    setEditing(true);
    setJustPosted(false);
    setError("");
  }

  async function post(e) {
    e.preventDefault();
    if (!rating) return setError("Choose 1 to 5 stars.");
    setBusy(true);
    setError("");
    try {
      const v = await api.saveReview(r.id, rating, text);
      setReview(v);
      onReview?.(v);
      setEditing(false);
      setJustPosted(true);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setError("");
    try {
      await api.deleteReview(r.id);
      setReview(null);
      onReview?.(null);
      setDeleting(false);
      setRating(0);
      setText("");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (review === undefined)
    return error ? (
      <p className="rv-error" role="alert">
        {error}
      </p>
    ) : null;

  // Posted: the client's review.
  if (review && !editing)
    return (
      <section className="rv-card" aria-labelledby="rv-mine-title">
        <div className="rv-card-head">
          <h3 id="rv-mine-title">
            {justPosted
              ? `Thanks, ${firstName(r.client_name)}! Your review is live.`
              : "Your review"}
          </h3>
          <span className="rv-verified">Verified inspection</span>
        </div>
        <p className="rv-rating-line">
          <Stars
            value={review.rating}
            size={22}
            label={`You rated ${starsText(review.rating)}`}
          />
          <strong>{RATING_WORDS[review.rating]}</strong>
        </p>
        {review.body && <p className="rv-body">{review.body}</p>}
        <small className="rv-muted">
          Posted {reviewDate(review.created_at)}
          {review.updated_at && review.updated_at !== review.created_at
            ? " · changed " + reviewDate(review.updated_at)
            : ""}{" "}
          · Shown on {inspector}’s public profile as {shownAs}
        </small>
        {review.hidden && (
          <p className="rv-note">
            NiDel has hidden this review from the public profile.
          </p>
        )}
        {review.reply && (
          <div className="rv-reply">
            <strong>Response from {r.inspector_name}</strong>
            <p>{review.reply}</p>
          </div>
        )}
        {error && (
          <p className="rv-error" role="alert">
            {error}
          </p>
        )}
        {canChange(review) ? (
          deleting ? (
            <div className="rv-confirm" role="group" aria-label="Delete review">
              <span>Delete your review? This can’t be undone.</span>
              <button
                type="button"
                className="rv-danger"
                disabled={busy}
                onClick={remove}
              >
                {busy ? "Deleting…" : "Delete review"}
              </button>
              <button
                type="button"
                className="rv-secondary"
                disabled={busy}
                onClick={() => setDeleting(false)}
              >
                Keep it
              </button>
            </div>
          ) : (
            <div className="rv-actions">
              <button type="button" className="rv-secondary" onClick={edit}>
                Edit review
              </button>
              <button
                type="button"
                className="rv-secondary rv-danger-text"
                onClick={() => setDeleting(true)}
              >
                Delete
              </button>
            </div>
          )
        ) : (
          <small className="rv-muted">
            Reviews can be changed for 30 days after posting.
          </small>
        )}
      </section>
    );

  // Not rated yet, and "Maybe later" was chosen.
  if (later && !editing)
    return (
      <p className="rv-later">
        You can rate {inspector} any time from this page.{" "}
        <button type="button" onClick={() => setLater(false)}>
          Rate now
        </button>
      </p>
    );

  // The rating form (new review, or changing one).
  return (
    <form
      className="rv-card rv-form"
      onSubmit={post}
      aria-labelledby="rv-title"
    >
      <div className="rv-card-person">
        <span className="rv-avatar" aria-hidden="true">
          {r.inspector_name
            ?.split(" ")
            .map((x) => x[0])
            .slice(0, 2)
            .join("")}
        </span>
        <div>
          <span className="bk-eyebrow">
            {editing ? "CHANGE YOUR REVIEW" : "ONE LAST STEP"}
          </span>
          <h3 id="rv-title">How was your inspection with {inspector}?</h3>
        </div>
      </div>
      <div className="rv-picker-row">
        <StarPicker
          value={rating}
          onChange={(n) => {
            setRating(n);
            setError("");
          }}
          label="Your rating"
          disabled={busy}
        />
        <strong aria-live="polite">{RATING_WORDS[rating]}</strong>
      </div>
      <label className="rv-comment">
        <span>
          Tell other clients about your experience <em>(optional)</em>
        </span>
        <textarea
          rows={4}
          maxLength={REVIEW_LIMIT}
          value={text}
          disabled={busy}
          placeholder={`What went well? Was the report clear? Was ${inspector} on time?`}
          onChange={(e) => setText(e.target.value)}
        />
        <small>
          <span>
            Shown on {inspector}’s public profile as <strong>{shownAs}</strong>.
            Your address is never shown.
          </span>
          <span>
            {text.length} / {REVIEW_LIMIT}
          </span>
        </small>
      </label>
      {error && (
        <p className="rv-error" role="alert">
          {error}
        </p>
      )}
      <div className="rv-actions">
        <button type="submit" className="rv-primary" disabled={busy || !rating}>
          {busy ? "Posting…" : editing ? "Save changes" : "Post review"}
        </button>
        <button
          type="button"
          className="rv-secondary"
          disabled={busy}
          onClick={() => (editing ? setEditing(false) : setLater(true))}
        >
          {editing ? "Cancel" : "Maybe later"}
        </button>
        <small className="rv-muted">
          You can edit or delete it for 30 days.
        </small>
      </div>
    </form>
  );
}
