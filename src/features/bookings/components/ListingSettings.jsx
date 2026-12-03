/*
YOUR PUBLIC LISTING (inspector settings): publish or hide the profile, and
manage the profile photo.
*/
import "../styles/bookings.css";
import React, { useEffect, useState } from "react";
import { bookingError } from "../services/booking-service.js";
import { PhotoSettings } from "./PublicProfile.jsx";
import { ErrorNotice } from "./ui.jsx";
import { service } from "../services/api.js";

export default function ListingSettings({ user }) {
  const [published, setPublished] = useState(false),
    [loaded, setLoaded] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    service
      .listing(user.id)
      .then((r) => {
        setPublished(!!r?.published);
        setLoaded(true);
      })
      .catch((e) => setError(bookingError(e)));
  }, [user.id]);
  return (
    <>
      <PhotoSettings user={user} />
      <section className="bk-panel bk-root">
        <h2>Your public listing</h2>
        <p>
          Choose whether clients can find and book you. Publishing shares your
          name, company, bio, services, prices, service areas and working
          availability. Your private contact details and credential documents
          stay private.
        </p>
        <ErrorNotice error={error} />
        <button
          disabled={!loaded || busy}
          onClick={async () => {
            setBusy(true);
            setError("");
            try {
              setPublished(await service.publish(!published));
            } catch (e) {
              setError(bookingError(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy
            ? "Saving…"
            : published
              ? "Unpublish profile"
              : "Publish profile & accept enquiries"}
        </button>
        {published && (
          <p>
            <a href={"/inspectors/" + user.id} target="_blank" rel="noreferrer">
              Open your shareable public profile ↗
            </a>
          </p>
        )}
      </section>
    </>
  );
}
