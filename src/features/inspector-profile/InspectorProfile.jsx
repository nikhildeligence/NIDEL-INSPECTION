/*
INSPECTOR PROFILE: Six-step onboarding. Styles: inspector-profile.css in this folder.
Read controls first, then state, load/save handlers, and each step's JSX.
inspector-model.js defines rules; inspector-service.js talks to Supabase.
Preview mode changes local state only and does not save or upload.
*/
import React, { useState, useEffect, useRef } from "react";
import {
  House,
  Check,
  Save,
  ShieldCheck,
  MapPin,
  BriefcaseBusiness,
  ClipboardCheck,
  Clock,
  FileText,
  Upload,
  Trash2,
  ExternalLink,
  Plus,
  X,
  Info,
  CheckCircle2,
} from "lucide-react";
import {
  STEPS,
  PROVINCES,
  ZONES,
  SERVICE_GROUPS,
  PROPERTY_TYPES,
  DAYS,
  EXPERIENCE,
  blankProfile,
  hydrateProfile,
  normalizePostal,
  validateStep,
  validateAll,
  completion,
} from "./inspector-model.js";
import { inspectorService, profileError } from "./inspector-service.js";
import "./inspector-profile.css";
import TopMenus from "../top-menus/TopMenus.jsx";
import { service as bookingService } from "../bookings/services/api.js";
import { bookingError } from "../bookings/services/booking-service.js";

function PublishProfileDialog({ onExit }) {
  const dialog = useRef(null);
  const [busy, setBusy] = useState(false);
  const [published, setPublished] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  async function publish() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      setPublished(await bookingService.publish(!published));
    } catch (e) {
      setError(bookingError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      className="profile-publish-dialog"
      aria-labelledby="profile-publish-title"
      aria-describedby="profile-publish-description"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onExit();
      }}
    >
      <span className="profile-publish-eyebrow">Settings</span>
      <h2 id="profile-publish-title">Go live when you’re ready.</h2>
      <div className="profile-publish-option">
        <div>
          <strong id="profile-publish-label">
            Publish profile &amp; accept enquiries
          </strong>
          <p id="profile-publish-description">
            Clients can find your profile and send requests.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={published}
          aria-labelledby="profile-publish-label"
          aria-describedby="profile-publish-description"
          aria-busy={busy}
          className="profile-publish-switch"
          disabled={busy}
          onClick={publish}
        >
          <span />
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="profile-publish-actions">
        <button className="button button-dark" disabled={busy} onClick={onExit}>
          {busy ? "Saving…" : "Done"}
        </button>
      </div>
    </dialog>
  );
}

// One navigation icon for each step in STEPS.

const ICONS = [
  BriefcaseBusiness,
  ClipboardCheck,
  MapPin,
  Clock,
  ShieldCheck,
  CheckCircle2,
];
// Reusable labelled input. children permits a custom control; ...props forwards extra input options.
function Field({ label, hint, children, wide = false, ...props }) {
  return (
    <label className={"profile-field " + (wide ? "wide" : "")}>
      <span>{label}</span>
      {children || <input {...props} />}
      {hint && <small>{hint}</small>}
    </label>
  );
}
// Dropdown accepting plain strings or objects with separate value and label fields.
function Select({
  label,
  options,
  placeholder = "Select an option",
  ...props
}) {
  return (
    <Field label={label}>
      <select {...props}>
        <option value="">{placeholder}</option>
        {options.map((x) => (
          <option
            key={typeof x === "string" ? x : x.value}
            value={typeof x === "string" ? x : x.value}
          >
            {typeof x === "string" ? x : x.label}
          </option>
        ))}
      </select>
    </Field>
  );
}
// Checkbox group: build a new array with the clicked choice added or removed.
function Choices({ options, value, onChange }) {
  return (
    <div className="profile-choices">
      {options.map((option) => (
        <label
          className={value.includes(option) ? "selected" : ""}
          key={option}
        >
          <input
            type="checkbox"
            checked={value.includes(option)}
            onChange={() =>
              onChange(
                value.includes(option)
                  ? value.filter((x) => x !== option)
                  : [...value, option],
              )
            }
          />
          <span>{option}</span>
        </label>
      ))}
    </div>
  );
}
// Reusable section with a heading, description and child fields.
function Card({ title, description, children }) {
  return (
    <section className="profile-card">
      <div className="profile-card-title">
        <h2>{title}</h2>
        {description && <p>{description}</p>}
      </div>
      {children}
    </section>
  );
}
// Reusable informational note.
function Note({ children }) {
  return (
    <div className="profile-note">
      <Info size={18} />
      <div>{children}</div>
    </div>
  );
}
const DOC_TYPES = {
  licence: "Licence",
  insurance: "Insurance",
  certificate: "Certification",
  sample: "Sample report",
};

// user is the account; onExit returns to the workspace. service can be replaced for testing.

