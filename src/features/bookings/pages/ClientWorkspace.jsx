/*
CLIENT WORKSPACE (/dashboard/client): explore inspectors, book an inspection
and follow requests in the inbox. The top-right corner has notifications and
the profile menu (theme, email alerts, log out).
*/
import "../styles/bookings.css";
import React, { useEffect, useState } from "react";
import { Check, ClipboardList, House, Plus, Search } from "lucide-react";
import InspectorDirectory from "../components/InspectorDirectory.jsx";
import { ErrorNotice } from "../components/ui.jsx";
import BookingInbox from "../components/BookingInbox.jsx";
import FindInspector from "../components/FindInspector.jsx";
import { service } from "../services/api.js";
import TopMenus from "../../top-menus/TopMenus.jsx";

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
    [retryRequest, setRetryRequest] = useState(null),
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
    setRetryRequest(null);
    setChosenInspector(null);
    setView("find");
    window.scrollTo(0, 0);
  }
  async function signOut() {
    try {
      await logout();
    } catch (e) {
      setError(e.message);
    }
  }
  function bookWith(r) {
    setRetryRequest(null);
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
        <div className="bk-sidebar-bottom">
          <div className="bk-avatar">{user.name?.slice(0, 1)}</div>
          <strong>{user.name}</strong>
        </div>
      </aside>
      <main className="bk-main">
        <header className="bk-topbar has-profile-menu">
          <span>
            Your workspace /{" "}
            {view === "find"
              ? "New inspection"
              : view === "browse"
                ? "Explore inspectors"
                : "Overview"}
          </span>
          <span>{user.name}</span>
          <TopMenus
            user={user}
            role="client"
            bookingApi={api}
            alertsApi={alerts}
            onLogout={signOut}
            avatar={
              <span className="bk-topbar-avatar">
                {user.name?.slice(0, 1) || "C"}
              </span>
            }
          />
        </header>
        <section className="bk-welcome">
          <div>
            <span className="bk-eyebrow">EVERY DETAIL. A CLEARER PICTURE.</span>
            <h1>
              {view === "find"
                ? "Your next inspection."
                : view === "browse"
                  ? "Find the right inspector for you."
                  : `Welcome back, ${user.name?.split(" ")[0] || "there"}.`}
            </h1>
            <p>
              {view === "find"
                ? "A thoughtful match. A confident next step."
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
        {view === "browse" ? (
          <InspectorDirectory
            api={api}
            onBook={bookWith}
            onMatch={() => {
              setRetryRequest(null);
              setChosenInspector(null);
              setView("find");
            }}
          />
        ) : view === "find" ? (
          <FindInspector
            key={retryRequest?.id || chosenInspector?.id || "match"}
            retryRequest={retryRequest}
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
          <BookingInbox
            key={revision}
            user={user}
            api={api}
            onFindAnother={(request) => {
              setChosenInspector(null);
              setRetryRequest(request);
              setView("find");
              window.scrollTo(0, 0);
            }}
          />
        )}
        <footer className="bk-footer">
          <Check size={16} /> Clear communication from first request to final
          report.
        </footer>
      </main>
    </div>
  );
}
