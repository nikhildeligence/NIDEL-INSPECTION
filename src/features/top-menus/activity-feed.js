/*
RECENT NOTIFICATIONS for the bell: turns booking activity (inspection_events,
the same lines as "Messages & activity") into short notifications. A person is
never notified about something they did themselves.
Which notifications are new is remembered in this browser (localStorage).
*/
import { eventName } from "../bookings/model/booking-model.js";

export const NOTIFICATION_LIMIT = 20;
const seenKey = (userId) => `nidel.notificationsSeen.${userId}`;
// The first time, anything from the last week counts as new.
const FIRST_LOOK = 7 * 24 * 60 * 60 * 1000;

// What each step says. note: show the message, reason or file name under it.
const PHRASES = {
  requested: { text: "sent you an inspection request", kind: "booking" },
  propose: { text: "proposed a time and fee", kind: "booking" },
  approve: { text: "accepted the proposal", kind: "done" },
  reject_proposal: { text: "declined the proposal", kind: "stopped" },
  withdraw_proposal: { text: "withdrew the proposal", kind: "booking" },
  decline: { text: "declined the request", kind: "stopped", note: true },
  cancel: { text: "cancelled the inspection", kind: "stopped", note: true },
  start: { text: "started the inspection", kind: "started" },
  message: { text: "sent you a message", kind: "message", note: true },
  question: {
    text: "asked a question about the report",
    kind: "message",
    note: true,
  },
  client_done: { text: "confirmed everything is OK", kind: "done" },
  information_ask: {
    text: "asked for more details",
    kind: "message",
    note: true,
  },
  information_reply: {
    text: "replied with details",
    kind: "message",
    note: true,
  },
  information_resolve: { text: "reviewed the details", kind: "done" },
  file_added: { text: "added a file", kind: "file", note: true },
  report_delivered: { text: "delivered your report", kind: "report" },
  professional_report_delivered: {
    text: "delivered your report",
    kind: "report",
  },
  report_replaced: { text: "replaced the report", kind: "report" },
  professional_report_replaced: { text: "replaced the report", kind: "report" },
  report_removed: {
    text: "removed the report. A new one will follow.",
    kind: "report",
  },
  professional_report_removed: {
    text: "removed the report. A new one will follow.",
    kind: "report",
  },
  // Star reviews (supabase/07-inspector-reviews.sql); the note is "5 stars".
  review_posted: { text: "left you a review", kind: "review", note: true },
  review_updated: { text: "updated their review", kind: "review", note: true },
  review_replied: {
    text: "replied to your review",
    kind: "message",
    note: true,
  },
};

const timeOf = (iso) => new Date(iso).getTime() || 0;

/**
 * Notifications from activity rows, newest first.
 * rows: inspection_events with `request` (client/inspector ids and names, address).
 */
export function activityItems(rows, { userId, role }) {
  const area = role === "inspector" ? "inspector" : "client";
  return (rows || [])
    .filter((e) => e && e.actor_id !== userId)
    .map((e) => {
      const r = e.request || {};
      const phrase = PHRASES[e.action] || {
        text: eventName(e.action),
        kind: "booking",
      };
      return {
        id: e.id,
        kind: phrase.kind,
        who:
          (e.actor_id === r.client_id
            ? r.client_name
            : e.actor_id === r.inspector_id
              ? r.inspector_name
              : "") || "Someone",
        text: phrase.text,
        note: phrase.note
          ? String(e.note || "")
              .replace(/\s+/g, " ")
              .trim()
          : "",
        place: r.address || "",
        time: timeOf(e.created_at),
        link: `/${area}/inspections/${e.request_id}`,
      };
    })
    .sort((a, b) => b.time - a.time);
}

export const newCount = (items, seen) =>
  (items || []).filter((i) => i.time > seen).length;

export const newestTime = (items) =>
  Math.max(0, ...(items || []).map((i) => i.time));

export function readSeen(userId, now = Date.now()) {
  try {
    const saved = Number(localStorage.getItem(seenKey(userId)));
    if (saved > 0) return saved;
  } catch {
    // Storage blocked: treat the last week as new.
  }
  return now - FIRST_LOOK;
}

export function saveSeen(userId, time) {
  try {
    localStorage.setItem(seenKey(userId), String(time));
  } catch {
    // Not saved: the same notifications show as new next time.
  }
}

// "just now", "5 min ago", "3 hr ago", "yesterday", then a date.
export function timeAgo(time, now = Date.now()) {
  const minutes = Math.round((now - time) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.round(hours / 24);
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  return new Date(time).toLocaleDateString("en-CA", {
    month: "short",
    day: "numeric",
  });
}

// Development previews: sample activity, nothing is loaded or sent.
export function previewActivity(role) {
  const inspector = role === "inspector";
  const me = "preview",
    other = inspector ? "preview-client" : "preview-inspector";
  const request = {
    client_id: inspector ? other : me,
    inspector_id: inspector ? me : other,
    client_name: "Jamie Chen",
    inspector_name: "Alex Morgan",
    address: "48 Maple Avenue, Toronto, ON",
  };
  const ago = (minutes) => new Date(Date.now() - minutes * 60000).toISOString();
  const rows = (
    inspector
      ? [
          ["message", "Could we start at 9:30 instead? The seller asked.", 4],
          ["requested", "", 95],
          ["client_done", "", 26 * 60],
          [
            "question",
            "What does the note on the furnace filter mean?",
            3 * 1440,
          ],
        ]
      : [
          ["propose", "", 6],
          ["message", "I'll bring a ladder for the attic hatch.", 130],
          ["report_delivered", "", 28 * 60],
          ["start", "", 2 * 1440],
        ]
  ).map(([action, note, minutes], i) => ({
    id: i + 1,
    request_id: "00000000-0000-4000-8000-00000000000" + (i + 1),
    actor_id: other,
    action,
    note,
    created_at: ago(minutes),
    request,
  }));
  return { recentActivity: async () => structuredClone(rows) };
}
