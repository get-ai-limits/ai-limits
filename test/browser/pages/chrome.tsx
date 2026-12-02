import React from "react";
import { createRoot } from "react-dom/client";

import "./setup";

import { Cockpit } from "../../../entrypoints/sidepanel/Cockpit";
import "../../../entrypoints/sidepanel/styles.css";
import type { AppViewState } from "../../../domain/public-protocol";
import { createFixtureState } from "../../../providers/fixtures";

/**
 * One stale saved-sign-in account beside a fresh one, so the row shows the
 * labelled Reconnect control. Screenshots only.
 */
const NOW = Date.UTC(2026, 10, 26, 16);
const HOUR = 60 * 60 * 1_000;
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
    {
      ...cursor,
      userLabel: "Company",
      ...(new URLSearchParams(location.search).get("pin") === "company" ||
      new URLSearchParams(location.search).get("pin") === "both"
        ? { pinned: true as const }
        : {}),
    },
    {
      ...cursor,
      id: "cursor:550e8400-e29b-41d4-a716-446655440002",
      userLabel: "Side projects",
      snapshot: cursor.snapshot && { ...cursor.snapshot, fetchedAt: NOW - 3 * HOUR },
      lastAttempt: {
        trigger: "scheduled",
        startedAt: NOW - 5 * 60 * 1_000,
        finishedAt: NOW - 5 * 60 * 1_000,
        outcome: { kind: "failure", category: "other_account" },
      },
      ...(new URLSearchParams(location.search).get("pin") === "both"
        ? { pinned: true as const }
        : {}),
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
