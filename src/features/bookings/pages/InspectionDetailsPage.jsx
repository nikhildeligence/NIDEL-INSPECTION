/*
INSPECTION DETAILS PAGE (/inspector/inspections/<id>): one assignment for the
inspector, opened from the dashboard.
*/
import "../styles/bookings.css";
import React, { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { bookingError } from "../services/booking-service.js";
import RequestDetail from "../components/RequestDetail.jsx";
import { service } from "../services/api.js";

export default function InspectionDetailsPage({ id, user, api = service }) {
  const [request, setRequest] = useState(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true);
  useEffect(() => {
    let live = true;
    setLoading(true);
    setRequest(null);
    setError("");
    api
      .getRequest(id)
      .then((row) => {
        if (live) {
          if (row?.inspector_id === user.id) setRequest(row);
          else
            setError(
              "This inspection is unavailable or you do not have access.",
            );
        }
      })
      .catch((e) => {
        if (live) setError(bookingError(e));
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [id, user.id, api]);
  return (
    <main className="bk-root bk-inspection-page">
      <a className="bk-back-link" href="/dashboard/inspector">
        <ArrowLeft size={16} /> Back to assignments
      </a>
      {loading ? (
        <p role="status">Loading inspection details…</p>
      ) : error ? (
        <p className="bk-error" role="alert">
          {error}
        </p>
      ) : (
        request && (
          <RequestDetail
            key={request.id}
            request={request}
            user={user}
            api={api}
            onChange={setRequest}
          />
        )
      )}
    </main>
  );
}
