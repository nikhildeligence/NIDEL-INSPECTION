import BookingInbox from "../bookings/components/BookingInbox.jsx";
import ListingSettings from "../bookings/components/ListingSettings.jsx";
import EmailAlertSettings from "../notifications/EmailAlertSettings.jsx";
import { previewAlertService } from "../notifications/alert-groups.js";
import React, { useEffect, useRef, useState } from "react";
import {
  House,
  LayoutDashboard,
  Settings,
  CalendarDays,
  FileText,
  ShieldCheck,
  SlidersHorizontal,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  Pencil,
  Check,
  Bell,
  CreditCard,
  LockKeyhole,
  Leaf,
  CircleHelp,
  Star,
} from "lucide-react";
import {
  inspectorService,
  profileError,
} from "../inspector-profile/inspector-service.js";
import {
  blankProfile,
  hydrateProfile,
  completion,
  validateStep,
  DAYS,
  ZONES,
} from "../inspector-profile/inspector-model.js";
import { supabase } from "../../lib/supabase.js";
import TopMenus from "../top-menus/TopMenus.jsx";
import { service as bookingService } from "../bookings/services/api.js";
import InspectorReviews, {
  waitingForReply,
} from "../reviews/InspectorReviews.jsx";
import {
  previewReviewService,
  sampleReviews,
} from "../reviews/review-service.js";
import { quietly } from "../../lib/logger.js";
import {
  availabilityOn,
  calendarDays,
  credentialReminders,
  dateKey,
} from "./workspace-model.js";
import "./inspector-workspace.css";

// Development preview (/dev/inspector-settings): email choices kept in memory.
const previewAlerts = previewAlertService();
// Sample reviews for the design preview, kept in memory.
const previewReviews = previewReviewService({ seed: sampleReviews("preview") });
function Panel({ title, icon: Icon, action, children, className = "" }) {
  return (
    <section className={`iw-panel ${className}`}>
      <header>
        <h2>
          {Icon && <Icon size={19} />}
          {title}
        </h2>
        {action}
      </header>
      {children}
    </section>
  );
}
function Calendar({ data, today }) {
  const [month, setMonth] = useState(() => today.slice(0, 7)),
    [selected, setSelected] = useState(today);
  const [year, m] = month.split("-").map(Number);
  function move(delta) {
    const d = new Date(Date.UTC(year, m - 1 + delta, 1));
    setMonth(d.toISOString().slice(0, 7));
  }
  const state = availabilityOn(data, selected);
  return (
    <Panel title="Your calendar" icon={CalendarDays}>
      <div className="iw-month">
        <strong>
          {new Intl.DateTimeFormat("en-CA", {
            month: "long",
            year: "numeric",
            timeZone: "UTC",
          }).format(new Date(Date.UTC(year, m - 1, 1)))}
        </strong>
        <div>
          <button aria-label="Previous month" onClick={() => move(-1)}>
            <ChevronLeft size={17} />
          </button>
          <button
            onClick={() => {
              setMonth(today.slice(0, 7));
              setSelected(today);
            }}
          >
            Today
          </button>
          <button aria-label="Next month" onClick={() => move(1)}>
            <ChevronRight size={17} />
          </button>
        </div>
      </div>
      <div className="iw-calendar">
        <div className="iw-weekdays">
          {["M", "T", "W", "T", "F", "S", "S"].map((x, i) => (
            <span key={i}>{x}</span>
          ))}
        </div>
        <div className="iw-days">
          {calendarDays(year, m - 1).map((day) => {
            const state = availabilityOn(data, day.key);
            return (
              <button
                key={day.key}
                aria-label={`${day.key}, ${state.label}${day.key === today ? ", today" : ""}`}
                aria-pressed={selected === day.key}
                className={`${day.current ? "" : "outside"} ${state.kind} ${selected === day.key ? "selected" : ""} ${day.key === today ? "today" : ""}`}
                onClick={() => setSelected(day.key)}
              >
                {day.number}
              </button>
            );
          })}
        </div>
      </div>
      <div className="iw-legend">
        <span>
          <i />
          Working day
        </span>
        <span>
          <i />
          Time off
        </span>
      </div>
      <div className="iw-selected">
        <span>{selected}</span>
        <strong>{state.label}</strong>
        <p>{state.detail}</p>
        <small>{data.timezone} · Availability only</small>
      </div>
    </Panel>
  );
}
function PasswordForm({ preview }) {
  const [open, setOpen] = useState(false),
    [message, setMessage] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    setError("");
    setMessage("");
    const f = new FormData(e.currentTarget);
    if (f.get("password") !== f.get("confirm")) {
      setError("Your passwords do not match.");
      return;
    }
    if (preview) {
      setMessage("Preview only. No password was changed.");
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({
        password: f.get("password"),
      });
      if (error) throw error;
      setOpen(false);
      setMessage("Your password has been updated.");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Panel title="Security" icon={LockKeyhole}>
      <p>Update the password for your signed-in account.</p>
      {!open ? (
        <button
          className="iw-secondary"
          onClick={() => {
            setOpen(true);
            setMessage("");
          }}
        >
          Change password
        </button>
      ) : (
        <form onSubmit={submit}>
          <fieldset disabled={busy} className="iw-password">
            <label>
              New password
              <input
                autoFocus
                name="password"
                type="password"
                autoComplete="new-password"
                required
                minLength={10}
                maxLength={128}
              />
            </label>
            <label>
              Confirm password
              <input
                name="confirm"
                type="password"
                autoComplete="new-password"
                required
                minLength={10}
                maxLength={128}
              />
            </label>
            <small>
              At least 10 characters. If Supabase asks you to sign in again, log
              out and log back in before changing it.
            </small>
            <div className="iw-actions">
              <button className="iw-primary">
                {busy ? "Updating…" : "Update password"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  setError("");
                }}
              >
                Cancel
              </button>
            </div>
          </fieldset>
        </form>
      )}
      {error && (
        <p role="alert" className="iw-error">
          {error}
        </p>
      )}
      {message && <p role="status">{message}</p>}
    </Panel>
  );
}

