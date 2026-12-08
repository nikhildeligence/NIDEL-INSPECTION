/*
PROFILE MENU: the round profile button in the top-right corner. It opens a
menu with the person's name and three choices:
- Change theme: the colour themes (features/themes), saved in this browser.
- Email alerts: which emails NiDel sends (features/notifications).
- Log out (only where the page passes onLogout).
*/
import React, { useEffect, useId, useRef, useState } from "react";
import { Bell, ChevronLeft, ChevronRight, LogOut, Palette } from "lucide-react";
import ThemeMenu from "../themes/ThemeMenu.jsx";
import { THEMES } from "../themes/themes.js";
import { useTheme } from "../themes/theme-store.js";
import EmailAlertSettings from "../notifications/EmailAlertSettings.jsx";
import { useDropdown } from "./use-dropdown.js";

const ROLE_NAMES = { client: "Client", inspector: "Inspector" };

export default function ProfileMenu({
  name,
  email,
  role,
  onLogout,
  alertsApi,
  children,
}) {
  const { open, setOpen, wrap, button, onBlur } = useDropdown();
  const [view, setView] = useState("main");
  const theme = useTheme();
  const panelId = useId(),
    headingId = useId();
  const back = useRef(null),
    items = useRef({}),
    cameFrom = useRef("");

  // Every opening starts on the main list.
  useEffect(() => {
    if (!open) setView("main");
  }, [open]);

  // Keyboard focus follows the view: back button in a sub-view, and the item
  // you came from when you go back.
  useEffect(() => {
    if (!open) return;
    if (view !== "main") back.current?.focus();
    else if (cameFrom.current) items.current[cameFrom.current]?.focus();
  }, [open, view]);

  function show(next) {
    cameFrom.current = next;
    setView(next);
  }

  const themeName = THEMES.find((t) => t.id === theme)?.name;

  return (
    <div className="top-menu" ref={wrap} onBlur={onBlur}>
      <button
        ref={button}
        type="button"
        className="top-menu-avatar"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={`Profile menu${name ? " for " + name : ""}`}
        title="Profile menu"
        onClick={() => {
          cameFrom.current = "";
          setOpen(!open);
        }}
      >
        {children}
      </button>
      {open && (
        <div className={`top-menu-panel profile-menu is-${view}`} id={panelId}>
          {view === "main" ? (
            <>
              <div className="profile-menu-person">
                <strong>{name || "Your account"}</strong>
                {email && <span>{email}</span>}
                {ROLE_NAMES[role] && <em>{ROLE_NAMES[role]}</em>}
              </div>
              <div className="profile-menu-items">
                <button
                  type="button"
                  ref={(el) => (items.current.theme = el)}
                  onClick={() => show("theme")}
                >
                  <Palette size={18} aria-hidden="true" />
                  <span>Change theme</span>
                  <small>{themeName}</small>
                  <ChevronRight size={17} aria-hidden="true" />
                </button>
                {ROLE_NAMES[role] && (
                  <button
                    type="button"
                    ref={(el) => (items.current.alerts = el)}
                    onClick={() => show("alerts")}
                  >
                    <Bell size={18} aria-hidden="true" />
                    <span>Email alerts</span>
                    <ChevronRight size={17} aria-hidden="true" />
                  </button>
                )}
              </div>
              {onLogout && (
                <div className="profile-menu-items is-last">
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      onLogout();
                    }}
                  >
                    <LogOut size={18} aria-hidden="true" />
                    <span>Log out</span>
                  </button>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="profile-menu-subhead">
                <button
                  type="button"
                  ref={back}
                  aria-label="Back to profile menu"
                  onClick={() => setView("main")}
                >
                  <ChevronLeft size={18} />
                </button>
                <strong id={headingId}>
                  {view === "theme" ? "Change theme" : "Email alerts"}
                </strong>
              </div>
              {view === "theme" ? (
                <ThemeMenu labelledBy={headingId} />
              ) : (
                <div className="profile-menu-alerts">
                  <EmailAlertSettings
                    role={role}
                    email={email}
                    api={alertsApi}
                  />
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
