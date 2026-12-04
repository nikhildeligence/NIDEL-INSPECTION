/*
CAMERA FLOW (/inspector/inspections/<id>/capture?mode=order|custom): phones and tablets.
For each section: camera → Done → pick comments → Next step. "order" walks the
sections in the planned order; "custom" lets the inspector pick each next section.
Every photo and comment saves straight away. Without signal, photos and comments
wait on the phone and send themselves when the connection returns.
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
  Check,
  CheckCircle2,
  Circle,
  CloudOff,
  House,
  Loader2,
  Monitor,
  Plus,
  SkipForward,
  Trash2,
} from "lucide-react";
import "../styles/reports.css";
import "../styles/capture.css";
import CameraView from "../components/CameraView.jsx";
import ReportPlanDialog from "../components/ReportPlanDialog.jsx";
import ReportIcon from "../components/ReportIcon.jsx";
import {
  addLibraryComment,
  captureSequence,
  captureStatus,
  commentOptions,
  composeDraft,
} from "../model/report-model.js";
import { NOT_INSPECTED_REASONS } from "../model/report-templates.js";
import { reportError, toMedia } from "../services/report-service.js";
import { HOUSE_PHOTO } from "../model/report-media.js";
import {
  createUploadQueue,
  createUploadStore,
} from "../services/upload-queue.js";
import { uuid } from "../../../lib/uuid.js";
import { quietly } from "../../../lib/logger.js";

const patchKey = (id) => "nidel-report-patches:" + id;
const readPatches = (id) => {
  try {
    return JSON.parse(localStorage.getItem(patchKey(id)) || "{}");
  } catch {
    return {};
  }
};
const writePatches = (id, patches) => {
  try {
    Object.keys(patches).length
      ? localStorage.setItem(patchKey(id), JSON.stringify(patches))
      : localStorage.removeItem(patchKey(id));
  } catch {
    // Private browsing: patches stay in memory only.
  }
};

export default function CapturePage({
  requestId,
  user,
  bookingApi,
  reportApi,
  navigate,
  preview = false,
}) {
  const params = new URLSearchParams(location.search);
  const [mode, setMode] = useState(
    params.get("mode") === "custom" ? "custom" : "order",
  );
  const [request, setRequest] = useState(null),
    [plan, setPlan] = useState(null),
    [sections, setSections] = useState({}),
    [media, setMedia] = useState([]),
    [library, setLibrary] = useState({}),
    [queue, setQueue] = useState([]),
    [links, setLinks] = useState({}),
    [screen, setScreen] = useState({ type: "loading" }),
    [error, setError] = useState(""),
    [houseAsked, setHouseAsked] = useState(false),
    [newHouse, setNewHouse] = useState(""),
    [pendingPatches, setPendingPatches] = useState(0),
    [online, setOnline] = useState(
      typeof navigator === "undefined" ? true : navigator.onLine,
    );
  const previews = useRef(new Map()),
    patches = useRef({}),
    flushing = useRef(false),
    queueRef = useRef(null);

  const draft = useMemo(
    () => (plan ? composeDraft(plan, sections, media) : null),
    [plan, sections, media],
  );
  const sequence = useMemo(
    () => (draft ? captureSequence(draft) : []),
    [draft],
  );
  const doneCount = sequence.filter(
    ({ section }) => captureStatus(draft.values[section.id]) !== "todo",
  ).length;

  // Send saved-but-unsent comments and statuses.
  const flush = useCallback(async () => {
    if (flushing.current) return;
    flushing.current = true;
    try {
      for (const [sectionId, patch] of Object.entries({ ...patches.current })) {
        try {
          await reportApi.saveSection(requestId, sectionId, patch);
          if (patches.current[sectionId] === patch)
            delete patches.current[sectionId];
        } catch (e) {
          if (
            /unavailable|Start the inspection|not valid|too large/i.test(
              e?.message || "",
            )
          ) {
            delete patches.current[sectionId];
            setError(reportError(e));
          } else break;
        }
      }
    } finally {
      writePatches(requestId, patches.current);
      setPendingPatches(Object.keys(patches.current).length);
      flushing.current = false;
    }
  }, [reportApi, requestId]);

  function saveSection(sectionId, patch) {
    setSections((s) => ({
      ...s,
      [sectionId]: { ...(s[sectionId] || {}), ...patch },
    }));
    patches.current = {
      ...patches.current,
      [sectionId]: { ...(patches.current[sectionId] || {}), ...patch },
    };
    writePatches(requestId, patches.current);
    setPendingPatches(Object.keys(patches.current).length);
    flush();
  }

  // Load the inspection, the plan, what's already captured, and unsent work on this phone.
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
          throw Error("Start the inspection before taking report photos.");
        const [data, lib] = await Promise.all([
          reportApi.load(requestId),
          reportApi.library(user.id).catch(() => ({})),
        ]);
        if (!live) return;
        setRequest(r);
        setLibrary(lib || {});
        patches.current = readPatches(requestId);
        const values = Object.fromEntries(
          data.sections.map((s) => [s.section_id, s.value]),
        );
        for (const [id, patch] of Object.entries(patches.current))
          values[id] = { ...(values[id] || {}), ...patch };
        setSections(values);
        setMedia(data.media.map(toMedia));
        setPendingPatches(Object.keys(patches.current).length);
        if (data.draft?.data?.categories) {
          setPlan(data.draft.data);
          setScreen({ type: "start" });
        } else setScreen({ type: "plan" });
        flush();
      } catch (e) {
        if (live) setScreen({ type: "error", message: reportError(e) });
      }
    })();
    return () => {
      live = false;
    };
  }, [requestId, user.id, bookingApi, reportApi, flush]);

  // Background photo uploads that survive lost signal and page reloads.
  useEffect(() => {
    const q = createUploadQueue({
      store: createUploadStore(),
      upload: (item) =>
        reportApi.uploadMedia(
          requestId,
          item.sectionId,
          new File([item.blob], item.name, { type: item.type }),
          item.id,
        ),
      onChange: (items, uploaded) => {
        for (const item of items)
          if (!previews.current.has(item.id))
            previews.current.set(item.id, URL.createObjectURL(item.blob));
        setQueue(items);
        if (uploaded)
          setMedia((list) =>
            list.some((m) => m.id === uploaded.id) ? list : [...list, uploaded],
          );
        if (uploaded?.sectionId === HOUSE_PHOTO) setNewHouse(uploaded.id);
      },
    });
    queueRef.current = q;
    q.resume(requestId);
    const up = () => {
      setOnline(true);
      flush();
    };
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    const timer = setInterval(flush, 15000);
    return () => {
      q.dispose();
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
      clearInterval(timer);
    };
  }, [requestId, reportApi, flush]);

  // Links for photos taken earlier (on this or another device).
  const missing = media
    .filter((m) => !previews.current.has(m.id) && !links[m.path])
    .map((m) => m.path);
  const missingKey = missing.join("|");
  useEffect(() => {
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
  }, [missingKey]);

  // A new house photo replaces the earlier one once it has uploaded.
  useEffect(() => {
    if (!newHouse) return;
    const old = media.filter(
      (m) => m.sectionId === HOUSE_PHOTO && m.id !== newHouse,
    );
    if (!old.length) return;
    setMedia((list) => list.filter((m) => !old.includes(m)));
    for (const m of old)
      reportApi
        .removeMedia(m.id)
        .catch(quietly("removing the earlier house photo"));
  }, [newHouse, media, reportApi]);

  // Starting point: the house photo first (once, if there isn't one yet), then the
  // next section in order, or the section list for custom.
  useEffect(() => {
    if (screen.type !== "start" || !draft) return;
    const hasHouse =
      media.some((m) => m.sectionId === HOUSE_PHOTO) ||
      queue.some((q) => q.sectionId === HOUSE_PHOTO);
    if (!houseAsked && !hasHouse) setScreen({ type: "house" });
    else if (mode === "custom") setScreen({ type: "list" });
    else {
      const next = sequence.find(
        ({ section }) => captureStatus(draft.values[section.id]) === "todo",
      );
      setScreen(
        next
          ? { type: "camera", sectionId: next.section.id }
          : { type: "finish" },
      );
    }
  }, [screen.type, draft, mode, sequence, houseAsked, media, queue]);

  const photosFor = (sectionId) => [
    ...media
      .filter((m) => m.sectionId === sectionId && !m.type?.startsWith("video/"))
      .map((m) => ({
        id: m.id,
        url: previews.current.get(m.id) || links[m.path],
        uploaded: true,
      })),
    ...queue
      .filter((q) => q.sectionId === sectionId)
      .map((q) => ({
        id: q.id,
        url: previews.current.get(q.id),
        uploaded: false,
        failed: q.status === "failed",
        error: q.error,
      })),
  ];
  const position = (sectionId) =>
    sequence.findIndex(({ section }) => section.id === sectionId);
  const entry = (sectionId) =>
    sequence.find(({ section }) => section.id === sectionId);

  function nextAfter(sectionId) {
    if (mode === "custom") return setScreen({ type: "list" });
    const from = position(sectionId);
    const ordered = [...sequence.slice(from + 1), ...sequence.slice(0, from)];
    const next = ordered.find(
      ({ section }) =>
        section.id !== sectionId &&
        captureStatus(draft.values[section.id]) === "todo",
    );
    setScreen(
      next
        ? { type: "camera", sectionId: next.section.id }
        : { type: "finish" },
    );
  }
  const uploading = queue.filter((q) => q.status !== "failed").length;
  const statusText = !online
    ? `No signal · ${uploading + pendingPatches} item${uploading + pendingPatches === 1 ? "" : "s"} saved on this phone`
    : uploading
      ? `Uploading ${uploading} photo${uploading === 1 ? "" : "s"}…`
      : pendingPatches
        ? "Saving comments…"
        : "";
  const exit = () => navigate(`/inspector/inspections/${requestId}`);

  if (screen.type === "loading")
    return (
      <main className="rb-root cap-page cap-center">
        <Loader2 size={28} className="rb-spin" aria-hidden="true" />
        <p role="status">Opening the inspection…</p>
      </main>
    );
  if (screen.type === "error")
    return (
      <main className="rb-root cap-page cap-center">
        <p className="rb-error" role="alert">
          {screen.message}
        </p>
        <button type="button" onClick={exit}>
          <ArrowLeft size={16} /> Back to inspection
        </button>
      </main>
    );
  if (screen.type === "plan")
    return (
      <main className="rb-root cap-page">
        <ReportPlanDialog
          request={request}
          user={user}
          reportApi={reportApi}
          onClose={exit}
          onStart={async (chosen) => {
            if (chosen === "desk")
              return navigate(`/inspector/inspections/${requestId}/report`);
            const data = await reportApi.load(requestId);
            setPlan(data.draft.data);
            setMode(chosen);
            history.replaceState({}, "", `${location.pathname}?mode=${chosen}`);
            setScreen({ type: "start" });
          }}
        />
      </main>
    );

  // House photo for the professional report cover: one photo, Skip to go on without.
  const afterHouse = () => {
    setHouseAsked(true);
    setScreen({ type: "start" });
  };
  if (screen.type === "house")
    return (
      <CameraView
        key="house-photo"
        crumb="Report cover"
        title="House photo"
        step="The front of the house, for the professional report cover"
        photos={photosFor(HOUSE_PHOTO).slice(-1)}
        status={statusText}
        onShot={(blob, type, name) => {
          const id = uuid();
          previews.current.set(id, URL.createObjectURL(blob));
          queueRef.current.add({
            id,
            requestId,
            sectionId: HOUSE_PHOTO,
            blob,
            type,
            name: name || "house-photo.jpg",
          });
        }}
        onDone={afterHouse}
        onSkip={afterHouse}
        onClose={() => {
          setHouseAsked(true);
          setScreen({ type: "list" });
        }}
      />
    );

  const current = screen.sectionId ? entry(screen.sectionId) : null;
  const step = current
    ? `Step ${position(current.section.id) + 1} of ${sequence.length}`
    : "";
  const crumb = current ? current.category.title : "";

  if (screen.type === "camera" && current)
    return (
      <CameraView
        key={current.section.id}
        crumb={crumb}
        title={current.section.title}
        step={step}
        photos={photosFor(current.section.id)}
        status={statusText}
        onShot={(blob, type, name) => {
          const id = uuid();
          const count = photosFor(current.section.id).length + 1;
          previews.current.set(id, URL.createObjectURL(blob));
          queueRef.current.add({
            id,
            requestId,
            sectionId: current.section.id,
            blob,
            type,
            name:
              name ||
              `${current.section.title.replace(/[^\w-]+/g, "-").slice(0, 40)}-${count}.jpg`,
          });
        }}
        onDone={() =>
          setScreen({ type: "comments", sectionId: current.section.id })
        }
        onSkip={() =>
          setScreen({ type: "skip", sectionId: current.section.id })
        }
        onClose={() => setScreen({ type: "list" })}
        onReview={() =>
          setScreen({ type: "review", sectionId: current.section.id })
        }
      />
    );

  if (screen.type === "review" && current) {
    const photos = photosFor(current.section.id);
    return (
      <main className="rb-root cap-page">
        <header className="cap-bar">
          <button
            type="button"
            className="rb-icon-button"
            aria-label="Back to camera"
            onClick={() =>
              setScreen({ type: "camera", sectionId: current.section.id })
            }
          >
            <ArrowLeft size={20} />
          </button>
          <div>
            <small>{crumb}</small>
            <h1>
              {photos.length} photo{photos.length === 1 ? "" : "s"} ·{" "}
              {current.section.title}
            </h1>
          </div>
        </header>
        <ul className="cap-grid">
          {photos.map((p) => (
            <li key={p.id} className={p.failed ? "is-failed" : ""}>
              {p.url ? (
                <img src={p.url} alt="" />
              ) : (
                <span className="rb-thumb-placeholder" />
              )}
              {!p.uploaded && !p.failed && (
                <span className="cap-pill">
                  <Loader2 size={12} className="rb-spin" /> Saving
                </span>
              )}
              {p.failed && (
                <span className="cap-pill is-error" title={p.error}>
                  Not saved
                </span>
              )}
              <button
                type="button"
                className="cap-delete"
                aria-label="Delete photo"
                onClick={async () => {
                  if (!p.uploaded) return queueRef.current.discard(p.id);
                  setMedia((list) => list.filter((m) => m.id !== p.id));
                  reportApi
                    .removeMedia(p.id)
                    .catch((e) => setError(reportError(e)));
                }}
              >
                <Trash2 size={16} />
              </button>
            </li>
          ))}
        </ul>
        <footer className="cap-actions">
          <button
            type="button"
            onClick={() =>
              setScreen({ type: "camera", sectionId: current.section.id })
            }
          >
            <Camera size={18} /> Back to camera
          </button>
          <button
            type="button"
            className="rb-primary"
            onClick={() =>
              setScreen({ type: "comments", sectionId: current.section.id })
            }
          >
            Done <ArrowRight size={18} />
          </button>
        </footer>
      </main>
    );
  }

  if (screen.type === "skip" && current)
    return (
      <main className="rb-root cap-page">
        <header className="cap-bar">
          <button
            type="button"
            className="rb-icon-button"
            aria-label="Back to camera"
            onClick={() =>
              setScreen({ type: "camera", sectionId: current.section.id })
            }
          >
            <ArrowLeft size={20} />
          </button>
          <div>
            <small>
              {crumb} · {step}
            </small>
            <h1>Skip {current.section.title}?</h1>
          </div>
        </header>
        <p className="cap-lead">
          Choose why. You can change this later on the report page.
        </p>
        <ul className="cap-choices">
          {NOT_INSPECTED_REASONS.map((reason) => (
            <li key={reason}>
              <button
                type="button"
                onClick={() => {
                  saveSection(current.section.id, {
                    skipped: reason,
                    captured: null,
                    rating: "not_inspected",
                    reason,
                  });
                  nextAfter(current.section.id);
                }}
              >
                <SkipForward size={18} /> {reason}
              </button>
            </li>
          ))}
        </ul>
      </main>
    );

  if (screen.type === "comments" && current)
    return (
      <CommentsStep
        key={current.section.id}
        crumb={crumb}
        step={step}
        section={current.section}
        value={draft.values[current.section.id] || {}}
        photos={photosFor(current.section.id)}
        library={library}
        last={
          mode === "order" &&
          !sequence.some(
            ({ section }) =>
              section.id !== current.section.id &&
              captureStatus(draft.values[section.id]) === "todo",
          )
        }
        status={statusText}
        onCamera={() =>
          setScreen({ type: "camera", sectionId: current.section.id })
        }
        onLibrary={(next) => {
          setLibrary(next);
          reportApi.saveLibrary(next).catch(quietly("saving your comments"));
        }}
        onNext={(comments) => {
          saveSection(current.section.id, {
            comments,
            captured: new Date().toISOString(),
            skipped: null,
          });
          nextAfter(current.section.id);
        }}
      />
    );

  if (screen.type === "finish")
    return (
      <main className="rb-root cap-page cap-center cap-finish">
        <CheckCircle2 size={56} aria-hidden="true" />
        <h1>Inspection captured</h1>
        <p>
          {doneCount} of {sequence.length} sections done ·{" "}
          {media.length + queue.length} photo
          {media.length + queue.length === 1 ? "" : "s"}
        </p>
        {(uploading > 0 || pendingPatches > 0) && (
          <p className="cap-warning" role="status">
            {online ? (
              <Loader2 size={16} className="rb-spin" />
            ) : (
              <CloudOff size={16} />
            )}{" "}
            {online
              ? "Still sending your photos. Keep this page open for a moment."
              : "No signal. Your photos are saved on this phone and will send when you're back online. Keep this page open or reopen it later."}
          </p>
        )}
        <p className="rb-muted">
          Open the report page on your computer to see every photo and comment
          in its section and finish the report.
        </p>
        <div className="cap-finish-actions">
          <button
            type="button"
            className="rb-primary"
            onClick={() =>
              navigate(`/inspector/inspections/${requestId}/report`)
            }
          >
            <Monitor size={18} /> Open the report page
          </button>
          <button type="button" onClick={() => setScreen({ type: "list" })}>
            See all sections
          </button>
          <button type="button" className="rb-back" onClick={exit}>
            Back to inspection
          </button>
        </div>
      </main>
    );

  // Section list: custom mode's home, and where Close leads in either mode.
  return (
    <main className="rb-root cap-page">
      {preview && (
        <p className="rb-preview-bar">
          Preview with sample data. Photos stay in this browser tab.
        </p>
      )}
      <header className="cap-bar">
        <button
          type="button"
          className="rb-icon-button"
          aria-label="Back to inspection"
          onClick={exit}
        >
          <ArrowLeft size={20} />
        </button>
        <div>
          <small>{request?.details?.address}</small>
          <h1>
            {mode === "custom" ? "What will you inspect next?" : "All sections"}
          </h1>
        </div>
      </header>
      <div className="cap-progress">
        <div className="rb-bar">
          <span
            style={{
              width:
                (sequence.length ? (doneCount / sequence.length) * 100 : 0) +
                "%",
            }}
          />
        </div>
        <small>
          {doneCount} of {sequence.length} done
          {statusText ? " · " + statusText : ""}
        </small>
      </div>
      {error && (
        <p className="rb-error" role="alert">
          {error}
        </p>
      )}
      <section className="cap-group" aria-label="Report cover">
        <h2>
          <House size={16} aria-hidden="true" /> Report cover
        </h2>
        <ul>
          <li>
            <button
              type="button"
              className={
                "cap-row is-" +
                (photosFor(HOUSE_PHOTO).length ? "done" : "todo")
              }
              onClick={() => setScreen({ type: "house" })}
            >
              {photosFor(HOUSE_PHOTO).length ? (
                <CheckCircle2 size={20} />
              ) : (
                <Circle size={20} />
              )}
              <span>
                <strong>House photo</strong>
                <small>
                  {photosFor(HOUSE_PHOTO).length
                    ? "Added · tap to take a new one"
                    : "Optional · for the professional report cover"}
                </small>
              </span>
              <Camera size={18} aria-hidden="true" />
            </button>
          </li>
        </ul>
      </section>
      {draft.categories.map((c) => (
        <section key={c.id} className="cap-group" aria-label={c.title}>
          <h2>
            <ReportIcon name={c.icon} size={16} /> {c.title}
          </h2>
          <ul>
            {c.sections.map((s) => {
              const status = captureStatus(draft.values[s.id]);
              const count = photosFor(s.id).length;
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    className={"cap-row is-" + status}
                    onClick={() =>
                      setScreen({ type: "camera", sectionId: s.id })
                    }
                  >
                    {status === "done" ? (
                      <CheckCircle2 size={20} />
                    ) : status === "skipped" ? (
                      <SkipForward size={20} />
                    ) : (
                      <Circle size={20} />
                    )}
                    <span>
                      <strong>{s.title}</strong>
                      <small>
                        {status === "skipped"
                          ? "Skipped · " + draft.values[s.id].skipped
                          : status === "done"
                            ? `${count} photo${count === 1 ? "" : "s"} · ${(draft.values[s.id].comments || []).length} comment${(draft.values[s.id].comments || []).length === 1 ? "" : "s"}`
                            : "To do"}
                      </small>
                    </span>
                    <Camera size={18} aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <footer className="cap-actions">
        {mode === "order" &&
          sequence.some(
            ({ section }) => captureStatus(draft.values[section.id]) === "todo",
          ) && (
            <button
              type="button"
              className="rb-primary"
              onClick={() => setScreen({ type: "start" })}
            >
              Continue in order <ArrowRight size={18} />
            </button>
          )}
        <button type="button" onClick={() => setScreen({ type: "finish" })}>
          <Check size={18} /> Finish for now
        </button>
      </footer>
    </main>
  );
}

function CommentsStep({
  crumb,
  step,
  section,
  value,
  photos,
  library,
  last,
  status,
  onCamera,
  onLibrary,
  onNext,
}) {
  const [picked, setPicked] = useState(() => new Set(value.comments || []));
  const [own, setOwn] = useState("");
  const [extra, setExtra] = useState([]);
  const options = [
    ...new Set([...commentOptions(section, value, library), ...extra]),
  ];
  const toggle = (c) => {
    const next = new Set(picked);
    next.has(c) ? next.delete(c) : next.add(c);
    setPicked(next);
  };
  function addOwn(e) {
    e.preventDefault();
    const text = own.trim().slice(0, 120);
    if (!text) return;
    setExtra((x) => [...x, text]);
    setPicked(new Set(picked).add(text));
    onLibrary(addLibraryComment(library, section, text));
    setOwn("");
  }
  return (
    <main className="rb-root cap-page">
      <header className="cap-bar">
        <button
          type="button"
          className="rb-icon-button"
          aria-label="Back to camera"
          onClick={onCamera}
        >
          <ArrowLeft size={20} />
        </button>
        <div>
          <small>
            {crumb} · {step}
          </small>
          <h1>{section.title}</h1>
        </div>
      </header>
      {photos.length > 0 ? (
        <ul className="cap-strip" aria-label={photos.length + " photos"}>
          {photos.map((p) => (
            <li key={p.id}>
              {p.url ? (
                <img src={p.url} alt="" />
              ) : (
                <span className="rb-thumb-placeholder" />
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="cap-lead">No photos for this section.</p>
      )}
      <h2 className="cap-question">What did you find?</h2>
      <p className="cap-lead">
        Pick all that apply, or add your own. Leave it empty if there's nothing
        to note.
      </p>
      <div className="cap-chips" role="group" aria-label="Comments">
        {options.map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={picked.has(c)}
            className={"cap-chip" + (picked.has(c) ? " is-on" : "")}
            onClick={() => toggle(c)}
          >
            {picked.has(c) && <Check size={15} aria-hidden="true" />} {c}
          </button>
        ))}
      </div>
      <form className="cap-own" onSubmit={addOwn}>
        <input
          aria-label="Your own comment"
          placeholder="Write your own comment"
          maxLength={120}
          value={own}
          onChange={(e) => setOwn(e.target.value)}
        />
        <button type="submit" disabled={!own.trim()}>
          <Plus size={16} /> Add
        </button>
      </form>
      {status && (
        <p className="cap-note" role="status">
          {status}
        </p>
      )}
      <footer className="cap-actions">
        <button type="button" onClick={onCamera}>
          <Camera size={18} /> More photos
        </button>
        <button
          type="button"
          className="rb-primary"
          onClick={() => onNext(options.filter((c) => picked.has(c)))}
        >
          {last ? (
            <>
              <Check size={18} /> Finish
            </>
          ) : (
            <>
              Next step <ArrowRight size={18} />
            </>
          )}
        </button>
      </footer>
    </main>
  );
}
