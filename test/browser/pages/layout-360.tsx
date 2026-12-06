import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";

import "./setup";

import { Cockpit } from "../../../entrypoints/sidepanel/Cockpit";
import { CompactRow } from "../../../entrypoints/sidepanel/components/CompactRow";
import "../../../entrypoints/sidepanel/styles.css";
import type { AppViewState, ProviderInstanceView } from "../../../domain/public-protocol";
import { createEmptyFixtureState } from "../../../providers/fixtures";

const NOW = Date.UTC(2026, 10, 26, 16);
const LONG_LABEL = "A".repeat(83);

const instances: ProviderInstanceView[] = [
  {
    id: "chatgpt:default",
    providerKind: "chatgpt",
    access: "granted",
    createdAt: NOW,
    history: [],
    userLabel: LONG_LABEL,
    hidden: true,
  },
  {
    id: "claude:default",
    providerKind: "claude",
    access: "granted",
    createdAt: NOW,
    history: [],
    userLabel: "Visible",
  },
];

const state: AppViewState = {
  preferences: { displayMode: "used", autoRefresh: true },
  providers: createEmptyFixtureState().providers,
  instances,
};

function Page() {
  const [arranged, setArranged] = useState(false);
  const [staleOpen, setStaleOpen] = useState(true);
  const [locale, setLocale] = useState("en");
  useEffect(() => {
    const onLocale = (event: Event) => setLocale(String((event as CustomEvent).detail));
    window.addEventListener("ai-limits-locale", onLocale);
    return () => window.removeEventListener("ai-limits-locale", onLocale);
  }, []);
  return (
    <main>
      <div>
        {arranged ? (
          <Cockpit
            state={state}
            now={NOW}
            onDisplayModeChange={() => undefined}
            onRefresh={() => undefined}
            onConnectProvider={() => undefined}
            onReorderInstances={() => undefined}
            onSetInstanceHidden={() => undefined}
          />
        ) : null}
        <button type="button" onClick={() => setArranged(true)}>
          Open arrange
        </button>
        <div>
          <CompactRow
            card={{
              instanceId: "chatgpt:yield",
              instanceLabel: "Personal account nickname",
              providerId: "chatgpt",
              name: "ChatGPT",
              plan: "Premium label that should yield first",
              mode: "used",
              values: [],
              usageGroups: [],
              stale: false,
              access: "granted",
              hasSnapshot: true,
              emptyDescription: "No usage stored.",
              now: NOW,
            }}
            expanded={false}
            onToggle={() => undefined}
          />
          <div style={{ width: 400 }}>
            <CompactRow
              card={{
                instanceId: "cursor:short-plan",
                instanceLabel: "Work",
                providerId: "cursor",
                name: "Cursor",
                plan: "Pro",
                mode: "used",
                values: [],
                usageGroups: [],
                stale: false,
                access: "granted",
                hasSnapshot: true,
                emptyDescription: "No usage stored.",
                now: NOW,
              }}
              expanded={false}
              onToggle={() => undefined}
            />
          </div>
          <div className="stale-probe" data-locale={locale} key={locale}>
            <CompactRow
              card={{
                instanceId: "chatgpt:stale",
                instanceLabel: "Personal",
                providerId: "chatgpt",
                name: "ChatGPT",
                plan: "Plus",
                mode: "used",
                values: [],
                usageGroups: [],
                stale: true,
                access: "granted",
                hasSnapshot: true,
                emptyDescription: "No usage stored.",
                now: NOW,
                action: {
                  label: "Refresh",
                  accessibleLabel: "Refresh Personal",
                  focusKey: "overview-refresh-chatgpt:stale",
                  onClick: () => undefined,
                },
                onOpenDetails: () => undefined,
                onTogglePinned: () => undefined,
              }}
              headline={{
                id: "weekly",
                label: "Weekly",
                quotaPercent: 97,
                usedPercent: 97,
                paceLabel: "",
                resetAt: NOW + 6 * 60 * 60 * 1000,
                resetLabel: "resets later",
              }}
              expanded={staleOpen}
              onToggle={() => setStaleOpen((open) => !open)}
              onTogglePinned={() => undefined}
              pinned={false}
            />
          </div>
        </div>
      </div>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Page />);
requestAnimationFrame(() => document.body.setAttribute("data-ready", "1"));
