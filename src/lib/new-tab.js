/*
NEW TAB FOR A FILE: browsers only allow a new tab straight after a click, but a
report link or PDF takes a moment to prepare. openPendingTab() opens the tab at
once (optionally with a short message), then show(url) sends it to the file.
The new tab is cut off from this page (no window.opener), a standard safety step.
*/
export function openPendingTab({ title = "", message = "" } = {}) {
  const tab = window.open("", "_blank");
  if (tab) {
    tab.opener = null;
    if (title) tab.document.title = title;
    if (message) {
      const text = tab.document.createElement("p");
      text.textContent = message;
      text.style.cssText = "font:16px sans-serif;padding:24px";
      tab.document.body?.append(text);
    }
  }
  return {
    // Sends the tab to the address. Returns false if the browser blocked the tab.
    show(url) {
      if (!tab || tab.closed) return false;
      tab.location.href = url;
      return true;
    },
    close() {
      tab?.close();
    },
  };
}

// Saves a file to the computer (used when the browser blocks the new tab).
export function downloadFile(url, name) {
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
}
