/*
TOP-RIGHT MENUS of the client and inspector pages: the notification bell and,
beside it, the profile menu (change theme, email alerts, log out).
user: { id, name, email }. role: "client" | "inspector".
avatar: what the round profile button shows (the page's own avatar style).
bookingApi/alertsApi: replaced in tests and previews; preview uses samples.
Styles: top-menus.css.
*/
import "./top-menus.css";
import React from "react";
import { service } from "../bookings/services/api.js";
import { previewAlertService } from "../notifications/alert-groups.js";
import NotificationBell from "./NotificationBell.jsx";
import ProfileMenu from "./ProfileMenu.jsx";
import { previewActivity } from "./activity-feed.js";

// Created once, so the bell does not reload on every render.
const PREVIEW = {
  client: previewActivity("client"),
  inspector: previewActivity("inspector"),
  alerts: previewAlertService(),
};

export default function TopMenus({
  user,
  name,
  role,
  avatar,
  onLogout,
  bookingApi,
  alertsApi,
  preview = false,
}) {
  return (
    <div className="top-menus">
      <NotificationBell
        userId={user.id}
        role={role}
        api={bookingApi || (preview ? PREVIEW[role] : service)}
        // Sample notifications have no inspection to open.
        onOpen={preview ? () => {} : undefined}
      />
      <ProfileMenu
        name={name || user.name}
        email={user.email}
        role={role}
        onLogout={onLogout}
        alertsApi={alertsApi || (preview ? PREVIEW.alerts : undefined)}
      >
        {avatar}
      </ProfileMenu>
    </div>
  );
}
