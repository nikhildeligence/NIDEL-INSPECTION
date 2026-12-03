/*
PUBLIC INSPECTOR PAGE (/inspectors/<id>): the shareable profile clients see,
with a link to book that inspector.
*/
import "../styles/bookings.css";
import React, { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import { bookingError } from "../services/booking-service.js";
import { ProfessionalProfile } from "../components/PublicProfile.jsx";
import { ErrorNotice } from "../components/ui.jsx";
import InspectorSummary from "../components/InspectorSummary.jsx";
import { service } from "../services/api.js";

export default function PublicInspector({ id }) {
  const [record, setRecord] = useState(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true);
  useEffect(() => {
    let live = true;
    service
      .directory(id)
      .then((rows) => {
        if (live) setRecord(rows?.[0] || null);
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
  }, [id]);
  if (record) return <ProfessionalProfile record={record} />;
  return (
    <main className="bk-public">
      <a href="/">NIDEL INSPECT</a>
      <article className="bk-panel">
        <ErrorNotice error={error} />
        {loading ? (
          <p>Loading profile…</p>
        ) : record ? (
          <>
            <InspectorSummary inspector={record} />
            <a
              className="bk-primary"
              href={"/dashboard/client?inspector=" + encodeURIComponent(id)}
            >
              Find a time with this inspector <ArrowRight size={18} />
            </a>
          </>
        ) : (
          !error && <h1>This profile is not published.</h1>
        )}
      </article>
    </main>
  );
}
