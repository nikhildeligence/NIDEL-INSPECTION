/*
TURN-OFF PAGE (/alerts?t=<token>&g=<group>): opened from the "Turn off" link at
the bottom of every alert email. Works without logging in. Nothing changes until
the person presses the button, so email scanners that open links can't turn
emails off by themselves. Styles: notifications.css.
*/
import "./notifications.css";
import React, { useEffect, useState } from "react";
import Brand from "../accounts/Brand.jsx";
import { alertLink, groupLabel } from "./alert-groups.js";
import { alertService } from "./api.js";

export default function AlertsPage({ api = alertService }) {
  const [{ token, group, valid }] = useState(() => alertLink(location.search));
  const label = groupLabel(group);
  // loading, ready, already, done, invalid or error
  const [state, setState] = useState(valid ? "loading" : "invalid"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    if (!valid) return;
    let live = true;
    api
      .byLink(token)
      .then((s) => live && setState(s?.[group] ? "ready" : "already"))
      .catch((e) => {
        if (!live) return;
        setError(e.message);
        setState(/not valid/i.test(e.message) ? "invalid" : "error");
      });
    return () => {
      live = false;
    };
  }, [api, token, group, valid]);
  async function turnOff() {
    setBusy(true);
    setError("");
    try {
      await api.turnOff(token, group);
      setState("done");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const title = {
    loading: "Checking your link…",
    ready: `Turn off ${label}?`,
    already: `${capital(label)} are already off.`,
    done: `${capital(label)} are off.`,
    invalid: "This link doesn't work.",
    error: "Something went wrong.",
  }[state];
  return (
    <main className="na-page">
      <Brand />
      <section className="na-card" aria-live="polite">
        <span className="na-eyebrow">EMAIL ALERTS</span>
        <h1>{title}</h1>
        {state === "ready" && (
          <>
            <p>
              You'll stop getting {label} by email from NiDel Inspect. Your
              inspections stay in your workspace, and other emails keep coming.
            </p>
            {error && (
              <p className="na-error" role="alert">
                {error}
              </p>
            )}
            <div className="na-actions">
              <button
                className="button button-dark"
                disabled={busy}
                onClick={turnOff}
              >
                {busy ? "Turning off…" : `Turn off ${label}`}
              </button>
              <a href="/">Keep them on</a>
            </div>
          </>
        )}
        {(state === "done" || state === "already") && (
          <>
            <p>
              You won't get these emails any more. To turn them back on, log in
              and open your email alert settings.
            </p>
            <div className="na-actions">
              <a className="button button-dark" href="/login">
                Log in
              </a>
              <a href="/">Back to home</a>
            </div>
          </>
        )}
        {state === "invalid" && (
          <>
            <p>
              The link may be incomplete or out of date. Log in to choose your
              emails in your email alert settings.
            </p>
            <div className="na-actions">
              <a className="button button-dark" href="/login">
                Log in
              </a>
            </div>
          </>
        )}
        {state === "error" && (
          <>
            <p className="na-error" role="alert">
              {error}
            </p>
            <p>Try again later, or log in to change your emails.</p>
            <div className="na-actions">
              <a className="button button-dark" href="/login">
                Log in
              </a>
            </div>
          </>
        )}
      </section>
    </main>
  );
}
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
