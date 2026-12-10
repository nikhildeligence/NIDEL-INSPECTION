import React, { useEffect, useState } from "react";
import { Download, WifiOff, X } from "lucide-react";
import { logError } from "../lib/logger.js";
import "./pwa.css";

export default function PwaControls() {
  const [offline, setOffline] = useState(!navigator.onLine);
  const [installPrompt, setInstallPrompt] = useState(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const connection = () => setOffline(!navigator.onLine);
    const offerInstall = (event) => {
      event.preventDefault();
      setInstallPrompt(event);
    };
    const installed = () => setInstallPrompt(null);
    window.addEventListener("online", connection);
    window.addEventListener("offline", connection);
    window.addEventListener("beforeinstallprompt", offerInstall);
    window.addEventListener("appinstalled", installed);
    return () => {
      window.removeEventListener("online", connection);
      window.removeEventListener("offline", connection);
      window.removeEventListener("beforeinstallprompt", offerInstall);
      window.removeEventListener("appinstalled", installed);
    };
  }, []);

  const install = async () => {
    if (!installPrompt) return;
    try {
      await installPrompt.prompt();
    } catch (error) {
      logError(error, "opening app installation");
    } finally {
      setInstallPrompt(null);
    }
  };

  return (
    <>
      {offline && (
        <div className="pwa-connection" role="alert">
          <WifiOff size={19} aria-hidden="true" />
          <span>No internet connection</span>
        </div>
      )}
      {!offline && installPrompt && !dismissed && (
        <div className="pwa-install" aria-label="Install app">
          <button type="button" onClick={install}>
            <Download size={18} aria-hidden="true" />
            Install NIDEL ISPECT
          </button>
          <button
            type="button"
            aria-label="Dismiss install suggestion"
            onClick={() => setDismissed(true)}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
      )}
    </>
  );
}
