/*
START HERE: index.html loads this file to start the platform.
Global styles load first; each feature also keeps its own styles beside its UI.
themes.css holds the colour themes people pick from their profile menu.
AppRouter chooses the current page, and HomePage is the public landing page.
ErrorBoundary shows a Reload message if a page crashes unexpectedly.
*/
import React from "react";
import { createRoot } from "react-dom/client";
import "./styles/global.css";
import "./features/themes/themes.css";
import { AppRouter } from "./app/AppRouter.jsx";
import ErrorBoundary from "./app/ErrorBoundary.jsx";
import HomePage from "./features/home/HomePage.jsx";

createRoot(document.getElementById("root")).render(
  <ErrorBoundary>
    <AppRouter Home={HomePage} />
  </ErrorBoundary>,
);
