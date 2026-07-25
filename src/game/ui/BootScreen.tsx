"use client";

import { CITY_NAME, CITY_TAGLINE } from "../config/balance";

export function BootScreen({
  hidden = false,
  note = "Surveying the shoreline…",
}: {
  hidden?: boolean;
  note?: string;
}) {
  return (
    <div className="hb-boot" data-hidden={hidden} aria-hidden={hidden}>
      <div className="hb-boot-inner">
        <div className="hb-boot-title">{CITY_NAME}</div>
        <div className="hb-boot-tag">{CITY_TAGLINE}</div>
        <div className="hb-boot-bar">
          <span />
        </div>
        <div className="hb-boot-note">{note}</div>
      </div>
    </div>
  );
}
