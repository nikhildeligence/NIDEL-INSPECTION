/*
APP ROUTER: chooses the page for each web address, restores the signed-in
account and sends people to the workspace for their role. Read this first after
src/main.jsx. Development-only previews (/dev/...) are listed here too.
Permissions are enforced by the database; these redirects only guide navigation.
*/
import React, { useState, useEffect, lazy, Suspense } from "react";
import "../features/accounts/auth.css";
import Brand from "../features/accounts/Brand.jsx";
import AccountPage from "../features/accounts/AccountPage.jsx";
import ClientWorkspace from "../features/bookings/pages/ClientWorkspace.jsx";
import PublicInspector from "../features/bookings/pages/PublicInspectorPage.jsx";
import InspectionDetailsPage from "../features/bookings/pages/InspectionDetailsPage.jsx";
import ClientInspectionPage from "../features/bookings/pages/ClientInspectionPage.jsx";
import InspectorProfile from "../features/inspector-profile/InspectorProfile.jsx";
import InspectorWorkspace from "../features/inspector-workspace/InspectorWorkspace.jsx";
import AlertsPage from "../features/notifications/AlertsPage.jsx";
import { showThemeOn } from "../features/themes/theme-store.js";
import { api, watchAccount } from "../lib/supabase.js";

const BookingPreview = import.meta.env.DEV
  ? lazy(() => import("../features/bookings/dev/BookingPreview.jsx"))
  : null;
const ReportPreview = import.meta.env.DEV
  ? lazy(() => import("../features/inspection-report/dev/ReportPreview.jsx"))
  : null;
const CapturePreview = import.meta.env.DEV
  ? lazy(() =>
      import("../features/inspection-report/dev/ReportPreview.jsx").then(
        (m) => ({
          default: m.CapturePreview,
        }),
      ),
    )
  : null;
// The report page and camera flow load only when an inspector opens them.
const ReportPage = lazy(
  () => import("../features/inspection-report/ReportRoutes.jsx"),
);
const CaptureRoute = lazy(() =>
  import("../features/inspection-report/ReportRoutes.jsx").then((m) => ({
    default: m.CaptureRoute,
  })),
);
// The button in an alert email opens one inspection. Someone who has to log in
// first is taken back to that inspection afterwards (same browser tab).
const RETURN_KEY = "nidel.returnTo";
const returnable = (p) =>
  /^\/(client|inspector)\/inspections\/[0-9a-f-]{36}$/i.test(p);
function rememberReturn(p) {
  try {
    if (returnable(p)) sessionStorage.setItem(RETURN_KEY, p);
  } catch {
    // Storage blocked (private mode): the person lands on their workspace.
  }
}
function takeReturn(user) {
  try {
    const p = sessionStorage.getItem(RETURN_KEY) || "";
    sessionStorage.removeItem(RETURN_KEY);
    return returnable(p) && p.startsWith("/" + user.role + "/") ? p : "";
  } catch {
    return "";
  }
}

// Where an address must send the person instead, or "" to stay: signed-out
// visitors go to login, and each role goes to its own workspace.
function redirectFor(path, user, failure, bookingQuery) {
  const protectedRoute =
    path.startsWith("/dashboard") ||
    path.startsWith("/inspector/") ||
    path.startsWith("/client/");
  if (user && ["/login", "/signup", "/auth/callback"].includes(path))
    return user.role === "inspector"
      ? "/inspector/start"
      : "/dashboard/client" + bookingQuery;
  if (user && path.startsWith("/inspector/") && user.role !== "inspector")
    return "/dashboard/client";
  if (user && path.startsWith("/client/") && user.role !== "client")
    return "/dashboard/" + user.role;
  if (
    user &&
    path.startsWith("/dashboard") &&
    path !== "/dashboard/" + user.role
  )
    return "/dashboard/" + user.role;
  if (!user && protectedRoute && !failure) return "/login" + bookingQuery;
  return "";
}

