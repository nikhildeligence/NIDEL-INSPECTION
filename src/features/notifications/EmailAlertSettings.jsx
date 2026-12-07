/*
EMAIL ALERTS SETTINGS: which emails NiDel sends this person. Each switch saves
straight away. Used in the client workspace (Email alerts) and in the
inspector's Settings. Styles: notifications.css.
*/
import "./notifications.css";
import React, { useEffect, useState } from "react";
import { groupsFor } from "./alert-groups.js";
import { alertService } from "./api.js";

export default function EmailAlertSettings({
  role,
  email,
  api = alertService,
}) {
  const groups = groupsFor(role);
  const [choices, setChoices] = useState(null),
    [saving, setSaving] = useState(""),
    [status, setStatus] = useState(""),
    [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    api
      .mine()
      .then((s) => live && setChoices(s))
      .catch((e) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [api]);
  async function change(key, on) {
    const before = choices;
    setChoices({ ...choices, [key]: on });
    setSaving(key);
    setStatus("");
    setError("");
    try {
      setChoices(await api.save({ ...before, [key]: on }));
      setStatus(
        `${groups.find((g) => g.key === key).title} ${on ? "on" : "off"}. Saved.`,
      );
    } catch (e) {
      setChoices(before);
      setError(e.message);
    } finally {
      setSaving("");
    }
  }
  return (
    <div className="na-settings">
      <p className="na-intro">
        Choose which emails NiDel sends you
        {email ? (
          <>
            {" "}
            at <strong>{email}</strong>
          </>
        ) : null}
        . Changes save straight away.
      </p>
      {error && (
        <p className="na-error" role="alert">
          {error}
        </p>
      )}
      {!choices && !error && <p className="na-muted">Loading your choices…</p>}
      {choices && (
        <ul className="na-list">
          {groups.map((g) => (
            <li key={g.key}>
              <label className="na-row">
                <span className="na-text">
                  <strong>{g.title}</strong>
                  <small>{g.text}</small>
                </span>
                <input
                  type="checkbox"
                  role="switch"
                  className="na-switch"
                  checked={!!choices[g.key]}
                  aria-checked={!!choices[g.key]}
                  disabled={!!saving}
                  onChange={(e) => change(g.key, e.target.checked)}
                />
              </label>
            </li>
          ))}
        </ul>
      )}
      <p className="na-status" role="status">
        {saving ? "Saving…" : status}
      </p>
      <p className="na-muted">
        Emails about your account, such as password resets, are always sent.
        Every alert email also has a link to turn that kind off.
      </p>
    </div>
  );
}
