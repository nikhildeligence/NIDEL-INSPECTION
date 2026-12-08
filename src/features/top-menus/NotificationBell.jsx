/*
NOTIFICATION BELL: beside the profile button in the top-right corner. Shows
how many updates are new and, when opened, the most recent updates on this
person's inspections (requests, proposals, messages, reports…). Each one
opens that inspection. Checks for new ones every minute while the tab is open.
Opening the list marks everything as seen (remembered in this browser).
*/
import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  Bell,
  CalendarClock,
  CheckCircle2,
  FileText,
  MessageSquare,
  Paperclip,
  PlayCircle,
  RefreshCw,
  Star,
  XCircle,
} from "lucide-react";
import { bookingError } from "../bookings/services/booking-service.js";
import { openPage } from "../../lib/navigation.js";
import {
  NOTIFICATION_LIMIT,
  activityItems,
  newCount,
  newestTime,
  readSeen,
  saveSeen,
  timeAgo,
} from "./activity-feed.js";
import { useDropdown } from "./use-dropdown.js";

const ICONS = {
  booking: CalendarClock,
  done: CheckCircle2,
  stopped: XCircle,
  started: PlayCircle,
  message: MessageSquare,
  file: Paperclip,
  report: FileText,
  review: Star,
};
const CHECK_EVERY = 60 * 1000;

export default function NotificationBell({
  userId,
  role,
  api,
  onOpen = (item) => openPage(item.link),
}) {
  const { open, setOpen, wrap, button, onBlur } = useDropdown();
  const [items, setItems] = useState(null),
    [error, setError] = useState(""),
    [seen, setSeen] = useState(() => readSeen(userId)),
    [now, setNow] = useState(() => Date.now());
  const seenAtOpen = useRef(seen);
  const panelId = useId(),
    headingId = useId();

  const load = useCallback(async () => {
    try {
      const rows = await api.recentActivity(userId, NOTIFICATION_LIMIT);
      setItems(activityItems(rows, { userId, role }));
      setError("");
    } catch (e) {
      setError(bookingError(e));
      setItems((before) => before || []);
    } finally {
      setNow(Date.now());
    }
  }, [api, userId, role]);

  // Load now, then every minute while the tab is visible.
  useEffect(() => {
    load();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, CHECK_EVERY);
    const visible = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", visible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [load]);

  // While the list is open, everything in it counts as seen.
  useEffect(() => {
    if (!open) return;
    const newest = newestTime(items);
    if (newest > seen) {
      saveSeen(userId, newest);
      setSeen(newest);
    }
  }, [open, items, seen, userId]);

  const unread = error ? 0 : newCount(items, seen);

  function toggle() {
    if (!open) {
      seenAtOpen.current = seen;
      load();
    }
    setOpen(!open);
  }

  return (
    <div className="top-menu" ref={wrap} onBlur={onBlur}>
      <button
        ref={button}
        type="button"
        className="top-menu-bell"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={
          unread ? `Notifications, ${unread} new` : "Notifications, nothing new"
        }
        title="Notifications"
        onClick={toggle}
      >
        <Bell size={19} aria-hidden="true" />
        {unread > 0 && (
          <span className="top-menu-badge" aria-hidden="true">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>
      {open && (
        <div
          className="top-menu-panel notification-panel"
          id={panelId}
          role="region"
          aria-labelledby={headingId}
        >
          <div className="notification-head">
            <strong id={headingId}>Notifications</strong>
            <span>Your recent updates</span>
          </div>
          {error ? (
            <div className="notification-empty">
              <p>{error}</p>
              <button type="button" onClick={load}>
                <RefreshCw size={15} aria-hidden="true" /> Try again
              </button>
            </div>
          ) : items === null ? (
            <p className="notification-loading" role="status">
              Loading…
            </p>
          ) : items.length === 0 ? (
            <div className="notification-empty">
              <Bell size={22} aria-hidden="true" />
              <strong>No notifications yet</strong>
              <p>Updates about your inspections will show up here.</p>
            </div>
          ) : (
            <ul className="notification-list">
              {items.map((item) => {
                const Icon = ICONS[item.kind] || Bell;
                const fresh = item.time > seenAtOpen.current;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      className={fresh ? "is-new" : ""}
                      onClick={() => {
                        setOpen(false);
                        onOpen(item);
                      }}
                    >
                      <span
                        className={`notification-icon is-${item.kind}`}
                        aria-hidden="true"
                      >
                        <Icon size={17} />
                      </span>
                      <span className="notification-text">
                        <span>
                          <strong>{item.who}</strong> {item.text}
                        </span>
                        {item.note && <q>{item.note}</q>}
                        <small>
                          {item.place && <>{item.place} · </>}
                          {timeAgo(item.time, now)}
                          {fresh && (
                            <span className="top-menu-sr-only"> · new</span>
                          )}
                        </small>
                      </span>
                      {fresh && (
                        <i className="notification-dot" aria-hidden="true" />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
