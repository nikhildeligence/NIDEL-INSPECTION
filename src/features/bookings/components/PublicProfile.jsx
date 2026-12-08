import React, { useEffect, useState } from "react";
import {
  ArrowRight,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Share2,
  Star,
} from "lucide-react";
import { supabase } from "../../../lib/supabase.js";
import "../styles/public-profile.css";
import { uuid } from "../../../lib/uuid.js";
import { quietly } from "../../../lib/logger.js";
import { createReviewService } from "../../reviews/review-service.js";
import ReviewsSection from "../../reviews/ReviewsSection.jsx";
import { averageText, reviewsText } from "../../reviews/review-model.js";
const unwrap = async (promise) => {
  const { data, error } = await promise;
  if (error) throw error;
  return data;
};
// Public profile photos open through links that expire after five minutes.
const PHOTO_LINK_SECONDS = 5 * 60;
export const profileApi = {
  // Reviews and the average rating (supabase/07-inspector-reviews.sql).
  ...createReviewService(supabase),
  calendar: (id, start) =>
    unwrap(
      supabase.rpc("public_inspector_calendar", {
        inspector: id,
        first_day: start,
      }),
    ),
  photo: async (path) =>
    path
      ? (
          await unwrap(
            supabase.storage
              .from("inspector-photos")
              .createSignedUrl(path, PHOTO_LINK_SECONDS),
          )
        ).signedUrl
      : "",
  savePhoto: (path) =>
    unwrap(supabase.rpc("set_inspector_photo", { object_path: path })),
};
export function ProfileAvatar({ name = "Inspector", path, api = profileApi }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    let live = true;
    setUrl("");
    if (path)
      api
        .photo(path)
        .then((u) => {
          if (live) setUrl(u);
        })
        .catch(quietly("loading the profile photo"));
    return () => {
      live = false;
    };
  }, [path, api]);
  return (
    <div className="ip-avatar">
      {url ? (
        <img src={url} alt={`${name}'s profile`} onError={() => setUrl("")} />
      ) : (
        name
          .split(/\s+/)
          .filter(Boolean)
          .slice(0, 2)
          .map((x) => x[0])
          .join("")
      )}
    </div>
  );
}
export function PhotoSettings({ user }) {
  const [path, setPath] = useState(null),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [error, setError] = useState("");
  useEffect(() => {
    unwrap(
      supabase
        .from("inspector_listings")
        .select("photo_path")
        .eq("user_id", user.id)
        .maybeSingle(),
    )
      .then((r) => setPath(r?.photo_path || null))
      .catch(() =>
        setError(
          "Photo settings need the updated supabase/01-bookings.sql migration.",
        ),
      );
  }, [user.id]);
  async function upload(file) {
    if (!file) return;
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const ext = {
        "image/jpeg": "jpg",
        "image/png": "png",
        "image/webp": "webp",
      }[file.type];
      if (!ext || !file.size || file.size > 5 * 1024 * 1024)
        throw Error("Choose a JPG, PNG or WebP image up to 5 MB.");
      const bitmap = await createImageBitmap(file);
      bitmap.close();
      const next = `${user.id}/${uuid()}.${ext}`;
      await unwrap(
        supabase.storage
          .from("inspector-photos")
          .upload(next, file, { contentType: file.type, upsert: false }),
      );
      await profileApi.savePhoto(next);
      setPath(next);
      setMessage("Profile photo saved. It appears on your published profile.");
    } catch (e) {
      setError(e.message || "Photo upload failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="bk-panel bk-root ip-photo-settings">
      <h2>Profile photo</h2>
      <div className="ip-photo-row">
        <ProfileAvatar name={user.name} path={path} />
        <div>
          <p>Help clients recognise you with a clear, professional headshot.</p>
          <p className="ip-muted">
            JPG, PNG or WebP · Up to 5 MB. Your published profile displays this
            photo. Existing image links expire within five minutes after removal
            or unpublishing. Without a photo, we show your initials.
          </p>
          <label className="ip-upload">
            {busy ? "Saving…" : "Upload profile photo"}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={busy}
              onChange={(e) => {
                upload(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
          {path && (
            <button
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError("");
                try {
                  await profileApi.savePhoto(null);
                  setPath(null);
                  setMessage("Photo removed. Your initials are now shown.");
                } catch (e) {
                  setError(e.message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              Remove photo
            </button>
          )}
        </div>
      </div>
      {error && (
        <p role="alert" className="bk-error">
          {error}
        </p>
      )}
      <p role="status">{message}</p>
    </section>
  );
}
const key = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export function AvailabilityCalendar({ id, timezone, api = profileApi }) {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone || "America/Toronto",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const [month, setMonth] = useState(() => new Date(today + "T12:00:00")),
    [days, setDays] = useState([]),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [selected, setSelected] = useState(null);
  const start = key(new Date(month.getFullYear(), month.getMonth(), 1));
  useEffect(() => {
    let live = true;
    setLoading(true);
    setError("");
    setDays([]);
    setSelected(null);
    api
      .calendar(id, start)
      .then((rows) => {
        if (live) setDays(rows || []);
      })
      .catch(() => {
        if (live)
          setError(
            "Live availability is unavailable. Please check again or ask for a time when booking.",
          );
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [id, start, api]);
  const count = new Date(
      month.getFullYear(),
      month.getMonth() + 1,
      0,
    ).getDate(),
    offset = (new Date(start + "T12:00:00").getDay() + 6) % 7;
  const captions = {
    available: "Available",
    limited: "Partly booked",
    booked: "Fully booked",
    unavailable: "Unavailable",
  };
  return (
    <section className="ip-card ip-calendar">
      <div className="ip-section-title">
        <CalendarDays size={21} />
        <h2>Availability</h2>
      </div>
      <p className="ip-muted">
        Times shown in {timezone || "America/Toronto"}.
      </p>
      <div className="ip-month">
        <button
          aria-label="Previous month"
          disabled={start.slice(0, 7) <= today.slice(0, 7)}
          onClick={() =>
            setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))
          }
        >
          <ChevronLeft size={18} />
        </button>
        <strong>
          {month.toLocaleDateString("en-CA", {
            month: "long",
            year: "numeric",
          })}
        </strong>
        <button
          aria-label="Next month"
          disabled={new Date(start) > new Date(Date.now() + 300 * 86400000)}
          onClick={() =>
            setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))
          }
        >
          <ChevronRight size={18} />
        </button>
      </div>
      <div className="ip-calendar-grid">
        {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((d) => (
          <small key={d}>{d}</small>
        ))}
        {Array.from({ length: offset }, (_, i) => (
          <span key={"blank" + i} />
        ))}
        {Array.from({ length: count }, (_, i) => {
          const date = key(
              new Date(month.getFullYear(), month.getMonth(), i + 1),
            ),
            row = days.find((d) => d.day === date),
            status = row?.status || "unknown";
          return (
            <button
              key={date}
              disabled={!row || loading}
              className={`ip-day ${status} ${selected?.day === date ? "selected" : ""}`}
              aria-label={`${date}: ${captions[status] || "Not available to view"}`}
              aria-pressed={selected?.day === date}
              onClick={() => setSelected(row)}
            >
              <span>{i + 1}</span>
              <i />
            </button>
          );
        })}
      </div>
      <div className="ip-legend">
        {Object.entries(captions).map(([s, label]) => (
          <span key={s}>
            <i className={s} />
            {label}
          </span>
        ))}
      </div>
      <p role="status" className="ip-calendar-note">
        {loading
          ? "Checking live availability…"
          : error ||
            (selected
              ? `${selected.day} · ${captions[selected.status]}`
              : "Select a day to see its status.")}
      </p>
      <p className="ip-muted">
        Available means there is an opening of at least 30 minutes. Your
        inspection duration, travel buffer and final appointment are checked
        during booking.
      </p>
    </section>
  );
}
export function ProfessionalProfile({ record, api = profileApi, onBook }) {
  const p = record.profile,
    [share, setShare] = useState(""),
    // { average, total, stars }; null while loading or when reviews are not set up.
    [rating, setRating] = useState(null);
  useEffect(() => {
    let live = true;
    setRating(null);
    api
      .reviewSummaries?.([record.id])
      .then((rows) => {
        if (live)
          setRating(
            rows?.find((x) => x.inspector_id === record.id) || {
              average: 0,
              total: 0,
              stars: [0, 0, 0, 0, 0],
            },
          );
      })
      .catch(quietly("loading the inspector's rating"));
    return () => {
      live = false;
    };
  }, [record.id, api]);
  const rated = rating?.total > 0;
  useEffect(() => {
    const previous = document.title;
    document.title = `${p.name} | ${p.company || "Inspector"} | NIDEL INSPECT`;
    return () => {
      document.title = previous;
    };
  }, [p.name, p.company]);
  const booking =
    "/dashboard/client?inspector=" + encodeURIComponent(record.id);
  return (
    <div className="ip-page">
      <nav className="ip-nav">
        <a href="/" className="ip-brand">
          NIDEL <span>INSPECT</span>
        </a>
        <button
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(
                location.origin +
                  "/inspectors/" +
                  encodeURIComponent(record.id),
              );
              setShare("Profile link copied");
            } catch {
              setShare(
                "Profile link: " +
                  location.origin +
                  "/inspectors/" +
                  encodeURIComponent(record.id),
              );
            }
          }}
        >
          <Share2 size={16} /> Share profile
        </button>
      </nav>
      <main className="ip-shell">
        <header className="ip-hero">
          <div className="ip-cover">
            <span>MEET YOUR INSPECTOR</span>
            <span>Property insights. Confident decisions.</span>
          </div>
          <div className="ip-identity">
            <ProfileAvatar name={p.name} path={p.photoPath} api={api} />
            <div className="ip-heading">
              <span className="ip-eyebrow">
                {p.company || "Independent inspector"}
              </span>
              <h1>{p.name}</h1>
              <p>
                <MapPin size={17} />
                {p.city}, {p.province}
                {rating && (
                  <a
                    href="#reviews"
                    className={"ip-rating" + (rated ? "" : " is-new")}
                  >
                    {rated && (
                      <>
                        <Star size={17} aria-hidden="true" />
                        <strong>{averageText(rating.average)}</strong>
                      </>
                    )}
                    <span>
                      {rated ? reviewsText(rating.total) : "No reviews yet"}
                    </span>
                  </a>
                )}
              </p>
            </div>
            <div className="ip-identity-actions">
              <span
                className={
                  "ip-status " +
                  (p.availability === "accepting" ? "" : "paused")
                }
              >
                <i />
                {p.availability === "accepting"
                  ? "Accepting requests"
                  : "Bookings paused"}
              </span>
              {rated && (
                <a href="#reviews" className="ip-reviews-button">
                  <Star size={16} aria-hidden="true" /> Reviews ({rating.total})
                </a>
              )}
            </div>
          </div>
          <div className={"ip-facts" + (rated ? " has-rating" : "")}>
            <div>
              <strong>{p.years || "Not listed"}</strong>
              <span>Years in practice</span>
            </div>
            <div>
              <strong>
                {p.turnaround
                  ? `${p.turnaround} business days`
                  : "Ask inspector"}
              </strong>
              <span>Report turnaround</span>
            </div>
            <div>
              <strong>{(p.languages || []).join(", ") || "Not listed"}</strong>
              <span>Languages spoken</span>
            </div>
            {rated && (
              <div>
                <strong>{averageText(rating.average)} out of 5</strong>
                <span>
                  From{" "}
                  {rating.total === 1
                    ? "1 verified inspection"
                    : `${rating.total} verified inspections`}
                </span>
              </div>
            )}
          </div>
        </header>
        <p role="status" className="ip-share-status">
          {share}
        </p>
        <div className="ip-layout">
          <div className="ip-main">
            <section className="ip-card">
              <span className="ip-eyebrow">A little introduction</span>
              <h2>About {p.name?.split(" ")[0] || "your inspector"}</h2>
              <p className="ip-bio">
                {p.bio ||
                  "Contact this inspector to learn more about their approach."}
              </p>
            </section>
            <section className="ip-card">
              <h2>Services & pricing</h2>
              <p className="ip-muted">
                Choose a general inspection, specific services, or a combination
                when requesting a booking.
              </p>
              <div className="ip-services">
                {(p.services || []).map((s) => {
                  const price = p.pricing?.[s];
                  return (
                    <div className="ip-service" key={s}>
                      <div className="ip-service-icon">
                        <Check size={18} />
                      </div>
                      <div>
                        <h3>{s}</h3>
                        <p>
                          {p.experience?.[s]
                            ? `${p.experience[s]} · Inspector-reported experience`
                            : "Ask about experience with this service"}
                        </p>
                      </div>
                      <strong>
                        {price?.mode === "fixed" && Number(price.base) > 0
                          ? `$${Number(price.base).toLocaleString("en-CA")} CAD`
                          : price?.mode === "area" && Number(price.base) > 0
                            ? `From $${Number(price.base).toLocaleString("en-CA")} CAD`
                            : "Request a quote"}
                      </strong>
                    </div>
                  );
                })}
              </div>
              <p className="ip-muted">
                Listed prices are estimates. Property details, selected services
                and any additional fees are confirmed in your proposal.
              </p>
            </section>
            <section className="ip-card">
              <h2>Where & what I inspect</h2>
              <h3>Service areas</h3>
              <div className="ip-tags">
                {[...new Set([p.city, ...(p.serviceAreas || [])])]
                  .filter(Boolean)
                  .map((s) => (
                    <span key={s}>
                      <MapPin size={14} />
                      {s}
                    </span>
                  ))}
              </div>
              <h3>Property types</h3>
              <div className="ip-tags">
                {(p.propertyTypes || []).map((s) => (
                  <span key={s}>{s}</span>
                ))}
              </div>
            </section>
            {/* Reviews come last, after everything the inspector wrote. */}
            {rating && (
              <ReviewsSection
                inspectorId={record.id}
                name={p.name}
                summary={rating}
                api={api}
              />
            )}
            <p className="ip-disclosure">
              Professional details are supplied by the inspector. NIDEL does not
              independently verify qualifications through this profile.
            </p>
          </div>
          <aside>
            <section className="ip-card ip-booking">
              <span className="ip-eyebrow">Your next step</span>
              <h2>Let's plan your inspection.</h2>
              {rated && (
                <span className="ip-booking-rating">
                  <Star size={16} aria-hidden="true" />
                  <strong>{averageText(rating.average)}</strong> ·{" "}
                  {rating.total === 1
                    ? "1 verified review"
                    : `${rating.total} verified reviews`}
                </span>
              )}
              <p>
                Select your services and property details, then request a time
                that works for you.
              </p>
              {p.availability === "accepting" ? (
                <a
                  className="ip-cta"
                  href={booking}
                  onClick={
                    onBook
                      ? (e) => {
                          e.preventDefault();
                          onBook();
                        }
                      : undefined
                  }
                >
                  Request an inspection <ArrowRight size={18} />
                </a>
              ) : (
                <p className="ip-paused">
                  This inspector is not accepting new requests right now.
                </p>
              )}
              <small>
                A request is confirmed after the proposal is accepted.
              </small>
            </section>
            <AvailabilityCalendar
              id={record.id}
              timezone={p.timezone}
              api={api}
            />
          </aside>
        </div>
      </main>
      <footer className="ip-footer">
        NIDEL INSPECT <span>Clear information. A confident next step.</span>
      </footer>
    </div>
  );
}