// Read and write the existing profile row; optimistic version checks prevent overwriting another tab.
export default function InspectorWorkspace({
  user,
  navigate,
  logout,
  settings = false,
  reviews = false,
  gate = false,
  preview = false,
}) {
  const [row, setRow] = useState(null),
    [data, setData] = useState(() => blankProfile(user)),
    [loading, setLoading] = useState(true),
    [loadFailed, setLoadFailed] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [dirty, setDirty] = useState(false),
    [away, setAway] = useState({ from: "", to: "", reason: "" });
  const saving = useRef(false);
  const base = preview ? "/dev/inspector-" : "/inspector/";
  const dashboard = preview
    ? "/dev/inspector-dashboard"
    : "/dashboard/inspector";
  const edit = (step = 0) => navigate(`${base}profile?step=${step}`);
  async function load() {
    setLoading(true);
    setError("");
    try {
      let saved;
      if (preview) {
        const draft = blankProfile(user);
        draft.city = "Toronto";
        draft.province = "Ontario";
        draft.schedule.Monday.enabled = true;
        draft.schedule.Tuesday.enabled = true;
        draft.schedule.Wednesday.enabled = true;
        draft.schedule.Thursday.enabled = true;
        draft.schedule.Friday.enabled = true;
        saved = { data: draft, status: "draft", version: 0 };
      } else saved = await inspectorService.load(user.id);
      if (gate) {
        navigate(
          saved?.status === "complete" ? dashboard : "/inspector/profile",
          true,
        );
        return;
      }
      setRow(saved);
      setLoadFailed(false);
      setData(hydrateProfile(saved?.data, user));
      setDirty(false);
    } catch (e) {
      setError(profileError(e));
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload only when the inspector or entry mode changes
  }, [user.id, gate]);
  useEffect(() => {
    function warn(e) {
      if (dirty) {
        e.preventDefault();
        e.returnValue = "";
      }
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  // Reviews page and the "waiting for your reply" count beside Reviews.
  const reviewApi = preview ? previewReviews : bookingService;
  const [waiting, setWaiting] = useState(0);
  useEffect(() => {
    let live = true;
    reviewApi
      .inspectorReviews()
      .then((list) => live && setWaiting(waitingForReply(list)))
      .catch(quietly("loading reviews"));
    return () => {
      live = false;
    };
  }, [reviewApi]);
  // Log out from the profile menu (asks first if settings are unsaved).
  async function signOut() {
    if (dirty && !window.confirm("Discard unsaved changes and log out?"))
      return;
    try {
      await logout();
    } catch (e) {
      setError(e.message);
    }
  }
  function leave(to) {
    if (saving.current) return;
    if (dirty && !window.confirm("Discard your unsaved settings changes?"))
      return;
    if (dirty) setData(hydrateProfile(row?.data, user));
    setDirty(false);
    setError("");
    setNotice("");
    navigate(to);
  }
  function update(key, value) {
    setData((d) => ({ ...d, [key]: value }));
    setDirty(true);
    setNotice("");
  }
  async function persist(next = data) {
    if (saving.current) return;
    const errors = validateStep(next, 3);
    if (errors.length) {
      setError(errors.join(" "));
      return;
    }
    saving.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (preview) {
        setData(next);
        setRow((previous) => ({ ...previous, data: next }));
        setDirty(false);
        setNotice(
          "Preview only. Changes are kept on this screen until you leave or reload.",
        );
        return;
      }
      const saved = await inspectorService.save(
        user.id,
        next,
        row?.version || 0,
        row?.status === "complete",
      );
      setRow(saved);
      setData(hydrateProfile(saved.data, user));
      setDirty(false);
      setNotice("Settings saved to your profile.");
    } catch (e) {
      setError(profileError(e));
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  const today = dateKey(new Date(), data.timezone),
    reminders = credentialReminders(data, today),
    pct = completion(data);
  if (loading)
    return (
      <div className="auth-loading" role="status">
        Opening your inspector workspace…
      </div>
    );
  if (loadFailed)
    return (
      <div className="auth-loading">
        <h1>We couldn’t load your profile.</h1>
        <p role="alert">{error}</p>
        <button onClick={load}>Try again</button>
        <button onClick={() => navigate("/inspector/profile")}>
          Open profile setup
        </button>
      </div>
    );
  return (
    <div className="iw-app">
      <aside className="iw-sidebar" aria-label="Workspace menu">
        <a className="brand" href="/">
          <span className="brand-icon">
            <House size={26} />
          </span>
          <span>
            NIDEL<span className="brand-sub">INSPECT</span>
          </span>
        </a>
        <span className="iw-workspace-label">INSPECTOR WORKSPACE</span>
        <nav aria-label="Workspace">
          <button
            className={!settings && !reviews ? "active" : ""}
            onClick={() => leave(dashboard)}
          >
            <LayoutDashboard size={19} />
            Overview
          </button>
          <button
            className={reviews ? "active" : ""}
            onClick={() => leave(`${base}reviews`)}
          >
            <Star size={19} />
            Reviews
            {waiting > 0 && (
              <span
                className="iw-nav-count"
                aria-label={`${waiting} waiting for your reply`}
              >
                {waiting}
              </span>
            )}
          </button>
          <button
            className={settings ? "active" : ""}
            onClick={() => leave(`${base}settings`)}
          >
            <Settings size={19} />
            Settings
          </button>
          <button
            onClick={() => {
              if (
                !dirty ||
                window.confirm("Discard your unsaved settings changes?")
              )
                edit();
            }}
          >
            <ShieldCheck size={19} />
            Professional profile
          </button>
        </nav>
        <div className="iw-sidebar-bottom">
          <Leaf size={24} />
          <p>
            A little organisation.
            <br />
            <strong>A clearer day ahead.</strong>
          </p>
        </div>
      </aside>
      <div className="iw-body">
        <header className="iw-topbar">
          <span>
            {settings
              ? "Workspace / Settings"
              : reviews
                ? "Workspace / Reviews"
                : "Workspace / Overview"}
          </span>
          <div>
            <span className="iw-role">Inspector</span>
            <TopMenus
              user={user}
              name={data.name || user.name}
              role="inspector"
              preview={preview}
              onLogout={signOut}
              avatar={
                <span className="iw-avatar">
                  {(data.name || user.name || "I")
                    .split(" ")
                    .map((x) => x[0])
                    .slice(0, 2)
                    .join("")}
                </span>
              }
            />
          </div>
        </header>
        <main className="iw-main">
          {preview && (
            <p className="iw-banner">
              Design preview · Sample profile only. No bookings, uploads or
              account changes are made.
            </p>
          )}
          <div className="iw-heading">
            <div>
              <span className="eyebrow">
                {settings
                  ? "MAKE ROOM FOR THE WAY YOU WORK"
                  : reviews
                    ? "WHAT CLIENTS SAY"
                    : "YOUR DAY, AT A GLANCE"}
              </span>
              <h1>
                {reviews ? (
                  <>
                    Your reviews.
                    <br />
                    <em>In clients’ words.</em>
                  </>
                ) : settings ? (
                  <>
                    Your workspace.
                    <br />
                    <em>Your way.</em>
                  </>
                ) : (
                  <>
                    Welcome back,
                    <br />
                    <em>
                      {(data.name || user.name || "Inspector").split(" ")[0]}.
                    </em>
                  </>
                )}
              </h1>
              <p>
                {reviews
                  ? "Clients can rate you after they confirm everything is OK. Reviews show on your public profile, and you can reply in public."
                  : settings
                    ? "Keep your details current and your working week in balance."
                    : new Intl.DateTimeFormat("en-CA", {
                        dateStyle: "full",
                        timeZone: data.timezone,
                      }).format(new Date())}
              </p>
            </div>
            <div className="iw-heading-actions">
              <span
                className={`iw-status ${data.availability === "paused" ? "paused" : ""}`}
              >
                <i />
                {data.availability === "accepting"
                  ? "Accepting requests"
                  : "Requests paused"}
              </span>
              {!settings && !reviews && (
                <button
                  disabled={busy}
                  className="iw-secondary"
                  onClick={() =>
                    persist({
                      ...data,
                      availability:
                        data.availability === "accepting"
                          ? "paused"
                          : "accepting",
                    })
                  }
                >
                  {busy
                    ? "Saving…"
                    : data.availability === "accepting"
                      ? "Pause requests"
                      : "Resume requests"}
                </button>
              )}
            </div>
          </div>
          {error && (
            <div role="alert" className="iw-error">
              {error}
              <button
                onClick={() => {
                  if (
                    !dirty ||
                    window.confirm("Reload and discard unsaved changes?")
                  )
                    load();
                }}
              >
                Reload saved profile
              </button>
            </div>
          )}
          {notice && (
            <p role="status" className="iw-success">
              {notice}
            </p>
          )}
          {reviews ? (
            <InspectorReviews
              api={reviewApi}
              onChange={(list) => setWaiting(waitingForReply(list))}
            />
          ) : settings ? (
            <div className="iw-settings-grid">
              <div className="iw-stack">
                {!preview && <ListingSettings user={user} />}
                <Panel title="Professional profile" icon={ShieldCheck}>
                  <p>Your details, services and documents, all in one place.</p>
                  <div className="iw-edit-list">
                    {[
                      [
                        "Business & contact details",
                        "Name, phone, company and languages",
                        0,
                      ],
                      [
                        "Services & experience",
                        "Specialties and property types",
                        1,
                      ],
                      [
                        "Service area",
                        "Cities, travel radius and time zone",
                        2,
                      ],
                      [
                        "Fees & pricing",
                        "CAD rates for each inspection service",
                        3,
                      ],
                      [
                        "Credentials & documents",
                        "Licences, insurance and sample reports",
                        4,
                      ],
                    ].map(([title, desc, step]) => (
                      <button
                        key={title}
                        onClick={() => {
                          if (
                            !dirty ||
                            window.confirm("Discard unsaved settings changes?")
                          )
                            edit(step);
                        }}
                      >
                        <span>
                          <strong>{title}</strong>
                          <small>{desc}</small>
                        </span>
                        <Pencil size={17} />
                      </button>
                    ))}
                  </div>
                </Panel>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    persist();
                  }}
                >
                  <fieldset
                    disabled={busy}
                    className="iw-stack iw-settings-fields"
                  >
                    <Panel
                      title="Booking availability"
                      icon={SlidersHorizontal}
                    >
                      <p>
                        Control your saved request preference. Pausing does not
                        cancel any existing commitments.
                      </p>
                      <div className="iw-availability">
                        {[
                          [
                            "accepting",
                            "Accepting requests",
                            "Open to new inspection enquiries",
                          ],
                          ["paused", "Not available", "Pause new enquiries"],
                        ].map(([value, title, desc]) => (
                          <label
                            key={value}
                            className={
                              data.availability === value ? "chosen" : ""
                            }
                          >
                            <input
                              type="radio"
                              name="availability"
                              value={value}
                              checked={data.availability === value}
                              onChange={() => update("availability", value)}
                            />
                            <span>
                              <strong>{title}</strong>
                              <small>{desc}</small>
                            </span>
                          </label>
                        ))}
                      </div>
                    </Panel>
                    <Panel title="Your working week" icon={CalendarDays}>
                      <p>
                        Working hours and time off are saved in your profile.
                        Automatic appointment booking is not active yet.
                      </p>
                      <label className="iw-field">
                        Time zone
                        <select
                          value={data.timezone}
                          onChange={(e) => update("timezone", e.target.value)}
                        >
                          {ZONES.map((z) => (
                            <option key={z}>{z}</option>
                          ))}
                        </select>
                      </label>
                      <div className="iw-schedule">
                        {DAYS.map((day) => (
                          <div key={day}>
                            <label>
                              <input
                                type="checkbox"
                                role="switch"
                                checked={data.schedule[day].enabled}
                                onChange={(e) =>
                                  update("schedule", {
                                    ...data.schedule,
                                    [day]: {
                                      ...data.schedule[day],
                                      enabled: e.target.checked,
                                    },
                                  })
                                }
                              />
                              {day}
                            </label>
                            <div>
                              <input
                                type="time"
                                aria-label={`${day} start`}
                                disabled={!data.schedule[day].enabled}
                                value={data.schedule[day].start}
                                onChange={(e) =>
                                  update("schedule", {
                                    ...data.schedule,
                                    [day]: {
                                      ...data.schedule[day],
                                      start: e.target.value,
                                    },
                                  })
                                }
                              />
                              <span>to</span>
                              <input
                                type="time"
                                aria-label={`${day} end`}
                                disabled={!data.schedule[day].enabled}
                                value={data.schedule[day].end}
                                onChange={(e) =>
                                  update("schedule", {
                                    ...data.schedule,
                                    [day]: {
                                      ...data.schedule[day],
                                      end: e.target.value,
                                    },
                                  })
                                }
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                      <div className="iw-fields">
                        {[
                          ["capacity", "Visits per day", 1, 20],
                          ["buffer", "Travel buffer (minutes)", 0, 480],
                          [
                            "turnaround",
                            "Report turnaround (business days)",
                            1,
                            30,
                          ],
                        ].map(([key, label, min, max]) => (
                          <label key={key}>
                            {label}
                            <input
                              type="number"
                              required
                              min={min}
                              max={max}
                              value={data[key]}
                              onChange={(e) => update(key, e.target.value)}
                            />
                          </label>
                        ))}
                      </div>
                    </Panel>
                    <Panel title="Time off" icon={Leaf}>
                      <p>
                        Add unavailable dates for holidays, training or a little
                        breathing room. Notes stay private.
                      </p>
                      <div className="iw-fields">
                        <label>
                          From
                          <input
                            type="date"
                            value={away.from}
                            onChange={(e) =>
                              setAway({ ...away, from: e.target.value })
                            }
                          />
                        </label>
                        <label>
                          Until
                          <input
                            type="date"
                            min={away.from}
                            value={away.to}
                            onChange={(e) =>
                              setAway({ ...away, to: e.target.value })
                            }
                          />
                        </label>
                        <label>
                          Private note
                          <input
                            maxLength={160}
                            placeholder="Optional"
                            value={away.reason}
                            onChange={(e) =>
                              setAway({ ...away, reason: e.target.value })
                            }
                          />
                        </label>
                      </div>
                      <button
                        className="iw-secondary"
                        type="button"
                        disabled={!away.from || !away.to || away.from > away.to}
                        onClick={() => {
                          update("blockedDates", [...data.blockedDates, away]);
                          setAway({ from: "", to: "", reason: "" });
                        }}
                      >
                        Add time off
                      </button>
                      {data.blockedDates.length === 0 ? (
                        <p className="iw-muted">No time off added.</p>
                      ) : (
                        <ul className="iw-timeoff">
                          {data.blockedDates.map((x, i) => (
                            <li key={`${x.from}-${i}`}>
                              <span>
                                <strong>
                                  {x.from} – {x.to}
                                </strong>
                                <small>{x.reason || "Time off"}</small>
                              </span>
                              <button
                                type="button"
                                aria-label={`Remove time off ${x.from}`}
                                onClick={() =>
                                  update(
                                    "blockedDates",
                                    data.blockedDates.filter((_, n) => n !== i),
                                  )
                                }
                              >
                                Remove
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </Panel>
                    <div className="iw-savebar">
                      <span>
                        {dirty
                          ? "You have unsaved changes"
                          : "Settings are up to date"}
                      </span>
                      <button className="iw-primary" disabled={!dirty || busy}>
                        {busy ? "Saving…" : "Save settings"}
                      </button>
                    </div>
                  </fieldset>
                </form>
                <Panel title="Email alerts" icon={Bell}>
                  <EmailAlertSettings
                    role="inspector"
                    email={user.email}
                    api={preview ? previewAlerts : undefined}
                  />
                </Panel>
              </div>
              <aside className="iw-stack" aria-label="Account and listing">
                <Panel title="Your account" icon={House}>
                  <div className="iw-account">
                    <strong>{data.name || user.name}</strong>
                    <span>{user.email}</span>
                    <span>{data.phone || "No phone added"}</span>
                    <span>{data.company || "Independent inspector"}</span>
                    <span className="iw-tag">Inspector account</span>
                  </div>
                </Panel>
                <PasswordForm preview={preview} />
                <Panel title="Payouts" icon={CreditCard}>
                  <p>
                    Payments are not connected yet. Bank details will be
                    collected through a payment provider when payouts become
                    available.
                  </p>
                  <span className="iw-tag">Not active yet</span>
                </Panel>
                <Panel title="Account controls" icon={CircleHelp}>
                  <p>
                    To take a break, set your availability to “Not available”
                    and save. This keeps your profile and documents.
                  </p>
                  <p className="iw-muted">
                    Permanent account deletion is not available in this release.
                  </p>
                </Panel>
              </aside>
            </div>
          ) : (
            <>
              {!preview && <BookingInbox user={user} />}
              <div className="iw-dashboard-grid">
                <div className="iw-stack">
                  <Panel title="Keep things moving" icon={Check}>
                    <div className="iw-next">
                      <div>
                        <ShieldCheck size={23} />
                        <span>
                          <strong>
                            {row?.status === "complete"
                              ? "Your profile is set up"
                              : "Finish your professional profile"}
                          </strong>
                          <p>
                            {row?.status === "complete"
                              ? "Keep your information current as your business grows."
                              : "A complete profile helps explain what you offer and where you work."}
                          </p>
                        </span>
                        <button onClick={() => edit()}>Edit profile</button>
                      </div>
                      <div>
                        <Clock size={23} />
                        <span>
                          <strong>Make space for your next visit</strong>
                          <p>
                            Check working hours, report turnaround and time off.
                          </p>
                        </span>
                        <button onClick={() => navigate(`${base}settings`)}>
                          Settings
                        </button>
                      </div>
                    </div>
                  </Panel>
                  <Panel title="Performance" icon={FileText}>
                    <div className="iw-performance">
                      {[
                        "Inspections completed",
                        "On-time reports",
                        "Revenue (CAD)",
                      ].map((label) => (
                        <div key={label}>
                          <span>{label}</span>
                          <strong>—</strong>
                        </div>
                      ))}
                    </div>
                    <p className="iw-muted">
                      Metrics will appear when inspection and payment activity
                      is connected.
                    </p>
                  </Panel>
                </div>
                <aside
                  className="iw-stack"
                  aria-label="Calendar and profile summary"
                >
                  <Calendar data={data} today={today} />
                  <Panel title="Professional snapshot" icon={ShieldCheck}>
                    <div className="iw-profile-summary">
                      <div className="iw-avatar large">
                        {(data.name || user.name || "I")[0]}
                      </div>
                      <h3>{data.name || user.name}</h3>
                      <p>{data.company || "Independent inspector"}</p>
                      {data.city && (
                        <span>
                          <MapPin size={15} />
                          {data.city}, {data.province}
                        </span>
                      )}
                      <progress
                        max="100"
                        value={pct}
                        aria-label="Profile completeness"
                      />
                      <small>
                        {pct}% of required details complete · Credentials
                        unverified
                      </small>
                    </div>
                    <button
                      className="iw-secondary iw-full"
                      onClick={() => navigate(`${base}settings`)}
                    >
                      Manage profile
                    </button>
                  </Panel>
                  <Panel title="Reminders" icon={Bell}>
                    {reminders.length ? (
                      reminders.map((x) => (
                        <div className="iw-reminder" key={x.name}>
                          <strong>{x.message}</strong>
                          <button onClick={() => edit(4)}>
                            Update credentials
                          </button>
                        </div>
                      ))
                    ) : (
                      <p>
                        No licence or insurance expiry dates within the next 30
                        days in your saved profile.
                      </p>
                    )}
                    <small className="iw-muted">
                      Based on self-reported dates; this is not credential
                      verification.
                    </small>
                  </Panel>
                </aside>
              </div>
            </>
          )}
          <footer className="iw-footer">
            <span>© {new Date().getFullYear()} NIDEL INSPECT</span>
            <span>Every detail. A clearer picture.</span>
          </footer>
        </main>
      </div>
    </div>
  );
}
