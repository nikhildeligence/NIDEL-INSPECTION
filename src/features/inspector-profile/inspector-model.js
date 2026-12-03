/*
INSPECTOR PROFILE DATA AND RULES: No React or network calls here.
The profile page uses these defaults, allowed choices and validation functions.
Step numbers start at 0 in code: 0 is Business details and 5 is Review.
Browser validation guides users; it does not verify credentials or replace server checks.
*/
// Step titles are shared by navigation and validation.
export const STEPS = [
  "Business details",
  "Services & experience",
  "Service area",
  "Fees & availability",
  "Credentials & documents",
  "Review",
];
// Allowed Canadian locations and other option lists used by the form.
export const PROVINCES = [
  "Alberta",
  "British Columbia",
  "Manitoba",
  "New Brunswick",
  "Newfoundland and Labrador",
  "Northwest Territories",
  "Nova Scotia",
  "Nunavut",
  "Ontario",
  "Prince Edward Island",
  "Quebec",
  "Saskatchewan",
  "Yukon",
];
export const ZONES = [
  "America/St_Johns",
  "America/Halifax",
  "America/Toronto",
  "America/Winnipeg",
  "America/Regina",
  "America/Edmonton",
  "America/Vancouver",
  "America/Whitehorse",
  "America/Iqaluit",
  "America/Yellowknife",
];
export const SERVICE_GROUPS = {
  Residential: [
    "Pre-purchase home inspection",
    "Pre-listing home inspection",
    "New-home inspection",
    "Home maintenance inspection",
  ],
  Commercial: [
    "Property Condition Assessment (PCA)",
    "Pre-purchase commercial inspection",
    "Capital needs assessment",
  ],
  "Building systems": [
    "Roof inspection",
    "Building envelope",
    "HVAC inspection",
    "Electrical inspection",
    "Plumbing inspection",
    "Structural assessment",
  ],
  "Specialist services": [
    "Radon measurement",
    "Thermal imaging",
    "Drone / aerial inspection",
    "Septic system",
    "Well water testing",
    "Mould assessment",
    "Phase I environmental assessment",
    "Phase II environmental assessment",
    "Accessibility assessment",
  ],
};
export const PROPERTY_TYPES = [
  "Detached home",
  "Townhouse",
  "Condominium",
  "Duplex / small multi-unit",
  "Apartment building",
  "Office",
  "Retail",
  "Industrial",
  "Hospitality",
  "Mixed-use",
  "Institutional",
  "Other",
];
export const DAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];
export const EXPERIENCE = [
  "Training / supervised work",
  "1–10 inspections",
  "11–50 inspections",
  "51–200 inspections",
  "201+ inspections",
];
// Create a fresh draft, prefilled with account name/company where available.
export function blankProfile(user = {}) {
  return {
    name: user.name || "",
    company: user.company || "",
    businessType: "Independent inspector",
    phone: "",
    website: "",
    bio: "",
    years: "",
    languages: ["English"],
    address: "",
    city: "",
    province: "",
    postal: "",
    services: [],
    experience: {},
    propertyTypes: [],
    serviceAreas: [],
    radius: "50",
    travelNotes: "",
    timezone: "America/Toronto",
    pricing: {},
    availability: "accepting",
    schedule: Object.fromEntries(
      DAYS.map((day) => [
        day,
        { enabled: false, start: "09:00", end: "17:00" },
      ]),
    ),
    capacity: "2",
    buffer: "60",
    turnaround: "2",
    blockedDates: [],
    licenceStatus: "",
    licenceNumber: "",
    licenceIssuer: "",
    licenceExpiry: "",
    businessLicence: "",
    credentialNotes: "",
    insuranceStatus: "",
    insurer: "",
    eoCoverage: "",
    liabilityCoverage: "",
    insuranceExpiry: "",
    radonCertification: "",
    attestation: false,
  };
}
// Merge stored values with defaults. Spread (...) copies properties; later values override earlier ones.
export function hydrateProfile(data, user) {
  const base = blankProfile(user);
  return {
    ...base,
    ...data,
    schedule: { ...base.schedule, ...data?.schedule },
    pricing: data?.pricing || {},
    experience: data?.experience || {},
  };
}
// Uppercase and space the postal code for display.
export function normalizePostal(value) {
  return value
    .replace(/\s/g, "")
    .toUpperCase()
    .replace(/^(.{3})(.+)$/, "$1 $2");
}
// Check Canadian postal-code structure; this does not confirm the address exists.
export function validPostal(value) {
  return /^[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTVWXYZ] ?\d[ABCEGHJ-NPRSTVWXYZ]\d$/i.test(
    value,
  );
}
// Return readable errors for one step. An empty array means it passes. today defaults to the UTC date.
export function validateStep(
  d,
  step,
  today = new Date().toISOString().slice(0, 10),
) {
  const errors = [];
  const need = (test, text) => {
    if (!test) errors.push(text);
  };
  // Step 1 checks contact details and optional website/experience.
  if (step === 0) {
    need(d.name.trim().length >= 2, "Enter your full name.");
    need(
      d.phone.replace(/\D/g, "").length >= 10 &&
        d.phone.replace(/\D/g, "").length <= 15,
      "Enter a valid contact phone number.",
    );
    need(d.languages.length > 0, "Select at least one language.");
    if (d.website)
      need(
        /^https?:\/\/[^\s.]+\.[^\s]+$/.test(d.website),
        "Enter a website starting with https://.",
      );
    if (d.years !== "")
      need(
        Number(d.years) >= 0 && Number(d.years) <= 70,
        "Years of experience must be between 0 and 70.",
      );
  }
  // Step 2 requires services, property types and experience per service.
  if (step === 1) {
    need(d.services.length > 0, "Select at least one inspection service.");
    need(d.propertyTypes.length > 0, "Select at least one property type.");
    d.services.forEach((s) =>
      need(
        EXPERIENCE.includes(d.experience[s]),
        `Choose an experience range for ${s}.`,
      ),
    );
  }
  // Step 3 checks base location, service areas and time zone.
  if (step === 2) {
    need(
      PROVINCES.includes(d.province),
      "Choose your home province or territory.",
    );
    need(d.city.trim().length > 0, "Enter your base city.");
    need(validPostal(d.postal), "Enter a valid Canadian postal code.");
    need(d.serviceAreas.length > 0, "Add at least one city or service area.");
    need(ZONES.includes(d.timezone), "Choose a time zone.");
  }
  // Step 4 checks pricing, working hours, capacity and blocked-date ranges.
  if (step === 3) {
    d.services.forEach((s) => {
      const p = d.pricing[s] || {};
      need(
        ["quote", "fixed", "area"].includes(p.mode),
        `Choose how you price ${s}.`,
      );
      if (p.mode === "fixed" || p.mode === "area")
        need(
          p.base !== "" &&
            Number.isFinite(Number(p.base)) &&
            Number(p.base) > 0,
          `Enter a positive base fee for ${s}.`,
        );
      if (p.mode === "area") {
        need(Number(p.included) > 0, `Enter the included area for ${s}.`);
        need(
          Number(p.extra) >= 0 && p.extra !== "",
          `Enter the extra-area rate for ${s}.`,
        );
        need(["sq ft", "m²"].includes(p.unit), `Choose area units for ${s}.`);
      }
    });
    need(
      Number(d.turnaround) > 0 && Number(d.turnaround) <= 30,
      "Report turnaround must be 1–30 business days.",
    );
    need(
      Number(d.capacity) >= 1 && Number(d.capacity) <= 20,
      "Daily capacity must be 1–20 visits.",
    );
    need(
      Number(d.buffer) >= 0 && Number(d.buffer) <= 480,
      "Travel buffer must be 0–480 minutes.",
    );
    if (d.availability === "accepting") {
      need(
        DAYS.some((day) => d.schedule[day]?.enabled),
        "Choose at least one working day.",
      );
      DAYS.forEach((day) => {
        const x = d.schedule[day];
        if (x?.enabled)
          need(
            x.start && x.end && x.start < x.end,
            `${day}: closing time must be later than opening time.`,
          );
      });
    }
    d.blockedDates.forEach((x) =>
      need(
        x.from && x.to && x.from <= x.to,
        "Check the start and end of each blocked period.",
      ),
    );
  }
  // Step 5 checks licence/insurance details when applicable. These checks do not verify the documents.
  if (step === 4) {
    need(
      ["licensed", "not-required", "pending"].includes(d.licenceStatus),
      "Select your licence status.",
    );
    if (d.licenceStatus === "licensed") {
      need(
        d.licenceNumber.trim() && d.licenceIssuer.trim(),
        "Enter your licence number and issuing authority.",
      );
      need(
        d.licenceExpiry && d.licenceExpiry >= today,
        "Enter a current licence expiry date.",
      );
    }
    need(
      ["insured", "pending", "not-held"].includes(d.insuranceStatus),
      "Select your insurance status.",
    );
    if (d.insuranceStatus === "insured") {
      need(d.insurer.trim(), "Enter your insurance provider.");
      need(
        Number(d.eoCoverage) > 0 && Number(d.liabilityCoverage) > 0,
        "Enter E&O and general liability coverage amounts.",
      );
      need(
        d.insuranceExpiry && d.insuranceExpiry >= today,
        "Enter a current insurance expiry date.",
      );
    }
  }
  // Step 6 requires the accuracy confirmation.
  if (step === 5)
    need(d.attestation, "Confirm that your profile details are accurate.");
  return errors;
}
// Progress counts valid information sections (steps 0-4); final confirmation is excluded.
export function completion(d) {
  return Math.round(
    ([0, 1, 2, 3, 4].filter((i) => validateStep(d, i).length === 0).length /
      5) *
      100,
  );
}
// Collect all errors with their step numbers so the page can jump to the first problem.
export function validateAll(d) {
  return STEPS.flatMap((_, step) =>
    validateStep(d, step).map((message) => ({ step, message })),
  );
}
// Replace unsafe filename characters and limit the storage filename length.
export function safeDocumentName(name) {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-120);
}
// Accept non-empty files up to 10 MB; inspect leading bytes for PDF/PNG/JPEG signatures.
// This is a basic format check, not malware scanning or credential verification.
export async function validateDocument(file) {
  if (file.size === 0 || file.size > 10 * 1024 * 1024)
    throw new Error("Choose a non-empty file smaller than 10 MB.");
  const bytes = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  const pdf =
    bytes[0] === 37 &&
    bytes[1] === 80 &&
    bytes[2] === 68 &&
    bytes[3] === 70 &&
    bytes[4] === 45;
  const png =
    bytes[0] === 137 &&
    bytes[1] === 80 &&
    bytes[2] === 78 &&
    bytes[3] === 71 &&
    bytes[4] === 13 &&
    bytes[5] === 10 &&
    bytes[6] === 26 &&
    bytes[7] === 10;
  const jpg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if (!(
    (pdf && file.type === "application/pdf") ||
    (png && file.type === "image/png") ||
    (jpg && file.type === "image/jpeg")
  ))
    throw new Error("Use an actual PDF, JPG or PNG document.");
}
