/*
HOUSE PHOTO: at the top of the report page, the photo used on the cover of the
professional report. One photo; choosing another replaces it. Without one, the
cover uses the first Property overview or Exterior photo.
*/
import React, { useRef } from "react";
import { ImagePlus, LoaderCircle, RefreshCw, Trash2 } from "lucide-react";
import { PHOTO_ACCEPT } from "../model/report-media.js";

export default function HousePhoto({
  photo,
  url,
  upload,
  onFile,
  onRemove,
  onRetry,
  onDismiss,
}) {
  const input = useRef(null);
  const choose = () => input.current?.click();
  const uploading = upload?.status === "uploading";
  const failed = upload?.status === "failed";
  const shown = uploading || failed ? upload.preview : url;
  return (
    <div className="rb-house">
      <input
        ref={input}
        type="file"
        accept={PHOTO_ACCEPT}
        hidden
        aria-label="Choose the house photo"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) onFile(file);
        }}
      />
      {photo || uploading || failed ? (
        <div className={"rb-house-photo" + (uploading ? " is-busy" : "")}>
          {shown ? (
            <img src={shown} alt="House photo for the report cover" />
          ) : (
            <span className="rb-house-wait" aria-hidden="true" />
          )}
          {uploading && (
            <span className="rb-house-state" role="status">
              <LoaderCircle size={16} aria-hidden="true" /> Uploading…
            </span>
          )}
        </div>
      ) : (
        <button type="button" className="rb-house-empty" onClick={choose}>
          <ImagePlus size={22} aria-hidden="true" />
          <strong>Add house photo</strong>
          <small>For the report cover</small>
        </button>
      )}
      {failed && (
        <p className="rb-house-error" role="alert">
          {upload.error || "The photo didn't upload."}{" "}
          <button type="button" onClick={onRetry}>
            Try again
          </button>{" "}
          <button type="button" onClick={onDismiss}>
            Cancel
          </button>
        </p>
      )}
      {photo && !uploading && !failed && (
        <div className="rb-house-actions">
          <button type="button" onClick={choose}>
            <RefreshCw size={13} aria-hidden="true" /> Change
          </button>
          <button type="button" onClick={onRemove}>
            <Trash2 size={13} aria-hidden="true" /> Remove
          </button>
        </div>
      )}
    </div>
  );
}
