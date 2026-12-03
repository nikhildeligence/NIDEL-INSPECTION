/*
INSPECTOR SUMMARY CARD: name, photo, services, prices and areas, shown in
search results and on the public inspector page.
*/
import "../styles/bookings.css";
import React from "react";
import { ProfileAvatar } from "./PublicProfile.jsx";

export default function InspectorSummary({ inspector }) {
  const p = inspector.profile;
  return (
    <>
      <div className="bk-profile-head">
        <ProfileAvatar name={p.name} path={p.photoPath} />
        <div>
          <h2>{p.name}</h2>
          <p>
            {p.company} · {p.city}, {p.province}
          </p>
        </div>
      </div>
      <p>{p.bio}</p>
      <div className="bk-tags">
        {(p.languages || []).map((x) => (
          <span key={x}>{x}</span>
        ))}
        <span>{p.years || "0"} years in practice</span>
      </div>
      <h3>Inspection services</h3>
      {(p.services || []).map((x) => (
        <p key={x}>
          <strong>{x}</strong> · {p.experience?.[x] || "Experience not listed"}
        </p>
      ))}
      <h3>Properties & service areas</h3>
      <p>{(p.propertyTypes || []).join(" · ")}</p>
      <p>{(p.serviceAreas || []).join(" · ")}</p>
      <p>
        Report turnaround: {p.turnaround || "Ask inspector"} business days ·
        Time zone: {p.timezone}
      </p>
      <small>
        InspectorSummary details are supplied by the inspector. Prices and times
        are confirmed in your booking proposal.
      </small>
    </>
  );
}
