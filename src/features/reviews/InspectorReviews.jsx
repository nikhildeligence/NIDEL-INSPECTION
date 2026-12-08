/*
INSPECTOR REVIEWS PAGE (/inspector/reviews): every review about the
inspector, the average, and which ones still wait for a reply. The inspector
can reply in public (and change the reply) or report a review that breaks the
rules. Inspectors can't change, hide or delete reviews.
*/
import "./reviews.css";
import React, { useEffect, useState } from "react";
import { Flag, MessageSquare, Star } from "lucide-react";
import { Stars } from "./Stars.jsx";
import {
  REPLY_LIMIT,
  averageText,
  reviewDate,
  summarize,
} from "./review-model.js";

export const waitingForReply = (reviews) =>
  (reviews || []).filter((r) => !r.reply && !r.hidden).length;

export default function InspectorReviews({ api, onChange }) {
  const [reviews, setReviews] = useState(null),
    [error, setError] = useState(""),
    [open, setOpen] = useState(null), // { id, kind: "reply" | "report" }
    [draft, setDraft] = useState(""),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");

  useEffect(() => {
    let live = true;
    api
      .inspectorReviews()
      .then((list) => live && setReviews(list || []))
      .catch((e) => {
        if (!live) return;
        setError(e.message);
        setReviews([]);
      });
    return () => {
      live = false;
    };
  }, [api]);

  function start(review, kind) {
    setOpen({ id: review.id, kind });
    setDraft(kind === "reply" ? review.reply || "" : "");
    setError("");
    setNotice("");
  }

  async function send(review) {
    setBusy(true);
    setError("");
    try {
      const next =
        open.kind === "reply"
          ? await api.replyToReview(review.id, draft)
          : await api.reportReview(review.id, draft);
      const list = reviews.map((r) =>
        r.id === review.id ? { ...r, ...next } : r,
      );
      setReviews(list);
      onChange?.(list);
      setNotice(
        open.kind === "reply"
          ? next.reply
            ? "Reply posted. It shows under the review on your public profile."
            : "Reply removed."
          : "Thanks. NiDel will look at this review. It stays visible until then.",
      );
      setOpen(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (reviews === null) return <p role="status">Loading your reviews…</p>;
  const { average, total } = summarize(reviews);
  const waiting = waitingForReply(reviews);
  const thisMonth = reviews.filter(
    (r) => Date.now() - Date.parse(r.created_at) < 30 * 24 * 60 * 60 * 1000,
  ).length;

  return (
    <div className="rv-inspector">
      <div className="rv-stats">
        <div>
          <span>Average rating</span>
          <strong>
            {total ? averageText(average) : "—"}
            {total > 0 && <Star size={20} aria-hidden="true" />}
          </strong>
          <small>{total ? "out of 5" : "No reviews yet"}</small>
        </div>
        <div>
          <span>Verified reviews</span>
          <strong>{total}</strong>
          <small>{thisMonth} in the last 30 days</small>
        </div>
        <div>
          <span>Waiting for your reply</span>
          <strong>{waiting}</strong>
          <small>Replies show under the review</small>
        </div>
      </div>
      {error && (
        <p className="rv-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="rv-notice" role="status">
          {notice}
        </p>
      )}
      <section className="rv-inspector-list" aria-label="Your reviews">
        {!reviews.length && !error && (
          <div className="rv-empty-panel">
            <Star size={26} aria-hidden="true" />
            <strong>No reviews yet</strong>
            <p>
              After a client confirms everything is OK, they can rate you. Their
              review shows here and on your public profile.
            </p>
          </div>
        )}
        {reviews.map((r) => {
          const editing = open?.id === r.id;
          return (
            <article key={r.id}>
              <div className="rv-list-head">
                <span className="rv-who">
                  <strong>
                    {[r.reviewer_name, r.reviewer_city]
                      .filter(Boolean)
                      .join(", ")}
                  </strong>
                  <small>
                    {[r.address, r.service, reviewDate(r.created_at)]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                </span>
                <span className="rv-chips">
                  {r.hidden && (
                    <span className="rv-chip is-hidden">Hidden by NiDel</span>
                  )}
                  {r.reported_at && !r.hidden && (
                    <span className="rv-chip">Reported to NiDel</span>
                  )}
                  {!r.reply && !r.hidden && (
                    <span className="rv-chip is-new">New · needs reply</span>
                  )}
                </span>
              </div>
              <Stars
                value={r.rating}
                size={17}
                label={`${r.rating} out of 5 stars`}
              />
              {r.body && <p className="rv-body">{r.body}</p>}
              {r.reply && !(editing && open.kind === "reply") && (
                <div className="rv-reply">
                  <strong>Your public reply</strong>
                  <p>{r.reply}</p>
                </div>
              )}
              {editing ? (
                <div className="rv-respond">
                  <label>
                    <span>
                      {open.kind === "reply"
                        ? "Your public reply"
                        : "Why should NiDel look at this review?"}
                    </span>
                    <textarea
                      rows={3}
                      maxLength={open.kind === "reply" ? REPLY_LIMIT : 500}
                      value={draft}
                      disabled={busy}
                      placeholder={
                        open.kind === "reply"
                          ? "Thank the client, or explain what you changed."
                          : "For example: wrong inspector, abusive words, or private details."
                      }
                      onChange={(e) => setDraft(e.target.value)}
                    />
                    <small>
                      {open.kind === "reply"
                        ? "Shown on your public profile under the review."
                        : "Only NiDel sees this. The review stays visible until NiDel decides."}
                    </small>
                  </label>
                  <div className="rv-actions">
                    <button
                      type="button"
                      className="rv-primary"
                      disabled={
                        busy ||
                        (open.kind === "report"
                          ? draft.trim().length < 5
                          : !draft.trim() && !r.reply)
                      }
                      onClick={() => send(r)}
                    >
                      {busy
                        ? "Sending…"
                        : open.kind === "reply"
                          ? r.reply && !draft.trim()
                            ? "Remove reply"
                            : "Post reply"
                          : "Send report"}
                    </button>
                    <button
                      type="button"
                      className="rv-secondary"
                      disabled={busy}
                      onClick={() => setOpen(null)}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rv-actions">
                  <button
                    type="button"
                    className="rv-secondary"
                    onClick={() => start(r, "reply")}
                  >
                    <MessageSquare size={15} aria-hidden="true" />
                    {r.reply ? "Edit reply" : "Reply"}
                  </button>
                  {!r.reported_at && !r.hidden && (
                    <button
                      type="button"
                      className="rv-link"
                      onClick={() => start(r, "report")}
                    >
                      <Flag size={14} aria-hidden="true" /> Report review
                    </button>
                  )}
                </div>
              )}
            </article>
          );
        })}
      </section>
    </div>
  );
}
