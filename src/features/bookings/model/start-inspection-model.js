export const START_CHECKS = [
  ["access", "Property access confirmed"],
  ["ready", "Inspector is onsite or ready to begin"],
  ["equipment", "Required inspection equipment and materials prepared"],
];
export function outsideStartWindow(request, now = Date.now()) {
  return (
    now < Date.parse(request.starts_at) ||
    now > Date.parse(request.ends_at) ||
    now > Date.parse(request.starts_at) + 30 * 60000
  );
}
export function readyToStart(checks, outside) {
  return (
    START_CHECKS.every(([key]) => checks[key] === true) &&
    (!outside || checks.outsideAcknowledged === true)
  );
}
