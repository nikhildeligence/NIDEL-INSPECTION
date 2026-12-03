/*
SMALL SHARED PIECES for the booking screens: a labelled field, a status badge
and an error message.
*/
import "../styles/bookings.css";
import React from "react";
import { STATUS } from "../model/booking-model.js";

export function Field({ label, children }) {
  return (
    <label className="bk-field">
      <span>{label}</span>
      {children}
    </label>
  );
}
export function Badge({ status }) {
  return (
    <span className={"bk-badge " + status}>{STATUS[status] || status}</span>
  );
}
export function ErrorNotice({ error }) {
  return (
    error && (
      <p className="bk-error" role="alert">
        {error}
      </p>
    )
  );
}
