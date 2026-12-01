import React from "react";
import { createRoot } from "react-dom/client";

import "./setup";

import { Cockpit } from "../../../entrypoints/sidepanel/Cockpit";
import "../../../entrypoints/sidepanel/styles.css";
import { createFixtureState } from "../../../providers/fixtures";

const NOW = Date.UTC(2026, 10, 26, 16);

createRoot(document.getElementById("root")!).render(
  <main style={{ width: 400 }}>
    <Cockpit
      state={createFixtureState(NOW)}
      now={NOW}
      onDisplayModeChange={() => undefined}
      onRefresh={() => undefined}
      onConnectProvider={() => undefined}
    />
  </main>,
);
requestAnimationFrame(() => document.body.setAttribute("data-ready", "1"));
