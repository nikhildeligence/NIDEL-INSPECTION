import React, { useEffect, useState } from "react";
import { Plus, FileText, MessageSquare } from "lucide-react";
import { validateSupportingFile } from "../model/supporting-files.js";
import { uuid } from "../../../lib/uuid.js";
export function AttachmentDrafts({
  files,
  onChange,
  disabled = false,
  limit = 20,
}) {
  const [error, setError] = useState("");
  const update = (id, patch) =>
    onChange(files.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  return (
    <section className="bk-supporting">
      <h3>
        Supporting files <small>(optional)</small>
      </h3>
      <p>
        Share a previous inspection, floor plan / house map, or property photos.
        Give each file a name or type so your inspector knows what it contains.
      </p>
      <p className="ip-muted">
        PDF, JPG, PNG or WebP · Up to 10 MB each · Up to 20 files per request.
        Shared privately with the inspector you request.
      </p>
      {files.map((x, index) => (
        <div className="bk-file-draft" key={x.id}>
          <label className="bk-field">
            <span>File {index + 1} · Name or type</span>
            <input
              required
              maxLength={120}
              disabled={disabled || x.uploaded}
              placeholder="e.g. Ground-floor plan"
              value={x.label}
              onChange={(e) => update(x.id, { label: e.target.value })}
            />
          </label>
          <label className="bk-field">
            <span>
              {x.uploaded
                ? "Uploaded"
                : x.file?.name || "Choose document or image"}
            </span>
            <input
              type="file"
              accept="application/pdf,image/jpeg,image/png,image/webp"
              disabled={disabled || x.uploaded}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setError("");
                try {
                  await validateSupportingFile(file);
                  update(x.id, {
                    id: uuid(),
                    file,
                    label: x.label || file.name,
                  });
                } catch (err) {
                  setError(err.message);
                  e.target.value = "";
                }
              }}
            />
          </label>
          <button
            type="button"
            disabled={disabled || x.uploaded}
            onClick={() => onChange(files.filter((f) => f.id !== x.id))}
          >
            Remove
          </button>
        </div>
      ))}
      {error && (
        <p role="alert" className="bk-error">
          {error}
        </p>
      )}
      <button
        type="button"
        disabled={disabled || files.length >= limit}
        onClick={() =>
          onChange([
            ...files,
            { id: uuid(), label: "", file: null, uploaded: false },
          ])
        }
      >
        <Plus size={16} /> {files.length ? "Add more files" : "Add a file"}
      </button>
    </section>
  );
}
export function validateDrafts(files) {
  if (files.some((x) => !x.file || !x.label.trim()))
    throw Error(
      "Choose a file and enter its name/type for every attachment, or remove the empty row.",
    );
}
export function RequestSupportingData({
  request: r,
  user,
  api,
  onActivity,
  section,
}) {
  const [files, setFiles] = useState([]),
    [questions, setQuestions] = useState([]),
    [drafts, setDrafts] = useState([]),
    [question, setQuestion] = useState(""),
    [answers, setAnswers] = useState({}),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [loaded, setLoaded] = useState(false),
    [url, setUrl] = useState(null),
    [message, setMessage] = useState("");
  const inspector = user.id === r.inspector_id,
    active = !["completed", "cancelled", "declined"].includes(r.status);
  async function load() {
    try {
      const [f, q] = await Promise.all([
        api.attachments(r.id),
        api.questions(r.id),
      ]);
      setFiles(f);
      setQuestions(q);
      setLoaded(true);
    } catch (e) {
      setError(e.message);
    }
  }
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload only when the request or its version changes
  }, [r.id, r.version, api]);
  async function run(fn) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await fn();
      await load();
      onActivity?.();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="bk-supporting bk-detail-supporting">
      <div hidden={section === "questions"}>
        <header>
          <h3>
            <FileText size={18} /> Client documents & images
          </h3>
          <button disabled={busy} onClick={() => run(load)}>
            Refresh files & details
          </button>
        </header>
        {error && (
          <p className="bk-error" role="alert">
            {error}
          </p>
        )}
        {!loaded && !error && <p>Loading supporting information…</p>}
        {loaded && !files.length && <p>No supporting files uploaded yet.</p>}
        <ul className="bk-files">
          {files.map((f) => (
            <li key={f.id}>
              <div>
                <strong>{f.label}</strong>
                <small>
                  {f.file_name} ·{" "}
                  {f.size_bytes < 1048576
                    ? `${Math.max(1, Math.round(f.size_bytes / 1024))} KB`
                    : `${(f.size_bytes / 1048576).toFixed(1)} MB`}
                </small>
              </div>
              <button
                disabled={busy}
                onClick={() =>
                  run(async () =>
                    setUrl({
                      name: f.label,
                      href: await api.attachmentLink(f.object_path),
                    }),
                  )
                }
              >
                Open file
              </button>
            </li>
          ))}
        </ul>
        {url && (
          <p>
            <a href={url.href} target="_blank" rel="noreferrer">
              Open {url.name} ↗
            </a>{" "}
            <small>Private link expires in 60 seconds.</small>
          </p>
        )}
        {!inspector && active && loaded && (
          <>
            <AttachmentDrafts
              files={drafts}
              onChange={setDrafts}
              disabled={busy}
              limit={Math.max(0, 20 - files.length)}
            />
            {drafts.length > 0 && (
              <button
                className="bk-primary"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    validateDrafts(drafts);
                    for (const d of drafts.filter((x) => !x.uploaded)) {
                      await api.uploadAttachment(r.id, d);
                      setDrafts((old) =>
                        old.map((x) =>
                          x.id === d.id ? { ...x, uploaded: true } : x,
                        ),
                      );
                    }
                    setDrafts([]);
                    setMessage("Files shared with your inspector.");
                  })
                }
              >
                {busy ? "Uploading…" : "Upload files"}
              </button>
            )}
          </>
        )}
      </div>
      <div hidden={section === "files"}>
        <h3>
          <MessageSquare size={18} /> Additional details
        </h3>
        <p>
          {inspector
            ? "Ask the client for missing property information or supporting documents before confirming your proposal."
            : "Your inspector can ask for more information here. Reply to each question and upload requested files in Documents & photos."}
        </p>
        {loaded && !questions.length && (
          <p className="ip-muted">No additional information requested.</p>
        )}
        {questions.map((q) => (
          <article className="bk-question" key={q.id}>
            <span className="bk-badge">
              {q.resolved
                ? "Resolved"
                : q.answer
                  ? "Reply received"
                  : "Awaiting client reply"}
            </span>
            <h4>{q.question}</h4>
            {q.answer && (
              <p className="bk-note">
                <strong>Client reply:</strong> {q.answer}
              </p>
            )}
            {!inspector && !q.answer && !q.resolved && active && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  run(async () => {
                    await api.information(
                      r.id,
                      q.id,
                      "reply",
                      answers[q.id] || "",
                    );
                    setAnswers((a) => ({ ...a, [q.id]: "" }));
                    setMessage("Reply sent to your inspector.");
                  });
                }}
              >
                <label className="bk-field">
                  <span>Your reply</span>
                  <textarea
                    required
                    maxLength={4000}
                    disabled={busy}
                    value={answers[q.id] || ""}
                    onChange={(e) =>
                      setAnswers({ ...answers, [q.id]: e.target.value })
                    }
                  />
                </label>
                <button disabled={busy} className="bk-primary">
                  Send reply
                </button>
              </form>
            )}
            {inspector && !q.resolved && active && (
              <button
                disabled={busy}
                onClick={() =>
                  run(() => api.information(r.id, q.id, "resolve", ""))
                }
              >
                Mark as resolved
              </button>
            )}
          </article>
        ))}
        {inspector && active && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              run(async () => {
                await api.information(r.id, uuid(), "ask", question);
                setQuestion("");
                setMessage(
                  "Additional details requested. The client can reply in their inspection workspace.",
                );
              });
            }}
          >
            <label className="bk-field">
              <span>What additional details do you need?</span>
              <textarea
                required
                minLength={3}
                maxLength={2000}
                disabled={busy}
                placeholder="e.g. Please upload the floor plan and confirm how we can access the attic."
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
              />
            </label>
            <button disabled={busy} className="bk-primary">
              Request additional details
            </button>
          </form>
        )}
      </div>
      {section === "questions" && error && (
        <p className="bk-error" role="alert">
          {error}
        </p>
      )}
      <p role="status">{message}</p>
    </section>
  );
}