// Shared logo linking to the homepage.
// Track the URL, signed-in user, startup loading state and account errors.
export function AppRouter({ Home }) {
  const linkedInspector = new URLSearchParams(location.search).get("inspector");
  const bookingQuery = /^[0-9a-f-]{36}$/i.test(linkedInspector || "")
    ? "?inspector=" + linkedInspector
    : "";
  const [path, setPath] = useState(location.pathname),
    [user, setUser] = useState(null),
    [loading, setLoading] = useState(true),
    [failure, setFailure] = useState("");
  // Update the address without a full reload. replace avoids an extra Back-button entry.
  const navigate = (to, replace = false) => {
    history[replace ? "replaceState" : "pushState"]({}, "", to);
    setPath(to.split("?")[0]);
    window.scrollTo(0, 0);
  };
  useEffect(() => {
    // Follow browser Back/Forward changes. The effect also restores and watches the account session.
    const pop = () => setPath(location.pathname);
    window.addEventListener("popstate", pop);
    let live = true,
      revision = 0;
    // Ignore outdated responses using revision; live prevents state updates after this component is removed.
    const refresh = () => {
      const current = ++revision;
      api("me")
        .then((r) => {
          if (live && current === revision) {
            setUser(r.user);
            setFailure("");
          }
        })
        .catch((e) => {
          if (live && current === revision) {
            setUser(null);
            setFailure(e.message);
          }
        })
        .finally(() => {
          if (live && current === revision) setLoading(false);
        });
    };
    refresh();
    // Subscribe to account changes. The returned cleanup removes subscriptions and listeners.
    const unwatch = watchAccount(refresh);
    return () => {
      live = false;
      unwatch();
      window.removeEventListener("popstate", pop);
    };
  }, []);
  // Protected screens require login. Redirect users to the workspace matching their saved role.
  const redirect =
    loading || path === "/"
      ? ""
      : redirectFor(path, user, failure, bookingQuery);
  useEffect(() => {
    if (!redirect) return;
    if (redirect.startsWith("/login")) rememberReturn(path);
    navigate(redirect, true);
  }, [redirect, path]);
  // The colour theme chosen in the profile menu (never on the homepage).
  useEffect(() => showThemeOn(path), [path]);
  useEffect(() => {
    if (path !== "/")
      document.title =
        (path === "/signup"
          ? "Create your account"
          : path === "/login"
            ? "Welcome back"
            : path === "/alerts"
              ? "Email alerts"
              : "Your workspace") + " | NIDEL INSPECT";
  }, [path]);
  // After successful authentication, inspectors start at profile setup and clients at their dashboard.
  const authenticated = (u) => {
    setUser(u);
    navigate(
      takeReturn(u) ||
        (u.role === "inspector"
          ? "/inspector/start"
          : "/dashboard/client" + bookingQuery),
      true,
    );
  };
  // Choose which page to display. The homepage can render before session restoration finishes.
  if (path === "/") return <Home />;
  if (import.meta.env.DEV && path === "/dev/client-dashboard")
    return (
      <Suspense fallback={<p>Loading preview…</p>}>
        <BookingPreview />
      </Suspense>
    );
  if (import.meta.env.DEV && path === "/dev/report-builder")
    return (
      <Suspense fallback={<p>Loading preview…</p>}>
        <ReportPreview navigate={navigate} />
      </Suspense>
    );
  if (import.meta.env.DEV && path === "/dev/report-capture")
    return (
      <Suspense fallback={<p>Loading preview…</p>}>
        <CapturePreview navigate={navigate} />
      </Suspense>
    );
  if (/^\/inspectors\/[0-9a-f-]{36}$/i.test(path))
    return <PublicInspector id={path.split("/")[2]} />;
  // The "turn off" link in alert emails: no login needed.
  if (path === "/alerts") return <AlertsPage />;
  if (import.meta.env.DEV && path === "/dev/inspector-profile")
    return (
      <InspectorProfile
        preview
        initialStep={Math.max(
          0,
          Math.min(
            5,
            Number(new URLSearchParams(location.search).get("step")) || 0,
          ),
        )}
        user={{
          id: "preview",
          name: "",
          email: "preview@example.test",
          role: "inspector",
        }}
        onExit={() => navigate("/dev/inspector-dashboard")}
      />
    );
  if (
    import.meta.env.DEV &&
    [
      "/dev/inspector-dashboard",
      "/dev/inspector-settings",
      "/dev/inspector-reviews",
    ].includes(path)
  )
    return (
      <InspectorWorkspace
        key="preview-workspace"
        preview
        user={{
          id: "preview",
          name: "Alex Morgan",
          email: "preview@example.test",
          role: "inspector",
        }}
        settings={path.endsWith("settings")}
        reviews={path.endsWith("reviews")}
        navigate={navigate}
        logout={() => navigate("/")}
      />
    );
  // Wait for session restoration before rendering the account/workspace screens below.
  // While a redirect is on its way, show the loading screen rather than the
  // wrong page for a split second.
  if (loading || redirect)
    return (
      <div className="auth-loading" role="status">
        <Brand />
        <p>Opening your workspace…</p>
      </div>
    );
  if (failure)
    return (
      <div className="auth-loading">
        <Brand />
        <p role="alert">{failure}</p>
        <button
          className="button button-dark"
          onClick={() => location.reload()}
        >
          Try again
        </button>
      </div>
    );
  if (
    /^\/inspector\/inspections\/[0-9a-f-]{36}$/i.test(path) &&
    user?.role === "inspector"
  )
    return <InspectionDetailsPage id={path.split("/")[3]} user={user} />;
  if (
    /^\/client\/inspections\/[0-9a-f-]{36}$/i.test(path) &&
    user?.role === "client"
  )
    return <ClientInspectionPage id={path.split("/")[3]} user={user} />;
  if (
    /^\/inspector\/inspections\/[0-9a-f-]{36}\/report$/i.test(path) &&
    user?.role === "inspector"
  )
    return (
      <Suspense
        fallback={
          <div className="auth-loading" role="status">
            <Brand />
            <p>Opening the report…</p>
          </div>
        }
      >
        <ReportPage id={path.split("/")[3]} user={user} navigate={navigate} />
      </Suspense>
    );
  if (
    /^\/inspector\/inspections\/[0-9a-f-]{36}\/capture$/i.test(path) &&
    user?.role === "inspector"
  )
    return (
      <Suspense
        fallback={
          <div className="auth-loading" role="status">
            <Brand />
            <p>Opening the camera…</p>
          </div>
        }
      >
        <CaptureRoute id={path.split("/")[3]} user={user} navigate={navigate} />
      </Suspense>
    );
  if (path === "/inspector/profile" && user?.role === "inspector")
    return (
      <InspectorProfile
        user={user}
        initialStep={Math.max(
          0,
          Math.min(
            5,
            Number(new URLSearchParams(location.search).get("step")) || 0,
          ),
        )}
        onExit={() => navigate("/dashboard/inspector")}
      />
    );
  if (
    user?.role === "inspector" &&
    [
      "/dashboard/inspector",
      "/inspector/start",
      "/inspector/settings",
      "/inspector/reviews",
    ].includes(path)
  )
    return (
      <InspectorWorkspace
        key={path === "/inspector/start" ? "entry" : user.id}
        user={user}
        gate={path === "/inspector/start"}
        settings={path === "/inspector/settings"}
        reviews={path === "/inspector/reviews"}
        navigate={navigate}
        logout={async () => {
          await api("logout", {});
          setUser(null);
          navigate("/login", true);
        }}
      />
    );
  if (path.startsWith("/dashboard") && user)
    return (
      <ClientWorkspace
        user={user}
        logout={async () => {
          await api("logout", {});
          setUser(null);
          navigate("/login", true);
        }}
      />
    );
  if (path === "/auth/callback")
    return (
      <div className="auth-loading">
        <Brand />
        <h2>Return to your account.</h2>
        <p>
          The email link may have expired or was opened in another browser. Try
          logging in if your email is already confirmed.
        </p>
        <a className="button button-dark" href="/login">
          Go to login
        </a>
      </div>
    );
  if (!["/login", "/signup"].includes(path))
    return (
      <div className="auth-loading">
        <Brand />
        <h1>Page not found.</h1>
        <a href="/">Back to home</a>
      </div>
    );
  return (
    <AccountPage
      key={path}
      signup={path === "/signup"}
      authenticated={authenticated}
      navigate={navigate}
    />
  );
}
