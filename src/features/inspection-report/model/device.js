/*
WHICH SCREEN IS THIS? A "computer" has a screen at least 1024 px wide and a mouse
or trackpad. Phones and tablets (touch screens, even wide ones held sideways)
use the plan popup and the camera flow; computers go straight to the report page.
*/
export const COMPUTER_QUERY =
  "(min-width: 1024px) and (hover: hover) and (pointer: fine)";

export const isComputer = () =>
  typeof window !== "undefined" && window.matchMedia(COMPUTER_QUERY).matches;
