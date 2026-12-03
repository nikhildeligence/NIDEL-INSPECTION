/*
NAVIGATION HELPER: open another page of the app without a full reload. The
router (src/app/AppRouter.jsx) listens for the popstate event and shows the page.
*/
export function openPage(path) {
  history.pushState({}, "", path);
  dispatchEvent(new PopStateEvent("popstate"));
  window.scrollTo(0, 0);
}
