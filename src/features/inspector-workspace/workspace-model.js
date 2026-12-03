// Calendar and availability use the inspector's time zone, not the visitor's.
export function dateKey(date = new Date(), timeZone = "America/Toronto") {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}
export function calendarDays(year, month) {
  const first = new Date(Date.UTC(year, month, 1));
  const offset = (first.getUTCDay() + 6) % 7;
  return Array.from({ length: 42 }, (_, i) => {
    const day = new Date(Date.UTC(year, month, i - offset + 1));
    return {
      key: day.toISOString().slice(0, 10),
      number: day.getUTCDate(),
      current: day.getUTCMonth() === month,
      weekday: [
        "Sunday",
        "Monday",
        "Tuesday",
        "Wednesday",
        "Thursday",
        "Friday",
        "Saturday",
      ][day.getUTCDay()],
    };
  });
}
export function availabilityOn(data, date) {
  const period = data.blockedDates.find((x) => x.from <= date && x.to >= date);
  if (period)
    return {
      label: "Time off",
      detail: period.reason || "Unavailable on this date",
      kind: "away",
    };
  if (data.availability !== "accepting")
    return {
      label: "Requests paused",
      detail: "Your profile is set to not accepting requests.",
      kind: "off",
    };
  const weekday = [
    "Sunday",
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
  ][new Date(date + "T12:00:00Z").getUTCDay()];
  const hours = data.schedule[weekday];
  return hours?.enabled
    ? {
        label: "Working day",
        detail: `${hours.start}–${hours.end}`,
        kind: "working",
      }
    : {
        label: "Day off",
        detail: "Outside your weekly working hours.",
        kind: "off",
      };
}
export function credentialReminders(data, today) {
  return [
    ["Licence", data.licenceStatus === "licensed", data.licenceExpiry],
    ["Insurance", data.insuranceStatus === "insured", data.insuranceExpiry],
  ].flatMap(([name, active, expiry]) => {
    if (!active || !expiry) return [];
    const days = Math.round(
      (Date.parse(expiry + "T12:00:00Z") - Date.parse(today + "T12:00:00Z")) /
        86400000,
    );
    return days <= 30
      ? [
          {
            name,
            expiry,
            expired: days < 0,
            message:
              days < 0
                ? `${name} expired on ${expiry}`
                : `${name} expires ${days === 0 ? "today" : `in ${days} days`}`,
          },
        ]
      : [];
  });
}
