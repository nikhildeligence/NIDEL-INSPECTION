/*
EMAIL ALERT GROUPS (supabase/06-email-alerts.sql): the four kinds of email each
person can turn on or off, the words used for them, and the "turn off" link in
every email (/alerts?t=<token>&g=<group>).
*/
export const ALERT_GROUPS = [
  {
    key: "bookings",
    title: "Booking updates",
    label: "booking updates",
    client:
      "New proposals, confirmations, cancellations and when your inspection starts.",
    inspector:
      "New requests, accepted or declined proposals, cancellations, and when a client confirms all done.",
  },
  {
    key: "reports",
    title: "Report updates",
    label: "report updates",
    client: "When a report is ready, replaced or removed.",
    // Inspectors deliver reports, so they get no report emails.
    inspector: null,
  },
  {
    key: "messages",
    title: "Message alerts",
    label: "message alerts",
    client:
      "New messages and requests for more details. At most one email every 15 minutes.",
    inspector:
      "New messages, questions about a report and details added by clients. At most one email every 15 minutes.",
  },
  {
    key: "reminders",
    title: "Reminders",
    label: "reminders",
    client: "A reminder at 10 a.m. the day before each inspection.",
    inspector: "A reminder at 10 a.m. the day before each inspection.",
  },
];

// The groups that apply to a client or an inspector, with their description.
export const groupsFor = (role) => {
  const who = role === "inspector" ? "inspector" : "client";
  return ALERT_GROUPS.filter((g) => g[who]).map((g) => ({
    key: g.key,
    title: g.title,
    text: g[who],
  }));
};

export const groupLabel = (key) =>
  ALERT_GROUPS.find((g) => g.key === key)?.label || "these emails";

// Reads the "turn off" link. A broken or edited link is not valid.
export function alertLink(search) {
  const q = new URLSearchParams(search);
  const token = q.get("t") || "",
    group = q.get("g") || "";
  return {
    token,
    group,
    valid:
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        token,
      ) && ALERT_GROUPS.some((g) => g.key === group),
  };
}

// Supabase answers. Shown to the person, so in plain words.
export function alertError(e) {
  const m = String(e?.message || e || "");
  if (/function .* does not exist|could not find the function/i.test(m))
    return "Email alerts are not set up yet. Run supabase/06-email-alerts.sql in Supabase.";
  if (/failed to fetch|network/i.test(m))
    return "We couldn't reach NiDel. Check your connection and try again.";
  return m || "Something went wrong. Please try again.";
}

// Talks to Supabase. `client` is the Supabase client (null when it isn't set up).
export function createAlertService(client) {
  const call = async (name, args) => {
    if (!client)
      throw new Error(
        "Supabase is not connected yet. Complete project setup first.",
      );
    const { data, error } = await client.rpc(name, args);
    if (error) throw new Error(alertError(error));
    return data;
  };
  return {
    mine: () => call("my_email_alerts"),
    save: (s) =>
      call("save_email_alerts", {
        bookings: !!s.bookings,
        reports: !!s.reports,
        messages: !!s.messages,
        reminders: !!s.reminders,
      }),
    byLink: (token) => call("email_alerts_by_link", { token }),
    turnOff: (token, group) =>
      call("turn_off_email_alerts", { token, alert_group: group }),
  };
}

// Development previews: the same answers, kept in memory.
export function previewAlertService() {
  let s = { bookings: true, reports: true, messages: true, reminders: true };
  return {
    mine: async () => ({ ...s }),
    save: async (next) => {
      s = {
        bookings: !!next.bookings,
        reports: !!next.reports,
        messages: !!next.messages,
        reminders: !!next.reminders,
      };
      return { ...s };
    },
    byLink: async () => ({ ...s }),
    turnOff: async (token, group) => {
      s = { ...s, [group]: false };
      return { ...s };
    },
  };
}
