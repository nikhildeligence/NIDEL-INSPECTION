/*
REQUEST DETAILS: everything about one inspection request for the client or
the inspector: times, fee, proposals, actions (accept, reschedule, cancel,
start, report), files, questions and activity history.
*/
import "../styles/bookings.css";
import CustomReportDialog from "./CustomReportDialog.jsx";
import InspectionStartDialog from "./InspectionStartDialog.jsx";
import React, { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Check, FileText, MessageSquare, Sparkles } from "lucide-react";
import {
  allowedActions,
  formatTime,
  money,
  requestTimes,
  selectedServices,
  serviceSummary,
  timeParts,
} from "../model/booking-model.js";
import { bookingError } from "../services/booking-service.js";
import { isComputer } from "../../inspection-report/model/device.js";
import { RequestSupportingData } from "./RequestSupportingData.jsx";
import { Field, Badge, ErrorNotice } from "./ui.jsx";
import InspectionProgress from "./InspectionProgress.jsx";
import { service, reportService } from "../services/api.js";
import { openPage } from "../../../lib/navigation.js";
import { openPendingTab } from "../../../lib/new-tab.js";

const labels = {
  propose: "Propose time & fee",
  approve: "Accept proposal",
  reject_proposal: "Decline proposal",
  withdraw_proposal: "Withdraw proposal",
  decline: "Decline request",
  cancel: "Cancel inspection",
  start: "Start inspection",
  deliver: "Deliver report",
  replace_report: "Replace report",
  delete_report: "Delete report",
};
// The plan popup loads only when an inspector clicks Generate report on a phone or tablet.
const ReportPlanDialog = lazy(
  () => import("../../inspection-report/components/ReportPlanDialog.jsx"),
);

