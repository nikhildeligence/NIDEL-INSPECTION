/*
FIND AN INSPECTOR: the client's request form (property, services, time),
matching inspectors, estimates, supporting files and sending the request.
*/
import "../styles/bookings.css";
import React, { useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, Search, ShieldCheck } from "lucide-react";
import {
  SERVICE_GROUPS,
  PROPERTY_TYPES,
  PROVINCES,
  ZONES,
} from "../../inspector-profile/inspector-model.js";
import {
  formatTime,
  money,
  newRequest,
  rankInspectors,
  rebookingDetails,
  requestTimes,
  selectedServices,
  serviceSummary,
  validateRequest,
} from "../model/booking-model.js";
import { bookingError } from "../services/booking-service.js";
import { AttachmentDrafts, validateDrafts } from "./RequestSupportingData.jsx";
import { ProfileAvatar } from "./PublicProfile.jsx";
import { uuid } from "../../../lib/uuid.js";
import { Field, ErrorNotice } from "./ui.jsx";
import InspectorSummary from "./InspectorSummary.jsx";
import { service } from "../services/api.js";

export default function FindInspector({
  user,
  onDone,
  chosenInspector,
  retryRequest,
  onBrowse,
  api = service,
}) {
  const [details, setDetails] = useState(() => ({
      ...newRequest(user),
      services: chosenInspector
        ? [chosenInspector.profile.services[0]]
        : ["Pre-purchase home inspection"],
      ...(chosenInspector
        ? {
            city: chosenInspector.profile.city,
            province: chosenInspector.profile.province,
            timezone: chosenInspector.profile.timezone,
            propertyType: chosenInspector.profile.propertyTypes?.[0] || "",
          }
        : {}),
      ...(retryRequest ? rebookingDetails(retryRequest, user) : {}),
    })),
    [stage, setStage] = useState(0),
    [inspectors, setInspectors] = useState([]),
    [sort, setSort] = useState("fit"),
    [selected, setSelected] = useState(null),
    [profile, setProfile] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [requestId, setRequestId] = useState(() => uuid()),
    [attachments, setAttachments] = useState([]),
    [sentRequest, setSentRequest] = useState(null);
  const preferred = new URLSearchParams(location.search).get("inspector");
  const matches = rankInspectors(inspectors, details, sort);
  const profileRef = useRef(null);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [stage]);
  useEffect(() => {
    if (profile) profileRef.current?.scrollIntoView({ block: "start" });
  }, [profile]);
  function field(key, label, type = "text", options) {
    return (
      <Field label={label} key={key}>
        {options ? (
          <select
            value={details[key]}
            onChange={(e) => setDetails({ ...details, [key]: e.target.value })}
          >
            {options.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        ) : (
          <input
            type={type}
            value={details[key]}
            maxLength={type === "text" ? 200 : undefined}
            step={type === "number" ? "any" : undefined}
            onChange={(e) => setDetails({ ...details, [key]: e.target.value })}
          />
        )}
      </Field>
    );
  }
  async function search(e) {
    e.preventDefault();
    const errors = validateRequest(details);
    if (errors.length) {
      setError(errors.join(" "));
      return;
    }
    setBusy(true);
    setError("");
    try {
      const found = await api.directory(
        chosenInspector?.id || null,
        details.province,
      );
      if (chosenInspector) {
        const match = rankInspectors(
          found.filter((x) => x.id === chosenInspector.id),
          details,
          "fit",
        )[0];
        if (!match)
          throw Error(
            "This inspector does not cover every selected service, property type or location. Adjust your details or browse another inspector.",
          );
        if (!match.available)
          throw Error(
            "This time is outside the inspector’s working availability. Choose another date or time.",
          );
        setSelected(match);
        setStage(2);
      } else {
        setInspectors(found);
        setStage(1);
      }
    } catch (e) {
      setError(bookingError(e));
    } finally {
      setBusy(false);
    }
  }
  async function send() {
    setBusy(true);
    setError("");
    try {
      validateDrafts(attachments);
      const t = requestTimes(details);
      const created =
        sentRequest ||
        (await api.create(requestId, selected.id, details, t.starts, t.ends));
      setSentRequest(created);
      for (const entry of attachments.filter((x) => !x.uploaded)) {
        await api.uploadAttachment(created.id, entry);
        setAttachments((old) =>
          old.map((x) => (x.id === entry.id ? { ...x, uploaded: true } : x)),
        );
      }
      setRequestId(uuid());
      onDone();
    } catch (e) {
      setError(bookingError(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={"bk-panel" + (stage === 1 ? " bk-matching" : "")}>
      <div className="bk-steps">
        {(chosenInspector
          ? ["Your property", "Inspector selected", "Review & request"]
          : ["Your property", "Find your inspector", "Review & request"]
        ).map((x, i) => (
          <span key={x} className={stage === i ? "current" : ""}>
            {i + 1}. {x}
          </span>
        ))}
      </div>
      <ErrorNotice error={error} />
      {retryRequest && stage === 0 && (
        <p role="status">
          Your previous inspection details are filled in. Review them and find
          another inspector. If your preferred date has passed, choose a new
          one.
        </p>
      )}
      {stage === 0 ? (
        <form onSubmit={search}>
          <span className="bk-eyebrow">A CLEARER PICTURE STARTS HERE</span>
          <h2>
            {chosenInspector
              ? `Request an inspection with ${chosenInspector.profile.name}`
              : "Tell us what needs inspecting."}
          </h2>
          {onBrowse && (
            <button type="button" onClick={onBrowse}>
              <ArrowLeft size={16} /> Browse inspectors
            </button>
          )}
          <p>
            {chosenInspector
              ? "Choose from this inspector’s services below. We’ll check your property location and preferred time before sending the request."
              : "We’ll match your property and service area, then rank inspectors by working availability, relevant experience, language and budget."}
          </p>
          <fieldset className="bk-services">
            <legend>What would you like inspected?</legend>
            <p>
              Select a general property inspection, specific systems, or both.
              General inspections cover accessible systems within the
              inspector’s agreed scope; specialist tests may be extra.
            </p>
            {Object.entries(SERVICE_GROUPS)
              .map(([group, services]) => [
                group,
                chosenInspector
                  ? services.filter((x) =>
                      chosenInspector.profile.services.includes(x),
                    )
                  : services,
              ])
              .filter(([, services]) => services.length)
              .map(([group, services]) => (
                <div key={group}>
                  <h3>
                    {group === "Residential"
                      ? "General home inspections"
                      : group}
                  </h3>
                  <div className="bk-service-grid">
                    {services.map((name) => (
                      <label
                        key={name}
                        className={
                          selectedServices(details).includes(name)
                            ? "chosen"
                            : ""
                        }
                      >
                        <input
                          type="checkbox"
                          checked={selectedServices(details).includes(name)}
                          onChange={(e) =>
                            setDetails({
                              ...details,
                              services: e.target.checked
                                ? [...selectedServices(details), name]
                                : selectedServices(details).filter(
                                    (s) => s !== name,
                                  ),
                            })
                          }
                        />
                        <span>{name}</span>
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            <p>
              <strong>
                {selectedServices(details).length} services selected.
              </strong>{" "}
              One inspector must offer every selection. The final proposal
              covers the combined scope, duration and total fee.
            </p>
          </fieldset>
          <div className="bk-form-grid">
            {field("propertyType", "Property type", "text", PROPERTY_TYPES)}
            {field("address", "Street address")}
            {field("city", "City")}
            {field("province", "Province / territory", "text", PROVINCES)}
            {field("postal", "Postal code")}
            {field("area", "Floor area (optional)", "number")}
            {field("unit", "Area unit", "text", ["sq ft", "m²"])}
            {field("date", "Preferred date", "date")}
            {field("time", "Preferred start time", "time")}
            {field("duration", "Total appointment duration (hours)", "number")}
            {field("timezone", "Appointment time zone", "text", ZONES)}
            {field("deadline", "Inspection deadline (optional)", "date")}
            {field("budget", "Budget in CAD (optional)", "number")}
            {field("language", "Preferred language (optional)")}
            {field("contactName", "Contact name")}
            {field("phone", "Contact phone", "tel")}
          </div>
          <Field label="Access instructions or requirements (optional)">
            <textarea
              maxLength={2000}
              value={details.notes}
              onChange={(e) =>
                setDetails({ ...details, notes: e.target.value })
              }
            />
          </Field>
          <p className="bk-note">
            <ShieldCheck size={18} /> Your address and contact details are
            shared only with the inspector you request.
          </p>
          <button disabled={busy} className="bk-primary">
            {busy
              ? "Checking details…"
              : chosenInspector
                ? "Review request for this inspector"
                : "Find matching inspectors"}{" "}
            <Search size={18} />
          </button>
        </form>
      ) : stage === 1 ? (
        <>
          <header className="bk-match-header">
            <div>
              <span className="bk-eyebrow">STEP 2 OF 3</span>
              <h2>
                Matching <em>inspectors.</em>
              </h2>
              <p>
                {details.address}, {details.city} · {details.date}
                {Number(details.budget) > 0 &&
                  ` · Budget up to ${money(Number(details.budget))}`}
              </p>
            </div>
            <div
              className="bk-match-sort"
              role="group"
              aria-label="Sort inspectors"
            >
              <small>Sort</small>
              <button
                aria-pressed={sort === "fit"}
                onClick={() => setSort("fit")}
              >
                Best fit
              </button>
              <button
                aria-pressed={sort === "price"}
                onClick={() => setSort("price")}
              >
                Lowest estimate
              </button>
            </div>
          </header>
          <button
            onClick={() => {
              setStage(0);
              setError("");
            }}
          >
            <ArrowLeft size={16} /> Edit requirements
          </button>
          {!matches.length && (
            <div className="bk-empty">
              <Search />
              <h3>
                {inspectors.length === 0
                  ? "No published inspector profiles in this province yet."
                  : "Published inspectors do not match these requirements."}
              </h3>
              <p>
                {inspectors.length === 0
                  ? "The inspector must finish their profile, then open Settings → Your public listing → Publish profile & accept enquiries. Return here and search again."
                  : `${inspectors.length} published profiles were found in ${details.province}, but none match all three: ${details.city}, ${serviceSummary(details)}, and ${details.propertyType}. Check the inspector’s listed service areas, services and property types.`}
              </p>
            </div>
          )}
          <div className="bk-match-list">
            {matches.map((m, i) => (
              <article className="bk-match-row" key={m.id}>
                <div className="bk-match-person">
                  <ProfileAvatar
                    name={m.profile.name}
                    path={m.profile.photoPath}
                  />
                  <div>
                    <h3>{m.profile.name}</h3>
                    <p>
                      {[
                        m.profile.company,
                        m.profile.city,
                        m.profile.years !== "" && m.profile.years != null
                          ? `${m.profile.years} yrs`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                </div>
                <div className="bk-match-tags">
                  <span>
                    <Check size={13} /> Covers {details.city}
                  </span>
                  {m.available ? (
                    <span title="Preferred time fits working hours; subject to confirmation">
                      <Check size={13} /> Fits preferred time
                    </span>
                  ) : (
                    <span className="is-unavailable">
                      Unavailable at this time
                    </span>
                  )}
                  {sort === "fit" && i === 0 && (
                    <span>
                      <Check size={13} /> Best fit
                    </span>
                  )}
                  {sort === "price" && i === 0 && m.price !== null && (
                    <span>
                      <Check size={13} /> Lowest estimate
                    </span>
                  )}
                  {m.id === preferred && <span>Your linked inspector</span>}
                </div>
                <div className="bk-match-price">
                  <strong>{money(m.price)}</strong>
                  {m.price !== null && <small>estimate</small>}
                </div>
                <div className="bk-match-actions">
                  <button
                    disabled={!m.available}
                    onClick={() => {
                      setSelected(m);
                      setStage(2);
                      setError("");
                    }}
                  >
                    Select
                  </button>
                  <button
                    className="bk-match-profile"
                    aria-expanded={profile?.id === m.id}
                    onClick={() => setProfile(profile?.id === m.id ? null : m)}
                  >
                    View profile
                  </button>
                </div>
              </article>
            ))}
          </div>
          <p className="bk-match-note">
            Working hours are an indication, not a reservation. Existing
            appointments are checked before confirming a booking. Estimates may
            exclude additional fees; overlapping work may change the final
            quote.
          </p>
          {profile && (
            <article ref={profileRef} className="bk-panel">
              <button onClick={() => setProfile(null)}>Close profile</button>
              <InspectorSummary inspector={profile} />
              <a
                href={"/inspectors/" + profile.id}
                target="_blank"
                rel="noreferrer"
              >
                Open profile link ↗
              </a>
            </article>
          )}
        </>
      ) : (
        <>
          <h2>Review your inspection request.</h2>
          <p>
            Your request goes to <strong>{selected.profile.name}</strong>. It
            becomes a confirmed appointment after you accept their time and fee
            proposal.
          </p>
          <div className="bk-facts">
            <div>
              <small>Property</small>
              <strong>{details.address}</strong>
              <span>
                {details.city}, {details.province} {details.postal}
              </span>
            </div>
            <div>
              <small>Preferred appointment</small>
              <strong>
                {formatTime(requestTimes(details).starts, details.timezone)}
              </strong>
              <span>
                {details.duration} hours · {details.timezone}
              </span>
            </div>
            <div>
              <small>Estimated fee</small>
              <strong>{money(selected.price)}</strong>
              <span>Final fee requires your approval</span>
            </div>
          </div>
          <p>
            {serviceSummary(details)} · {details.propertyType}
          </p>
          <p>
            {details.contactName} · {details.phone}
          </p>
          <p className="bk-note">
            {details.notes || "No additional instructions."}
          </p>
          <AttachmentDrafts
            files={attachments}
            onChange={setAttachments}
            disabled={busy || !!sentRequest}
          />
          {sentRequest && (
            <p className="bk-banner">
              Your inspection request was sent. Some file uploads may still need
              to finish. Retry below, or open your inspections and add them
              there.
            </p>
          )}
          <div className="bk-actions">
            {sentRequest && (
              <button disabled={busy} onClick={onDone}>
                Open my inspections
              </button>
            )}
            <button
              disabled={busy || !!sentRequest}
              onClick={() => setStage(chosenInspector ? 0 : 1)}
            >
              Back to {chosenInspector ? "details" : "inspectors"}
            </button>
            <button disabled={busy} className="bk-primary" onClick={send}>
              {busy
                ? "Sending request & files…"
                : sentRequest
                  ? "Retry remaining uploads"
                  : "Send inspection request"}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
