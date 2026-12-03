import React, { useRef, useState } from "react";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Play,
  RotateCcw,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import { Modal } from "./ReportDialogs.jsx";
import {
  MAX_MEDIA_PER_SECTION,
  MEDIA_ACCEPT,
  MEDIA_HINT,
  fileSize,
  isVideo,
} from "../model/report-media.js";

const VISIBLE = 5;

function Preview({ item, url, large = false }) {
  if (!url) return <span className="rb-thumb-placeholder" aria-hidden="true" />;
  return isVideo(item) ? (
    <video
      src={url}
      muted={!large}
      controls={large}
      preload="metadata"
      aria-label={item.caption || item.name}
    />
  ) : (
    <img src={url} alt={item.caption || item.name} loading="lazy" />
  );
}

// Upload area beside each section, with thumbnails and upload status.
export function MediaPanel({
  section,
  media,
  uploads,
  links,
  required,
  onFiles,
  onOpen,
  onRetry,
  onDismiss,
}) {
  const input = useRef(null),
    [dragging, setDragging] = useState(false);
  const full = media.length + uploads.length >= MAX_MEDIA_PER_SECTION;
  const hidden = Math.max(0, media.length - VISIBLE);
  return (
    <div className="rb-media">
      <span className="rb-media-label">
        Photos &amp; videos
        {required && <em aria-hidden="true">*</em>}
        {required && <small>Required for Defective</small>}
      </span>
      <div
        className={"rb-drop" + (dragging ? " is-dragging" : "")}
        onDragOver={(e) => {
          e.preventDefault();
          if (!full) setDragging(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (!full) onFiles(Array.from(e.dataTransfer.files));
        }}
      >
        <input
          ref={input}
          type="file"
          accept={MEDIA_ACCEPT}
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files?.length) onFiles(Array.from(e.target.files));
            e.target.value = "";
          }}
        />
        <UploadCloud size={26} aria-hidden="true" />
        <strong>Click to upload or drag and drop</strong>
        <small>
          {full
            ? `Up to ${MAX_MEDIA_PER_SECTION} files per section`
            : MEDIA_HINT}
        </small>
        <button
          type="button"
          className="rb-primary rb-small"
          disabled={full}
          onClick={() => input.current?.click()}
          aria-label={"Browse files for " + section.title}
        >
          Browse files
        </button>
      </div>
      {(media.length > 0 || uploads.length > 0) && (
        <ul
          className="rb-thumbs"
          aria-label={"Uploaded items for " + section.title}
        >
          {media.slice(0, VISIBLE).map((m, i) => (
            <li key={m.id}>
              <button
                type="button"
                className="rb-thumb"
                onClick={() => onOpen(i)}
                aria-label={"Open " + (m.caption || m.name)}
              >
                <Preview item={m} url={links[m.path]} />
                {isVideo(m) && (
                  <span className="rb-thumb-play" aria-hidden="true">
                    <Play size={14} />
                  </span>
                )}
                {hidden > 0 && i === VISIBLE - 1 && (
                  <span className="rb-thumb-more">+{hidden + 1}</span>
                )}
              </button>
            </li>
          ))}
          {uploads.map((u) => (
            <li key={u.tempId}>
              <div
                className={
                  "rb-thumb" + (u.status === "failed" ? " is-failed" : "")
                }
                title={u.error || u.name}
              >
                {u.preview && !u.video ? (
                  <img src={u.preview} alt="" />
                ) : (
                  <span className="rb-thumb-placeholder" />
                )}
                {u.status === "uploading" ? (
                  <span className="rb-thumb-state" role="status">
                    <Loader2 size={18} className="rb-spin" />
                    <span className="rb-sr-only">Uploading {u.name}</span>
                  </span>
                ) : (
                  <span className="rb-thumb-state is-error">
                    <AlertTriangle size={16} aria-hidden="true" />
                    <span className="rb-thumb-actions">
                      <button
                        type="button"
                        aria-label={"Retry " + u.name}
                        onClick={() => onRetry(u.tempId)}
                      >
                        <RotateCcw size={13} />
                      </button>
                      <button
                        type="button"
                        aria-label={"Remove " + u.name}
                        onClick={() => onDismiss(u.tempId)}
                      >
                        <X size={13} />
                      </button>
                    </span>
                  </span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {uploads.some((u) => u.status === "failed") && (
        <p className="rb-error rb-small-text" role="alert">
          {uploads.find((u) => u.status === "failed").error}
        </p>
      )}
    </div>
  );
}

// Large view of one photo or video: caption, delete, previous and next.
export function MediaGallery({
  title,
  media,
  links,
  index,
  onIndex,
  onCaption,
  onDelete,
  onClose,
}) {
  const [confirming, setConfirming] = useState(false);
  const item = media[index];
  if (!item) return null;
  const go = (step) => {
    setConfirming(false);
    onIndex((index + step + media.length) % media.length);
  };
  return (
    <Modal title={title} onClose={onClose} wide>
      <div
        className="rb-gallery"
        onKeyDown={(e) => {
          if (e.target.tagName === "INPUT") return;
          if (e.key === "ArrowRight") go(1);
          if (e.key === "ArrowLeft") go(-1);
        }}
      >
        <div className="rb-gallery-stage">
          {media.length > 1 && (
            <button
              type="button"
              className="rb-gallery-nav"
              aria-label="Previous"
              onClick={() => go(-1)}
            >
              <ChevronLeft size={22} />
            </button>
          )}
          <Preview item={item} url={links[item.path]} large />
          {media.length > 1 && (
            <button
              type="button"
              className="rb-gallery-nav is-next"
              aria-label="Next"
              onClick={() => go(1)}
            >
              <ChevronRight size={22} />
            </button>
          )}
        </div>
        <div className="rb-gallery-meta">
          <small>
            {index + 1} of {media.length} · {item.name} · {fileSize(item.size)}
          </small>
          <label className="rb-field">
            <span>Caption (shown in the report)</span>
            <input
              key={item.id}
              maxLength={200}
              defaultValue={item.caption}
              placeholder="e.g. Corrosion at the main shut-off valve"
              onBlur={(e) => onCaption(item.id, e.target.value.trim())}
            />
          </label>
          {confirming ? (
            <div
              className="rb-confirm"
              role="group"
              aria-label="Confirm delete"
            >
              <span>Delete this {isVideo(item) ? "video" : "photo"}?</span>
              <button type="button" onClick={() => setConfirming(false)}>
                Keep
              </button>
              <button
                type="button"
                className="rb-danger"
                onClick={() => {
                  setConfirming(false);
                  onDelete(item.id);
                }}
              >
                Delete
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="rb-danger-outline"
              onClick={() => setConfirming(true)}
            >
              <Trash2 size={15} /> Delete
            </button>
          )}
        </div>
        {media.length > 1 && (
          <ul className="rb-gallery-strip">
            {media.map((m, i) => (
              <li key={m.id}>
                <button
                  type="button"
                  className={"rb-thumb" + (i === index ? " is-current" : "")}
                  aria-label={"Show " + (m.caption || m.name)}
                  aria-current={i === index}
                  onClick={() => {
                    setConfirming(false);
                    onIndex(i);
                  }}
                >
                  <Preview item={m} url={links[m.path]} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}