export default function RequestDetail({
  request: r,
  user,
  onChange,
  api = service,
}) {
  const detailRef = useRef(null);
  useEffect(() => {
    detailRef.current?.scrollIntoView({ block: "start" });
  }, [r.id]);
  const [detailTab, setDetailTab] = useState("overview");
  const [inspectionDialog, setInspectionDialog] = useState(null);
  const [activityRevision, setActivityRevision] = useState(0);
  const [events, setEvents] = useState([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [action, setAction] = useState(""),
    [note, setNote] = useState(""),
    [file, setFile] = useState(null),
    [url, setUrl] = useState(""),
    // Replace, Delete and Open report first ask which report: basic or professional.
    [reportChoice, setReportChoice] = useState("");
  const initial = timeParts(r.starts_at, r.timezone);
  const [proposal, setProposal] = useState({
    ...initial,
    duration: String(
      (Date.parse(r.ends_at) - Date.parse(r.starts_at)) / 3600000,
    ),
    timezone: r.timezone,
    price: r.price ?? "",
  });
  useEffect(() => {
    let live = true;
    api
      .events(r.id)
      .then((v) => {
        if (live) setEvents(v);
      })
      .catch((e) => {
        if (live) setError(bookingError(e));
      });
    return () => {
      live = false;
    };
  }, [r.id, r.version, api, activityRevision]);
  const actions = allowedActions(r, user.id),
    inspector = user.id === r.inspector_id;
  // "Which report?" box, shown right under the Replace, Delete or Open report button.
  const reportChoiceBox = (kind) =>
    reportChoice === kind && (
      <div
        className="bk-report-choice"
        role="group"
        aria-labelledby="report-choice-title"
      >
        <p id="report-choice-title">
          <strong>Which report do you want to {reportChoice}?</strong>
        </p>
        <button
          className="bk-primary"
          disabled={busy}
          onClick={async () => {
            const choice = reportChoice;
            setReportChoice("");
            if (choice === "replace") setInspectionDialog("replace");
            if (choice === "delete") {
              setAction("delete_report");
              setNote("");
            }
            if (choice === "open") {
              setBusy(true);
              try {
                setUrl(await api.reportLink(r.report_path));
              } catch (e) {
                setError(bookingError(e));
              } finally {
                setBusy(false);
              }
            }
          }}
        >
          Basic report
        </button>
        <button disabled aria-describedby="report-choice-soon">
          Professional report
          <small id="report-choice-soon">Coming soon</small>
        </button>
        <button
          className="bk-report-choice-cancel"
          onClick={() => setReportChoice("")}
        >
          Cancel
        </button>
      </div>
    );
  // Client: open the delivered basic report in a new tab (the tab opens straight
  // away so the browser allows it; the link is short-lived and private).
  async function openBasicReport() {
    const tab = openPendingTab();
    setBusy(true);
    setError("");
    setUrl("");
    try {
      const link = await api.reportLink(r.report_path);
      if (!tab.show(link)) setUrl(link);
    } catch (e) {
      tab.close();
      setError(bookingError(e));
    } finally {
      setBusy(false);
    }
  }
  // Client: jump to the conversation and start a message.
  function messageInspector() {
    setReportChoice("");
    setDetailTab("activity");
    setAction("message");
    setNote("");
    setError("");
    requestAnimationFrame(() =>
      document.querySelector(".bk-action-form textarea")?.focus(),
    );
  }
  const actionLabel = (name) =>
    name === "deliver"
      ? "Add inspection report"
      : name === "propose" &&
          (r.status === "confirmed" || r.prior_status === "confirmed")
        ? "Propose new time or change fee"
        : labels[name];
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setUrl("");
    try {
      let next;
      if (action === "deliver") {
        if (!file) throw Error("Choose a PDF report.");
        next = await api.uploadReport(r, file);
      } else if (action === "delete_report") {
        next = await api.removeReport(r, note);
      } else {
        let p = {};
        if (action === "propose") {
          if (
            proposal.price === "" ||
            !Number.isFinite(Number(proposal.price)) ||
            Number(proposal.price) < 0
          )
            throw Error("Enter the total CAD fee.");
          p = { ...requestTimes(proposal), price: Number(proposal.price) };
        }
        next = await api.act(r, action, note, p);
      }
      onChange(next);
      setAction("");
      setNote("");
      setFile(null);
    } catch (e) {
      setError(bookingError(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section ref={detailRef} className="bk-panel bk-detail bk-assignment">
      <header>
        <div>
          <span className="bk-eyebrow">
            {inspector ? "ASSIGNMENT DETAILS" : "YOUR INSPECTION"}
          </span>
          <h2>{r.details.address}</h2>
        </div>
        <Badge status={r.status} />
      </header>
      <p>
        {r.details.city}, {r.details.province} · {r.details.postal}
      </p>
      {!inspector && <InspectionProgress request={r} />}
      <div className="bk-facts">
        <div>
          <small>
            {["requested", "proposed"].includes(r.status) &&
            r.prior_status !== "confirmed"
              ? "Requested time · not confirmed"
              : "Appointment"}
          </small>
          <strong>{formatTime(r.starts_at, r.timezone)}</strong>
          <span>
            {r.timezone} ·{" "}
            {(Date.parse(r.ends_at) - Date.parse(r.starts_at)) / 3600000} hours
          </span>
        </div>
        <div>
          <small>{inspector ? "Client" : "Inspector"}</small>
          <strong>{inspector ? r.client_name : r.inspector_name}</strong>
          <span>{serviceSummary(r.details)}</span>
        </div>
        <div>
          <small>Agreed fee</small>
          <strong>{money(r.price)}</strong>
          <span>Payment arranged with inspector</span>
        </div>
      </div>
      <nav className="bk-detail-tabs" aria-label="Assignment sections">
        {[
          ["overview", "Overview"],
          ["files", "Documents & photos"],
          ["questions", "Additional details"],
          ["activity", "Messages & activity"],
        ].map(([key, label]) => (
          <button
            key={key}
            aria-pressed={detailTab === key}
            onClick={() => setDetailTab(key)}
          >
            {label}
          </button>
        ))}
      </nav>
      <div className="bk-assignment-layout">
        <div className="bk-assignment-content">
          <div hidden={detailTab !== "overview"}>
            <section className="bk-detail-card">
              <h3>Property & inspection scope</h3>
              <dl className="bk-detail-grid">
                <div>
                  <dt>Property type</dt>
                  <dd>{r.details.propertyType || "Not provided"}</dd>
                </div>
                <div>
                  <dt>Floor area</dt>
                  <dd>
                    {r.details.area
                      ? r.details.area + " " + r.details.unit
                      : "Not provided"}
                  </dd>
                </div>
                <div>
                  <dt>Inspection deadline</dt>
                  <dd>{r.details.deadline || "Not specified"}</dd>
                </div>
                <div>
                  <dt>{inspector ? "Client budget" : "Your budget"}</dt>
                  <dd>
                    {Number(r.details.budget) > 0
                      ? money(Number(r.details.budget))
                      : "Not specified"}
                  </dd>
                </div>
              </dl>
              <h4>Requested services</h4>
              <div className="bk-scope-list">
                {selectedServices(r.details).map((name) => (
                  <span key={name}>
                    <Check size={15} />
                    {name}
                  </span>
                ))}
              </div>
            </section>
            <section className="bk-detail-card">
              <h3>{inspector ? "Client contact" : "Your contact details"}</h3>
              <dl className="bk-detail-grid">
                <div>
                  <dt>Contact name</dt>
                  <dd>{r.details.contactName || r.client_name}</dd>
                </div>
                <div>
                  <dt>Phone</dt>
                  <dd>{r.details.phone || "Not provided"}</dd>
                </div>
                <div>
                  <dt>Preferred language</dt>
                  <dd>{r.details.language || "Not specified"}</dd>
                </div>
              </dl>
            </section>
            <section className="bk-detail-card">
              <h3>Access & instructions</h3>
              <p className="bk-preserve-text">
                {r.details.notes ||
                  (inspector
                    ? "The client has not provided additional access instructions."
                    : "You have not added access instructions.")}
              </p>
            </section>
          </div>
          <div hidden={!["files", "questions"].includes(detailTab)}>
            <RequestSupportingData
              request={r}
              user={user}
              api={api}
              section={detailTab}
              onActivity={() => setActivityRevision((v) => v + 1)}
            />
          </div>
          <section className="bk-detail-card" hidden={detailTab !== "activity"}>
            <header>
              <div>
                <h3>Messages & activity</h3>
                <p>Booking updates and your conversation, newest first.</p>
              </div>
              <button
                disabled={busy}
                onClick={() => {
                  setAction("message");
                  setNote("");
                }}
              >
                Write a message
              </button>
            </header>
            {!events.length && (
              <p className="bk-muted">No conversation updates yet.</p>
            )}
            <ol className="bk-history">
              {[...events].reverse().map((event) => (
                <li key={event.id}>
                  <strong>
                    {event.actor_id === user.id
                      ? "You"
                      : event.actor_id === r.inspector_id
                        ? r.inspector_name
                        : r.client_name}{" "}
                    · {event.action.replaceAll("_", " ")}
                  </strong>
                  <small>{formatTime(event.created_at, r.timezone)}</small>
                  {event.note && <p>{event.note}</p>}
                </li>
              ))}
            </ol>
          </section>
        </div>
        <aside className="bk-assignment-actions" aria-label="Booking actions">
          <span className="bk-eyebrow">NEXT STEP</span>
          <h3>
            {r.status === "requested"
              ? inspector
                ? "Review this request"
                : "Awaiting inspector response"
              : r.status === "completed"
                ? inspector
                  ? "Inspection completed"
                  : "Your report is ready"
                : r.status === "cancelled" || r.status === "declined"
                  ? "Request closed"
                  : inspector
                    ? "Manage this inspection"
                    : r.status === "in_progress"
                      ? "Inspection in progress"
                      : r.status === "proposed"
                        ? "Review the proposal"
                        : "Appointment confirmed"}
          </h3>
          {r.status === "requested" && (
            <p className="bk-banner">
              {inspector
                ? "Review the property and files, ask for anything missing, then propose a time and total fee."
                : "Your inspector will review the details and propose a time and total fee for your approval."}
            </p>
          )}
          {r.proposal && (
            <div className="bk-banner">
              <h3>
                {r.proposed_by === user.id
                  ? "Your proposal is awaiting approval"
                  : "New proposal to review"}
              </h3>
              <p>
                {formatTime(r.proposal.starts_at, r.timezone)} —{" "}
                {formatTime(r.proposal.ends_at, r.timezone)} ·{" "}
                {money(r.proposal.price)}
              </p>
              <p>
                {r.prior_status === "confirmed"
                  ? "Your existing appointment stays in place until this change is accepted."
                  : "The appointment is reserved only after the other person accepts."}
              </p>
            </div>
          )}
          <ErrorNotice error={error} />
          <div className="bk-actions">
            {actions.map((a) => (
              <React.Fragment key={a}>
                <button
                  disabled={busy}
                  className={
                    ["approve", "propose", "start", "deliver"].includes(a)
                      ? "bk-primary"
                      : ["decline", "cancel", "delete_report"].includes(a)
                        ? "bk-action-danger"
                        : ""
                  }
                  onClick={() => {
                    if (["replace_report", "delete_report"].includes(a)) {
                      setAction("");
                      setUrl("");
                      setError("");
                      setReportChoice(
                        a === "replace_report" ? "replace" : "delete",
                      );
                      return;
                    }
                    setReportChoice("");
                    if (["start", "deliver"].includes(a)) {
                      setAction("");
                      setUrl("");
                      setInspectionDialog(a === "start" ? "start" : "report");
                      return;
                    }
                    if (a === "propose")
                      setProposal({
                        ...timeParts(r.starts_at, r.timezone),
                        duration: String(
                          (Date.parse(r.ends_at) - Date.parse(r.starts_at)) /
                            3600000,
                        ),
                        timezone: r.timezone,
                        price: r.price ?? "",
                      });
                    setAction(a);
                    setNote("");
                    setError("");
                  }}
                >
                  {actionLabel(a)}
                </button>
                {a === "replace_report" && reportChoiceBox("replace")}
                {a === "delete_report" && reportChoiceBox("delete")}
              </React.Fragment>
            ))}
            {inspector && r.report_path && (
              <button
                disabled={busy}
                onClick={() => {
                  setAction("");
                  setUrl("");
                  setReportChoice("open");
                }}
              >
                Open report
              </button>
            )}
            {reportChoiceBox("open")}
          </div>
          {!inspector && (
            <section
              className="bk-client-reports"
              aria-labelledby="client-reports-title"
            >
              <h4 id="client-reports-title">Your reports</h4>
              <div className="bk-client-report">
                <FileText size={18} aria-hidden="true" />
                <div>
                  <strong>Basic report</strong>
                  <small>
                    {r.report_path
                      ? "Ready to open"
                      : "Your inspector sends it after the visit"}
                  </small>
                </div>
                <span
                  className={
                    "bk-report-pill" + (r.report_path ? " is-ready" : "")
                  }
                >
                  {r.report_path ? "Ready" : "Not ready yet"}
                </span>
              </div>
              <button
                className="bk-primary"
                disabled={busy || !r.report_path}
                onClick={openBasicReport}
              >
                Open basic report
              </button>
              <div className="bk-client-report is-pro">
                <Sparkles size={18} aria-hidden="true" />
                <div>
                  <strong>Professional report</strong>
                  <small>A complete report written with AI</small>
                </div>
                <span className="bk-report-pill is-soon">Coming soon</span>
              </div>
              <button disabled>Open professional report</button>
            </section>
          )}
          {!inspector && (
            <button className="bk-message-button" onClick={messageInspector}>
              <MessageSquare size={16} /> Message your inspector
            </button>
          )}
          {url && (
            <p>
              <a href={url} target="_blank" rel="noreferrer">
                View basic report PDF (link expires in 60 seconds) ↗
              </a>
            </p>
          )}
          {action && (
            <form className="bk-action-form" onSubmit={submit}>
              <h3>
                {action === "deliver"
                  ? "Upload custom basic report"
                  : action === "delete_report"
                    ? "Delete basic report"
                    : actionLabel(action) || "Send message"}
              </h3>
              {action === "propose" && (
                <>
                  <p>
                    All times use {r.timezone}. Enter the total fee, including
                    applicable taxes and travel.
                  </p>
                  <div className="bk-form-grid">
                    {[
                      ["date", "Date", "date"],
                      ["time", "Time", "time"],
                      ["duration", "Duration (hours)", "number"],
                      ["price", "Total fee (CAD)", "number"],
                    ].map(([key, label, type]) => (
                      <Field key={key} label={label}>
                        <input
                          required
                          type={type}
                          min={key === "duration" ? 0.5 : 0}
                          max={key === "duration" ? 12 : undefined}
                          step={type === "number" ? "0.01" : undefined}
                          disabled={busy || (key === "price" && !inspector)}
                          value={proposal[key]}
                          onChange={(e) =>
                            setProposal({ ...proposal, [key]: e.target.value })
                          }
                        />
                      </Field>
                    ))}
                  </div>
                </>
              )}
              {action === "deliver" ? (
                <Field label="Final inspection report · PDF, up to 10 MB">
                  <input
                    type="file"
                    required
                    accept="application/pdf"
                    disabled={busy}
                    onChange={(e) => setFile(e.target.files?.[0])}
                  />
                </Field>
              ) : (
                <Field
                  label={
                    ["cancel", "decline"].includes(action)
                      ? "Reason (required)"
                      : action === "delete_report"
                        ? "Reason (optional, shown to the client)"
                        : "Message / notes"
                  }
                >
                  <textarea
                    required={["cancel", "decline", "message"].includes(action)}
                    minLength={
                      ["cancel", "decline"].includes(action) ? 3 : undefined
                    }
                    maxLength={2000}
                    value={note}
                    disabled={busy}
                    onChange={(e) => setNote(e.target.value)}
                  />
                </Field>
              )}
              {action === "cancel" && (
                <p>
                  This cancels this inspection only. It does not terminate a
                  property purchase. Arrange any payment or refund directly with
                  the inspector.
                </p>
              )}
              {action === "deliver" && (
                <p>
                  Delivering makes this PDF available to the client and marks
                  the inspection complete.
                </p>
              )}
              {action === "delete_report" && (
                <p className="bk-delete-report-warning">
                  The client loses access to this basic report straight away and
                  the file is deleted. The inspection returns to In progress so
                  you can add a new report.
                </p>
              )}
              <div className="bk-actions">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setAction("")}
                >
                  Back
                </button>
                <button
                  className={
                    action === "delete_report"
                      ? "bk-action-danger"
                      : "bk-primary"
                  }
                  disabled={busy}
                >
                  {busy
                    ? "Saving…"
                    : action === "deliver"
                      ? "Deliver report & complete inspection"
                      : action === "delete_report"
                        ? "Delete basic report"
                        : "Confirm " +
                          (actionLabel(action) || "message").toLowerCase()}
                </button>
              </div>
            </form>
          )}
          {inspector &&
            !["completed", "cancelled", "declined"].includes(r.status) && (
              <button
                className="bk-question-shortcut"
                onClick={() => setDetailTab("questions")}
              >
                Need more information? Ask the client
              </button>
            )}
        </aside>
      </div>
      {["upload", "replace-upload"].includes(inspectionDialog) && (
        <CustomReportDialog
          request={r}
          replacing={inspectionDialog === "replace-upload"}
          api={api}
          onDelivered={onChange}
          onClose={() => setInspectionDialog(null)}
        />
      )}
      {inspectionDialog === "plan" && (
        <Suspense fallback={null}>
          <ReportPlanDialog
            request={r}
            user={user}
            reportApi={reportService}
            onClose={() => setInspectionDialog(null)}
            onStart={(mode) =>
              openPage(
                `/inspector/inspections/${r.id}/` +
                  (mode === "desk" ? "report" : "capture?mode=" + mode),
              )
            }
          />
        </Suspense>
      )}
      {["start", "report", "replace"].includes(inspectionDialog) && (
        <InspectionStartDialog
          key={inspectionDialog}
          mode={inspectionDialog}
          request={r}
          onClose={() => setInspectionDialog(null)}
          onStart={async (checks) => {
            const next = await api.startInspection(r, checks);
            onChange(next);
            setInspectionDialog("report");
          }}
          onGenerate={() => {
            // Development previews use sample report data instead.
            if (import.meta.env.DEV && location.pathname.startsWith("/dev/"))
              return openPage("/dev/report-builder");
            // Computers open the report page directly; phones and tablets plan
            // the order first, then use the camera.
            if (isComputer())
              return openPage(`/inspector/inspections/${r.id}/report`);
            setInspectionDialog("plan");
          }}
          onUpload={() => {
            setInspectionDialog(
              inspectionDialog === "replace" ? "replace-upload" : "upload",
            );
            setAction("");
            setError("");
          }}
        />
      )}
    </section>
  );
}
