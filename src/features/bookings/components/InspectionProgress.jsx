/*
INSPECTION PROGRESS (client view): where the booking is, in simple steps:
Requested → Confirmed → Inspection → Report ready → Payment → All done.
Payment is shown as "coming soon" until online payment is added.
*/
import React from "react";
import { Check, Clock } from "lucide-react";
import { progressSteps } from "../model/booking-model.js";

export default function InspectionProgress({ request: r }) {
  if (["cancelled", "declined"].includes(r.status))
    return (
      <p className="bk-progress-closed" role="status">
        This request was {r.status === "declined" ? "declined" : "cancelled"}.
        See Messages & activity for the reason.
      </p>
    );
  const { steps, current } = progressSteps(r);
  return (
    <ol className="bk-progress" aria-label="Inspection progress">
      {steps.map((s, i) => (
        <li
          key={s.label}
          className={
            s.done
              ? "is-done"
              : i === current
                ? "is-current"
                : s.soon
                  ? "is-soon"
                  : ""
          }
          aria-current={i === current ? "step" : undefined}
        >
          <span className="bk-progress-dot" aria-hidden="true">
            {s.done ? (
              <Check size={14} />
            ) : s.soon ? (
              <Clock size={13} />
            ) : (
              i + 1
            )}
          </span>
          <span>
            <strong>{s.label}</strong>
            <small>{s.note}</small>
          </span>
        </li>
      ))}
    </ol>
  );
}
