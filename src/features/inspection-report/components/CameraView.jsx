/*
FULL-SCREEN CAMERA for one section. Take as many photos as needed; the count
shows bottom-left and Done is top-right. The camera runs inside the page so it
stays open between shots. If the camera can't open (permission refused, or the
site isn't on https), the phone's normal photo picker is offered instead.
*/
import React, { useEffect, useRef, useState } from "react";
import { Camera, ImagePlus, RefreshCw, SkipForward, X } from "lucide-react";

const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

export default function CameraView({
  crumb,
  title,
  step,
  photos,
  status,
  onShot,
  onDone,
  onSkip,
  onClose,
  onReview,
}) {
  const video = useRef(null),
    picker = useRef(null),
    stream = useRef(null);
  const [facing, setFacing] = useState("environment"),
    [cameras, setCameras] = useState(0),
    [ready, setReady] = useState(false),
    [error, setError] = useState(""),
    [flash, setFlash] = useState(0);

  useEffect(() => {
    let live = true,
      lock = null;
    async function start() {
      setReady(false);
      setError("");
      try {
        if (!navigator.mediaDevices?.getUserMedia)
          throw Object.assign(Error("unsupported"), {
            name: "NotSupportedError",
          });
        const s = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facing },
            width: { ideal: 2560 },
            height: { ideal: 1440 },
          },
          audio: false,
        });
        if (!live) return s.getTracks().forEach((t) => t.stop());
        stream.current = s;
        video.current.srcObject = s;
        await video.current.play().catch(() => {});
        setReady(true);
        const devices = await navigator.mediaDevices
          .enumerateDevices()
          .catch(() => []);
        if (live)
          setCameras(devices.filter((d) => d.kind === "videoinput").length);
        lock = await navigator.wakeLock?.request("screen").catch(() => null);
      } catch (e) {
        if (!live) return;
        setError(
          e.name === "NotAllowedError"
            ? "Camera permission was refused. Allow the camera in your browser settings, or choose photos instead."
            : e.name === "NotSupportedError"
              ? "This browser can't open the camera here. The camera needs the secure (https) website. Choose photos instead."
              : "The camera couldn't start. Choose photos instead.",
        );
      }
    }
    start();
    return () => {
      live = false;
      stream.current?.getTracks().forEach((t) => t.stop());
      stream.current = null;
      lock?.release?.().catch(() => {});
    };
  }, [facing]);

  function shoot() {
    const v = video.current;
    if (!ready || !v?.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    canvas.getContext("2d").drawImage(v, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => blob && onShot(blob, "image/jpeg"),
      "image/jpeg",
      0.9,
    );
    setFlash((n) => n + 1);
    navigator.vibrate?.(25);
  }

  const last = photos.at(-1);
  return (
    <div
      className="cap-camera"
      role="application"
      aria-label={"Camera for " + title}
    >
      <video ref={video} playsInline muted autoPlay aria-hidden="true" />
      {flash > 0 && (
        <span key={flash} className="cap-flash" aria-hidden="true" />
      )}
      {error && (
        <div className="cap-camera-error" role="alert">
          <Camera size={34} aria-hidden="true" />
          <p>{error}</p>
          <button
            type="button"
            className="cap-light-button"
            onClick={() => picker.current?.click()}
          >
            <ImagePlus size={18} /> Choose photos
          </button>
        </div>
      )}
      <input
        ref={picker}
        type="file"
        accept="image/*"
        capture="environment"
        multiple
        hidden
        onChange={(e) => {
          for (const file of Array.from(e.target.files || []))
            if (PHOTO_TYPES.includes(file.type))
              onShot(file, file.type, file.name);
          e.target.value = "";
        }}
      />
      <header className="cap-top">
        <button
          type="button"
          className="cap-round"
          aria-label="Close camera and see all sections"
          onClick={onClose}
        >
          <X size={22} />
        </button>
        <div className="cap-title">
          <small>{crumb}</small>
          <strong>{title}</strong>
          <span>{step}</span>
        </div>
        <button type="button" className="cap-ghost" onClick={onSkip}>
          <SkipForward size={16} /> Skip
        </button>
        <button type="button" className="cap-done" onClick={onDone}>
          Done
        </button>
      </header>
      <footer className="cap-bottom">
        <button
          type="button"
          className="cap-count"
          onClick={onReview}
          disabled={!photos.length || !onReview}
          aria-label={`${photos.length} photo${photos.length === 1 ? "" : "s"} taken. Review them`}
        >
          {last ? (
            <img src={last.url} alt="" />
          ) : (
            <Camera size={22} aria-hidden="true" />
          )}
          <span className="cap-badge">{photos.length}</span>
        </button>
        <button
          type="button"
          className="cap-shutter"
          aria-label="Take photo"
          disabled={!ready}
          onClick={shoot}
        >
          <span />
        </button>
        {cameras > 1 ? (
          <button
            type="button"
            className="cap-round"
            aria-label="Switch camera"
            onClick={() =>
              setFacing((f) => (f === "environment" ? "user" : "environment"))
            }
          >
            <RefreshCw size={20} />
          </button>
        ) : (
          <button
            type="button"
            className="cap-round"
            aria-label="Choose photos from the phone"
            onClick={() => picker.current?.click()}
          >
            <ImagePlus size={20} />
          </button>
        )}
        {status && (
          <p className="cap-status" role="status">
            {status}
          </p>
        )}
      </footer>
    </div>
  );
}
