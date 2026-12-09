/*
BOOKING INBOX: the list of requests and appointments for a client or an
inspector, with filters and the selected request's details.
*/
import "../styles/bookings.css";
import React, { useEffect, useState } from "react";
import { ArrowRight, CalendarDays, Star } from "lucide-react";
import {
  badgeFor,
  formatTime,
  INBOX_FILTERS,
  inFilter,
} from "../model/booking-model.js";
import { bookingError } from "../services/booking-service.js";
import { Badge, ErrorNotice } from "./ui.jsx";
import RequestDetail from "./RequestDetail.jsx";
import { service } from "../services/api.js";
import { Stars } from "../../reviews/Stars.jsx";
import { firstName, starsText } from "../../reviews/review-model.js";

export default function BookingInbox({ user, api = service, onFindAnother }) {
  const [rows, setRows] = useState([]),
    // Client: request id -> stars given (null while reviews are unavailable).
    [ratings, setRatings] = useState(null),
    [selected, setSelected] = useState(""),
    [filter, setFilter] = useState("all"),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true);
  async function load() {
    setLoading(true);
    setError("");
    try {
      const [list, reviews] = await Promise.all([
        api.list(),
        user.role !== "inspector" && api.myReviews
          ? api.myReviews().catch(() => null)
          : null,
      ]);
      setRows(list);
      setRatings(
        reviews ? new Map(reviews.map((v) => [v.request_id, v.rating])) : null,
      );
    } catch (e) {
      setError(bookingError(e));
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload only when the account or data source changes
  }, [api, user.id]);
  // After "Everything is OK" a client's inspection is "Review pending" or "Reviewed".
  const shown = ratings
      ? rows.map((r) =>
          r.status === "completed" && r.client_done_at
            ? { ...r, my_review_rating: ratings.get(r.id) ?? null }
            : r,
        )
      : rows,
    active = shown.filter((r) => inFilter(r, "active")),
    visible = shown.filter((r) => inFilter(r, filter)),
    filters = INBOX_FILTERS[
      user.role === "inspector" ? "inspector" : "client"
    ].filter(([f]) => f !== "review_pending" || ratings);
  return (
    <div className="bk-root">
      <div className="bk-facts">
        <div>
          <small>Active inspections</small>
          <strong>{loading || error ? "—" : active.length}</strong>
        </div>
        <div>
          <small>Confirmed appointments</small>
          <strong>
            {loading || error
              ? "—"
              : rows.filter((r) => r.status === "confirmed").length}
          </strong>
        </div>
        <div>
          <small>Delivered reports</small>
          <strong>
            {loading || error
              ? "—"
              : rows.filter((r) => r.status === "completed").length}
          </strong>
        </div>
      </div>
      <section className="bk-panel">
        <header>
          <div>
            <h2>
              {user.role === "inspector"
                ? "Requests & appointments"
                : "Your inspections"}
            </h2>
            <p>
              {user.role === "inspector"
                ? "Details, updates and reports in one place."
                : "Details, updates, reports and reviews in one place."}
            </p>
          </div>
          <button disabled={loading} onClick={load}>
            Refresh
          </button>
        </header>
        <ErrorNotice error={error} />
        <div className="bk-actions">
          {filters.map(([f, label]) => {
            // Inspectors see how many delivered reports are in each review step.
            const count = [
              "questions",
              "waiting",
              "all_done",
              "review_pending",
            ].includes(f)
              ? shown.filter((r) => inFilter(r, f)).length
              : 0;
            return (
              <button
                key={f}
                aria-pressed={f === filter}
                onClick={() => setFilter(f)}
              >
                {label}
                {count > 0 && (
                  <span
                    className={
                      "bk-filter-count" + (f === "questions" ? " is-alert" : "")
                    }
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        {loading ? (
          <p role="status">Loading inspections…</p>
        ) : visible.length ? (
          visible.map((r) => {
            // Once confirmed, an inspection opens on its own page (inspector and client).
            const separatePage =
              api === service &&
              (["confirmed", "in_progress", "completed"].includes(r.status) ||
                r.prior_status === "confirmed");
            const Row = separatePage ? "a" : "button";
            const badge = badgeFor(r, user.id);
            return (
              <React.Fragment key={r.id}>
                <Row
                  href={
                    separatePage
                      ? (user.role === "inspector"
                          ? "/inspector/inspections/"
                          : "/client/inspections/") + r.id
                      : undefined
                  }
                  className={
                    "bk-request " + (selected === r.id ? "selected" : "")
                  }
                  key={r.id}
                  onClick={
                    separatePage
                      ? undefined
                      : () => setSelected(selected === r.id ? "" : r.id)
                  }
                >
                  <span>
                    <strong>{r.details.address}</strong>
                    <small>
                      {user.role === "inspector"
                        ? r.client_name
                        : r.inspector_name}{" "}
                      · {formatTime(r.starts_at, r.timezone)} ({r.timezone})
                      {r.report_number && " · Report no. " + r.report_number}
                    </small>
                  </span>
                  {badge.key === "review_pending" && (
                    <span className="rv-rate-cta">
                      <Star size={14} aria-hidden="true" /> Rate{" "}
                      {firstName(r.inspector_name)}
                    </span>
                  )}
                  {badge.key === "reviewed" && (
                    <Stars
                      value={r.my_review_rating}
                      size={15}
                      label={`You rated ${starsText(r.my_review_rating)}`}
                    />
                  )}
                  <Badge status={badge.key} label={badge.label} />
                  <ArrowRight size={18} />
                </Row>
                {r.status === "declined" &&
                  r.client_id === user.id &&
                  onFindAnother && (
                    <div className="bk-rebook-action">
                      <button onClick={() => onFindAnother(r)}>
                        Find another inspector
                      </button>
                    </div>
                  )}
              </React.Fragment>
            );
          })
        ) : (
          !error && (
            <div className="bk-empty">
              <CalendarDays size={32} />
              <h3>No inspections here yet.</h3>
              <p>
                {user.role === "inspector"
                  ? "Publish your profile to receive requests from clients."
                  : "Find an inspector to start your first booking."}
              </p>
            </div>
          )
        )}
        <small>
          Showing your latest 100 requests. Refresh to check for new responses.
        </small>
      </section>
      {shown.find((r) => r.id === selected) && (
        <RequestDetail
          key={selected}
          request={shown.find((r) => r.id === selected)}
          user={user}
          api={api}
          onChange={(next) =>
            setRows(rows.map((r) => (r.id === next.id ? next : r)))
          }
        />
      )}
    </div>
  );
}
