/*
REPORT PAGE (/inspector/inspections/<id>/report): PC screens.
Shows the planned categories as tabs, in the planned order. Each section shows
the photos and comments taken on site (empty when nothing was taken), and the
inspector finishes ratings, answers and descriptions here.
Saving: each section saves on its own about a second after a change; the plan
(categories, order) saves separately. Photos and comments taken on a phone appear
here live while this page is open.
*/
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  Clock,
  GripVertical,
  Monitor,
  Plus,
  Save,
  Trash2,
} from "lucide-react";
import "../styles/reports.css";
import "../styles/capture.css";
import SectionCard from "../components/SectionCard.jsx";
import ReportOverview from "../components/ReportOverview.jsx";
import ReportIcon from "../components/ReportIcon.jsx";
import ReportPlanDialog from "../components/ReportPlanDialog.jsx";
import ReportTypes from "../components/ReportTypes.jsx";
import { MediaGallery } from "../components/MediaPanel.jsx";
import {
  AddCategoryDialog,
  AddSectionDialog,
  SubmitDialog,
} from "../components/ReportDialogs.jsx";
import CustomReportDialog from "../../bookings/components/CustomReportDialog.jsx";
import {
  STATUS,
  formatTime,
  selectedServices,
} from "../../bookings/model/booking-model.js";
import { bookingError } from "../../bookings/services/booking-service.js";
import {
  addLibraryComment,
  addOption,
  aiPhotoPaths,
  aiRequest,
  availableCategories,
  availableSections,
  canDescribe,
  commentOptions,
  composeDraft,
  createDraft,
  elapsed,
  fieldOptions,
  optionKey,
  planScope,
  progress as reportProgress,
  sectionIssues,
  sectionState,
  summary,
  valueOf,
} from "../model/report-model.js";
import { reportError, toMedia } from "../services/report-service.js";
import { MAX_MEDIA_PER_SECTION } from "../model/report-media.js";
import { isComputer } from "../model/device.js";
import { uuid } from "../../../lib/uuid.js";
import { downloadFile, openPendingTab } from "../../../lib/new-tab.js";
import { quietly } from "../../../lib/logger.js";

const SECTION_DELAY = 1000;
const PLAN_DELAY = 1200;
const LINK_REFRESH = 50 * 60 * 1000;
// How long a PDF opened with "See basic report" stays available in its tab.
const PDF_LINK_LIFETIME = 5 * 60 * 1000;

function useWideScreen() {
  const query = "(min-width: 1024px)";
  const [wide, setWide] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query),
      update = () => setWide(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return wide;
}

// Own component so the once-a-second tick doesn't redraw the whole form.
function ElapsedTime({ startedAt }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return <time>{elapsed(startedAt, now)}</time>;
}

function SaveStatus({ state, savedAt, error, onRetry }) {
  if (state === "saving")
    return <span className="rb-save is-saving">Saving…</span>;
  if (state === "unsaved")
    return <span className="rb-save">Unsaved changes</span>;
  if (state === "offline")
    return (
      <span className="rb-save is-error">
        Offline · changes will save when you reconnect
      </span>
    );
  if (state === "error" || state === "conflict")
    return (
      <span className="rb-save is-error" role="alert">
        {error}
        {state === "error" ? (
          <button type="button" className="rb-link" onClick={onRetry}>
            Retry
          </button>
        ) : (
          <button
            type="button"
            className="rb-link"
            onClick={() => location.reload()}
          >
            Reload
          </button>
        )}
      </span>
    );
  if (savedAt)
    return (
      <span className="rb-save is-saved">
        <CheckCircle2 size={14} aria-hidden="true" /> Saved{" "}
        {new Date(savedAt).toLocaleTimeString("en-CA", {
          hour: "numeric",
          minute: "2-digit",
        })}
      </span>
    );
  return null;
}

