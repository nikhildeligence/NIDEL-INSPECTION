import React, { useEffect, useState } from "react";
import { MapPin, Search, ArrowLeft, ArrowRight, Star } from "lucide-react";
import { ProfileAvatar, ProfessionalProfile } from "./PublicProfile.jsx";
import { SERVICES } from "../model/booking-model.js";
import { averageText, reviewsText } from "../../reviews/review-model.js";
import { quietly } from "../../../lib/logger.js";
import "../../reviews/reviews.css";
export default function InspectorDirectory({ api, onBook, onMatch }) {
  const [rows, setRows] = useState([]),
    [query, setQuery] = useState(""),
    [service, setService] = useState(""),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [profile, setProfile] = useState(null),
    // Inspector id -> { average, total } (stars on each card).
    [ratings, setRatings] = useState(new Map());
  useEffect(() => {
    let live = true;
    api
      .directory()
      .then((r) => {
        if (!live) return;
        setRows(r || []);
        api
          .reviewSummaries?.((r || []).map((x) => x.id))
          .then((list) => {
            if (live)
              setRatings(new Map((list || []).map((x) => [x.inspector_id, x])));
          })
          .catch(quietly("loading inspector ratings"));
      })
      .catch((e) => {
        if (live) setError(e.message);
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [api]);
  const q = query.trim().toLowerCase(),
    visible = rows.filter(
      ({ profile: p }) =>
        (!service || p.services?.includes(service)) &&
        (!q ||
          [p.name, p.company, p.city, p.province, ...(p.serviceAreas || [])]
            .join(" ")
            .toLowerCase()
            .includes(q)),
    );
  if (profile)
    return (
      <div className="bk-directory-profile">
        <button onClick={() => setProfile(null)}>
          <ArrowLeft size={16} /> Back to inspectors
        </button>
        <ProfessionalProfile
          record={profile}
          api={api.calendar ? api : undefined}
          onBook={() => onBook(profile)}
        />
      </div>
    );
  return (
    <section className="bk-panel">
      <span className="bk-eyebrow">EXPLORE AT YOUR OWN PACE</span>
      <h2>Meet your next inspector.</h2>
      <p>
        Browse professional profiles, services and availability. Enter your
        property details only when you're ready to request an inspection.
      </p>
      <div className="bk-directory-filters">
        <label className="bk-field">
          <span>Search name, company or location</span>
          <input
            type="search"
            placeholder="e.g. Toronto or an inspector's name"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <label className="bk-field">
          <span>Service (optional)</span>
          <select value={service} onChange={(e) => setService(e.target.value)}>
            <option value="">All inspection services</option>
            {SERVICES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="bk-actions">
        <button onClick={onMatch}>
          <Search size={16} /> Match using my property details
        </button>
        <span>
          {loading
            ? "Loading profiles…"
            : `${visible.length} published inspectors`}
        </span>
      </div>
      {error && (
        <p role="alert" className="bk-error">
          {error}
        </p>
      )}
      <div className="bk-card-grid">
        {visible.map((r) => {
          const p = r.profile;
          return (
            <article className="bk-inspector" key={r.id}>
              <div className="bk-profile-head">
                <ProfileAvatar name={p.name} path={p.photoPath} />
                <div>
                  <h3>{p.name}</h3>
                  <p>{p.company || "Independent inspector"}</p>
                  {ratings.get(r.id) && (
                    <p className="bk-card-rating">
                      <Star size={15} aria-hidden="true" />
                      <strong>
                        {averageText(ratings.get(r.id).average)}
                      </strong>· {reviewsText(ratings.get(r.id).total)}
                    </p>
                  )}
                </div>
              </div>
              <p className="bk-location">
                <MapPin size={15} /> {p.city}, {p.province}
              </p>
              <p className="bk-directory-bio">
                {p.bio || "Explore this inspector’s services and availability."}
              </p>
              <div className="bk-tags">
                <span>{p.years || "0"} years in practice</span>
                <span>
                  {p.availability === "accepting"
                    ? "Accepting requests"
                    : "Bookings paused"}
                </span>
              </div>
              <ul>
                {(p.services || []).slice(0, 3).map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
              {p.services?.length > 3 && (
                <small>+ {p.services.length - 3} more services</small>
              )}
              <div className="bk-actions">
                <button
                  onClick={() => {
                    setProfile(r);
                    window.scrollTo(0, 0);
                  }}
                >
                  View profile
                </button>
                <button
                  className="bk-primary"
                  disabled={p.availability !== "accepting"}
                  onClick={() => onBook(r)}
                >
                  Book with {p.name?.split(" ")[0] || "inspector"}{" "}
                  <ArrowRight size={15} />
                </button>
              </div>
            </article>
          );
        })}
      </div>
      {!loading && !error && !visible.length && (
        <div className="bk-empty">
          <Search />
          <h3>No profiles found</h3>
          <p>
            {rows.length
              ? "Try another name, location or service."
              : "Inspectors appear here after completing and publishing their profile."}
          </p>
        </div>
      )}
    </section>
  );
}
