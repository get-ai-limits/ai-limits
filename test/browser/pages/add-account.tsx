import React from "react";
import { createRoot } from "react-dom/client";

import "./setup";

import { Cockpit } from "../../../entrypoints/sidepanel/Cockpit";
import "../../../entrypoints/sidepanel/styles.css";
import type { AppViewState } from "../../../domain/public-protocol";
import { createFixtureState } from "../../../providers/fixtures";

/**
 * Two Cursor accounts so the group header shows Add account, plus Claude
 * so Manage can show the one-account line. Screenshots only.
 */
const NOW = Date.UTC(2026, 10, 26, 16);
const base = createFixtureState(NOW);
const cursor = base.instances.find(({ providerKind }) => providerKind === "cursor")!;

const state: AppViewState = {
  ...base,
  providers: base.providers.map((provider) =>
    provider.providerKind === "cursor"
      ? { ...provider, cardinality: "multiple", savedSignIns: true }
      : provider,
  ),
  instances: [
    ...base.instances.filter(
      ({ providerKind }) => providerKind !== "chatgpt" && providerKind !== "cursor",
    ),
    { ...cursor, userLabel: "Company" },
    {
      ...cursor,
      id: "cursor:550e8400-e29b-41d4-a716-446655440002",
      userLabel: "Side projects",
    },
  ],
};

createRoot(document.getElementById("root")!).render(
  <main>
    <Cockpit
      state={state}
      now={NOW}
      onDisplayModeChange={() => undefined}
      onRefresh={() => undefined}
      onConnectProvider={() => undefined}
    />
  </main>,
);
requestAnimationFrame(() => document.body.setAttribute("data-ready", "1"));