export default function InspectorProfile({
  user,
  onExit,
  initialStep = 0,
  preview = false,
  service = inspectorService,
}) {
  // data holds the draft; step picks the screen. dirty tracks unsaved edits; version tracks the database revision.
  // Other state holds messages, documents, request flags and temporary area/date inputs.
  const [data, setData] = useState(() => blankProfile(user)),
    [step, setStep] = useState(initialStep),
    [loading, setLoading] = useState(!preview),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [errors, setErrors] = useState([]),
    [notice, setNotice] = useState(""),
    [version, setVersion] = useState(0),
    [dirty, setDirty] = useState(false),
    [loadFailed, setLoadFailed] = useState(false),
    [savedAt, setSavedAt] = useState(""),
    [status, setStatus] = useState("draft"),
    [showPublishPrompt, setShowPublishPrompt] = useState(false),
    [documents, setDocuments] = useState([]),
    [docError, setDocError] = useState(""),
    [uploading, setUploading] = useState(false),
    [kind, setKind] = useState("sample"),
    [area, setArea] = useState(""),
    [blocked, setBlocked] = useState({ from: "", to: "", reason: "" });
  // Refs persist without redrawing: DOM elements for focus/file reset, an edit counter and a save lock.
  const heading = useRef(null),
    fileInput = useRef(null),
    revision = useRef(0),
    saving = useRef(false),
    stepsStrip = useRef(null);
  // On narrow screens the step list scrolls sideways: keep the current step in view.
  useEffect(() => {
    const strip = stepsStrip.current,
      active = strip?.querySelector('[aria-current="step"]');
    if (!active || strip.scrollWidth <= strip.clientWidth) return;
    const box = strip.getBoundingClientRect(),
      item = active.getBoundingClientRect();
    strip.scrollLeft += item.left - box.left - (box.width - item.width) / 2;
  }, [step, loading]);
  // Measure valid sections, not visited screens.
  const pct = completion(data);
  // Load the saved draft/version/status. Failure blocks saving to protect existing data.
  async function load() {
    setLoading(true);
    setError("");
    try {
      const row = await service.load(user.id);
      setData(hydrateProfile(row?.data, user));
      setVersion(row?.version || 0);
      setStatus(row?.status || "draft");
      setSavedAt(row?.updated_at || "");
      setDirty(false);
      setLoadFailed(false);
    } catch (e) {
      setError(profileError(e));
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }
  // Load document records separately from the profile draft.
  async function loadDocuments() {
    try {
      setDocuments(await service.documents(user.id));
      setDocError("");
    } catch (e) {
      setDocError(profileError(e));
    }
  }
  useEffect(() => {
    if (!preview) {
      load();
      loadDocuments();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once per signed-in inspector
  }, [user.id]);
  useEffect(() => {
    // Ask the browser to warn before closing/reloading with unsaved edits or uploads. The effect removes its listener on cleanup.
    const warn = (e) => {
      if (dirty || uploading) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, uploading]);
  // Copy the draft, replace one field, count the edit and clear stale feedback.
  function update(key, value) {
    setData((d) => ({ ...d, [key]: value }));
    revision.current++;
    setDirty(true);
    setNotice("");
    setErrors([]);
  }
  // Keep prices for retained services and initialize new services to custom quotes.
  function changeServices(values) {
    setData((d) => ({
      ...d,
      services: values,
      pricing: Object.fromEntries(
        values.map((s) => [
          s,
          d.pricing[s] || {
            mode: "quote",
            base: "",
            included: "",
            extra: "",
            unit: "sq ft",
          },
        ]),
      ),
    }));
    revision.current++;
    setDirty(true);
    setNotice("");
    setErrors([]);
  }
  // Change screens, focus the heading and scroll up. This action does not save.
  function go(next) {
    setStep(next);
    setErrors([]);
    if (!loadFailed) setError("");
    setTimeout(() => heading.current?.focus(), 0);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  // Confirm before leaving when unsaved changes or uploads exist.
  function leave() {
    if (
      (dirty || uploading) &&
      !window.confirm("You have unsaved changes. Leave without saving them?")
    )
      return;
    onExit();
  }
  // Save a draft, or validate all steps when finish is true. exit requests a return to the dashboard.
  // Preview and failed loads block writes; the save lock prevents overlapping saves.
  async function save(finish = false, exit = false) {
    if (saving.current || uploading) return false;
    if (finish) {
      const problems = validateAll(data);
      if (problems.length) {
        go(problems[0].step);
        setErrors(problems.map((x) => x.message));
        return false;
      }
    }
    if (preview) {
      setNotice(
        "Preview only — no profile information has been sent to Supabase.",
      );
      return false;
    }
    if (loadFailed) {
      setError(
        "Reload the saved profile before saving. This protects existing data from being overwritten.",
      );
      return false;
    }
    saving.current = true;
    setBusy(true);
    setError("");
    // Remember the edit count; only mark the draft clean if no new edits happen while waiting.
    const stamp = revision.current;
    try {
      const keepComplete =
        status === "complete" && validateAll(data).length === 0;
      const row = await service.save(
        user.id,
        data,
        version,
        finish || keepComplete,
      );
      setVersion(row.version);
      setStatus(row.status);
      setSavedAt(row.updated_at);
      if (stamp === revision.current) setDirty(false);
      setNotice(
        finish
          ? "Profile setup complete. Your information is saved privately; credentials are not yet verified."
          : "Draft saved to Supabase. You can return whenever you’re ready.",
      );
      if ((exit || finish) && stamp === revision.current) {
        if (finish) {
          let listing;
          try {
            listing = await bookingService.listing(user.id);
          } catch (e) {
            setError(
              "Your profile was saved, but its publishing status could not be checked. " +
                bookingError(e),
            );
            return false;
          }
          if (stamp !== revision.current) return true;
          if (!listing?.published) setShowPublishPrompt(true);
          else onExit();
        } else onExit();
      }
      return true;
    } catch (e) {
      setError(profileError(e));
      return false;
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  // Validate this step, save, then advance. Preview advances without writing.
  async function next() {
    const found = validateStep(data, step);
    if (found.length) {
      setErrors(found);
      return;
    }
    if (preview) {
      go(step + 1);
      return;
    }
    if (await save()) go(step + 1);
  }
  // Upload immediately and refresh the file list. Documents are saved separately from the draft.
  async function upload(file) {
    if (!file) return;
    setDocError("");
    if (preview) {
      setDocError("File uploads are disabled in the design preview.");
      return;
    }
    setUploading(true);
    try {
      await service.upload(user.id, file, kind);
      await loadDocuments();
    } catch (e) {
      setDocError(profileError(e));
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }
  // Confirm deletion, remove the stored file and refresh the list.
  async function removeDocument(doc) {
    if (
      !window.confirm("Remove this document from your private profile storage?")
    )
      return;
    setUploading(true);
    try {
      await service.remove(doc.path);
      await loadDocuments();
    } catch (e) {
      setDocError(profileError(e));
    } finally {
      setUploading(false);
    }
  }
  // Get a short-lived file URL and open it in a new tab.
  async function openDocument(doc) {
    try {
      const url = await service.link(doc.path);
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (e) {
      setDocError(profileError(e));
    }
  }
  // Controlled-input helper: the value comes from React state and onChange updates that state.
  const input = (key, label, extra = {}) => (
    <Field
      label={label}
      value={data[key]}
      onChange={(e) => update(key, e.target.value)}
      {...extra}
    />
  );
  const choice = (key, label, options) => (
    <Select
      label={label}
      options={options}
      value={data[key]}
      onChange={(e) => update(key, e.target.value)}
    />
  );
  // Update one price field without discarding the other service prices.
  const pricing = (serviceName, key, value) =>
    update("pricing", {
      ...data.pricing,
      [serviceName]: { ...data.pricing[serviceName], [key]: value },
    });
  // Hide generated kind/ID prefixes when displaying the original document filename.
  const docLabel = (doc) =>
    doc.name.split("__").slice(2).join("__") || doc.name;
  if (loading)
    return (
      <div className="auth-loading">
        <House size={38} />
        <p role="status">Loading your professional profile…</p>
      </div>
    );
  return (
    <div className="inspector-setup">
      <header className="profile-header">
        <button className="brand" onClick={leave}>
          <span className="brand-icon">
            <House size={27} />
          </span>
          <span>
            NIDEL<span className="brand-sub">INSPECT</span>
          </span>
        </button>
        <div className="profile-header-right">
          <span>Inspector workspace</span>
          <TopMenus
            user={user}
            name={data.name || user.name}
            role="inspector"
            preview={preview}
            avatar={
              <span className="profile-avatar">
                {(data.name || "I")
                  .split(" ")
                  .map((x) => x[0])
                  .slice(0, 2)
                  .join("")}
              </span>
            }
          />
        </div>
      </header>
      <main className="profile-shell">
        {preview && (
          <div className="profile-preview-banner">
            Design preview · Explore all six steps. Nothing entered here is
            saved or uploaded.
          </div>
        )}
        <button className="profile-back" onClick={leave}>
          Back to workspace
        </button>
        <div className="profile-intro">
          <div>
            <span className="eyebrow">YOUR EXPERIENCE. A CLEARER PICTURE.</span>
            <h1>
              Make your expertise <span className="serif">feel at home.</span>
            </h1>
            <p>
              Build your professional profile, one thoughtful step at a time.
            </p>
          </div>
          <button
            className="button profile-secondary"
            disabled={busy || uploading || loadFailed}
            onClick={() => save(false, true)}
          >
            <Save size={17} /> Save & exit
          </button>
        </div>
        <nav
          className="profile-steps"
          ref={stepsStrip}
          aria-label="Profile setup steps"
        >
          {STEPS.map((name, i) => {
            const Icon = ICONS[i],
              done = i < 5 && validateStep(data, i).length === 0;
            return (
              <button
                key={name}
                aria-current={step === i ? "step" : undefined}
                className={step === i ? "active" : done ? "done" : ""}
                onClick={() => go(i)}
              >
                <span>{done ? <Check size={17} /> : <Icon size={18} />}</span>
                <div>
                  <small>STEP {i + 1}</small>
                  {name}
                </div>
              </button>
            );
          })}
        </nav>
        <div className="profile-layout">
          <div className="profile-main">
            <div className="profile-step-heading">
              <span>{String(step + 1).padStart(2, "0")} / 06</span>
              <h2 ref={heading} tabIndex={-1}>
                {STEPS[step]}
              </h2>
            </div>
            {error && (
              <div className="profile-error" role="alert">
                <p>{error}</p>
                {(loadFailed || error.includes("PROFILE_CONFLICT")) && (
                  <button
                    onClick={() => {
                      if (
                        !dirty ||
                        window.confirm(
                          "Reload from Supabase? Unsaved changes on this page will be replaced.",
                        )
                      )
                        load();
                    }}
                  >
                    Reload saved profile
                  </button>
                )}
              </div>
            )}
            {errors.length > 0 && (
              <div className="profile-error" role="alert">
                <strong>A few details need your attention</strong>
                <ul>
                  {errors.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              </div>
            )}
            {notice && (
              <div className="profile-success" role="status">
                <CheckCircle2 size={20} />
                <p>{notice}</p>
              </div>
            )}
            <fieldset className="profile-editable" disabled={busy || uploading}>
              {/* STEP 1: Business and contact details. */}
              {step === 0 && (
                <>
                  <Card
                    title="The person behind the inspection"
                    description="Let clients know who they’ll be working with. Fields marked * are needed to finish setup."
                  >
                    <div className="profile-fields">
                      {input("name", "Full name *", {
                        autoComplete: "name",
                        maxLength: 100,
                      })}
                      <Field
                        label="Account email"
                        hint="This is your sign-in email. It isn’t published by this setup."
                      >
                        <input
                          value={user.email || "preview@example.test"}
                          readOnly
                        />
                      </Field>
                      {input("phone", "Contact phone *", {
                        type: "tel",
                        autoComplete: "tel",
                        placeholder: "+1 416 555 0123",
                      })}
                      {input("years", "Years in inspection", {
                        type: "number",
                        min: 0,
                        max: 70,
                      })}
                    </div>
                    <h3>Languages you work in *</h3>
                    <Choices
                      options={[
                        "English",
                        "French",
                        "Hindi",
                        "Punjabi",
                        "Mandarin",
                        "Spanish",
                        "Arabic",
                        "Other",
                      ]}
                      value={data.languages}
                      onChange={(v) => update("languages", v)}
                    />
                  </Card>
                  <Card
                    title="Your business"
                    description="Independent inspectors and company-based inspectors are both welcome."
                  >
                    <div className="profile-fields">
                      {choice("businessType", "How you work", [
                        "Independent inspector",
                        "Company owner",
                        "Company employee",
                      ])}
                      {input("company", "Company / trading name", {
                        maxLength: 120,
                      })}
                      {input("website", "Website (optional)", {
                        type: "url",
                        placeholder: "https://yourbusiness.ca",
                      })}
                    </div>
                    <Field
                      label="About you"
                      hint="Describe your approach and experience. Avoid client names, private addresses and unsupported claims."
                    >
                      <textarea
                        rows={4}
                        maxLength={1200}
                        value={data.bio}
                        onChange={(e) => update("bio", e.target.value)}
                        placeholder="What do you help your clients understand about a property?"
                      />
                    </Field>
                    <small className="profile-counter">
                      {data.bio.length} / 1,200
                    </small>
                  </Card>
                </>
              )}
              {/* STEP 2: Services, experience and property types. */}
              {step === 1 && (
                <>
                  <Card
                    title="What do you inspect?"
                    description="Select the services you actually offer. Specialist work should match your training and scope."
                  >
                    {Object.entries(SERVICE_GROUPS).map(([group, items]) => (
                      <div className="service-group" key={group}>
                        <h3>{group}</h3>
                        <Choices
                          options={items}
                          value={data.services}
                          onChange={(v) => changeServices(v)}
                        />
                      </div>
                    ))}
                    <Note>
                      These are service categories, not certifications.
                      Technical, environmental and accessibility assessments can
                      require additional qualifications.
                    </Note>
                  </Card>
                  <Card
                    title="Experience with each selected service"
                    description="Use completed inspection counts. These ranges are self-reported, not an expert badge."
                  >
                    {!data.services.length ? (
                      <p className="profile-muted">
                        Choose services above to add your experience.
                      </p>
                    ) : (
                      <div className="profile-fields">
                        {data.services.map((s) => (
                          <Select
                            key={s}
                            label={s + " *"}
                            options={EXPERIENCE}
                            value={data.experience[s] || ""}
                            onChange={(e) =>
                              update("experience", {
                                ...data.experience,
                                [s]: e.target.value,
                              })
                            }
                          />
                        ))}
                      </div>
                    )}
                  </Card>
                  <Card
                    title="Property types *"
                    description="Choose residential, commercial, or both."
                  >
                    <Choices
                      options={PROPERTY_TYPES}
                      value={data.propertyTypes}
                      onChange={(v) => update("propertyTypes", v)}
                    />
                  </Card>
                </>
              )}
              {/* STEP 3: Location, time zone and service areas. */}
              {step === 2 && (
                <>
                  <Card
                    title="Where you’re based"
                    description="Your exact address stays private. Cities and service areas can later be used on your public profile."
                  >
                    <div className="profile-fields">
                      {choice("province", "Province / territory *", PROVINCES)}
                      {input("city", "Base city *", {
                        autoComplete: "address-level2",
                        placeholder: "Toronto",
                      })}
                      {input("postal", "Postal code *", {
                        autoComplete: "postal-code",
                        placeholder: "M5V 2T6",
                        maxLength: 7,
                        onBlur: () =>
                          update("postal", normalizePostal(data.postal)),
                      })}
                      {input(
                        "address",
                        "Business street address (private, optional)",
                        { autoComplete: "street-address" },
                      )}
                      {choice(
                        "timezone",
                        "Appointment time zone *",
                        ZONES.map((x) => ({
                          value: x,
                          label: x.replace("America/", "").replaceAll("_", " "),
                        })),
                      )}
                    </div>
                  </Card>
                  <Card
                    title="Your service area"
                    description="Add the cities or regions you cover, including the province when needed."
                  >
                    <div className="profile-add-row">
                      <Field label="City / region">
                        <input
                          value={area}
                          maxLength={100}
                          onChange={(e) => setArea(e.target.value)}
                          placeholder="e.g. Ottawa, Ontario"
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              if (
                                area.trim() &&
                                !data.serviceAreas.includes(area.trim())
                              )
                                update("serviceAreas", [
                                  ...data.serviceAreas,
                                  area.trim(),
                                ]);
                              setArea("");
                            }
                          }}
                        />
                      </Field>
                      <button
                        type="button"
                        className="button profile-secondary"
                        onClick={() => {
                          if (
                            area.trim() &&
                            !data.serviceAreas.includes(area.trim())
                          )
                            update("serviceAreas", [
                              ...data.serviceAreas,
                              area.trim(),
                            ]);
                          setArea("");
                        }}
                      >
                        <Plus size={16} /> Add area
                      </button>
                    </div>
                    <div className="profile-tags">
                      {data.serviceAreas.map((a) => (
                        <span key={a}>
                          {a}
                          <button
                            aria-label={"Remove " + a}
                            onClick={() =>
                              update(
                                "serviceAreas",
                                data.serviceAreas.filter((x) => x !== a),
                              )
                            }
                          >
                            <X size={14} />
                          </button>
                        </span>
                      ))}
                    </div>
                    <div className="profile-fields">
                      {choice("radius", "Typical travel radius (km)", [
                        "25",
                        "50",
                        "75",
                        "100",
                        "150",
                        "250",
                        "By agreement",
                      ])}
                      {input("travelNotes", "Travel arrangements (optional)", {
                        maxLength: 300,
                        placeholder: "Additional travel quoted separately",
                      })}
                    </div>
                  </Card>
                </>
              )}
              {/* STEP 4: Pricing and availability preferences; this does not reserve appointments. */}
              {step === 3 && (
                <>
                  <Card
                    title="Clear fees, fewer surprises"
                    description="All fees are in CAD, before applicable tax. Only price services you selected. Custom quotes are fine."
                  >
                    {!data.services.length ? (
                      <Note>
                        Select your services in step 2 before adding fees.
                      </Note>
                    ) : (
                      data.services.map((s) => {
                        const p = data.pricing[s] || {
                          mode: "quote",
                          base: "",
                          included: "",
                          extra: "",
                          unit: "sq ft",
                        };
                        return (
                          <div className="profile-price-row" key={s}>
                            <h3>{s}</h3>
                            <div className="profile-fields">
                              <Select
                                label="Pricing method"
                                options={[
                                  { value: "quote", label: "Custom quote" },
                                  { value: "fixed", label: "Fixed fee" },
                                  {
                                    value: "area",
                                    label: "Base fee + extra area",
                                  },
                                ]}
                                value={p.mode}
                                onChange={(e) =>
                                  pricing(s, "mode", e.target.value)
                                }
                              />
                              {p.mode !== "quote" && (
                                <Field label="Base fee (CAD) *">
                                  <input
                                    type="number"
                                    min="0.01"
                                    step="0.01"
                                    value={p.base}
                                    onChange={(e) =>
                                      pricing(s, "base", e.target.value)
                                    }
                                  />
                                </Field>
                              )}
                              {p.mode === "area" && (
                                <>
                                  <Field label="Area included in base fee *">
                                    <input
                                      type="number"
                                      min="1"
                                      value={p.included}
                                      onChange={(e) =>
                                        pricing(s, "included", e.target.value)
                                      }
                                    />
                                  </Field>
                                  <Select
                                    label="Area units *"
                                    options={["sq ft", "m²"]}
                                    value={p.unit}
                                    onChange={(e) =>
                                      pricing(s, "unit", e.target.value)
                                    }
                                  />
                                  <Field
                                    label={
                                      "Extra area rate (CAD / " + p.unit + ") *"
                                    }
                                  >
                                    <input
                                      type="number"
                                      min="0"
                                      step="0.01"
                                      value={p.extra}
                                      onChange={(e) =>
                                        pricing(s, "extra", e.target.value)
                                      }
                                    />
                                  </Field>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                    <Note>
                      These fees describe your profile. Automated quotes, tax
                      calculation and payments are not enabled by completing
                      setup.
                    </Note>
                  </Card>
                  <Card
                    title="A schedule that works for you"
                    description="Working hours are in your selected time zone. This sets preferences; it does not reserve appointments."
                  >
                    <div className="profile-fields">
                      {choice("availability", "New inspection requests", [
                        { value: "accepting", label: "Accepting requests" },
                        { value: "paused", label: "Not accepting requests" },
                      ])}
                      {input(
                        "turnaround",
                        "Report turnaround (business days) *",
                        { type: "number", min: 1, max: 30 },
                      )}
                      {input("capacity", "Maximum visits per day *", {
                        type: "number",
                        min: 1,
                        max: 20,
                      })}
                      {input(
                        "buffer",
                        "Travel / preparation buffer (minutes) *",
                        { type: "number", min: 0, max: 480 },
                      )}
                    </div>
                    <div className="profile-week">
                      {DAYS.map((day) => {
                        const v = data.schedule[day];
                        return (
                          <div key={day}>
                            <label>
                              <input
                                type="checkbox"
                                checked={v.enabled}
                                onChange={(e) =>
                                  update("schedule", {
                                    ...data.schedule,
                                    [day]: { ...v, enabled: e.target.checked },
                                  })
                                }
                              />
                              {day}
                            </label>
                            <input
                              aria-label={day + " start time"}
                              type="time"
                              value={v.start}
                              disabled={!v.enabled}
                              onChange={(e) =>
                                update("schedule", {
                                  ...data.schedule,
                                  [day]: { ...v, start: e.target.value },
                                })
                              }
                            />
                            <span>to</span>
                            <input
                              aria-label={day + " end time"}
                              type="time"
                              value={v.end}
                              disabled={!v.enabled}
                              onChange={(e) =>
                                update("schedule", {
                                  ...data.schedule,
                                  [day]: { ...v, end: e.target.value },
                                })
                              }
                            />
                          </div>
                        );
                      })}
                    </div>
                  </Card>
                  <Card
                    title="Time away (optional)"
                    description="Blocked dates and the reasons you enter stay private."
                  >
                    <div className="profile-fields">
                      <Field label="From">
                        <input
                          type="date"
                          value={blocked.from}
                          onChange={(e) =>
                            setBlocked({ ...blocked, from: e.target.value })
                          }
                        />
                      </Field>
                      <Field label="Until">
                        <input
                          type="date"
                          value={blocked.to}
                          min={blocked.from}
                          onChange={(e) =>
                            setBlocked({ ...blocked, to: e.target.value })
                          }
                        />
                      </Field>
                      <Field label="Private note">
                        <input
                          value={blocked.reason}
                          maxLength={150}
                          onChange={(e) =>
                            setBlocked({ ...blocked, reason: e.target.value })
                          }
                        />
                      </Field>
                      <button
                        className="button profile-secondary align-end"
                        disabled={
                          !blocked.from ||
                          !blocked.to ||
                          blocked.from > blocked.to
                        }
                        onClick={() => {
                          update("blockedDates", [
                            ...data.blockedDates,
                            blocked,
                          ]);
                          setBlocked({ from: "", to: "", reason: "" });
                        }}
                      >
                        Add blocked dates
                      </button>
                    </div>
                    {data.blockedDates.map((x, i) => (
                      <div className="blocked-item" key={i}>
                        <span>
                          {x.from} — {x.to}
                          <small>{x.reason}</small>
                        </span>
                        <button
                          aria-label={"Remove blocked dates " + x.from}
                          onClick={() =>
                            update(
                              "blockedDates",
                              data.blockedDates.filter((_, n) => n !== i),
                            )
                          }
                        >
                          <X size={17} />
                        </button>
                      </div>
                    ))}
                  </Card>
                </>
              )}
              {/* STEP 5: Self-reported credentials, insurance and private documents. */}
              {step === 4 && (
                <>
                  <Card
                    title="Licences & professional credentials"
                    description="Requirements vary by province and by service. Details here are self-reported and remain unverified."
                  >
                    <div className="profile-fields">
                      {choice("licenceStatus", "Provincial licence status *", [
                        {
                          value: "licensed",
                          label: "I hold a current licence",
                        },
                        {
                          value: "pending",
                          label: "Application / renewal pending",
                        },
                        {
                          value: "not-required",
                          label: "Not required for my location / scope",
                        },
                      ])}
                      {data.licenceStatus === "licensed" && (
                        <>
                          {input("licenceNumber", "Licence number *", {
                            maxLength: 100,
                          })}
                          {input(
                            "licenceIssuer",
                            "Issuing authority / jurisdiction *",
                            {
                              maxLength: 150,
                              placeholder: "e.g. Consumer Protection BC",
                            },
                          )}
                          {input("licenceExpiry", "Licence expiry *", {
                            type: "date",
                          })}
                        </>
                      )}
                      {input(
                        "businessLicence",
                        "Business licence number (if applicable)",
                        { maxLength: 100 },
                      )}
                    </div>
                    {["Alberta", "British Columbia"].includes(
                      data.province,
                    ) && (
                      <Note>
                        {data.province === "Alberta"
                          ? "Alberta distinguishes home inspector and home inspection business licences."
                          : "BC has specific home inspector licensing and insurance requirements."}{" "}
                        Confirm the rules for the services you offer. Completing
                        this form does not approve you to practise.
                      </Note>
                    )}
                    <Field label="Qualifications & professional memberships">
                      <textarea
                        rows={3}
                        value={data.credentialNotes}
                        maxLength={1500}
                        onChange={(e) =>
                          update("credentialNotes", e.target.value)
                        }
                        placeholder="Credential, issuing body, membership number and expiry if applicable"
                      />
                    </Field>
                    {data.services.includes("Radon measurement") && (
                      <>
                        {input(
                          "radonCertification",
                          "C-NRPP credential number (if held)",
                          { maxLength: 100 },
                        )}
                        <Note>
                          For Canadian radon services, record relevant C-NRPP
                          qualifications. Measurement duration and scope should
                          follow Health Canada guidance.
                        </Note>
                      </>
                    )}
                  </Card>
                  <Card
                    title="Insurance"
                    description="Keep professional liability (E&O) and commercial general liability separate."
                  >
                    <div className="profile-fields">
                      {choice("insuranceStatus", "Coverage status *", [
                        { value: "insured", label: "I hold current coverage" },
                        {
                          value: "pending",
                          label: "Coverage / renewal pending",
                        },
                        {
                          value: "not-held",
                          label: "I do not currently hold coverage",
                        },
                      ])}
                      {data.insuranceStatus === "insured" && (
                        <>
                          {input("insurer", "Insurance provider *", {
                            maxLength: 150,
                          })}
                          {input("eoCoverage", "E&O coverage limit (CAD) *", {
                            type: "number",
                            min: 1,
                          })}
                          {input(
                            "liabilityCoverage",
                            "General liability limit (CAD) *",
                            { type: "number", min: 1 },
                          )}
                          {input("insuranceExpiry", "Policy expiry *", {
                            type: "date",
                          })}
                        </>
                      )}
                    </div>
                  </Card>
                  <Card
                    title="Supporting documents"
                    description="PDF, JPG or PNG, up to 10 MB each. Private to your account; uploads do not create a Verified badge."
                  >
                    <div className="profile-fields">
                      <Select
                        label="Document category"
                        options={Object.entries(DOC_TYPES).map(
                          ([value, label]) => ({ value, label }),
                        )}
                        value={kind}
                        onChange={(e) => setKind(e.target.value)}
                      />
                    </div>
                    <label
                      className="profile-upload"
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (!uploading) upload(e.dataTransfer.files[0]);
                      }}
                    >
                      <Upload size={27} />
                      <strong>
                        {uploading
                          ? "Uploading to private storage…"
                          : "Choose a file or drop it here"}
                      </strong>
                      <span>
                        Remove client names, addresses and access codes from
                        sample reports.
                      </span>
                      <input
                        ref={fileInput}
                        type="file"
                        accept="application/pdf,image/jpeg,image/png"
                        disabled={preview || uploading}
                        onChange={(e) => upload(e.target.files[0])}
                      />
                    </label>
                    {docError && (
                      <p className="profile-error" role="alert">
                        {docError}
                      </p>
                    )}
                    <div className="profile-documents">
                      {documents.map((doc) => (
                        <div key={doc.path}>
                          <FileText size={21} />
                          <span>
                            <strong>{docLabel(doc)}</strong>
                            <small>
                              {DOC_TYPES[doc.name.split("__")[0]] || "Document"}{" "}
                              · Private · Not verified
                            </small>
                          </span>
                          <button
                            aria-label={"Open " + docLabel(doc)}
                            onClick={() => openDocument(doc)}
                          >
                            <ExternalLink size={18} />
                          </button>
                          <button
                            aria-label={"Remove " + docLabel(doc)}
                            onClick={() => removeDocument(doc)}
                          >
                            <Trash2 size={18} />
                          </button>
                        </div>
                      ))}
                    </div>
                    <Note>
                      Documents upload immediately and separately from the
                      profile draft. Only upload documents you are authorised to
                      use. This release does not publish sample reports or run a
                      credential-review workflow.
                    </Note>
                  </Card>
                </>
              )}
              {/* STEP 6: Review and accuracy confirmation; completion does not verify or publish the profile. */}
              {step === 5 && (
                <>
                  <Card
                    title="A final look before you finish"
                    description="This is a private preview of your profile summary. It is not a public listing."
                  >
                    <div className="profile-summary">
                      <span className="summary-avatar">
                        {(data.name || "Inspector")[0]}
                      </span>
                      <div>
                        <h3>{data.name || "Your name"}</h3>
                        <p>
                          {data.company || "Independent inspector"} ·{" "}
                          {data.city || "City"}, {data.province || "Province"}
                        </p>
                        <span className="unverified-label">
                          Credentials not verified
                        </span>
                      </div>
                    </div>
                    {data.bio && <p className="summary-bio">{data.bio}</p>}
                    <dl className="profile-review-list">
                      <div>
                        <dt>Services</dt>
                        <dd>{data.services.join(", ") || "Not added"}</dd>
                      </div>
                      <div>
                        <dt>Property types</dt>
                        <dd>{data.propertyTypes.join(", ") || "Not added"}</dd>
                      </div>
                      <div>
                        <dt>Service areas</dt>
                        <dd>{data.serviceAreas.join(", ") || "Not added"}</dd>
                      </div>
                      <div>
                        <dt>Languages</dt>
                        <dd>{data.languages.join(", ")}</dd>
                      </div>
                      <div>
                        <dt>Report turnaround</dt>
                        <dd>{data.turnaround} business days</dd>
                      </div>
                      <div>
                        <dt>Availability</dt>
                        <dd>
                          {data.availability === "accepting"
                            ? "Accepting requests"
                            : "Not accepting requests"}{" "}
                          · {data.timezone}
                        </dd>
                      </div>
                      <div>
                        <dt>Documents</dt>
                        <dd>{documents.length} private attachment(s)</dd>
                      </div>
                    </dl>
                    <div className="review-prices">
                      {data.services.map((s) => {
                        const p = data.pricing[s];
                        return (
                          <div key={s}>
                            <span>{s}</span>
                            <strong>
                              {!p || p.mode === "quote"
                                ? "Custom quote"
                                : `CAD ${p.base || "—"}${p.mode === "area" ? ` + ${p.extra || "—"} / extra ${p.unit}` : ""}`}
                            </strong>
                          </div>
                        );
                      })}
                    </div>
                  </Card>
                  <Card title="Ready when you are">
                    <div className="review-checks">
                      {STEPS.slice(0, 5).map((name, i) => {
                        const valid = validateStep(data, i).length === 0;
                        return (
                          <button key={name} onClick={() => go(i)}>
                            <span className={valid ? "valid" : ""}>
                              {valid ? <Check size={16} /> : <Info size={16} />}
                            </span>
                            <strong>{name}</strong>
                            <small>
                              {valid ? "Complete" : "Needs attention"}
                            </small>
                          </button>
                        );
                      })}
                    </div>
                    <label className="profile-attestation">
                      <input
                        type="checkbox"
                        checked={data.attestation}
                        onChange={(e) =>
                          update("attestation", e.target.checked)
                        }
                      />
                      <span>
                        I confirm these details are accurate and I will offer
                        only services within my qualifications, insurance and
                        applicable local requirements.
                      </span>
                    </label>
                    <Note>
                      Finishing saves your setup. It does not verify
                      credentials, publish your profile, or enable automatic
                      bookings.
                    </Note>
                  </Card>
                </>
              )}
            </fieldset>
            <div className="profile-actions">
              <button
                className="button profile-secondary"
                disabled={step === 0 || busy || uploading}
                onClick={() => go(step - 1)}
              >
                Previous
              </button>
              <span>
                {dirty
                  ? "Unsaved changes"
                  : savedAt
                    ? "Saved " +
                      new Date(savedAt).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })
                    : "No draft saved yet"}
              </span>
              <button
                className="button button-dark"
                disabled={busy || uploading || (!preview && loadFailed)}
                onClick={() => (step === 5 ? save(true) : next())}
              >
                {busy
                  ? "Saving…"
                  : step === 5
                    ? "Finish profile setup"
                    : "Save & continue"}
              </button>
            </div>
          </div>
          <aside className="profile-sidebar">
            <section>
              <div className="sidebar-heading">
                <ClipboardCheck size={21} />
                <h3>Your profile, taking shape</h3>
              </div>
              <div
                className="profile-progress"
                role="progressbar"
                aria-valuenow={pct}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Required profile sections complete"
              >
                <span style={{ width: pct + "%" }} />
              </div>
              <div className="progress-label">
                <strong>{pct}% complete</strong>
                <span>
                  {status === "complete" && !dirty
                    ? "Setup completed"
                    : "Draft profile"}
                </span>
              </div>
              <p>
                Progress reflects required details, not the number of pages
                visited.
              </p>
              <div className="sidebar-checklist">
                {STEPS.slice(0, 5).map((s, i) => (
                  <button onClick={() => go(i)} key={s}>
                    <span
                      className={
                        validateStep(data, i).length === 0 ? "complete" : ""
                      }
                    >
                      <Check size={12} />
                    </span>
                    {s}
                  </button>
                ))}
              </div>
            </section>
            <section className="sidebar-tip">
              <ShieldCheck size={25} />
              <h3>Trust starts with clarity.</h3>
              <p>
                Share what you do, where you work, and the experience behind it.
                Your private documents and street address stay off the profile
                summary.
              </p>
              <span>PRIVATE BY DEFAULT</span>
            </section>
            <section>
              <h3>Make it yours</h3>
              <ul>
                <li>Choose services you’re ready to deliver.</li>
                <li>Keep pricing and turnaround realistic.</li>
                <li>Use a redacted sample report.</li>
                <li>Review licence and insurance expiry dates.</li>
              </ul>
              <button
                className="save-draft-link"
                disabled={busy || uploading || loadFailed}
                onClick={() => save()}
              >
                <Save size={16} /> Save draft for later
              </button>
            </section>
          </aside>
        </div>
        <footer className="profile-footer">
          <span>© {new Date().getFullYear()} Nidel Inspect</span>
          <span>A considered profile. A confident first impression.</span>
        </footer>
      </main>
      {showPublishPrompt && <PublishProfileDialog onExit={onExit} />}
    </div>
  );
}
