/*
NIDEL INSPECT LOGO linking to the homepage. Used on account pages and loading screens.
*/
import React from "react";
import { House, Check } from "lucide-react";
import "./auth.css";

export default function Brand() {
  return (
    <a href="/" className="brand" aria-label="Nidel Inspect home">
      <span className="brand-icon">
        <House size={27} />
        <Check size={13} className="logo-check" />
      </span>
      <span>
        NIDEL<span className="brand-sub">INSPECT</span>
      </span>
    </a>
  );
}