const sameValue = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export default function ReportBuilder({
  requestId,
  user,
  bookingApi,
  reportApi,
  navigate,
  preview = false,
}) {
  const wide = useWideScreen();
  const [request, setRequest] = useState(null),
    [plan, setPlan] = useState(null),
    [sections, setSections] = useState({}),
    [media, setMedia] = useState([]),
    [library, setLibrary] = useState({}),
    [view, setView] = useState("loading"),
    [loadError, setLoadError] = useState(""),
    [saveState, setSaveState] = useState("idle"),
    [savedAt, setSavedAt] = useState(0),
    [saveError, setSaveError] = useState(""),
    [links, setLinks] = useState({}),
    [linkRound, setLinkRound] = useState(0),
    [uploads, setUploads] = useState({}),
    [fresh, setFresh] = useState(() => new Set()),
    [checked, setChecked] = useState(() => new Set()),
    [dialog, setDialog] = useState(null),
    [submitStage, setSubmitStage] = useState("confirm"),
    [phase, setPhase] = useState(""),
    [submitError, setSubmitError] = useState(""),
    [exporting, setExporting] = useState(""),
    [notice, setNotice] = useState("");
  const planRef = useRef(null),
    planVersion = useRef(0),
    planDirty = useRef(false),
    planTimer = useRef(null),
    pending = useRef({}),
    sectionTimer = useRef(null),
    inFlight = useRef(null),
    conflict = useRef(false),
    uploadsRef = useRef({}),
    flushRef = useRef(null);

  const applyLoad = useCallback((data, { keepPlan = false } = {}) => {
    const values = Object.fromEntries(
      data.sections.map((s) => [s.section_id, s.value]),
    );
    // Keep this page's unsent edits on top of what the server has.
    for (const [id, patch] of Object.entries(pending.current))
      values[id] = { ...(values[id] || {}), ...patch };
    setSections(values);
    setMedia(data.media.map(toMedia));
    if (
      data.draft?.data?.categories &&
      (!keepPlan ||
        (!planDirty.current && data.draft.version > planVersion.current))
    ) {
      planRef.current = data.draft.data;
      planVersion.current = data.draft.version;
      setPlan(data.draft.data);
    }
  }, []);

  // Load the inspection, the plan, every section and photo, and saved options.
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const r = await bookingApi.getRequest(requestId);
        if (!r || r.inspector_id !== user.id)
          throw Error(
            "This inspection is unavailable or you do not have access.",
          );
        if (!["in_progress", "completed"].includes(r.status))
          throw Error("Start the inspection before generating a report.");
        let [data, lib] = await Promise.all([
          reportApi.load(requestId),
          reportApi.library(user.id).catch(() => ({})),
        ]);
        // On a computer there's no plan popup: the checklist is set up from the
        // booking (in the inspector's saved order) and the report opens directly.
        // Sections can still be added, removed or reordered on the page.
        if (!data.draft?.data?.categories && isComputer()) {
          try {
            await reportApi.saveDraft(
              requestId,
              0,
              createDraft(planScope(r, lib || {})),
            );
          } catch (e) {
            // Another device may have just created the plan; anything else is a real error.
            if (!/another window/.test(e?.message || "")) throw e;
          }
          data = await reportApi.load(requestId);
        }
        if (!live) return;
        setRequest(r);
        setLibrary(lib || {});
        applyLoad(data);
        if (data.draft?.data?.categories) {
          setView(data.draft.data.categories[0]?.id || "overview");
          setSavedAt(Date.parse(data.draft.updated_at) || 0);
        } else setView("plan");
      } catch (e) {
        if (live) {
          setLoadError(reportError(e));
          setView("error");
        }
      }
    })();
    return () => {
      live = false;
    };
  }, [requestId, user.id, bookingApi, reportApi, applyLoad]);

  // Live updates from the phone, plus a refresh whenever this tab regains focus.
  useEffect(() => {
    if (!request) return;
    const markFresh = (id) => {
      setFresh((s) => new Set(s).add(id));
      setTimeout(
        () =>
          setFresh((s) => {
            const next = new Set(s);
            next.delete(id);
            return next;
          }),
        6000,
      );
    };
    const stop = reportApi.subscribe(requestId, {
      onSection: (row) => {
        if (!row?.section_id) return;
        setSections((s) => {
          // Highlight sections the phone just finished.
          if (
            row.value?.captured &&
            row.value.captured !== s[row.section_id]?.captured
          )
            queueMicrotask(() => markFresh(row.section_id));
          return {
            ...s,
            [row.section_id]: {
              ...row.value,
              ...(pending.current[row.section_id] || {}),
            },
          };
        });
      },
      onMedia: (kind, item) => {
        if (kind === "remove")
          return setMedia((list) => list.filter((m) => m.id !== item.id));
        setMedia((list) => {
          if (list.some((m) => m.id === item.id))
            return list.map((m) => (m.id === item.id ? item : m));
          queueMicrotask(() => markFresh(item.sectionId));
          return [...list, item];
        });
      },
      onDraft: (row) => {
        if (
          row?.data?.categories &&
          !planDirty.current &&
          row.version > planVersion.current
        ) {
          planRef.current = row.data;
          planVersion.current = row.version;
          setPlan(row.data);
        }
      },
    });
    const refresh = () => {
      if (document.visibilityState === "visible")
        reportApi
          .load(requestId)
          .then((data) => applyLoad(data, { keepPlan: true }))
          .catch(quietly("refreshing the report"));
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    const online = () => flushRef.current?.();
    window.addEventListener("online", online);
    return () => {
      stop();
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("online", online);
    };
  }, [request, requestId, reportApi, applyLoad]);

  // Save the plan (if changed) and every section with unsent edits. One run at a time.
  flushRef.current = () => {
    clearTimeout(planTimer.current);
    clearTimeout(sectionTimer.current);
    if (inFlight.current)
      return inFlight.current.then(() => flushRef.current());
    if (conflict.current) return Promise.resolve(false);
    const sendPlan = planDirty.current;
    const batch = { ...pending.current };
    if (!sendPlan && !Object.keys(batch).length) return Promise.resolve(true);
    setSaveState("saving");
    const run = (async () => {
      try {
        if (sendPlan) {
          const snapshot = planRef.current;
          planDirty.current = false;
          try {
            const row = await reportApi.saveDraft(
              requestId,
              planVersion.current,
              snapshot,
            );
            planVersion.current = row.version;
          } catch (e) {
            planDirty.current = true;
            throw e;
          }
        }
        for (const [id, patch] of Object.entries(batch)) {
          await reportApi.saveSection(requestId, id, patch);
          // Clear only the keys that haven't changed again while saving.
          const now = pending.current[id] || {};
          const left = Object.fromEntries(
            Object.entries(now).filter(([k, v]) => !sameValue(v, patch[k])),
          );
          if (Object.keys(left).length) pending.current[id] = left;
          else delete pending.current[id];
        }
        setSavedAt(Date.now());
        setSaveError("");
        setSaveState(
          planDirty.current || Object.keys(pending.current).length
            ? "unsaved"
            : "saved",
        );
        return true;
      } catch (e) {
        const message = reportError(e);
        if (/another window/.test(message)) {
          conflict.current = true;
          setSaveState("conflict");
        } else setSaveState(navigator.onLine === false ? "offline" : "error");
        setSaveError(message);
        return false;
      } finally {
        inFlight.current = null;
      }
    })();
    inFlight.current = run;
    return run;
  };
  const saveNow = useCallback(() => flushRef.current(), []);

  const changePlan = useCallback((update) => {
    const next =
      typeof update === "function" ? update(planRef.current) : update;
    planRef.current = next;
    planDirty.current = true;
    setPlan(next);
    setSaveState((s) => (s === "conflict" ? s : "unsaved"));
    clearTimeout(planTimer.current);
    planTimer.current = setTimeout(() => flushRef.current(), PLAN_DELAY);
  }, []);
  const changeSection = useCallback((sectionId, patch) => {
    pending.current[sectionId] = {
      ...(pending.current[sectionId] || {}),
      ...patch,
    };
    setSections((s) => ({
      ...s,
      [sectionId]: { ...(s[sectionId] || {}), ...patch },
    }));
    setSaveState((s) => (s === "conflict" ? s : "unsaved"));
    clearTimeout(sectionTimer.current);
    sectionTimer.current = setTimeout(() => flushRef.current(), SECTION_DELAY);
  }, []);

  // Warn before closing the tab with unsent edits or uploads still running.
  useEffect(() => {
    const guard = (e) => {
      const uploading = Object.values(uploadsRef.current).some((l) =>
        l.some((u) => u.status === "uploading"),
      );
      if (
        planDirty.current ||
        Object.keys(pending.current).length ||
        uploading
      ) {
        flushRef.current();
        e.preventDefault();
        e.returnValue = "";
      }
    };
    const hidden = () =>
      document.visibilityState === "hidden" && flushRef.current();
    window.addEventListener("beforeunload", guard);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("beforeunload", guard);
      document.removeEventListener("visibilitychange", hidden);
      clearTimeout(planTimer.current);
      clearTimeout(sectionTimer.current);
    };
  }, []);

  const draft = useMemo(
    () => (plan ? composeDraft(plan, sections, media) : null),
    [plan, sections, media],
  );

  // Private links for photos, refreshed before they expire.
  const pathKey = media.map((m) => m.path).join("|");
  useEffect(() => {
    const missing = media.map((m) => m.path).filter((p) => !links[p]);
    if (!missing.length) return;
    let live = true;
    reportApi
      .mediaLinks(missing)
      .then((found) => live && setLinks((l) => ({ ...l, ...found })))
      .catch(quietly("loading photo links"));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathKey, linkRound]);
  useEffect(() => {
    const timer = setInterval(() => {
      setLinks((l) =>
        Object.fromEntries(
          Object.entries(l).filter(([, url]) => url.startsWith("blob:")),
        ),
      );
      setLinkRound((n) => n + 1);
    }, LINK_REFRESH);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  const setUploadList = (sectionId, fn) => {
    const next = {
      ...uploadsRef.current,
      [sectionId]: fn(uploadsRef.current[sectionId] || []),
    };
    uploadsRef.current = next;
    setUploads(next);
  };
  async function runUpload(sectionId, entry) {
    setUploadList(sectionId, (list) =>
      list.map((u) =>
        u.tempId === entry.tempId
          ? { ...u, status: "uploading", error: "" }
          : u,
      ),
    );
    try {
      const item = await reportApi.uploadMedia(
        requestId,
        sectionId,
        entry.file,
        entry.tempId,
      );
      setLinks((l) => ({
        ...l,
        [item.path]: entry.preview || URL.createObjectURL(entry.file),
      }));
      setMedia((list) =>
        list.some((m) => m.id === item.id) ? list : [...list, item],
      );
      setUploadList(sectionId, (list) =>
        list.filter((u) => u.tempId !== entry.tempId),
      );
    } catch (e) {
      setUploadList(sectionId, (list) =>
        list.map((u) =>
          u.tempId === entry.tempId
            ? { ...u, status: "failed", error: reportError(e) }
            : u,
        ),
      );
    }
  }
  function startUploads(sectionId, files) {
    const used =
      media.filter((m) => m.sectionId === sectionId).length +
      (uploadsRef.current[sectionId] || []).length;
    const chosen = files.slice(0, Math.max(0, MAX_MEDIA_PER_SECTION - used));
    if (chosen.length < files.length)
      setNotice(
        `Each section holds up to ${MAX_MEDIA_PER_SECTION} photos and videos.`,
      );
    const entries = chosen.map((file) => ({
      tempId: uuid(),
      file,
      name: file.name,
      status: "uploading",
      error: "",
      video: file.type.startsWith("video/"),
      preview: file.type.startsWith("image/") ? URL.createObjectURL(file) : "",
    }));
    setUploadList(sectionId, (list) => [...list, ...entries]);
    entries.forEach((entry) => runUpload(sectionId, entry));
  }
  function deleteMedia(mediaId) {
    setMedia((list) => list.filter((m) => m.id !== mediaId));
    reportApi.removeMedia(mediaId).catch((e) => setNotice(reportError(e)));
  }
  function captionMedia(mediaId, caption) {
    setMedia((list) =>
      list.map((m) => (m.id === mediaId ? { ...m, caption } : m)),
    );
    reportApi.caption(mediaId, caption).catch((e) => setNotice(reportError(e)));
  }
  // Removing a section hides it from the report; its photos and comments are kept.
  function removeSection(categoryId, sectionId) {
    changePlan((p) => ({
      ...p,
      categories: p.categories.map((c) =>
        c.id === categoryId
          ? { ...c, sections: c.sections.filter((s) => s.id !== sectionId) }
          : c,
      ),
    }));
    setNotice(
      "Section removed. Its photos and comments are kept if you add it back.",
    );
  }
  function removeCategory(categoryId) {
    changePlan((p) => ({
      ...p,
      categories: p.categories.filter((c) => c.id !== categoryId),
    }));
    setView("overview");
  }
  function addFieldOption(section, field, option) {
    const key = optionKey(section, field),
      value = option.trim().slice(0, 80);
    changePlan((p) => addOption(p, key, value));
    const list = library.options?.[key] || [];
    if (!list.some((o) => o.toLowerCase() === value.toLowerCase())) {
      const next = {
        ...library,
        options: { ...library.options, [key]: [...list, value] },
      };
      setLibrary(next);
      reportApi
        .saveLibrary(next)
        .catch(quietly("saving your options and comments"));
    }
  }
  function addOwnComment(section, text) {
    const next = addLibraryComment(library, section, text);
    if (next !== library) {
      setLibrary(next);
      reportApi
        .saveLibrary(next)
        .catch(quietly("saving your options and comments"));
    }
  }

  const categories = draft?.categories || [];
  const index = categories.findIndex((c) => c.id === view);
  const category = categories[index];
  const progress = useMemo(
    () => (draft ? reportProgress(draft) : null),
    [draft],
  );
  const stats = useMemo(() => (draft ? summary(draft) : null), [draft]);
  const replacing = request?.status === "completed";

  // Keep the open tab visible when the tab row scrolls sideways.
  const tabScroll = useRef(null);
  useEffect(() => {
    const row = tabScroll.current;
    const tab = row?.querySelector(".is-active");
    if (!row || !tab) return;
    const left = tab.offsetLeft; // the row is the positioned parent
    if (
      left < row.scrollLeft ||
      left + tab.offsetWidth > row.scrollLeft + row.clientWidth
    )
      row.scrollTo({ left: Math.max(0, left - 24), behavior: "smooth" });
  }, [view]);

  function go(nextView, sectionId) {
    if (category) setChecked((s) => new Set(s).add(category.id));
    saveNow();
    setView(nextView);
    if (sectionId)
      requestAnimationFrame(() => {
        const el = document.getElementById("section-" + sectionId);
        el?.scrollIntoView({ behavior: "smooth", block: "start" });
        el?.querySelector("button, input, select, textarea")?.focus({
          preventScroll: true,
        });
      });
    else window.scrollTo({ top: 0, behavior: "smooth" });
  }
  async function leave(to = `/inspector/inspections/${requestId}`) {
    const uploading = Object.values(uploadsRef.current).some((l) =>
      l.some((u) => u.status === "uploading"),
    );
    if (
      uploading &&
      !window.confirm("Photos are still uploading. Leave anyway?")
    )
      return;
    await saveNow();
    navigate(to);
  }

  async function makePdf(onPhase) {
    const { buildReportPdf } = await import("../pdf/report-pdf.js");
    return buildReportPdf({
      request,
      draft: composeDraft(planRef.current, sections, media),
      inspector: { name: request.inspector_name, company: user.company },
      loadMedia: (path) => reportApi.mediaBlob(path),
      onPhase,
    });
  }
  // "See basic report": builds the PDF and opens it in a new tab. Nothing is sent.
  // The tab is opened straight away (browsers block tabs opened later), then
  // shows the PDF when it is ready. If the browser blocks the tab, it downloads.
  async function seeBasicPdf() {
    const tab = openPendingTab({
      title: "Basic report",
      message: "Preparing the basic report…",
    });
    setExporting("Preparing PDF…");
    try {
      await saveNow();
      const file = await makePdf(setExporting);
      const url = URL.createObjectURL(file);
      if (tab.show(url)) {
        setNotice(
          "Basic report opened in a new tab. It has not been sent to the client.",
        );
      } else {
        downloadFile(url, file.name);
        setNotice(
          "Basic report downloaded. It has not been sent to the client.",
        );
      }
      setTimeout(() => URL.revokeObjectURL(url), PDF_LINK_LIFETIME);
    } catch (e) {
      tab.close();
      setNotice(e.message || "Could not create the PDF.");
    } finally {
      setExporting("");
    }
  }
  function openSubmit() {
    setChecked(new Set(categories.map((c) => c.id)));
    setSubmitError("");
    setSubmitStage("confirm");
    setDialog({ type: "submit", replacing: request.status === "completed" });
  }
  async function submit() {
    setSubmitStage("working");
    setSubmitError("");
    try {
      setPhase("Saving your latest changes…");
      if ((await saveNow()) === false)
        throw Error(
          "Your latest changes could not be saved. Check your connection and try again.",
        );
      const file = await makePdf(setPhase);
      setPhase("Sending the report…");
      const next = await bookingApi.uploadReport(request, file, setPhase);
      setRequest(next);
      changePlan((p) => ({ ...p, submittedAt: new Date().toISOString() }));
      await saveNow();
      setSubmitStage("done");
    } catch (e) {
      setSubmitStage("confirm");
      setSubmitError(bookingError(e));
    } finally {
      setPhase("");
    }
  }
  const back = () => navigate(`/inspector/inspections/${requestId}`);
  const camera = (mode = "custom") =>
    leave(`/inspector/inspections/${requestId}/capture?mode=${mode}`);

  if (view === "loading")
    return (
      <main className="rb-root rb-page">
        <p role="status" className="rb-loading">
          Opening the report…
        </p>
      </main>
    );
  if (view === "error")
    return (
      <main className="rb-root rb-page">
        <button type="button" className="rb-back" onClick={back}>
          <ArrowLeft size={16} /> Back to inspection
        </button>
        <p className="rb-error" role="alert">
          {loadError}
        </p>
      </main>
    );
  if (view === "plan")
    return (
      <main className="rb-root rb-page">
        <ReportPlanDialog
          request={request}
          user={user}
          reportApi={reportApi}
          onClose={back}
          onStart={async (mode) => {
            if (mode !== "desk")
              return navigate(
                `/inspector/inspections/${requestId}/capture?mode=${mode}`,
              );
            const data = await reportApi.load(requestId);
            applyLoad(data);
            setView(data.draft?.data?.categories?.[0]?.id || "overview");
          }}
        />
      </main>
    );
  if (!wide)
    return (
      <main className="rb-root rb-page rb-narrow">
        <Monitor size={40} aria-hidden="true" />
        <h1>Finish the report on a computer</h1>
        <p>
          The report page needs a screen at least 1024 pixels wide. Everything
          you photographed is saved. On this phone you can keep taking photos
          and comments.
        </p>
        <button
          type="button"
          className="rb-primary"
          onClick={() =>
            navigate(`/inspector/inspections/${requestId}/capture?mode=custom`)
          }
        >
          <Camera size={16} /> Continue with the camera
        </button>
        <button type="button" onClick={back}>
          <ArrowLeft size={16} /> Back to inspection
        </button>
      </main>
    );

  const d = request.details || {};
  return (
    <main className="rb-root rb-page">
      {preview && (
        <p className="rb-preview-bar">
          Preview with sample data. Nothing is saved or sent; photos stay in
          this browser tab.
        </p>
      )}
      <button type="button" className="rb-back" onClick={() => leave()}>
        <ArrowLeft size={16} /> Back to inspection
      </button>
      <div className="rb-titlebar">
        <div>
          <h1>Generate report</h1>
          <p>
            Site photos and comments appear in each section. Saves
            automatically.
          </p>
        </div>
        <div className="rb-actions">
          <SaveStatus
            state={saveState}
            savedAt={savedAt}
            error={saveError}
            onRetry={saveNow}
          />
          <button
            type="button"
            onClick={async () => {
              if (await saveNow()) setNotice("Draft saved.");
            }}
          >
            <Save size={15} /> Save draft
          </button>
        </div>
      </div>
      {notice && (
        <p className="rb-toast" role="status">
          {notice}
        </p>
      )}
      <section className="rb-property" aria-label="Inspection details">
        <div>
          <h2>{d.address}</h2>
          <p>
            {[d.city, d.province, d.postal].filter(Boolean).join(", ")} ·{" "}
            {d.propertyType}
            {d.area ? ` · ${d.area} ${d.unit || ""}` : ""}
          </p>
          <p>
            <strong>Client:</strong> {request.client_name}
          </p>
          {selectedServices(d).length > 0 && (
            <ul className="rb-services" aria-label="Services">
              {selectedServices(d).map((service) => (
                <li key={service}>{service}</li>
              ))}
            </ul>
          )}
        </div>
        <dl>
          <div>
            <dt>Inspection status</dt>
            <dd>
              <span className={"rb-status is-" + request.status}>
                {STATUS[request.status]}
              </span>
            </dd>
          </div>
          <div>
            <dt>Started</dt>
            <dd>
              {request.started_at
                ? formatTime(request.started_at, request.timezone)
                : "—"}
            </dd>
          </div>
          <div>
            <dt>
              <Clock size={13} aria-hidden="true" /> Elapsed time
            </dt>
            <dd>
              <ElapsedTime startedAt={request.started_at} />
            </dd>
          </div>
        </dl>
      </section>

      <nav className="rb-tabs" aria-label="Report categories">
        <div className="rb-tab-scroll" ref={tabScroll}>
          {categories.map((c) => {
            const total = c.sections.length;
            const done = c.sections.filter(
              (s) => !sectionIssues(s, valueOf(draft, s.id)).length,
            ).length;
            return (
              <button
                key={c.id}
                type="button"
                aria-current={view === c.id ? "page" : undefined}
                className={view === c.id ? "is-active" : ""}
                onClick={() => go(c.id)}
              >
                {c.title}
                <span
                  className={
                    "rb-tab-count" + (total && done === total ? " is-done" : "")
                  }
                >
                  {total && done === total ? (
                    <CheckCircle2 size={13} aria-label="complete" />
                  ) : (
                    `${done}/${total}`
                  )}
                </span>
              </button>
            );
          })}
        </div>
        {!categories.length && (
          <button
            type="button"
            className="rb-tab-add"
            onClick={() => setDialog({ type: "category" })}
          >
            <Plus size={14} /> Add category
          </button>
        )}
        <button
          type="button"
          aria-current={view === "overview" ? "page" : undefined}
          className={
            "rb-tab-overview" + (view === "overview" ? " is-active" : "")
          }
          onClick={() => go("overview")}
        >
          Overview
          <span className="rb-tab-count">{progress.percent}%</span>
        </button>
      </nav>

      {view === "overview" ? (
        <>
          <ReportTypes
            sent={replacing}
            missing={progress.missing.length}
            seeing={exporting}
            onSee={seeBasicPdf}
            onSend={openSubmit}
            onUpload={() => setDialog({ type: "custom" })}
            onReplace={openSubmit}
          />
          <ReportOverview
            draft={draft}
            progress={progress}
            stats={stats}
            onOpen={(categoryId, sectionId) => go(categoryId, sectionId)}
          />
          <footer className="rb-pager">
            <button
              type="button"
              disabled={!categories.length}
              onClick={() => go(categories.at(-1).id)}
            >
              <ArrowLeft size={15} /> Previous
            </button>
          </footer>
        </>
      ) : (
        category && (
          <>
            <div className="rb-category-head">
              <span className="rb-section-icon">
                <ReportIcon name={category.icon} />
              </span>
              <div>
                <h2>{category.title}</h2>
                <small>
                  {category.sections.length} section
                  {category.sections.length === 1 ? "" : "s"} · Rate each one,
                  then check the photos and comments.
                </small>
              </div>
              <div className="rb-category-tools">
                <button
                  type="button"
                  className="rb-link"
                  onClick={() => setDialog({ type: "category" })}
                >
                  <Plus size={14} /> Add category
                </button>
                <button
                  type="button"
                  className="rb-link"
                  onClick={() => setDialog({ type: "order" })}
                >
                  <GripVertical size={14} /> Change order
                </button>
                <button
                  type="button"
                  className="rb-camera-link"
                  onClick={() => camera("custom")}
                >
                  <Camera size={15} /> Take photos with the camera
                </button>
              </div>
            </div>
            {category.sections.length === 0 && (
              <div className="rb-empty">
                <p>This category has no sections yet.</p>
                <button
                  type="button"
                  className="rb-primary"
                  onClick={() =>
                    setDialog({ type: "section", categoryId: category.id })
                  }
                >
                  <Plus size={15} /> Add section
                </button>
                <button
                  type="button"
                  onClick={() => removeCategory(category.id)}
                >
                  <Trash2 size={15} /> Remove category
                </button>
              </div>
            )}
            {category.sections.map((s) => {
              const value = valueOf(draft, s.id);
              const ai = aiRequest(s, value, {
                category: category.title,
                propertyType: d.propertyType || "",
              });
              const aiPhotos = aiPhotoPaths(value);
              return (
                <SectionCard
                  key={s.id}
                  section={s}
                  value={value}
                  fresh={fresh.has(s.id)}
                  state={sectionState(s, value)}
                  issues={sectionIssues(s, value)}
                  showIssues={checked.has(category.id)}
                  optionsFor={(f) => fieldOptions(s, f, draft, library)}
                  commentChoices={commentOptions(s, value, library)}
                  onAddOption={(f, option) => addFieldOption(s, f, option)}
                  onOwnComment={(text) => addOwnComment(s, text)}
                  onChange={(patch) => changeSection(s.id, patch)}
                  onRemove={() => removeSection(category.id, s.id)}
                  aiReady={canDescribe(ai, aiPhotos)}
                  onAiDescription={() =>
                    reportApi.aiDescription(requestId, ai, aiPhotos)
                  }
                  media={{
                    media: value.media,
                    uploads: uploads[s.id] || [],
                    links,
                    onFiles: (files) => startUploads(s.id, files),
                    onOpen: (i) =>
                      setDialog({ type: "gallery", sectionId: s.id, index: i }),
                    onRetry: (tempId) =>
                      runUpload(
                        s.id,
                        uploads[s.id].find((u) => u.tempId === tempId),
                      ),
                    onDismiss: (tempId) =>
                      setUploadList(s.id, (list) =>
                        list.filter((u) => u.tempId !== tempId),
                      ),
                  }}
                />
              );
            })}
            {category.sections.length > 0 && (
              <div className="rb-add-section">
                <span>
                  Need to document an area not listed above? Add a checklist or
                  custom section.
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setDialog({ type: "section", categoryId: category.id })
                  }
                >
                  <Plus size={15} /> Add section
                </button>
              </div>
            )}
            <footer className="rb-pager">
              <button
                type="button"
                disabled={index === 0}
                onClick={() => go(categories[index - 1].id)}
              >
                <ArrowLeft size={15} /> Previous
              </button>
              <button
                type="button"
                className="rb-primary"
                onClick={() => go(categories[index + 1]?.id || "overview")}
              >
                {categories[index + 1] ? "Save & next" : "Save & review"}{" "}
                <ArrowRight size={15} />
              </button>
            </footer>
          </>
        )
      )}

      {dialog?.type === "section" && (
        <AddSectionDialog
          category={categories.find((c) => c.id === dialog.categoryId)}
          available={availableSections(draft, dialog.categoryId)}
          onClose={() => setDialog(null)}
          onAdd={(added) => {
            changePlan((p) => ({
              ...p,
              categories: p.categories.map((c) =>
                c.id === dialog.categoryId
                  ? { ...c, sections: [...c.sections, ...added] }
                  : c,
              ),
            }));
            setDialog(null);
            go(dialog.categoryId, added[0].id);
          }}
        />
      )}
      {dialog?.type === "category" && (
        <AddCategoryDialog
          available={availableCategories(draft)}
          onClose={() => setDialog(null)}
          onAdd={(c) => {
            changePlan((p) => ({ ...p, categories: [...p.categories, c] }));
            setDialog(null);
            go(c.id);
          }}
        />
      )}
      {dialog?.type === "order" && (
        <ReportPlanDialog
          editing
          request={request}
          user={user}
          reportApi={{
            ...reportApi,
            // The popup saves the plan itself; send this page's edits first so nothing is lost.
            load: async (id) => {
              await saveNow();
              return reportApi.load(id);
            },
          }}
          onClose={() => setDialog(null)}
          onSaved={(row) => {
            planRef.current = row.data;
            planVersion.current = row.version;
            setPlan(row.data);
            setDialog(null);
            setNotice("Order saved.");
            if (!row.data.categories.some((c) => c.id === view))
              setView(row.data.categories[0]?.id || "overview");
          }}
        />
      )}
      {dialog?.type === "gallery" &&
        (() => {
          const s = categories
            .flatMap((c) => c.sections)
            .find((x) => x.id === dialog.sectionId);
          const list = valueOf(draft, dialog.sectionId).media;
          if (!s || !list.length) return null;
          return (
            <MediaGallery
              title={s.title}
              media={list}
              links={links}
              index={Math.min(dialog.index, list.length - 1)}
              onIndex={(i) => setDialog({ ...dialog, index: i })}
              onClose={() => setDialog(null)}
              onCaption={captionMedia}
              onDelete={(id) => {
                deleteMedia(id);
                if (list.length === 1) setDialog(null);
              }}
            />
          );
        })()}
      {dialog?.type === "submit" && (
        <SubmitDialog
          request={request}
          stats={stats}
          progress={progress}
          replacing={dialog.replacing}
          stage={submitStage}
          phase={phase}
          error={submitError}
          onSubmit={submit}
          onReview={() => {
            setDialog(null);
            const first = progress.missing[0];
            if (first) go(first.category.id, first.section.id);
          }}
          onClose={() => setDialog(null)}
          onFinish={back}
        />
      )}
      {dialog?.type === "custom" && (
        <CustomReportDialog
          request={request}
          replacing={replacing}
          api={bookingApi}
          onDelivered={setRequest}
          onClose={() => setDialog(null)}
          onFinish={back}
        />
      )}
    </main>
  );
}
