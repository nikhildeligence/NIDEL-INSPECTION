/*
CLIENT WORKSPACE (/dashboard/client): explore inspectors, book an inspection,
follow requests in the inbox and choose email alerts.
*/
import "../styles/bookings.css";
import React, { useEffect, useState } from "react";
import { Bell, Check, ClipboardList, House, Plus, Search } from "lucide-react";
import InspectorDirectory from "../components/InspectorDirectory.jsx";
import { ErrorNotice } from "../components/ui.jsx";
import BookingInbox from "../components/BookingInbox.jsx";
import FindInspector from "../components/FindInspector.jsx";
import { service } from "../services/api.js";
import EmailAlertSettings from "../../notifications/EmailAlertSettings.jsx";

export default function ClientWorkspace({
  user,
  logout,
  api = service,
  alerts,
}) {
  const [view, setView] = useState(
      new URLSearchParams(location.search).has("inspector")
        ? "browse"
        : "overview",
    ),
    [chosenInspector, setChosenInspector] = useState(null),
    [revision, setRevision] = useState(0),
    [error, setError] = useState("");
  useEffect(() => {
    const id = new URLSearchParams(location.search).get("inspector");
    if (!id) return;
    let live = true;
    api
      .directory(id)
      .then((rows) => {
        if (!live) return;
        const r = rows?.find((x) => x.id === id);
        if (r) {
          setChosenInspector(r);
          setView("find");
        } else
          setError(
            "This inspector is no longer published. Browse other available profiles.",
          );
      })
      .catch((e) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
    };
  }, [api]);
  function startBooking() {
    setChosenInspector(null);
    setView("find");
    window.scrollTo(0, 0);
  }
  function bookWith(r) {
    setChosenInspector(r);
    setView("find");
    window.scrollTo(0, 0);
  }
  return (
    <div className="bk-root bk-workspace">
      <aside className="bk-sidebar">
        <a className="bk-brand" href="/">
          <House /> NIDEL <small>INSPECT</small>
        </a>
        <span className="bk-eyebrow">CLIENT WORKSPACE</span>
        <button
          className={view === "overview" ? "selected" : ""}
          onClick={() => setView("overview")}
        >
          <ClipboardList size={19} /> My inspections
        </button>
        <button
          className={view === "browse" ? "selected" : ""}
          onClick={() => setView("browse")}
        >
          <Search size={19} /> Explore inspectors
        </button>
        <button
          className={view === "find" ? "selected" : ""}
          onClick={startBooking}
        >
          <Plus size={19} /> Book an inspection
        </button>
        <button
          className={view === "alerts" ? "selected" : ""}
          onClick={() => setView("alerts")}
        >
          <Bell size={19} /> Email alerts
        </button>
        <div className="bk-sidebar-bottom">
          <div className="bk-avatar">{user.name?.slice(0, 1)}</div>
          <strong>{user.name}</strong>
          <button
            onClick={async () => {
              try {
                await logout();
              } catch (e) {
                setError(e.message);
              }
            }}
          >
            Log out
          </button>
        </div>
      </aside>
      <main className="bk-main">
        <header className="bk-topbar">
          <span>
            Your workspace /{" "}
            {view === "find"
              ? "New inspection"
              : view === "browse"
                ? "Explore inspectors"
                : view === "alerts"
                  ? "Email alerts"
                  : "Overview"}
          </span>
          <span>{user.name}</span>
          <button
            className="bk-mobile-logout"
            onClick={async () => {
              try {
                await logout();
              } catch (e) {
                setError(e.message);
              }
            }}
          >
            Log out
          </button>
        </header>
        <section className="bk-welcome">
          <div>
            <span className="bk-eyebrow">EVERY DETAIL. A CLEARER PICTURE.</span>
            <h1>
              {view === "find"
                ? "Your next inspection."
                : view === "browse"
                  ? "Find the right inspector for you."
                  : view === "alerts"
                    ? "Choose your emails."
                    : `Welcome back, ${user.name?.split(" ")[0] || "there"}.`}
            </h1>
            <p>
              {view === "find"
                ? "A thoughtful match. A confident next step."
                : view === "alerts"
                  ? "Decide which updates NiDel sends to your inbox."
                  : "Find your inspector. Follow your booking. Keep the details together."}
            </p>
          </div>
          {view === "overview" && (
            <button className="bk-primary" onClick={startBooking}>
              <Plus size={18} /> Book an inspection
            </button>
          )}
        </section>
        <ErrorNotice error={error} />
        {view === "alerts" ? (
          <section className="bk-panel">
            <h2>Email alerts</h2>
            <EmailAlertSettings role="client" email={user.email} api={alerts} />
          </section>
        ) : view === "browse" ? (
          <InspectorDirectory
            api={api}
            onBook={bookWith}
            onMatch={() => {
              setChosenInspector(null);
              setView("find");
            }}
          />
        ) : view === "find" ? (
          <FindInspector
            key={chosenInspector?.id || "match"}
            chosenInspector={chosenInspector}
            onBrowse={() => setView("browse")}
            user={user}
            api={api}
            onDone={() => {
              setView("overview");
              setRevision(revision + 1);
            }}
          />
        ) : (
          <BookingInbox key={revision} user={user} api={api} />
        )}
        <footer className="bk-footer">
          <Check size={16} /> Clear communication from first request to final
          report.
        </footer>
      </main>
    </div>
  );
}
