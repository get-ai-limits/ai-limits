import React, { useState } from "react";
import { createRoot } from "react-dom/client";

import "./setup";

import { Cockpit } from "../../../entrypoints/sidepanel/Cockpit";
import "../../../entrypoints/sidepanel/styles.css";
import type { AppViewState, ProviderInstanceView } from "../../../domain/public-protocol";
import { createEmptyFixtureState } from "../../../providers/fixtures";

const NOW = Date.UTC(2026, 10, 26, 16);

const claude: ProviderInstanceView = {
  id: "claude:default",
  providerKind: "claude",
  access: "granted",
  createdAt: NOW,
  history: [],
};

function Page() {
  const [instances, setInstances] = useState<ProviderInstanceView[]>([claude]);
  const state: AppViewState = {
    preferences: { displayMode: "used", autoRefresh: true },
    providers: createEmptyFixtureState().providers,
    instances,
  };
  return (
    <main>
      <Cockpit
        state={state}
        now={NOW}
        onDisplayModeChange={() => undefined}
        onRefresh={() => undefined}
        onConnectProvider={() => undefined}
        onDisconnectInstance={(instanceId) =>
          setInstances((current) => current.filter((instance) => instance.id !== instanceId))
        }
      />
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Page />);
requestAnimationFrame(() => document.body.setAttribute("data-ready", "1"));
