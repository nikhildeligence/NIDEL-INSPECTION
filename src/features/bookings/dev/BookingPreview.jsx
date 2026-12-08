// Development-only fixtures. Never used by authenticated workspace routes.
import React, { useMemo, useState } from "react";
import ClientWorkspace from "../pages/ClientWorkspace.jsx";
import BookingInbox from "../components/BookingInbox.jsx";
import { blankProfile, DAYS } from "../../inspector-profile/inspector-model.js";
import { ProfessionalProfile } from "../components/PublicProfile.jsx";
import { validateReportFile } from "../model/report-file.js";
import { uuid } from "../../../lib/uuid.js";
import { previewAlertService } from "../../notifications/alert-groups.js";
import {
  previewReviewService,
  sampleReviews,
} from "../../reviews/review-service.js";

// Email alert choices for the preview, kept in memory.
const previewAlerts = previewAlertService();
export default function BookingPreview() {
  const [role, setRole] = useState("client");
  const store = useMemo(() => {
    const client = { id: "preview-client", name: "Jamie Chen", role: "client" },
      inspector = {
        id: "preview-inspector",
        name: "Alex Morgan",
        role: "inspector",
      };
    const profile = {
      ...blankProfile(inspector),
      name: "Alex Morgan",
      company: "Northline Property Inspections",
      bio: "Clear, practical reporting for buyers and owners across Toronto. Residential inspections with a focus on building systems and maintenance priorities.",
      years: "12",
      city: "Toronto",
      province: "Ontario",
      services: ["Pre-purchase home inspection", "Roof inspection"],
      propertyTypes: ["Detached home", "Condominium"],
      serviceAreas: ["Toronto", "Mississauga"],
      experience: { "Pre-purchase home inspection": "201+ inspections" },
      pricing: { "Pre-purchase home inspection": { mode: "fixed", base: 425 } },
      schedule: Object.fromEntries(
        DAYS.map((day) => [
          day,
          { enabled: true, start: "08:00", end: "18:00" },
        ]),
      ),
    };
    let reportCount = 41;
    let rows = [],
      events = [],
      attachments = [],
      questions = [],
      actor = client.id;
    const api = {
      // Star reviews in memory: sample reviews for Alex, and the client's own.
      ...previewReviewService({
        seed: sampleReviews(inspector.id),
        who: () => actor,
        requestFor: (id) => rows.find((x) => x.id === id),
      }),
      directory: async () => [
        { id: inspector.id, profile },
        {
          id: "preview-2",
          profile: {
            ...profile,
            name: "Priya Shah",
            company: "Cedar House Inspections",
            years: "7",
            pricing: {
              "Pre-purchase home inspection": { mode: "fixed", base: 390 },
            },
          },
        },
        {
          id: "preview-3",
          profile: {
            ...profile,
            name: "Daniel Wilson",
            company: "Wilson Building Review",
            availability: "paused",
          },
        },
      ],
      calendar: async (id, start) =>
        Array.from(
          {
            length: new Date(
              Number(start.slice(0, 4)),
              Number(start.slice(5, 7)),
              0,
            ).getDate(),
          },
          (_, i) => ({
            day: start.slice(0, 8) + String(i + 1).padStart(2, "0"),
            status: [
              "available",
              "available",
              "limited",
              "booked",
              "available",
              "unavailable",
              "unavailable",
            ][i % 7],
          }),
        ),
      photo: async () => "",
      list: async () => structuredClone(rows),
      events: async (id) =>
        structuredClone(events.filter((e) => e.request_id === id)),
      // Notification bell: what the other person did (switch roles to try it).
      recentActivity: async (userId, limit = 20) =>
        structuredClone(
          events
            .filter((e) => e.actor_id !== userId)
            .map((e) => {
              const r = rows.find((x) => x.id === e.request_id) || {};
              return {
                ...e,
                request: {
                  client_id: r.client_id,
                  inspector_id: r.inspector_id,
                  client_name: r.client_name,
                  inspector_name: r.inspector_name,
                  address: r.details?.address,
                },
              };
            })
            .reverse()
            .slice(0, limit),
        ),
      create: async (id, i, d, s, e) => {
        const r = {
          id,
          client_id: client.id,
          inspector_id: inspector.id,
          client_name: client.name,
          inspector_name: i === "preview-2" ? "Priya Shah" : inspector.name,
          details: d,
          starts_at: s,
          ends_at: e,
          timezone: d.timezone,
          status: "requested",
          price: null,
          version: 1,
        };
        rows.unshift(r);
        return structuredClone(r);
      },
      startInspection: async (r, checks) =>
        api.act(r, "start", "Readiness checklist confirmed", {}),
      act: async (r, a, n, p) => {
        const next = {
          ...rows.find((x) => x.id === r.id),
          version: r.version + 1,
        };
        if (a === "propose") {
          next.prior_status = r.status;
          next.status = "proposed";
          next.proposed_by = actor;
          next.proposal = {
            starts_at: p.starts,
            ends_at: p.ends,
            price: p.price,
          };
        }
        if (a === "approve") {
          Object.assign(next, next.proposal, {
            status: "confirmed",
            proposal: null,
            proposed_by: null,
            prior_status: null,
          });
        }
        if (["reject_proposal", "withdraw_proposal"].includes(a)) {
          Object.assign(next, {
            status: r.prior_status,
            proposal: null,
            proposed_by: null,
            prior_status: null,
          });
        }
        if (a === "cancel") next.status = "cancelled";
        if (a === "decline") next.status = "declined";
        if (a === "start") next.status = "in_progress";
        // Simulated report states: no file is stored in this preview.
        if (a === "report_delivered" || a === "report_replaced")
          Object.assign(next, {
            status: "completed",
            report_path: r.id + "/" + uuid() + ".pdf",
          });
        if (a === "report_removed")
          Object.assign(next, {
            status: next.professional_report_path ? "completed" : "in_progress",
            report_path: null,
          });
        if (
          a === "professional_report_delivered" ||
          a === "professional_report_replaced"
        )
          Object.assign(next, {
            status: "completed",
            professional_report_path: r.id + "/" + uuid() + ".pdf",
          });
        if (a === "professional_report_removed")
          Object.assign(next, {
            status: next.report_path ? "completed" : "in_progress",
            professional_report_path: null,
          });
        // Like supabase/05-client-review.sql: the client's review of the report.
        const client = actor === next.client_id;
        if (
          (a === "message" || a === "question") &&
          next.status === "completed" &&
          !next.client_done_at
        )
          next.question_open_at = client
            ? next.question_open_at || new Date().toISOString()
            : null;
        if (a === "client_done")
          Object.assign(next, {
            client_done_at: new Date().toISOString(),
            question_open_at: null,
          });
        if (next.status !== "completed")
          Object.assign(next, { client_done_at: null, question_open_at: null });
        // Like the database: a report number is given once, when first confirmed.
        if (
          !next.report_number &&
          ["confirmed", "in_progress", "completed"].includes(next.status)
        )
          next.report_number =
            "NDI-" +
            new Date().getFullYear() +
            "-" +
            String(++reportCount).padStart(5, "0");
        rows = rows.map((x) => (x.id === r.id ? next : x));
        events.push({
          id: events.length + 1,
          request_id: r.id,
          actor_id: actor,
          action: a,
          note:
            a === "client_done"
              ? "Everything is OK. The inspection is all done." +
                (n?.trim() ? " " + n.trim() : "")
              : n,
          created_at: new Date().toISOString(),
        });
        return structuredClone(next);
      },
      attachments: async (id) =>
        structuredClone(attachments.filter((f) => f.request_id === id)),
      questions: async (id) =>
        structuredClone(questions.filter((q) => q.request_id === id)),
      uploadAttachment: async (id, entry) => {
        const f = {
          id: entry.id,
          request_id: id,
          object_path: entry.id,
          label: entry.label,
          file_name: entry.file.name,
          size_bytes: entry.file.size,
        };
        if (!attachments.some((x) => x.id === entry.id)) attachments.push(f);
        return f;
      },
      attachmentLink: async () => {
        throw Error(
          "File content is not stored in this local preview. Use the connected workspace for uploads.",
        );
      },
      information: async (id, qid, operation, body) => {
        if (operation === "ask")
          questions.push({
            id: qid,
            request_id: id,
            question: body,
            answer: null,
            resolved: false,
          });
        else
          questions = questions.map((q) =>
            q.id === qid
              ? {
                  ...q,
                  ...(operation === "reply"
                    ? { answer: body }
                    : { resolved: true }),
                }
              : q,
          );
        return questions.find((q) => q.id === qid);
      },
      // Preview only: records the report state change, never stores the PDF.
      uploadReport: async (r, file, onPhase = () => {}) => {
        await validateReportFile(file);
        onPhase("Submitting report…");
        return api.act(
          r,
          r.report_path ? "report_replaced" : "report_delivered",
          r.report_path
            ? "Preview: the client now sees the new report."
            : "Preview: report delivered. No file is stored.",
        );
      },
      uploadProfessionalReport: async (r, file, onPhase = () => {}) => {
        await validateReportFile(file);
        onPhase("Submitting report…");
        return api.act(
          r,
          r.professional_report_path
            ? "professional_report_replaced"
            : "professional_report_delivered",
          "Preview: professional report delivered. No file is stored.",
        );
      },
      removeProfessionalReport: async (r, reason = "") =>
        api.act(
          r,
          "professional_report_removed",
          reason.trim() || "The inspector removed the professional report.",
        ),
      removeReport: async (r, reason = "") =>
        api.act(
          r,
          "report_removed",
          reason.trim() ||
            "The inspector removed the delivered report. A new report will follow.",
        ),
      reportLink: async () => {
        throw Error("No real reports in preview.");
      },
    };
    return {
      api,
      profile,
      client,
      inspector,
      setActor: (id) => {
        actor = id;
      },
    };
  }, []);
  if (location.search.includes("public-profile"))
    return (
      <>
        <div style={{ padding: 10, background: "#fff1c9" }}>
          LOCAL PREVIEW · Sample inspector and availability
        </div>
        <ProfessionalProfile
          record={{ id: store.inspector.id, profile: store.profile }}
          api={store.api}
        />
      </>
    );
  const user = role === "client" ? store.client : store.inspector;
  store.setActor(user.id);
  return (
    <>
      <div
        style={{
          padding: "10px 20px",
          background: "#fff1c9",
          color: "#614e22",
          display: "flex",
          gap: 20,
          alignItems: "center",
        }}
      >
        LOCAL PREVIEW · Sample people · Nothing is sent or saved{" "}
        <button
          onClick={() => setRole(role === "client" ? "inspector" : "client")}
        >
          Switch to {role === "client" ? "inspector" : "client"}
        </button>
      </div>
      {role === "client" ? (
        <ClientWorkspace
          user={user}
          api={store.api}
          alerts={previewAlerts}
          logout={async () => {
            location.href = "/";
          }}
        />
      ) : (
        <main style={{ maxWidth: 1200, margin: "30px auto", padding: 20 }}>
          <h1>Inspector booking preview</h1>
          <BookingInbox user={user} api={store.api} />
        </main>
      )}
    </>
  );
}
