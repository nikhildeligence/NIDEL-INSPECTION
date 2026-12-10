// Network-only worker: never cache inspection pages, photos, or API responses.
// This small fallback also works when the installed app is opened without internet.
const connectionPage = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="theme-color" content="#123f33">
  <title>No internet connection | NIDEL ISPECT</title>
  <style>
    *{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#fcfdf9;color:#123f33;font:16px system-ui,sans-serif;padding:24px;text-align:center}
    main{max-width:400px}svg{width:72px;height:72px}h1{font-size:24px}p{line-height:1.6;color:#68766e}button{background:#123f33;color:white;border:0;border-radius:12px;padding:14px 24px;font:inherit;cursor:pointer}button:focus-visible{outline:3px solid #8aaa4f;outline-offset:4px}
  </style>
</head>
<body><main>
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" role="img" aria-label="NIDEL ISPECT"><rect width="48" height="48" rx="13" fill="#123f33"/><path d="m11 23 13-12 13 12v14H11Z" fill="none" stroke="#d5ef9c" stroke-width="3" stroke-linejoin="round"/><path d="m18 27 4 4 9-10" fill="none" stroke="#d5ef9c" stroke-width="3" stroke-linecap="round"/></svg>
  <h1>No internet connection</h1>
  <p>Connect to the internet to use NIDEL ISPECT. We’ll reconnect automatically.</p>
  <button type="button" id="retry">Try again</button>
  <script>
    let checking = false;
    async function reconnect() {
      if (checking) return;
      checking = true;
      try {
        const response = await fetch('/manifest.webmanifest', {cache:'no-store', signal:AbortSignal.timeout(5000)});
        if (response.ok && (await response.json()).name === 'NIDEL ISPECT') location.reload();
      } catch {} finally { checking = false; }
    }
    document.getElementById('retry').addEventListener('click', reconnect);
    window.addEventListener('online', reconnect);
    setInterval(reconnect, 3000);
    reconnect();
  </script>
</main></body></html>`;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});
self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate" || event.request.method !== "GET")
    return;
  event.respondWith(
    fetch(event.request).catch(
      () =>
        new Response(connectionPage, {
          status: 503,
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "no-store",
          },
        }),
    ),
  );
});
