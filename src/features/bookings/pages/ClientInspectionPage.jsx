/*
CLIENT INSPECTION PAGE (/client/inspections/<id>): one confirmed inspection for
the client, opened from My inspections. Shows progress, reports, messages,
documents and all booking details on one page.
*/
import "../styles/bookings.css";
import React, { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { bookingError } from "../services/booking-service.js";
import RequestDetail from "../components/RequestDetail.jsx";
import { service } from "../services/api.js";

export default function ClientInspectionPage({ id, user, api = service }) {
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
        if (!live) return;
        if (row?.client_id === user.id) setRequest(row);
        else
          setError("This inspection is unavailable or you do not have access.");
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
      <a className="bk-back-link" href="/dashboard/client">
        <ArrowLeft size={16} /> Back to my inspections
      </a>
      {loading ? (
        <p role="status">Loading your inspection…</p>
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
