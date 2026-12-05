import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { installI18nLocale } from "../../test/i18n-harness";

import type { ProviderKind } from "../../domain/model";
import type {
  AppViewState,
  ProviderInstanceId,
  ProviderInstanceView,
  ProviderOperation,
} from "../../domain/public-protocol";
import {
  createEmptyFixtureState,
  createFixtureState,
} from "../../providers/fixtures";
import {
  isApiKeyProviderKind,
  providerKinds,
  providerNames,
  providerPresentation,
} from "../../providers/catalog";
import {
  Cockpit as InstanceCockpit,
  poolAgeLabel,
  providerView as instanceProviderView,
} from "./Cockpit";
import { MANAGE_SECTION_ID, accountSectionId } from "./views/ProviderDetailView";

const NOW = Date.UTC(2026, 7, 7, 16);
const PERSONAL_NEW_API_ID =
  "newapi:11111111-1111-4111-8111-111111111111";
const WORK_NEW_API_ID =
  "newapi:22222222-2222-4222-8222-222222222222";

const WORK_ACCOUNT_TOP = 640;
const MANAGE_TOP = 880;
const CHATGPT_ACCOUNT_TOP = 420;

/**
 * A stand-in for the browser: `scrollIntoView` moves the document to the
 * target. The assertion is that position after effects, so a later reset
 * fails the test.
 */
function installScrollLanding(): () => void {
  const tops = new Map<string, number>([
    [accountSectionId(WORK_NEW_API_ID), WORK_ACCOUNT_TOP],
    [accountSectionId("chatgpt:default"), CHATGPT_ACCOUNT_TOP],
    [MANAGE_SECTION_ID, MANAGE_TOP],
  ]);
  const original = HTMLElement.prototype.scrollIntoView;
  HTMLElement.prototype.scrollIntoView = function land(this: HTMLElement) {
    const top = tops.get(this.id) ?? 0;
    document.documentElement.scrollTop = top;
    document.body.scrollTop = top;
  };
  return () => {
    HTMLElement.prototype.scrollIntoView = original;
  };
}

function expectDocumentScroll(top: number): void {
  expect(document.documentElement.scrollTop).toBe(top);
  expect(document.body.scrollTop).toBe(top);
}

beforeEach(() => {
  sessionStorage.clear();
});

afterEach(() => {
  cleanup();
  installI18nLocale("en");
});

function toInstance(
  provider: ProviderInstanceView,
): ProviderInstanceView {
  const snapshot = provider.snapshot
    ? (() => {
        const { accountLabel: _accountLabel, ...rest } = provider.snapshot;
        return rest;
      })()
    : undefined;
  return {
    ...provider,
    ...(snapshot ? { snapshot } : {}),
  };
}

function toViewState(state: AppViewState): AppViewState {
  return {
    preferences: state.preferences,
    providers: state.providers,
    instances: state.instances.map(toInstance),
  };
}

type TestCockpitProps = Omit<
  React.ComponentProps<typeof InstanceCockpit>,
  "state" | "providerOperations" | "onSubmitApiKey"
> & {
  state: AppViewState;
  providerOperations?: Partial<Record<ProviderKind | string, ProviderOperation>>;
  onRefreshProvider?: (providerId: ProviderKind) => void;
  onDisconnectProvider?: (providerId: ProviderKind) => void;
  onSubmitApiKey?: (
    providerId: ProviderKind,
    apiKey: string,
    baseUrl?: string,
  ) => Promise<"connected" | "invalid_key" | "insufficient_scope" | "invalid_site" | "temporary_error" | "permission_declined">;
};

function Cockpit({
  state,
  providerOperations,
  onRefreshProvider,
  onDisconnectProvider,
  onSubmitApiKey,
  ...props
}: TestCockpitProps) {
  return (
    <InstanceCockpit
      {...props}
      state={toViewState(state)}
      providerOperations={Object.fromEntries(
        Object.entries(providerOperations ?? {}).map(([key, operation]) => [
          key.includes(":") ? key : `${key}:default`,
          operation,
        ]),
      )}
      onRefreshInstance={
        props.onRefreshInstance ??
        (onRefreshProvider
          ? (instanceId) =>
              onRefreshProvider(instanceId.slice(0, instanceId.indexOf(":")) as ProviderKind)
          : undefined)
      }
      onDisconnectInstance={
        props.onDisconnectInstance ??
        (onDisconnectProvider
          ? (instanceId) =>
              onDisconnectProvider(instanceId.slice(0, instanceId.indexOf(":")) as ProviderKind)
          : undefined)
      }
      onSubmitApiKey={
        onSubmitApiKey
          ? (submission) =>
              onSubmitApiKey(
                submission.providerKind,
                submission.apiKey,
                submission.baseUrl,
              )
          : undefined
      }
    />
  );
}

function providerView(
  provider: ProviderInstanceView,
  mode: AppViewState["preferences"]["displayMode"],
  now: number,
) {
  return instanceProviderView(toInstance(provider), mode, now);
}

/** Compact rows hide the full card until the disclosure opens. */
function expandOverview(label: string | RegExp) {
  const pattern = typeof label === "string"
    ? new RegExp(`^Expand ${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`)
    : label;
  const disclosure = screen.queryByRole("button", { name: pattern });
  if (disclosure?.getAttribute("aria-expanded") === "false") {
    fireEvent.click(disclosure);
  }
}

/** The full card is inside the compact row. Tests that read it open every row. */
function expandAll() {
  for (const button of screen.queryAllByRole("button", { name: /^(Expand|展开) / })) {
    fireEvent.click(button);
  }
}

function renderCockpit(
  state: AppViewState = createFixtureState(NOW),
  onDisplayModeChange = vi.fn(),
) {
  render(
    <Cockpit
      state={state}
      now={NOW}
      onDisplayModeChange={onDisplayModeChange}
      onRefresh={vi.fn()}
      onConnectProvider={vi.fn()}
      onRefreshProvider={vi.fn()}
      onAutoRefreshChange={vi.fn()}
      onDisconnectProvider={vi.fn()}
      onDeleteLocalData={vi.fn()}
    />,
  );
  expandAll();

  return { onDisplayModeChange };
}

function windowCombobox() {
  return screen.getByRole("combobox", { name: "Window" });
}

function chooseWindow(label: string) {
  fireEvent.click(windowCombobox());
  fireEvent.click(screen.getByRole("option", { name: label }));
}

function expectWindow(label: string) {
  const combobox = windowCombobox();
  // The native select is gone: the Window control is a custom
  // trigger-aligned listbox popover built on a button trigger.
  expect(combobox.tagName).toBe("BUTTON");
  expect(combobox).toHaveTextContent(label);
}

function twoNewApiInstances(): AppViewState {
  const metrics = [
    {
      type: "quota" as const,
      id: "relay-key-quota",
      label: "API key quota",
      scope: "feature" as const,
      usedRatio: 0.2,
    },
    {
      type: "quota" as const,
      id: "daily-relay-quota",
      label: "Daily relay quota",
      scope: "feature" as const,
      usedRatio: 0.6,
    },
  ];
  return {
    preferences: { displayMode: "used", autoRefresh: true },
    providers: createEmptyFixtureState().providers,
    instances: [
      {
        id: PERSONAL_NEW_API_ID,
        providerKind: "newapi",
        userLabel: "Personal relay",
        baseUrl: "https://relay.example",
        origin: "https://relay.example",
        access: "granted",
        createdAt: NOW - 2_000,
        history: [],
        snapshot: {
          providerKind: "newapi",
          source: "api-key",
          fetchedAt: NOW,
          metrics,
        },
      },
      {
        id: WORK_NEW_API_ID,
        providerKind: "newapi",
        userLabel: "Work relay",
        baseUrl: "https://relay.example",
        origin: "https://relay.example",
        access: "granted",
        createdAt: NOW - 1_000,
        history: [],
        snapshot: {
          providerKind: "newapi",
          source: "api-key",
          fetchedAt: NOW,
          metrics: metrics.map((metric) => ({
            ...metric,
            usedRatio: metric.usedRatio + 0.1,
          })),
        },
      },
    ],
  };
}

describe("Cockpit", () => {
  it("renders OpenDesign empty and partial successes without fabricating a meter", () => {
    const state = createEmptyFixtureState();
    const instance: ProviderInstanceView = {
      id: "opendesign:default", providerKind: "opendesign", access: "granted", createdAt: NOW, history: [],
      snapshot: {
        providerKind: "opendesign" as const, source: "web-session" as const, fetchedAt: NOW,
        planLabel: "go", metrics: [], openDesignState: { coding: "none" as const },
      },
    };
    renderCockpit({ ...state, instances: [instance] });
    expect(screen.getByText("No Coding Plan quota reported.")).toBeVisible();
    expect(screen.queryByText(/0% used/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Open OpenDesign details" }));
    expect(screen.getByText("No Coding Plan quota reported.")).toBeVisible();
  });
  it("labels shared team non-owner readings as workspace totals in English and Chinese", () => {
    const state = createEmptyFixtureState();
    const instance: ProviderInstanceView = { id: "opendesign:default", providerKind: "opendesign", access: "granted", createdAt: NOW, history: [], snapshot: { providerKind: "opendesign", source: "web-session", fetchedAt: NOW, planLabel: "team_pro", metrics: [], openDesignState: { coding: "unavailable", workspaceType: "team", workspaceTotals: true } } };
    renderCockpit({ ...state, instances: [instance] });
    expect(screen.getAllByText(/Shared workspace totals, not your individual usage./).length).toBeGreaterThan(0);
    cleanup();
    installI18nLocale("zh_CN");
    renderCockpit({ ...state, instances: [instance] });
    expect(screen.getAllByText(/显示的是共享工作区总量，不是你的个人用量。/).length).toBeGreaterThan(0);
  });
  it("renders and operates same-origin New API instances by instance identity", () => {
    const onRefreshInstance = vi.fn();
    const state = twoNewApiInstances();

    render(
      <Cockpit
        state={state}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
        onRefreshInstance={onRefreshInstance}
      />,
    );
    expandAll();

    expect(screen.getByText("New API · Personal relay")).toBeVisible();
    expect(screen.getByText("New API · Work relay")).toBeVisible();
    expect(
      screen.getByRole("article", { name: "New API Personal relay" }),
    ).toBeVisible();
    expect(
      screen.getByRole("article", { name: "New API Work relay" }),
    ).toBeVisible();
    const ids = [...document.querySelectorAll<HTMLElement>("[id]")].map(
      (element) => element.id,
    );
    expect(new Set(ids).size).toBe(ids.length);
    const personalRefresh = screen.getByRole("button", {
      name: "Refresh Personal relay",
    });
    const workRefresh = screen.getByRole("button", {
      name: "Refresh Work relay",
    });
    expect(personalRefresh).toHaveAttribute(
      "data-focus-key",
      `overview-refresh-${PERSONAL_NEW_API_ID}`,
    );
    expect(workRefresh).toHaveAttribute(
      "data-focus-key",
      `overview-refresh-${WORK_NEW_API_ID}`,
    );

    fireEvent.click(personalRefresh);
    expect(onRefreshInstance).toHaveBeenCalledWith(
      PERSONAL_NEW_API_ID,
    );
    expect(onRefreshInstance).not.toHaveBeenCalledWith(
      WORK_NEW_API_ID,
    );

    expandOverview("New API Personal relay");
    const personalDetails = screen.getByRole("button", {
      name: "Open Personal relay details",
    });
    personalDetails.focus();
    fireEvent.click(personalDetails);
    // Both accounts share one New API page. Opening one lands on its section.
    expect(
      screen.getByRole("region", { name: "New API detail" }),
    ).toBeVisible();
    expect(
      screen.getByRole("article", { name: "Personal relay" }),
    ).toBeVisible();
    expect(
      screen.getByRole("article", { name: "Work relay" }),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Overview" }));
    expect(
      screen.getByRole("button", { name: /^Collapse New API Personal relay/ }),
    ).toHaveFocus();

    expandOverview("New API Work relay");
    fireEvent.click(
      screen.getByRole("button", { name: "Open Work relay details" }),
    );
    expect(
      screen.getByRole("region", { name: "New API detail" }),
    ).toBeVisible();
    expect(
      screen.getByRole("article", { name: "Work relay" }),
    ).toBeVisible();
  });

  it("lists every account of a provider and opens at the one Overview named", () => {
    const scrollIntoView = vi.fn();
    const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = scrollIntoView;
    try {
      render(
        <InstanceCockpit
          state={twoNewApiInstances()}
          now={NOW}
          onDisplayModeChange={vi.fn()}
          onRefresh={vi.fn()}
          onConnectProvider={vi.fn()}
        />,
      );
      expandAll();

      expandOverview("New API Work relay");
      fireEvent.click(
        screen.getByRole("button", { name: "Open Work relay details" }),
      );

      const page = screen.getByRole("region", { name: "New API detail" });
      expect(
        screen.getByRole("heading", { name: "New API", level: 1 }),
      ).toBeVisible();
      const personal = within(page).getByRole("article", { name: "Personal relay" });
      const work = within(page).getByRole("article", { name: "Work relay" });
      expect(personal.compareDocumentPosition(work) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(within(personal).getByRole("button", { name: "Refresh Personal relay" })).toBeVisible();
      expect(within(work).getByRole("button", { name: "Refresh Work relay" })).toBeVisible();
      expect(within(personal).getByRole("button", { name: "Open Personal relay history" })).toBeVisible();
      expect(within(work).getByRole("button", { name: "Open Work relay history" })).toBeVisible();
      expect(within(personal).getByRole("link", { name: "How it connects" })).toBeVisible();
      expect(scrollIntoView).toHaveBeenCalledWith({
        block: "start",
        inline: "nearest",
        behavior: "smooth",
      });
      expect(scrollIntoView.mock.instances.at(-1)).toBe(work);
      expect(document.getElementById("provider-manage")).toBeTruthy();
    } finally {
      HTMLElement.prototype.scrollIntoView = originalScrollIntoView;
    }
  });

  it("names a ChatGPT account with its login email until a user label is set", () => {
    const email = "user@example.test";
    const state = createFixtureState(NOW);
    const chatgpt = state.instances.find(
      (instance) => instance.providerKind === "chatgpt",
    )!;
    chatgpt.loginEmail = email;
    renderCockpit(state);

    expect(screen.getByRole("article", { name: `ChatGPT ${email}` })).toBeVisible();
    expect(screen.getByRole("button", { name: `Open ${email} details` })).toBeVisible();
    expect(screen.getByText(`ChatGPT · ${email}`)).toBeVisible();
    expect(screen.getByRole("article", { name: "Claude" })).toBeVisible();

    cleanup();
    chatgpt.userLabel = "Personal";
    renderCockpit(state);
    expect(screen.getByRole("article", { name: "ChatGPT Personal" })).toBeVisible();
    expect(screen.queryByText(email)).not.toBeInTheDocument();
  });

  it("renders one account the way today's provider page does", () => {
    renderCockpit();
    expandOverview("ChatGPT");
    fireEvent.click(
      screen.getByRole("button", { name: "Open ChatGPT details" }),
    );

    expect(
      screen.getByRole("heading", { name: "ChatGPT", level: 1 }),
    ).toBeVisible();
    expect(
      screen.queryByRole("heading", { name: "ChatGPT", level: 2 }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "ChatGPT detail" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Manage ChatGPT" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Disconnect ChatGPT" })).toBeVisible();
    expect(screen.getByRole("region", { name: "Manage" })).toBeVisible();
  });

  it("keeps the provider page when the deep-linked account is dropped", () => {
    const state = twoNewApiInstances();
    const view = render(
      <InstanceCockpit
        state={state}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
      />,
    );
    expandAll();

    const openWork = screen.queryByRole("button", {
      name: "Open Work relay details",
    });
    if (!openWork) {
      throw new Error(
        `no work details; headings ${screen
          .getAllByRole("heading")
          .map((heading) => heading.textContent)
          .join(" | ")}`,
      );
    }
    fireEvent.click(openWork);
    view.rerender(
      <InstanceCockpit
        state={{
          ...state,
          instances: state.instances.filter(
            (instance) => instance.id !== WORK_NEW_API_ID,
          ),
        }}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
      />,
    );

    // One account left, so the page reads like today's single-account page.
    expect(
      screen.getByRole("region", { name: "Personal relay detail" }),
    ).toBeVisible();
    expect(
      screen.getByRole("article", { name: "Personal relay" }),
    ).toBeVisible();
    expect(
      screen.queryByRole("article", { name: "Work relay" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Provider unavailable" }),
    ).not.toBeInTheDocument();
  });

  it("returns to Overview when a state update removes the provider page's only account", () => {
    const state = createFixtureState(NOW);
    const view = render(
      <InstanceCockpit
        state={state}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
      />,
    );
    expandAll();

    expandOverview("ChatGPT");
    fireEvent.click(
      screen.getByRole("button", { name: "Open ChatGPT details" }),
    );
    view.rerender(
      <InstanceCockpit
        state={{
          ...state,
          instances: state.instances.map((instance) =>
            instance.providerKind === "chatgpt"
              ? { ...instance, access: "required" as const }
              : instance,
          ),
        }}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
      />,
    );

    expect(screen.getByRole("region", { name: "Overview" })).toBeVisible();
    expect(
      screen.queryByRole("heading", { name: "Provider unavailable" }),
    ).not.toBeInTheDocument();
  });

  it("reloads the provider page, deep link included, from panel storage", () => {
    const scrollIntoView = vi.fn();
    const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = scrollIntoView;
    try {
      const first = render(
        <InstanceCockpit
          state={twoNewApiInstances()}
          now={NOW}
          onDisplayModeChange={vi.fn()}
          onRefresh={vi.fn()}
          onConnectProvider={vi.fn()}
        />,
      );
      expandAll();
      expandOverview("New API Work relay");
      fireEvent.click(
        screen.getByRole("button", { name: "Open Work relay details" }),
      );
      first.unmount();
      scrollIntoView.mockClear();

      render(
        <InstanceCockpit
          state={twoNewApiInstances()}
          now={NOW}
          onDisplayModeChange={vi.fn()}
          onRefresh={vi.fn()}
          onConnectProvider={vi.fn()}
        />,
      );
      expandAll();

      expect(screen.getByRole("region", { name: "New API detail" })).toBeVisible();
      const work = screen.getByRole("article", { name: "Work relay" });
      expect(scrollIntoView.mock.instances.at(-1)).toBe(work);
    } finally {
      HTMLElement.prototype.scrollIntoView = originalScrollIntoView;
    }
  });

  it("leaves the document on the account a deep link opened", () => {
    const restore = installScrollLanding();
    try {
      render(
        <InstanceCockpit
          state={twoNewApiInstances()}
          now={NOW}
          onDisplayModeChange={vi.fn()}
          onRefresh={vi.fn()}
          onConnectProvider={vi.fn()}
        />,
      );
      expandAll();
      document.documentElement.scrollTop = 180;
      document.body.scrollTop = 180;
      expandOverview("New API Work relay");
      fireEvent.click(
        screen.getByRole("button", { name: "Open Work relay details" }),
      );

      expect(screen.getByRole("article", { name: "Work relay" })).toBeVisible();
      expectDocumentScroll(WORK_ACCOUNT_TOP);
    } finally {
      restore();
    }
  });

  it("leaves the document on Manage when Settings opens that provider", () => {
    const restore = installScrollLanding();
    try {
      render(
        <InstanceCockpit
          state={twoNewApiInstances()}
          now={NOW}
          onDisplayModeChange={vi.fn()}
          onRefresh={vi.fn()}
          onConnectProvider={vi.fn()}
        />,
      );
      expandAll();
      fireEvent.click(screen.getByRole("button", { name: "Settings" }));
      document.documentElement.scrollTop = 180;
      document.body.scrollTop = 180;
      fireEvent.click(screen.getByRole("button", { name: "Open New API" }));

      expect(screen.getByRole("region", { name: "Manage" })).toBeVisible();
      expectDocumentScroll(MANAGE_TOP);

      // Leaving the provider page still opens the next screen at the top.
      fireEvent.click(screen.getByRole("button", { name: "Overview" }));
      expect(screen.getByRole("region", { name: "Provider settings" })).toBeVisible();
      expectDocumentScroll(0);
    } finally {
      restore();
    }
  });

  it("restores a reloaded provider page at the deep-linked account", () => {
    const restore = installScrollLanding();
    try {
      const first = render(
        <InstanceCockpit
          state={twoNewApiInstances()}
          now={NOW}
          onDisplayModeChange={vi.fn()}
          onRefresh={vi.fn()}
          onConnectProvider={vi.fn()}
        />,
      );
      expandAll();
      expandOverview("New API Work relay");
      fireEvent.click(
        screen.getByRole("button", { name: "Open Work relay details" }),
      );
      first.unmount();
      document.documentElement.scrollTop = 180;
      document.body.scrollTop = 180;

      render(
        <InstanceCockpit
          state={twoNewApiInstances()}
          now={NOW}
          onDisplayModeChange={vi.fn()}
          onRefresh={vi.fn()}
          onConnectProvider={vi.fn()}
        />,
      );
      expandAll();

      expect(screen.getByRole("article", { name: "Work relay" })).toBeVisible();
      expectDocumentScroll(WORK_ACCOUNT_TOP);
    } finally {
      restore();
    }
  });

  it("walks back from History to the provider page to Overview", () => {
    renderCockpit();
    expandOverview("ChatGPT");
    fireEvent.click(
      screen.getByRole("button", { name: "Open ChatGPT details" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Open ChatGPT history" }),
    );
    expect(
      screen.getByRole("heading", { name: "ChatGPT history", level: 1 }),
    ).toBeVisible();

    // The in-panel Back and the browser Back land on the same screen.
    fireEvent.click(screen.getByRole("button", { name: "ChatGPT" }));
    expect(screen.getByRole("region", { name: "ChatGPT detail" })).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Overview" }));
    expect(screen.getByRole("region", { name: "Overview" })).toBeVisible();
  });

  it("restores the provider page and then Overview from browser history entries", async () => {
    renderCockpit();
    const overview = history.state;
    fireEvent.click(
      screen.getByRole("button", { name: "Open ChatGPT details" }),
    );
    const provider = history.state;
    fireEvent.click(
      screen.getByRole("button", { name: "Open ChatGPT history" }),
    );

    const marker = (history.state as { marker?: object }).marker;
    window.dispatchEvent(
      new PopStateEvent("popstate", { state: { ...provider, marker } }),
    );
    expect(
      await screen.findByRole("region", { name: "ChatGPT detail" }),
    ).toBeVisible();

    window.dispatchEvent(
      new PopStateEvent("popstate", { state: { ...overview, marker } }),
    );
    expect(await screen.findByRole("region", { name: "Overview" })).toBeVisible();
  });

  it("stably disambiguates blank same-origin fallbacks everywhere by short instance ID", () => {
    const state = twoNewApiInstances();
    delete state.instances[0]!.userLabel;
    delete state.instances[1]!.userLabel;
    const view = render(
      <InstanceCockpit
        state={state}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
      />,
    );
    expandAll();
    const personalLabel = "relay.example · 11111111";
    const workLabel = "relay.example · 22222222";

    expect(
      screen.getByRole("article", { name: `New API ${personalLabel}` }),
    ).toBeVisible();
    expect(
      screen.getByRole("article", { name: `New API ${workLabel}` }),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: `Refresh ${personalLabel}` }),
    ).toBeVisible();
    expandOverview(`New API ${personalLabel}`);
    fireEvent.click(
      screen.getByRole("button", {
        name: `Open ${personalLabel} details`,
      }),
    );
    // Two accounts of one provider share the page, titled for the provider.
    expect(
      screen.getByRole("region", { name: "New API detail" }),
    ).toBeVisible();
    expect(
      screen.getByRole("heading", { name: "New API", level: 1 }),
    ).toBeVisible();
    expect(
      screen.getByRole("heading", { name: personalLabel, level: 2 }),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: `Refresh ${personalLabel}` }),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Overview" }));
    fireEvent.click(
      screen.getByRole("button", {
        name: `Open ${personalLabel} history for API key quota`,
      }),
    );
    expect(
      screen.queryByRole("combobox", { name: "History provider" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: `${personalLabel} history` }),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Overview" }));
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    expect(screen.getAllByRole("button", { name: "Open New API" })).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Open New API" })).toHaveTextContent(
      "2 accounts",
    );
    expect(
      screen.queryByRole("button", { name: `Disconnect ${workLabel}` }),
    ).not.toBeInTheDocument();

    view.rerender(
      <InstanceCockpit
        state={{ ...state, instances: [...state.instances].reverse() }}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
      />,
    );
    expect(screen.getAllByRole("button", { name: "Open New API" })).toHaveLength(1);
  });

  it("keeps same-kind operations and the routed History provider fixed", () => {
    render(
      <InstanceCockpit
        state={twoNewApiInstances()}
        now={NOW}
        providerOperations={{ [PERSONAL_NEW_API_ID]: "fetching" }}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
      />,
    );
    expandAll();

    const personalCard = screen.getByRole("article", {
      name: "New API Personal relay",
    });
    const workCard = screen.getByRole("article", {
      name: "New API Work relay",
    });
    // Fetching is an operation, so the row's disclosure carries it.
    expect(within(personalCard).getByText("Fetching usage…")).toBeVisible();
    expect(
      within(personalCard).queryByRole("button", { name: "Refresh Personal relay" }),
    ).not.toBeInTheDocument();
    expect(
      within(workCard).getByRole("button", { name: "Refresh Work relay" }),
    ).toBeVisible();

    fireEvent.click(
      within(workCard).getByRole("button", {
        name: "Open Work relay history for API key quota",
      }),
    );
    expect(
      screen.queryByRole("combobox", { name: "History provider" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Work relay history" }),
    ).toBeVisible();
    chooseWindow("Daily relay quota");
    expectWindow("Daily relay quota");
  });

  it("targets exact same-kind Manage actions and restores rename focus", async () => {
    const onDisconnectInstance = vi.fn();
    const onRenameInstance = vi.fn(async () => true);
    const onSubmitApiKey = vi.fn(async () => "invalid_key" as const);
    render(
      <InstanceCockpit
        state={twoNewApiInstances()}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
        onDisconnectInstance={onDisconnectInstance}
        onRenameInstance={onRenameInstance}
        onSubmitApiKey={onSubmitApiKey}
      />,
    );
    expandAll();

    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    fireEvent.click(screen.getByRole("button", { name: "Open New API" }));
    expect(screen.getByRole("region", { name: "Manage" })).toBeVisible();
    const personalRename = screen.getByRole("button", {
      name: "Rename Personal relay",
    });
    personalRename.focus();
    fireEvent.click(personalRename);
    fireEvent.click(
      screen.getByRole("button", { name: "Cancel renaming Personal relay" }),
    );
    expect(
      screen.getByRole("button", { name: "Rename Personal relay" }),
    ).toHaveFocus();

    fireEvent.click(screen.getByRole("button", { name: "Rename Work relay" }));
    fireEvent.change(screen.getByLabelText("Instance label"), {
      target: { value: "   " },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Save label for Work relay" }),
    );
    expect(onRenameInstance).toHaveBeenCalledWith(WORK_NEW_API_ID, undefined);
    expect(onRenameInstance).not.toHaveBeenCalledWith(PERSONAL_NEW_API_ID, undefined);

    fireEvent.click(
      screen.getByRole("button", { name: "Replace Work relay API key" }),
    );
    fireEvent.change(screen.getByLabelText("New API relay key"), {
      target: { value: "replacement" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Validate & replace" }));
    await waitFor(() =>
      expect(onSubmitApiKey).toHaveBeenCalledWith({
        providerKind: "newapi",
        instanceId: WORK_NEW_API_ID,
        userLabel: "Work relay",
        baseUrl: "https://relay.example",
        apiKey: "replacement",
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "New API" }));
    fireEvent.click(screen.getByRole("button", { name: "Disconnect Work relay" }));
    expect(onDisconnectInstance).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole("button", { name: "Confirm disconnect Work relay" }),
    );
    expect(onDisconnectInstance).toHaveBeenCalledWith(WORK_NEW_API_ID);
    expect(onDisconnectInstance).not.toHaveBeenCalledWith(PERSONAL_NEW_API_ID);
  });

  it("keeps the rename editor pending until success and restores focus afterward", async () => {
    let finishRename: ((value: boolean) => void) | undefined;
    const onRenameInstance = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          finishRename = resolve;
        }),
    );
    render(
      <InstanceCockpit
        state={twoNewApiInstances()}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
        onRenameInstance={onRenameInstance}
      />,
    );
    expandAll();

    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    fireEvent.click(screen.getByRole("button", { name: "Open New API" }));
    fireEvent.click(screen.getByRole("button", { name: "Rename Work relay" }));
    const input = screen.getByLabelText("Instance label");
    fireEvent.change(input, { target: { value: "Focused relay" } });
    fireEvent.click(
      screen.getByRole("button", { name: "Save label for Work relay" }),
    );

    expect(onRenameInstance).toHaveBeenCalledTimes(1);
    expect(input).toHaveValue("Focused relay");
    expect(input).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Save label for Work relay" }),
    ).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("Renaming…");
    expect(
      screen.queryByRole("button", { name: "Rename Work relay" }),
    ).not.toBeInTheDocument();

    await act(async () => finishRename?.(true));
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Rename Work relay" }),
      ).toHaveFocus(),
    );
  });

  it("keeps a failed rename draft and shows only sanitized inline feedback", async () => {
    let failRename: ((error: Error) => void) | undefined;
    const onRenameInstance = vi.fn(
      () =>
        new Promise<boolean>((_resolve, reject) => {
          failRename = reject;
        }),
    );
    render(
      <InstanceCockpit
        state={twoNewApiInstances()}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
        onRenameInstance={onRenameInstance}
      />,
    );
    expandAll();

    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    fireEvent.click(screen.getByRole("button", { name: "Open New API" }));
    fireEvent.click(screen.getByRole("button", { name: "Rename Work relay" }));
    const input = screen.getByLabelText("Instance label");
    fireEvent.change(input, { target: { value: "Still here" } });
    const save = screen.getByRole("button", {
      name: "Save label for Work relay",
    });
    save.focus();
    fireEvent.click(save);

    expect(save).toBeDisabled();
    expect(onRenameInstance).toHaveBeenCalledTimes(1);
    await act(async () => failRename?.(new Error("secret backend detail")));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t rename this connection. Try again.",
    );
    expect(input).toHaveValue("Still here");
    expect(input).toBeEnabled();
    expect(
      screen.getByRole("button", { name: "Save label for Work relay" }),
    ).toBeEnabled();
    expect(input).toHaveFocus();
    expect(document.body).not.toHaveTextContent("secret backend detail");
    expect(
      screen.queryByRole("button", { name: "Rename Work relay" }),
    ).not.toBeInTheDocument();
  });

  it("renders unlimited New API usage without offering quota history", () => {
    const state = createEmptyFixtureState();
    state.instances[0] = {
      id: "newapi:default",
      providerKind: "newapi",
      userLabel: "New API",
      baseUrl: "https://relay.example",
      origin: "https://relay.example",
      access: "granted",
      createdAt: NOW,
      history: [],
      snapshot: {
        providerKind: "newapi",
        planLabel: "Unlimited",
        source: "api-key",
        fetchedAt: NOW,
        metrics: [
          {
            type: "counter",
            id: "relay-key-usage",
            label: "API key usage",
            scope: "feature",
            semantic: "consumed",
            value: 42_000,
            unit: "quota units",
          },
        ],
      },
    };

    renderCockpit(state);
    expect(screen.getByText("42,000 quota units used")).toBeVisible();
    expandOverview("New API");
    fireEvent.click(screen.getByRole("button", { name: "Open New API details" }));

    const detail = screen.getByRole("region", { name: "New API detail" });
    expect(within(detail).getByText("42,000 quota units used")).toBeVisible();
    expect(
      within(detail).queryByRole("button", { name: "Open New API history" }),
    ).not.toBeInTheDocument();
  });

  it("renders counter and balance metrics on Overview and Detail but offers only quotas in History", () => {
    const state = createEmptyFixtureState();
    state.instances[0] = {
      id: "chatgpt:default",
      providerKind: "chatgpt",
      access: "granted",
      createdAt: NOW,
      history: [],
      snapshot: {
        providerKind: "chatgpt",
        source: "web-session",
        fetchedAt: NOW,
        metrics: [
          {
            type: "quota",
            id: "weekly",
            label: "Weekly messages",
            scope: "general",
            usedRatio: 0.4,
          },
          {
            type: "counter",
            id: "extra-usage",
            label: "Extra usage",
            scope: "product",
            semantic: "spent",
            value: 12.5,
            unit: "USD",
            limit: 50,
          },
          {
            type: "balance",
            id: "credits",
            label: "Credits",
            scope: "product",
            value: 414,
            unit: "credits",
          },
        ],
        usageGroups: [
          {
            id: "usage",
            label: "Usage",
            metricIds: ["weekly", "extra-usage", "credits"],
          },
        ],
      },
    };

    renderCockpit(state);

    const overview = screen.getByRole("article", { name: "ChatGPT" });
    expect(within(overview).getByText("$12.50 / $50.00 spent")).toBeVisible();
    expect(within(overview).getByText("414 credits remaining")).toBeVisible();

    expandOverview("ChatGPT");
    fireEvent.click(screen.getByRole("button", { name: "Open ChatGPT details" }));
    const detail = screen.getByRole("region", { name: "ChatGPT detail" });
    expect(within(detail).getByText("$12.50 / $50.00 spent")).toBeVisible();
    expect(within(detail).getByText("414 credits remaining")).toBeVisible();

    fireEvent.click(
      within(detail).getByRole("button", {
        name: "Open ChatGPT history for Weekly messages",
      }),
    );
    fireEvent.click(windowCombobox());
    expect(screen.getByRole("option", { name: "Weekly messages" })).toBeVisible();
    expect(screen.queryByRole("option", { name: "Extra usage" })).not.toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Credits" })).not.toBeInTheDocument();
  });

  it("charts a balance-primary provider's balance in History", () => {
    const hour = 60 * 60 * 1_000;
    const balanceAt = (hoursAgo: number, value: number) => ({
      observedAt: NOW - hoursAgo * hour,
      metrics: [{ type: "balance" as const, metricId: "balance", value, unit: "USD" }],
    });
    const state = createEmptyFixtureState();
    state.instances[0] = {
      id: "deepseek:default",
      providerKind: "deepseek",
      access: "granted",
      createdAt: NOW,
      history: [balanceAt(72, 10), balanceAt(49, 8), balanceAt(47, 28), balanceAt(1, 26)],
      snapshot: {
        providerKind: "deepseek",
        source: "api-key",
        fetchedAt: NOW,
        metrics: [
          {
            type: "balance",
            id: "balance",
            label: "Balance",
            scope: "general",
            value: 26,
            unit: "USD",
          },
        ],
      },
    };

    renderCockpit(state);
    expandOverview("DeepSeek");
    fireEvent.click(screen.getByRole("button", { name: "Open DeepSeek details" }));
    fireEvent.click(screen.getByRole("button", { name: "Open DeepSeek history" }));

    expect(screen.getByRole("heading", { level: 1, name: "DeepSeek history" })).toBeVisible();
    expect(
      screen.queryByRole("radiogroup", { name: "Show used or left" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("radiogroup", { name: "History range" })).toBeVisible();
    expect(screen.getByText("+$16.00 in 30 days")).toBeVisible();

    const chart = screen.getByRole("group", { name: "DeepSeek Balance balance history" });
    fireEvent.keyDown(chart, { key: "ArrowRight" });
    fireEvent.keyDown(chart, { key: "ArrowRight" });
    fireEvent.keyDown(chart, { key: "ArrowRight" });
    const tooltip = screen.getByRole("tooltip");
    expect(within(tooltip).getByText("$28.00")).toBeVisible();
    expect(within(tooltip).getByText("Top-up +$20.00")).toBeVisible();

    fireEvent.click(screen.getByRole("radio", { name: "48 hours" }));
    expect(screen.getByText("−$2.00 in 48 hours")).toBeVisible();
  });

  it("labels History by the selected meter for a provider with quotas and a balance", () => {
    const state = createEmptyFixtureState();
    state.instances[0] = {
      id: "openrouter:default",
      providerKind: "openrouter",
      access: "granted",
      createdAt: NOW,
      history: [],
      snapshot: {
        providerKind: "openrouter",
        source: "api-key",
        fetchedAt: NOW,
        metrics: [
          {
            type: "quota",
            id: "key-budget",
            label: "Key budget",
            scope: "general",
            usedRatio: 0.25,
          },
          {
            type: "balance",
            id: "credits",
            label: "Credits",
            scope: "general",
            value: 12,
            unit: "USD",
          },
        ],
      },
    };

    renderCockpit(state);
    expandOverview("OpenRouter");
    fireEvent.click(screen.getByRole("button", { name: "Open OpenRouter details" }));
    fireEvent.click(screen.getByRole("button", { name: "Open OpenRouter history" }));
    expect(screen.getByText(/Kept 30 days, on this device/)).toBeVisible();
    expect(screen.getByRole("radiogroup", { name: "Show used or left" })).toBeVisible();

    chooseWindow("Credits");
    expect(screen.getByRole("link", { name: "About this chart" })).toHaveAttribute(
      "href",
      "https://get-ai-limits.com/connections/#balance-history",
    );
    expect(
      screen.queryByRole("radiogroup", { name: "Show used or left" }),
    ).not.toBeInTheDocument();
  });

  it.each([
    {
      name: "Provider Detail",
      announcement: "All providers updated.",
      open: () => {
        expandOverview("ChatGPT");
        fireEvent.click(
          screen.getByRole("button", { name: "Open ChatGPT details" }),
        );
      },
      screenName: "ChatGPT detail",
    },
    {
      name: "History",
      announcement: "Kimi could not refresh. Try again.",
      open: () =>
        fireEvent.click(
          screen.getByRole("button", {
            name: "Open ChatGPT history for 5-hour messages",
          }),
        ),
      screenName: "ChatGPT history",
    },
    {
      name: "Settings",
      announcement: "All providers updated.",
      open: () =>
        fireEvent.click(screen.getByRole("button", { name: "Settings" })),
      screenName: "Provider settings",
    },
    {
      name: "Add Provider",
      announcement: "Kimi could not refresh. Try again.",
      open: () =>
        fireEvent.click(screen.getByRole("button", { name: "Add provider" })),
      screenName: "Add provider",
    },
  ])(
    "keeps a retained refresh announcement accessible without showing Overview chrome on $name",
    ({ announcement, open, screenName }) => {
      render(
        <Cockpit
          state={createFixtureState(NOW)}
          now={NOW}
          refreshAnnouncement={announcement}
          refreshAnnouncementId={7}
          onDisplayModeChange={vi.fn()}
          onRefresh={vi.fn()}
          onConnectProvider={vi.fn()}
        />,
      );
      expandAll();

      expect(screen.getByRole("status")).toBeVisible();
      open();

      const currentScreen = screen.getByRole("region", { name: screenName });
      expect(currentScreen).toBeVisible();
      expect(document.querySelector(".summary-bar")).not.toBeInTheDocument();
      expect(document.querySelector("main.cockpit")?.firstElementChild).toBe(
        currentScreen,
      );
      expect(screen.getAllByRole("status")).toHaveLength(1);
      expect(screen.getByRole("status")).toHaveTextContent(announcement);
      expect(screen.getByRole("status")).toHaveClass("visually-hidden");
    },
  );

  it("keeps a retained refresh announcement hidden behind First Run chrome", () => {
    render(
      <Cockpit
        state={createEmptyFixtureState()}
        now={NOW}
        refreshAnnouncement="Kimi could not refresh. Try again."
        refreshAnnouncementId={8}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
      />,
    );
    expandAll();

    const firstRun = screen.getByRole("region", {
      name: "Connect your providers",
    });
    expect(document.querySelector(".summary-bar")).not.toBeInTheDocument();
    expect(document.querySelector("main.cockpit")?.firstElementChild).toBe(
      firstRun,
    );
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Kimi could not refresh. Try again.",
    );
    expect(screen.getByRole("status")).toHaveClass("visually-hidden");
  });

  it("maps pool roles onto quota cues and leaves side pools without one", () => {
    const claude = createFixtureState(NOW).instances.find(
      (instance) => instance.providerKind === "claude",
    )!;
    claude.snapshot!.metrics.push({
      type: "quota",
      id: "weekly-scoped-opus",
      label: "Opus",
      scope: "model",
      usedRatio: 0.3,
    });
    claude.snapshot!.usageGroups![0]!.metricIds.push("weekly-scoped-opus");
    const view = providerView(claude, "used", NOW);
    const roles = view.usageGroups
      .flatMap((group) => group.quotas)
      .map((quota) => [quota.id, quota.role]);
    expect(roles).toContainEqual(["weekly", "gate"]);
    // A scoped window sits beside the plan and is not counted, so no icon.
    expect(roles).toContainEqual(["weekly-scoped-opus", "side"]);
  });

  it("shows a role icon, the help link, and a pool age only when it trails the read", () => {
    const hour = 60 * 60 * 1_000;
    const state = createFixtureState(NOW);
    const cursor = state.instances.find(
      (instance) => instance.providerKind === "cursor",
    )!;
    cursor.snapshot!.fetchedAt = NOW;
    cursor.snapshot!.metrics.push({
      type: "quota",
      id: "other-models-monthly",
      label: "Other models",
      scope: "model",
      usedRatio: 0.2,
      observedAt: NOW,
    });
    for (const metric of cursor.snapshot!.metrics) {
      if (metric.id === "monthly") metric.observedAt = NOW - 3 * hour;
    }

    renderCockpit(state);

    const card = within(screen.getByRole("article", { name: "Cursor" }));
    // Cursor's allowances are separate lanes. Only the one read earlier ages.
    expect(card.getAllByRole("img", { name: "One lane" }).length).toBeGreaterThan(0);
    expect(card.getAllByText("3 h ago")).toHaveLength(1);
    expect(card.getByRole("link", { name: "What 100% means" })).toHaveAttribute(
      "href",
      "https://get-ai-limits.com/connections/#what-100-means",
    );

    const claude = within(screen.getByRole("article", { name: "Claude" }));
    expect(claude.getAllByRole("img", { name: "Blocks the plan" }).length).toBeGreaterThan(0);
    expect(claude.queryByText(/ago$/)).not.toBeInTheDocument();
  });

  it("shows the same pool cue and trailing age on the provider page", () => {
    const hour = 60 * 60 * 1_000;
    const state = createFixtureState(NOW);
    const cursor = state.instances.find(
      (instance) => instance.providerKind === "cursor",
    )!;
    cursor.snapshot!.fetchedAt = NOW;
    cursor.snapshot!.metrics.push({
      type: "quota",
      id: "other-models-monthly",
      label: "Other models",
      scope: "model",
      usedRatio: 0.2,
      observedAt: NOW,
    });
    for (const metric of cursor.snapshot!.metrics) {
      if (metric.id === "monthly") metric.observedAt = NOW - 3 * hour;
    }
    const claude = state.instances.find(
      (instance) => instance.providerKind === "claude",
    )!;
    claude.snapshot!.metrics.push({
      type: "quota",
      id: "weekly-scoped-opus",
      label: "Opus",
      scope: "model",
      usedRatio: 0.3,
    });
    claude.snapshot!.usageGroups![0]!.metricIds.push("weekly-scoped-opus");

    renderCockpit(state);
    expandOverview("Cursor");
    fireEvent.click(screen.getByRole("button", { name: "Open Cursor details" }));

    const page = within(screen.getByRole("region", { name: "Cursor detail" }));
    expect(page.getAllByRole("img", { name: "One lane" }).length).toBeGreaterThan(0);
    expect(page.getAllByText("3 h ago")).toHaveLength(1);
    expect(page.getByRole("link", { name: "What 100% means" })).toHaveAttribute(
      "href",
      "https://get-ai-limits.com/connections/#what-100-means",
    );

    fireEvent.click(screen.getByRole("button", { name: "Overview" }));
    expandOverview("Claude");
    fireEvent.click(screen.getByRole("button", { name: "Open Claude details" }));
    const claudePage = within(screen.getByRole("region", { name: "Claude detail" }));
    expect(claudePage.getByRole("img", { name: "Blocks the plan" })).toBeVisible();
    // A side allowance is shown and counted out, so it carries no icon.
    expect(claudePage.queryByRole("img", { name: "One lane" })).not.toBeInTheDocument();
    expect(claudePage.queryByRole("img", { name: "Overflow" })).not.toBeInTheDocument();
    expect(claudePage.getAllByRole("img", { name: "Blocks the plan" })).toHaveLength(1);
  });

  it("puts the wallet cue on an overflow balance and ages an older Cursor credit", () => {
    const hour = 60 * 60 * 1_000;
    const state = createFixtureState(NOW);
    const chatGpt = state.instances.find(
      (instance) => instance.providerKind === "chatgpt",
    )!;
    chatGpt.snapshot!.metrics.push({
      type: "balance",
      id: "credits",
      label: "Credits",
      scope: "product",
      value: 414,
      unit: "credits",
    });
    chatGpt.snapshot!.usageGroups![0]!.metricIds.push("credits");
    const cursor = state.instances.find(
      (instance) => instance.providerKind === "cursor",
    )!;
    cursor.snapshot!.fetchedAt = NOW;
    cursor.snapshot!.metrics.push({
      type: "balance",
      id: "extra-usage-credits",
      label: "Extra credits",
      scope: "product",
      value: 10.5,
      unit: "USD",
      observedAt: NOW - 3 * hour,
    });
    cursor.snapshot!.usageGroups![0]!.metricIds.push("extra-usage-credits");

    renderCockpit(state);

    const chat = within(screen.getByRole("article", { name: "ChatGPT" }));
    const credits = chat.getByText("Credits").closest(".provider-card__pool")!;
    expect(credits.querySelector('[data-icon="wallet"]')).not.toBeNull();
    expect(within(credits as HTMLElement).getByRole("img", { name: "Overflow" })).toBeVisible();

    const cursorCard = within(screen.getByRole("article", { name: "Cursor" }));
    const extra = cursorCard
      .getByText("Extra usage credits")
      .closest(".provider-card__pool")!;
    expect(within(extra as HTMLElement).getByText("3 h ago")).toBeVisible();
    expect(within(extra as HTMLElement).getByRole("img", { name: "Overflow" })).toBeVisible();
  });

  it("renders a trailing pool's age in minutes under an hour and hours after that", () => {
    const minute = 60_000;
    const hour = 60 * minute;
    expect(poolAgeLabel(12 * minute)).toBe("12 min ago");
    expect(poolAgeLabel(3 * hour)).toBe("3 h ago");

    installI18nLocale("zh_CN");
    try {
      expect(poolAgeLabel(12 * minute)).toBe("12 分钟前");
      expect(poolAgeLabel(3 * hour)).toBe("3 小时前");
    } finally {
      installI18nLocale("en");
    }
  });

  it("carries provider-authored usage groups into the typed provider view", () => {
    const provider = createFixtureState(NOW).instances[0]!;
    provider.snapshot!.usageGroups = [
      {
        id: "priority",
        label: "Priority usage",
        description: "Provider-authored hierarchy.",
        metricIds: ["weekly"],
      },
    ];

    expect(providerView(provider, "used", NOW).usageGroups).toEqual([
      {
        id: "priority",
        label: "Priority usage",
        description: "Provider-authored hierarchy.",
        quotas: [
          expect.objectContaining({ id: "weekly", label: "Weekly messages" }),
        ],
        values: [],
      },
    ]);
  });

  it("hides a collected extra-usage-credits balance of zero from the card", () => {
    const provider = createFixtureState(NOW).instances.find(
      (instance) => instance.providerKind === "grok",
    )!;
    provider.snapshot!.metrics = [
      ...provider.snapshot!.metrics,
      {
        type: "balance",
        id: "extra-usage-credits",
        label: "Extra usage credits",
        scope: "product",
        unit: "USD",
        value: 0,
      },
    ];
    provider.snapshot!.usageGroups = [
      {
        id: "usage-pool",
        label: "Usage pool",
        metricIds: ["weekly-pool", "extra-usage-credits"],
      },
    ];

    const view = providerView(provider, "used", NOW);
    expect(view.values).toEqual([]);
    expect(view.usageGroups[0]?.values).toEqual([]);
    expect(view.usageGroups[0]?.quotas[0]?.id).toBe("weekly-pool");
  });

  it("shows a zero balance for a balance-primary provider", () => {
    const provider = createFixtureState(NOW).instances.find(
      (instance) => instance.providerKind === "grok",
    )!;
    provider.id = "openrouter:default";
    provider.providerKind = "openrouter";
    provider.snapshot = {
      providerKind: "openrouter",
      source: "api-key",
      fetchedAt: NOW,
      metrics: [
        {
          type: "balance",
          id: "balance",
          label: "Balance",
          scope: "general",
          unit: "USD",
          value: 0,
        },
      ],
    };

    expect(providerView(provider, "used", NOW).values).toEqual([
      { id: "balance", label: "Balance", value: "$0.00 remaining", role: "side" },
    ]);
  });

  it("does not surface Grok short-window rate-limit bars", () => {
    const provider = createFixtureState(NOW).instances.find(
      (instance) => instance.providerKind === "grok",
    )!;
    provider.snapshot!.metrics = [
      {
        type: "quota",
        id: "2-hour-fast-queries",
        label: "2-hour fast queries",
        scope: "general",
        usedRatio: 0.5,
        used: 5,
        limit: 10,
        unit: "queries",
        cycle: { cadence: "rolling", durationMs: 2 * 60 * 60 * 1_000 },
      },
    ];
    provider.snapshot!.usageGroups = [
      {
        id: "rate-limits",
        label: "Chat rate limits",
        metricIds: ["2-hour-fast-queries"],
      },
    ];

    const view = providerView(provider, "used", NOW);
    expect(view.usageGroups).toEqual([
      {
        id: "rate-limits",
        label: "Chat rate limits",
        quotas: [],
        values: [],
      },
    ]);
    expect(view.usageGroups.flatMap((group) => group.quotas)).toEqual([]);
  });

  it("renders quota rows through provider-authored semantic groups", () => {
    const state = createEmptyFixtureState();
    const provider = createFixtureState(NOW).instances[0]!;
    provider.snapshot!.usageGroups = [
      {
        id: "short-term",
        label: "Short-term limits",
        metricIds: ["five-hour"],
      },
      {
        id: "long-term",
        label: "Long-term limits",
        metricIds: ["weekly"],
      },
    ];
    state.instances[0] = provider;

    renderCockpit(state);

    const shortTerm = screen.getByRole("region", {
      name: "Short-term limits",
    });
    const longTerm = screen.getByRole("region", {
      name: "Long-term limits",
    });
    expect(
      within(shortTerm).getByRole("group", { name: "5-hour messages" }),
    ).toBeVisible();
    expect(
      within(shortTerm).queryByRole("group", { name: "Weekly messages" }),
    ).not.toBeInTheDocument();
    expect(
      within(longTerm).getByRole("group", { name: "Weekly messages" }),
    ).toBeVisible();
  });

  it("renders one generic Usage group without embedded History and before the values footer", () => {
    const state = createEmptyFixtureState();
    const provider = createFixtureState(NOW).instances[0]!;
    delete provider.snapshot!.usageGroups;
    provider.snapshot!.metrics.push(
      {
        type: "balance",
        id: "credits",
        label: "Credits",
        scope: "product",
        unit: "credits",
        value: 414,
      },
    );
    state.instances[0] = provider;

    renderCockpit(state);

    const card = screen.getByRole("article", { name: "ChatGPT" });
    const usage = within(card).getByRole("region", { name: "Usage" });
    const values = within(card).getByRole("region", {
      name: "ChatGPT values",
    });

    expect(
      within(usage).getByRole("group", { name: "5-hour messages" }),
    ).toBeVisible();
    expect(
      within(usage).getByRole("group", { name: "Weekly messages" }),
    ).toBeVisible();
    expect(
      usage.compareDocumentPosition(values) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).not.toBe(0);
    expect(card.querySelector(".history-disclosure")).not.toBeInTheDocument();
    expect(
      within(usage).getByRole("button", {
        name: "Open ChatGPT history for 5-hour messages",
      }),
    ).toBeVisible();
  });

  it("introduces First Run with every supported provider and no demo usage", () => {
    const state = createEmptyFixtureState();

    render(
      <Cockpit
        state={state}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
      />,
    );
    expandAll();

    expect(screen.queryByText("Demo data")).not.toBeInTheDocument();
    expect(screen.queryByText(/% used/)).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Connect your providers" }),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Connect ChatGPT" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Connect Claude" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Connect Kimi" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Connect Cursor" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Connect Grok" })).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Connect ElevenLabs" }),
    ).toBeVisible();
    expect(screen.queryByText("Permission required")).not.toBeInTheDocument();
    expect(screen.queryByText("Connected")).not.toBeInTheDocument();
    expect(screen.queryByText("Antigravity")).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "AI Limits" }),
    ).toBeVisible();
    expect(screen.getByText("Nothing is read until you connect a provider.")).toBeVisible();
    expect(screen.queryByText(/no auto-discovery or demo usage/)).not.toBeInTheDocument();
    expect(screen.getByText("Supported providers · 25")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Refresh usage" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Settings" })).not.toBeInTheDocument();
  });

  it("keeps the compact Connect surface inside a labelled action button", () => {
    renderCockpit(createEmptyFixtureState());

    const connect = screen.getByRole("button", { name: "Connect ChatGPT" });
    const visualSurface = within(connect).getByText("Connect");

    expect(connect).toHaveAccessibleName("Connect ChatGPT");
    expect(connect.style.minHeight).toBe("44px");
    expect(visualSurface.tagName).toBe("SPAN");
    expect(visualSurface.style.height).toBe("32px");
    expect(visualSurface).toHaveAttribute("aria-hidden", "true");
  });

  it("exposes distinct screen names and labelled return controls", () => {
    renderCockpit(createEmptyFixtureState());
    expect(
      screen.getByRole("heading", {
        level: 2,
        name: "Connect your providers",
      }),
    ).toBeVisible();
    cleanup();

    const state = createEmptyFixtureState();
    state.instances[0] = createFixtureState(NOW).instances[0]!;

    renderCockpit(state);

    expect(
      screen.getByRole("heading", { level: 2, name: "Overview" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Overview" })).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Add provider" }));
    expect(
      screen.getByRole("heading", { level: 1, name: "Add provider" }),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Overview" }),
    ).toHaveTextContent("Overview");

    fireEvent.click(screen.getByRole("button", { name: "Overview" }));
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    expect(
      screen.getByRole("heading", { level: 1, name: "Settings" }),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Overview" }),
    ).toHaveTextContent("Overview");
  });

  it("renders Provider Detail with grouped usage, recovery status, and connection management", () => {
    const state = createFixtureState(NOW);
    state.instances[1]!.lastAttempt = {
      trigger: "manual_provider",
      startedAt: NOW - 2_000,
      finishedAt: NOW - 1_000,
      outcome: { kind: "failure", category: "temporary_error" },
    };

    renderCockpit(state);
    expandOverview("Claude");
    fireEvent.click(screen.getByRole("button", { name: "Open Claude details" }));

    expect(screen.getByRole("heading", { level: 1, name: "Claude" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Refresh Claude" })).toBeVisible();
    expect(screen.getByText("Showing last known values")).toBeVisible();
    expect(screen.getByText("AI Limits could not refresh this provider. Try again later.")).toBeVisible();

    const usage = screen.getByRole("region", { name: "Usage" });
    expect(within(usage).getByRole("heading", { name: "Usage" })).toBeVisible();
    expect(within(usage).getByText("$8.20 / $20.00 spent")).toBeVisible();
    expect(screen.getByRole("button", { name: "Open Claude history" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Connection" })).toBeVisible();
    expect(screen.getByRole("link", { name: "How it connects" })).toHaveAttribute(
      "href",
      "https://get-ai-limits.com/connections/#claude",
    );
    expect(screen.getByRole("button", { name: "Manage Claude" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Disconnect Claude" })).toBeVisible();
  });

  it("renders History with compact selectors, ranges, a chart, and the current cycle", () => {
    const state = createFixtureState(NOW);
    state.instances[0]!.history.unshift({
      observedAt: NOW - 4 * 24 * 60 * 60 * 1_000,
      metrics: [
        {
          type: "quota",
          metricId: "five-hour",
          usedRatio: 0.28,
          cycle: {
            cadence: "rolling",
            resetsAt: NOW - 4 * 24 * 60 * 60 * 1_000 + 2 * 60 * 60 * 1_000,
          },
        },
      ],
    });

    renderCockpit(state);
    fireEvent.click(
      screen.getByRole("button", {
        name: "Open ChatGPT history for 5-hour messages",
      }),
    );

    expect(screen.getByRole("heading", { level: 1, name: "ChatGPT history" })).toBeVisible();
    expect(screen.getByText("Window")).toBeVisible();
    expect(screen.queryByText("Metric")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("combobox", { name: "History provider" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Window" })).toBeVisible();
    expect(
      screen.getByRole("radiogroup", { name: "Show used or left" }),
    ).toBeVisible();
    const ranges = screen.getByRole("radiogroup", { name: "History range" });
    expect(within(ranges).getByRole("radio", { name: /48 hours/ })).toBeVisible();
    expect(within(ranges).getByRole("radio", { name: /7 days/ })).toBeVisible();
    expect(within(ranges).getByRole("radio", { name: /30 days/ })).toBeVisible();
    expect(screen.getByRole("region", { name: "Usage history chart" })).toBeVisible();
    expect(screen.getByRole("region", { name: "Current cycle" })).toBeVisible();
    expect(screen.getByRole("link", { name: "About this chart" })).toHaveAttribute(
      "href",
      "https://get-ai-limits.com/connections/#usage-history",
    );
  });

  it("keeps Used/Left and the range radios in one compact filter group", () => {
    localStorage.clear();
    renderCockpit();

    fireEvent.click(
      screen.getByRole("button", {
        name: "Open ChatGPT history for 5-hour messages",
      }),
    );

    // Both radiogroups live inside the same .history-controls group so the
    // stylesheet can keep them contiguous (no blank gaps) at any width.
    const controls = document.querySelector(".history-controls");
    expect(controls).not.toBeNull();
    const groups = within(controls as HTMLElement).getAllByRole("radiogroup");
    expect(groups).toHaveLength(2);
    expect(groups[0]).toHaveAccessibleName("Show used or left");
    expect(groups[1]).toHaveAccessibleName("History range");
    expect(
      within(groups[0]!).getAllByRole("radio").map((radio) => radio.textContent),
    ).toEqual(["Used", "Left"]);
    expect(
      within(groups[1]!).getAllByRole("radio").map((radio) => radio.textContent),
    ).toEqual(["48 h", "7 d", "30 d"]);
    expect(
      within(groups[1]!).getByRole("radio", { name: /7 days/ }),
    ).toBeChecked();
  });

  it("returns focus to the invoking Overview History control", async () => {
    renderCockpit();

    const openHistory = screen.getByRole("button", {
      name: "Open ChatGPT history for 5-hour messages",
    });
    openHistory.focus();
    fireEvent.click(openHistory);

    expect(
      screen.getByRole("heading", { level: 1, name: "ChatGPT history" }),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Overview" }));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(
      screen.getByRole("button", {
        name: "Open ChatGPT history for 5-hour messages",
      }),
    ).toHaveFocus();
  });

  it("replaces Overview with Provider Detail and returns focus to the invoking control", () => {
    const restore = installScrollLanding();
    try {
      renderCockpit();

      expandOverview("ChatGPT");
      const openProvider = screen.getByRole("button", {
        name: "Open ChatGPT details",
      });
      openProvider.focus();
      document.documentElement.scrollTop = 180;
      document.body.scrollTop = 180;
      fireEvent.click(openProvider);

      expectDocumentScroll(CHATGPT_ACCOUNT_TOP);
      expect(
        screen.getByRole("heading", { level: 1, name: "ChatGPT" }),
      ).toBeVisible();
      expect(screen.queryByRole("region", { name: "Overview" })).not.toBeInTheDocument();
      expect(
        screen.queryByRole("heading", { level: 1, name: "AI Limits" }),
      ).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Overview" }));

      expect(screen.getByRole("region", { name: "Overview" })).toBeVisible();
      expect(
        screen.getByRole("button", { name: /^Collapse ChatGPT/ }),
      ).toHaveFocus();
      expectDocumentScroll(0);
    } finally {
      restore();
    }
  });

  it("returns focus to the invoking Provider Detail quota History control", () => {
    renderCockpit();

    fireEvent.click(
      screen.getByRole("button", { name: "Open ChatGPT details" }),
    );
    const openHistory = screen.getByRole("button", {
      name: "Open ChatGPT history for Weekly messages",
    });
    openHistory.focus();
    fireEvent.click(openHistory);

    expect(
      screen.getByRole("heading", { level: 1, name: "ChatGPT history" }),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "ChatGPT" }));

    expect(
      screen.getByRole("button", {
        name: "Open ChatGPT history for Weekly messages",
      }),
    ).toHaveFocus();
  });

  it("lets an explicit Provider Detail history route override a saved window", () => {
    renderCockpit();

    fireEvent.click(
      screen.getByRole("button", {
        name: "Open ChatGPT history for 5-hour messages",
      }),
    );
    chooseWindow("Weekly messages");
    fireEvent.click(screen.getByRole("button", { name: "Overview" }));

    expandOverview("ChatGPT");
    fireEvent.click(
      screen.getByRole("button", { name: "Open ChatGPT details" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Open ChatGPT history" }),
    );

    expectWindow("5-hour messages");
  });

  it("opens the exact quota window named by an Overview History affordance", () => {
    renderCockpit();

    fireEvent.click(
      screen.getByRole("button", {
        name: "Open ChatGPT history for Weekly messages",
      }),
    );

    expectWindow("Weekly messages");
  });

  it("preserves the selected range when switching quota windows", () => {
    renderCockpit();

    fireEvent.click(
      screen.getByRole("button", {
        name: "Open ChatGPT history for 5-hour messages",
      }),
    );
    const sevenDays = screen.getByRole("radio", { name: /7 days/ });

    fireEvent.click(sevenDays);
    expect(sevenDays).toBeChecked();
    chooseWindow("Weekly messages");
    expectWindow("Weekly messages");
    expect(sevenDays).toBeChecked();
  });

  it("keeps a non-default range when switching quota windows", () => {
    renderCockpit();

    fireEvent.click(
      screen.getByRole("button", {
        name: "Open ChatGPT history for 5-hour messages",
      }),
    );
    const ranges = screen.getByRole("radiogroup", { name: "History range" });
    const thirtyDays = within(ranges).getByRole("radio", { name: /30 days/ });
    fireEvent.click(thirtyDays);
    expect(thirtyDays).toBeChecked();

    chooseWindow("Weekly messages");
    expectWindow("Weekly messages");
    expect(within(ranges).getByRole("radio", { name: /30 days/ })).toBeChecked();
    expect(within(ranges).getByRole("radio", { name: /7 days/ })).not.toBeChecked();
  });

  it("lets an explicit Overview window override the routed provider's saved selection", () => {
    renderCockpit();

    fireEvent.click(
      screen.getByRole("button", {
        name: "Open ChatGPT history for 5-hour messages",
      }),
    );
    chooseWindow("Weekly messages");
    fireEvent.click(screen.getByRole("button", { name: "Overview" }));
    expandOverview("ChatGPT");

    fireEvent.click(
      screen.getByRole("button", {
        name: "Open ChatGPT history for 5-hour messages",
      }),
    );

    expect(
      screen.queryByRole("combobox", { name: "History provider" }),
    ).not.toBeInTheDocument();
    expectWindow("5-hour messages");
  });

  it("falls back to the first current window when a saved window is no longer valid", () => {
    const state = createFixtureState(NOW);
    const view = render(
      <Cockpit
        state={state}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
      />,
    );
    expandAll();

    fireEvent.click(
      screen.getByRole("button", {
        name: "Open ChatGPT history for 5-hour messages",
      }),
    );
    chooseWindow("Weekly messages");
    fireEvent.click(screen.getByRole("button", { name: "Overview" }));
    expandOverview("ChatGPT");

    view.rerender(
      <Cockpit
        state={{
          ...state,
          instances: state.instances.map((provider) =>
            provider.providerKind === "chatgpt" && provider.snapshot
              ? {
                  ...provider,
                  snapshot: {
                    ...provider.snapshot,
                    metrics: [provider.snapshot.metrics[0]!],
                  },
                }
              : provider,
          ),
        }}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
      />,
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: "Open ChatGPT history for 5-hour messages",
      }),
    );
    expectWindow("5-hour messages");
  });

  it("scrolls to that account in Manage from the provider gear", () => {
    const scrollIntoView = vi.fn();
    const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = scrollIntoView;
    try {
      renderCockpit();
      expandOverview("New API Demo relay A");
      fireEvent.click(
        screen.getByRole("button", { name: "Open Demo relay A details" }),
      );
      scrollIntoView.mockClear();
      document.documentElement.scrollTop = 180;
      document.body.scrollTop = 180;
      fireEvent.click(
        screen.getByRole("button", { name: "Manage Demo relay A" }),
      );

      const row = document.getElementById("manage-account-newapi-default");
      expect(
        screen.queryByRole("region", { name: "Provider settings" }),
      ).not.toBeInTheDocument();
      expect(document.querySelector(".settings-provider-row--target")).toBeNull();
      expect(
        screen.getByRole("button", { name: "Rename Demo relay A" }),
      ).toHaveFocus();
      expect(scrollIntoView).toHaveBeenCalledWith({
        block: "start",
        inline: "nearest",
        behavior: "smooth",
      });
      expect(scrollIntoView.mock.instances.at(-1)).toBe(row);
      expect(document.documentElement.scrollTop).toBe(180);
      expect(document.body.scrollTop).toBe(180);
    } finally {
      HTMLElement.prototype.scrollIntoView = originalScrollIntoView;
    }
  });

  it("scrolls Manage without a smooth animation when reduced motion is set", () => {
    const scrollIntoView = vi.fn();
    const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
    const originalMatchMedia = window.matchMedia;
    HTMLElement.prototype.scrollIntoView = scrollIntoView;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query === "(prefers-reduced-motion: reduce)",
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    try {
      renderCockpit();
      expandOverview("New API Demo relay A");
      fireEvent.click(
        screen.getByRole("button", { name: "Open Demo relay A details" }),
      );
      scrollIntoView.mockClear();
      fireEvent.click(
        screen.getByRole("button", { name: "Manage Demo relay A" }),
      );

      expect(
        screen.queryByRole("region", { name: "Provider settings" }),
      ).not.toBeInTheDocument();
      expect(document.querySelector(".settings-provider-row--target")).toBeNull();
      expect(scrollIntoView).toHaveBeenCalledWith({
        block: "start",
        inline: "nearest",
        behavior: "auto",
      });
      expect(
        screen.getByRole("button", { name: "Rename Demo relay A" }),
      ).toHaveFocus();
    } finally {
      HTMLElement.prototype.scrollIntoView = originalScrollIntoView;
      window.matchMedia = originalMatchMedia;
    }
  });

  it("scrolls Manage again when the gear is used twice", () => {
    const scrollIntoView = vi.fn();
    const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = scrollIntoView;
    try {
      renderCockpit();
      expandOverview("ChatGPT");
      fireEvent.click(
        screen.getByRole("button", { name: "Open ChatGPT details" }),
      );
      scrollIntoView.mockClear();
      const gear = screen.getByRole("button", { name: "Manage ChatGPT" });
      fireEvent.click(gear);
      fireEvent.click(gear);

      expect(scrollIntoView).toHaveBeenCalledTimes(2);
      expect(
        screen.queryByRole("region", { name: "Provider settings" }),
      ).not.toBeInTheDocument();
      expect(screen.getByRole("region", { name: "ChatGPT detail" })).toBeVisible();
    } finally {
      HTMLElement.prototype.scrollIntoView = originalScrollIntoView;
    }
  });

  it("leaves Settings opened from the Overview header without a highlighted row", () => {
    const scrollIntoView = vi.fn();
    const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = scrollIntoView;
    try {
      renderCockpit();
      document.documentElement.scrollTop = 180;
      document.body.scrollTop = 180;
      fireEvent.click(screen.getByRole("button", { name: "Settings" }));

      expect(document.querySelector(".settings-provider-row--target")).toBeNull();
      expect(scrollIntoView).not.toHaveBeenCalled();
      expect(document.documentElement.scrollTop).toBe(0);
      expect(document.body.scrollTop).toBe(0);
      expect(
        screen.queryByRole("button", { name: "Rename ChatGPT" }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: /Move .+ (up|down)/ }),
      ).not.toBeInTheDocument();
    } finally {
      HTMLElement.prototype.scrollIntoView = originalScrollIntoView;
    }
  });

  it("disconnects the open provider from its detail screen and returns to Overview", () => {
    const onDisconnectInstance = vi.fn();
    render(
      <Cockpit
        state={createFixtureState(NOW)}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
        onDisconnectInstance={onDisconnectInstance}
      />,
    );
    expandAll();

    expandOverview("ChatGPT");
    fireEvent.click(
      screen.getByRole("button", { name: "Open ChatGPT details" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Disconnect ChatGPT" }));

    expect(onDisconnectInstance).not.toHaveBeenCalled();
    expect(screen.getByRole("article", { name: "ChatGPT" })).toBeVisible();
    expect(
      screen.getByRole("group", { name: "Confirm disconnect" }),
    ).toBeVisible();
    expect(
      screen.getByText(
        "Deletes this connection's saved credentials, settings, usage and history. This can't be undone.",
      ),
    ).toBeVisible();

    fireEvent.click(
      screen.getByRole("button", { name: "Confirm disconnect ChatGPT" }),
    );

    expect(onDisconnectInstance).toHaveBeenCalledWith("chatgpt:default");
    expect(screen.getByRole("region", { name: "Overview" })).toBeVisible();
    expect(
      screen.queryByRole("heading", { name: "Provider unavailable" }),
    ).not.toBeInTheDocument();
  });

  it("stays on the provider page when another account of it remains", () => {
    const onDisconnectInstance = vi.fn();
    render(
      <InstanceCockpit
        state={twoNewApiInstances()}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
        onDisconnectInstance={onDisconnectInstance}
      />,
    );
    expandAll();

    expandOverview("New API Personal relay");
    fireEvent.click(
      screen.getByRole("button", { name: "Open Personal relay details" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Disconnect Work relay" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Confirm disconnect Work relay" }),
    );

    expect(onDisconnectInstance).toHaveBeenCalledWith(WORK_NEW_API_ID);
    expect(screen.getByRole("region", { name: "New API detail" })).toBeVisible();
  });

  it("keeps the provider detail screen open when disconnect is cancelled", () => {
    const onDisconnectInstance = vi.fn();
    render(
      <Cockpit
        state={createFixtureState(NOW)}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
        onDisconnectInstance={onDisconnectInstance}
      />,
    );
    expandAll();

    expandOverview("ChatGPT");
    fireEvent.click(
      screen.getByRole("button", { name: "Open ChatGPT details" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Disconnect ChatGPT" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Cancel disconnect ChatGPT" }),
    );

    expect(onDisconnectInstance).not.toHaveBeenCalled();
    expect(screen.getByRole("article", { name: "ChatGPT" })).toBeVisible();
    expect(
      screen.queryByRole("group", { name: "Confirm disconnect" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Disconnect ChatGPT" })).toHaveFocus();
  });

  it("links provider detail to the plan usage page when that page has a stable URL", () => {
    const state = createFixtureState(NOW);
    const kimi = state.instances.find((instance) => instance.providerKind === "kimi");
    if (kimi) {
      state.instances.push({
        ...kimi,
        id: "perplexity:default",
        providerKind: "perplexity",
        snapshot: kimi.snapshot
          ? { ...kimi.snapshot, providerKind: "perplexity" }
          : undefined,
      });
    }

    render(
      <Cockpit
        state={state}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
        onDisconnectInstance={vi.fn()}
      />,
    );
    expandAll();

    expandOverview("ChatGPT");
    fireEvent.click(
      screen.getByRole("button", { name: "Open ChatGPT details" }),
    );
    const usagePage = screen.getByRole("link", {
      name: "Open the ChatGPT usage page",
    });
    expect(usagePage).toHaveAttribute(
      "href",
      "https://chatgpt.com/codex/settings/usage",
    );
    expect(usagePage).toHaveAttribute("target", "_blank");
    expect(usagePage).toHaveAttribute("rel", "noopener noreferrer");
    expect(usagePage).toHaveTextContent("Usage page");

    fireEvent.click(screen.getByRole("button", { name: "Overview" }));
    expandOverview("Kimi");
    fireEvent.click(screen.getByRole("button", { name: "Open Kimi details" }));
    expect(
      screen.getByRole("link", { name: "Open the Kimi usage page" }),
    ).toHaveAttribute("href", "https://www.kimi.com/settings/subscription");

    fireEvent.click(screen.getByRole("button", { name: "Overview" }));
    expandOverview("Perplexity");
    fireEvent.click(
      screen.getByRole("button", { name: "Open Perplexity details" }),
    );
    expect(
      screen.getByRole("link", { name: "Open the Perplexity usage page" }),
    ).toHaveAttribute("href", "https://www.perplexity.ai/#settings/usage");

    fireEvent.click(screen.getByRole("button", { name: "Overview" }));
    expandOverview("Grok");
    fireEvent.click(screen.getByRole("button", { name: "Open Grok details" }));
    expect(
      screen.queryByRole("link", { name: /usage page/i }),
    ).not.toBeInTheDocument();
  });

  it("offers each account's Settings actions from Manage", async () => {
    const onRenameInstance = vi.fn(async () => false);
    const onSetInstanceHidden = vi.fn();
    const onConnectProvider = vi.fn();
    const onStartAddAccount = vi.fn(async () => ({ kind: "failed" as const }));
    render(
      <Cockpit
        state={createFixtureState(NOW)}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={onConnectProvider}
        onRenameInstance={onRenameInstance}
        onSetInstanceHidden={onSetInstanceHidden}
      />,
    );
    expandAll();

    expandOverview("ChatGPT");
    fireEvent.click(
      screen.getByRole("button", { name: "Open ChatGPT details" }),
    );
    const manage = screen.getByRole("region", { name: "Manage" });
    expect(
      within(manage).getByRole("button", { name: "Rename ChatGPT" }),
    ).toBeVisible();
    expect(
      within(manage).getByRole("switch", { name: "Show on Overview: ChatGPT" }),
    ).toBeChecked();
    expect(
      within(manage).queryByRole("button", { name: "Replace ChatGPT API key" }),
    ).not.toBeInTheDocument();
    expect(
      within(manage).queryByRole("button", { name: "Sign in to ChatGPT again" }),
    ).not.toBeInTheDocument();
    expect(
      within(manage).getByRole("button", { name: "Disconnect ChatGPT" }),
    ).toBeVisible();
    expect(
      within(manage).getByRole("button", { name: "Add another ChatGPT account" }),
    ).toBeVisible();
    expect(
      within(manage).queryByRole("button", { name: "Move ChatGPT up" }),
    ).not.toBeInTheDocument();

    fireEvent.click(within(manage).getByRole("button", { name: "Rename ChatGPT" }));
    const label = screen.getByLabelText("Instance label");
    expect(label).toHaveFocus();
    expect(label).toHaveValue("");
    fireEvent.click(
      screen.getByRole("button", { name: "Cancel renaming ChatGPT" }),
    );
    expect(screen.getByRole("button", { name: "Rename ChatGPT" })).toHaveFocus();

    fireEvent.click(screen.getByRole("button", { name: "Rename ChatGPT" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Save label for ChatGPT" }),
    );
    await waitFor(() => expect(screen.getByLabelText("Instance label")).toHaveFocus());
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /rename this connection/i,
    );
    expect(onRenameInstance).toHaveBeenCalledWith("chatgpt:default", undefined);

    fireEvent.click(
      within(manage).getByRole("switch", { name: "Show on Overview: ChatGPT" }),
    );
    expect(onSetInstanceHidden).toHaveBeenCalledWith("chatgpt:default", true);

    fireEvent.click(
      within(manage).getByRole("button", { name: "Add another ChatGPT account" }),
    );
    expect(onConnectProvider).toHaveBeenCalledWith("chatgpt");

    fireEvent.click(screen.getByRole("button", { name: "Overview" }));
    expandOverview("Claude");
    fireEvent.click(screen.getByRole("button", { name: "Open Claude details" }));
    expect(
      screen.queryByRole("button", { name: "Add another Claude account" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Replace Claude API key" }),
    ).not.toBeInTheDocument();

    const saved = createFixtureState(NOW);
    saved.providers = saved.providers.map((provider) =>
      provider.providerKind === "chatgpt"
        ? { ...provider, savedSignIns: true }
        : provider,
    );
    sessionStorage.clear();
    cleanup();
    render(
      <Cockpit
        state={saved}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={onConnectProvider}
        onStartAddAccount={onStartAddAccount}
      />,
    );
    expandAll();
    expandOverview("ChatGPT");
    fireEvent.click(
      screen.getByRole("button", { name: "Open ChatGPT details" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Add another ChatGPT account" }),
    );
    expect(
      screen.getByRole("region", { name: "Add another ChatGPT account" }),
    ).toBeVisible();
    expect(onStartAddAccount).not.toHaveBeenCalled();
  });

  it("replaces an API key and reconnects from Manage with the Settings handlers", () => {
    const onConnectProvider = vi.fn();
    render(
      <InstanceCockpit
        state={twoNewApiInstances()}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={onConnectProvider}
      />,
    );
    expandAll();

    expandOverview("New API Personal relay");
    fireEvent.click(
      screen.getByRole("button", { name: "Open Personal relay details" }),
    );
    const manage = screen.getByRole("region", { name: "Manage" });
    expect(
      within(manage).getByRole("button", { name: "Replace Personal relay API key" }),
    ).toBeVisible();
    expect(
      within(manage).getByRole("button", { name: "Replace Work relay API key" }),
    ).toBeVisible();
    expect(
      within(manage).queryByRole("button", { name: /Sign in to .+ again/ }),
    ).not.toBeInTheDocument();
    fireEvent.click(
      within(manage).getByRole("button", { name: "Replace Work relay API key" }),
    );
    expect(
      screen.getByRole("heading", { name: "Replace New API connection" }),
    ).toBeVisible();

    const state = createFixtureState(NOW);
    state.providers = state.providers.map((provider) =>
      provider.providerKind === "cursor"
        ? { ...provider, cardinality: "multiple", savedSignIns: true }
        : provider,
    );
    const cursor = state.instances.find((instance) => instance.providerKind === "cursor")!;
    state.instances = [
      ...state.instances.map((instance) =>
        instance.id === cursor.id
          ? {
              ...instance,
              lastAttempt: {
                trigger: "scheduled" as const,
                startedAt: NOW - 2_000,
                finishedAt: NOW - 1_000,
                outcome: { kind: "failure" as const, category: "other_account" as const },
              },
            }
          : instance,
      ),
      {
        ...cursor,
        id: "cursor:33333333-3333-4333-8333-333333333333" as ProviderInstanceId,
        lastAttempt: undefined,
      },
    ];
    sessionStorage.clear();
    cleanup();
    render(
      <Cockpit
        state={state}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={onConnectProvider}
      />,
    );
    expandAll();
    expandOverview(/^Expand Cursor/);
    fireEvent.click(
      screen.getByRole("button", { name: /Open Cursor · default details/ }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Sign in to Cursor · default again" }),
    );
    expect(onConnectProvider).toHaveBeenCalledWith("cursor", cursor.id);
  });

  it("starts Add account from a capable group header and returns focus there", () => {
    const onConnectProvider = vi.fn();
    const onStartAddAccount = vi.fn(async () => ({ kind: "failed" as const }));
    const state = createFixtureState(NOW);
    const cursor = state.instances.find((instance) => instance.providerKind === "cursor")!;
    const chatgpt = state.instances.find((instance) => instance.providerKind === "chatgpt")!;
    state.providers = state.providers.map((provider) =>
      provider.providerKind === "cursor"
        ? { ...provider, cardinality: "multiple", savedSignIns: true }
        : provider,
    );
    state.instances = [
      ...state.instances,
      {
        ...cursor,
        id: "cursor:33333333-3333-4333-8333-333333333333" as ProviderInstanceId,
        userLabel: "Side projects",
      },
      {
        ...chatgpt,
        id: "chatgpt:33333333-3333-4333-8333-333333333333" as ProviderInstanceId,
        userLabel: "Work",
      },
    ];
    render(
      <Cockpit
        state={state}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={onConnectProvider}
        onStartAddAccount={onStartAddAccount}
      />,
    );

    const addCursor = screen.getByRole("button", { name: "Add another Cursor account" });
    expect(addCursor).toHaveTextContent("+ Add account");
    expect(addCursor).toHaveAttribute("data-focus-key", "overview-add-account-cursor");
    expect(
      screen.getByRole("button", { name: "Add another ChatGPT account" }),
    ).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Add another Claude account" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Add another Grok account" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Add another Perplexity account" }),
    ).not.toBeInTheDocument();

    fireEvent.click(addCursor);
    expect(onStartAddAccount).not.toHaveBeenCalled();
    expect(onConnectProvider).not.toHaveBeenCalled();
    expect(
      screen.getByRole("region", { name: "Add another Cursor account" }),
    ).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("button", { name: "Add another Cursor account" })).toHaveFocus();
  });

  it("says a single-account provider holds one account, without a dead button", () => {
    render(
      <Cockpit
        state={createFixtureState(NOW)}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
      />,
    );
    expandOverview("Claude");
    fireEvent.click(screen.getByRole("button", { name: "Open Claude details" }));
    const manage = screen.getByRole("region", { name: "Manage" });
    expect(manage).toHaveTextContent("AI Limits holds one account for this provider.");
    expect(
      within(manage).queryByRole("button", { name: "Add another Claude account" }),
    ).not.toBeInTheDocument();

    installI18nLocale("zh_CN");
    try {
      cleanup();
      sessionStorage.clear();
      render(
        <Cockpit
          state={createFixtureState(NOW)}
          now={NOW}
          onDisplayModeChange={vi.fn()}
          onRefresh={vi.fn()}
          onConnectProvider={vi.fn()}
        />,
      );
      fireEvent.click(screen.getByRole("button", { name: /^展开 Claude/ }));
      fireEvent.click(screen.getByRole("button", { name: "打开 Claude 详情" }));
      expect(screen.getByRole("region", { name: "管理" })).toHaveTextContent(
        "AI Limits 对这个服务只保存一个账号。",
      );
    } finally {
      installI18nLocale("en");
    }
  });

  it("does not call a multiple provider one-account when creation is refused", () => {
    const state = twoNewApiInstances();
    state.instances = [state.instances[0]!];
    render(
      <InstanceCockpit
        state={state}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
      />,
    );
    expandOverview("New API");
    fireEvent.click(screen.getByRole("button", { name: /Open .* details/ }));
    const manage = screen.getByRole("region", { name: "Manage" });
    expect(manage).not.toHaveTextContent("AI Limits holds one account for this provider.");
    expect(
      within(manage).getByRole("button", { name: /Add another New API/ }),
    ).toBeVisible();
  });

  it("focuses Manage after a disconnected account leaves the page", () => {
    const state = twoNewApiInstances();
    const view = render(
      <InstanceCockpit
        state={state}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
        onDisconnectInstance={vi.fn()}
      />,
    );
    expandAll();

    expandOverview("New API Personal relay");
    fireEvent.click(
      screen.getByRole("button", { name: "Open Personal relay details" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Disconnect Work relay" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Confirm disconnect Work relay" }),
    );
    view.rerender(
      <InstanceCockpit
        state={{
          ...state,
          instances: state.instances.filter(
            (instance) => instance.id !== WORK_NEW_API_ID,
          ),
        }}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
        onDisconnectInstance={vi.fn()}
      />,
    );

    expect(screen.getByRole("region", { name: "Manage" })).toHaveFocus();
    expect(
      screen.queryByRole("button", { name: "Disconnect Work relay" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Disconnect Personal relay" })).toBeVisible();
  });

  it("opens the provider page at Manage from a Settings row", () => {
    renderCockpit();

    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    const settings = screen.getByRole("region", { name: "Provider settings" });
    expect(
      within(settings).queryByRole("button", { name: "Rename ChatGPT" }),
    ).not.toBeInTheDocument();
    expect(
      within(settings).queryByRole("button", { name: "Disconnect ChatGPT" }),
    ).not.toBeInTheDocument();
    expect(
      within(settings).queryByRole("switch", { name: /Show on Overview/ }),
    ).not.toBeInTheDocument();
    expect(
      within(settings).queryByRole("button", { name: /Move .+ (up|down)/ }),
    ).not.toBeInTheDocument();

    fireEvent.click(
      within(settings).getByRole("button", { name: "Open ChatGPT" }),
    );

    expect(screen.getByRole("region", { name: "ChatGPT detail" })).toBeVisible();
    expect(screen.getByRole("region", { name: "Manage" })).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Rename ChatGPT" }),
    ).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Overview" }));
    expect(
      screen.getByRole("region", { name: "Provider settings" }),
    ).toBeVisible();
  });

  it("returns to Overview when the open provider's only account disconnects", () => {
    const state = createFixtureState(NOW);
    const view = render(
      <Cockpit
        state={state}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
      />,
    );
    expandAll();

    expandOverview("ChatGPT");
    fireEvent.click(
      screen.getByRole("button", { name: "Open ChatGPT details" }),
    );

    view.rerender(
      <Cockpit
        state={{
          ...state,
          instances: state.instances.map((provider) =>
            provider.providerKind === "chatgpt"
              ? { ...provider, access: "required" }
              : provider,
          ),
        }}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
      />,
    );

    expect(screen.getByRole("region", { name: "Overview" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Refresh ChatGPT" })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Provider unavailable" }),
    ).not.toBeInTheDocument();
  });

  it("shows only connected providers on Overview and opens Add Provider", () => {
    const state = createEmptyFixtureState();
    state.instances[0] = createFixtureState(NOW).instances[0]!;

    renderCockpit(state);

    expect(screen.getByRole("article", { name: "ChatGPT" })).toBeVisible();
    expect(screen.queryByRole("article", { name: "Claude" })).not.toBeInTheDocument();
    expect(screen.queryByRole("article", { name: "Kimi" })).not.toBeInTheDocument();
    expect(screen.queryByRole("article", { name: "Cursor" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Add provider" }));

    expect(screen.getByRole("heading", { name: "Add provider" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Connect ChatGPT" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Connect Claude" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Connect Kimi" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Connect Cursor" })).toBeVisible();
    expect(screen.queryByText(/^(Browser session|API key) · /)).not.toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /^How .+ connects$/ })).toHaveLength(25);
    expect(screen.queryByText(/Connect asks for permission for that provider only/)).not.toBeInTheDocument();
  });

  it("keeps New API available when every singleton provider is connected", () => {
    renderCockpit();

    fireEvent.click(screen.getByRole("button", { name: "Add provider" }));

    expect(screen.getByText("Available · 22")).toBeVisible();
    expect(screen.getByRole("button", { name: "Connect New API" })).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Add another ElevenLabs account" }),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Add another Cursor account" }),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Connect LiteLLM" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Connect ClawRouter" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Connect sub2api" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Connect LLM Proxy" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Connect ChatGPT" })).not.toBeInTheDocument();
  });

  it("labels an existing permission-required Cursor action as Reconnect", () => {
    const state: AppViewState = {
      preferences: { displayMode: "used", autoRefresh: true },
      providers: createEmptyFixtureState().providers,
      instances: [
        {
          id: "cursor:default",
          providerKind: "cursor",
          access: "required",
          createdAt: NOW,
          history: [
            {
              observedAt: NOW,
              metrics: [
                { type: "quota", metricId: "monthly", usedRatio: 0.4 },
              ],
            },
          ],
        },
      ],
    };

    render(
      <InstanceCockpit
        state={state}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
      />,
    );
    expandAll();

    expect(screen.getByRole("button", { name: "Reconnect Cursor" })).toBeVisible();
  });

  it("keeps connect actions provider-scoped and disables only the active provider", () => {
    const onConnectProvider = vi.fn();

    render(
      <Cockpit
        state={createEmptyFixtureState()}
        now={NOW}
        providerOperations={{ chatgpt: "requesting_permission" }}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={onConnectProvider}
      />,
    );
    expandAll();

    expect(screen.getByRole("button", { name: "Connect ChatGPT" })).toBeDisabled();
    const claudeConnect = screen.getByRole("button", { name: "Connect Claude" });
    expect(claudeConnect).toBeEnabled();

    fireEvent.click(claudeConnect);
    expect(onConnectProvider).toHaveBeenCalledWith("claude");
    expect(onConnectProvider).not.toHaveBeenCalledWith("chatgpt");
  });

  it("opens the ElevenLabs guide while preserving browser-session connect behavior", () => {
    const onConnectProvider = vi.fn();
    const onOpenApiKeySetup = vi.fn();
    render(
      <Cockpit
        state={createEmptyFixtureState()}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={onConnectProvider}
        onOpenApiKeySetup={onOpenApiKeySetup}
      />,
    );
    expandAll();

    fireEvent.click(screen.getByRole("button", { name: "Connect ChatGPT" }));
    expect(onConnectProvider).toHaveBeenCalledWith("chatgpt");

    const chatgptRow = screen
      .getByRole("button", { name: "Connect ChatGPT" })
      .closest("article")!;
    expect(within(chatgptRow).queryByText(/^Browser session · /)).not.toBeInTheDocument();
    expect(
      within(chatgptRow).getByRole("link", { name: "How ChatGPT connects" }),
    ).toHaveAccessibleDescription("Message limits, Credits");

    const elevenLabsRow = screen
      .getByRole("button", { name: "Connect ElevenLabs" })
      .closest("article")!;
    expect(within(elevenLabsRow).queryByText(/^API key · /)).not.toBeInTheDocument();
    expect(
      within(elevenLabsRow).getByRole("link", { name: "How ElevenLabs connects" }),
    ).toHaveAccessibleDescription("Monthly credits, Voice limits");

    const connectElevenLabs = screen.getByRole("button", {
      name: "Connect ElevenLabs",
    });
    connectElevenLabs.focus();
    fireEvent.click(connectElevenLabs);

    expect(onOpenApiKeySetup).toHaveBeenCalledWith("elevenlabs");
    expect(onConnectProvider).not.toHaveBeenCalledWith("elevenlabs");
    expect(
      screen.getByRole("heading", { name: "Connect ElevenLabs" }),
    ).toBeVisible();

    fireEvent.click(
      screen.getByRole("button", { name: "Overview" }),
    );
    expect(
      screen.getByRole("button", { name: "Connect ElevenLabs" }),
    ).toHaveFocus();
  });

  it("keeps every catalog connect target aligned with its selected provider", async () => {
    for (const providerKind of providerKinds) {
      const onConnectProvider = vi.fn();
      const onOpenApiKeySetup = vi.fn();
      const onSubmitApiKey = vi.fn(async () => "invalid_key" as const);
      cleanup();
      // A fresh cockpit in this walk starts at First Run. The panel would
      // otherwise reload the screen the previous provider left open.
      sessionStorage.clear();
      const view = render(
        <Cockpit
          state={createEmptyFixtureState()}
          now={NOW}
          onDisplayModeChange={vi.fn()}
          onRefresh={vi.fn()}
          onConnectProvider={onConnectProvider}
          onOpenApiKeySetup={onOpenApiKeySetup}
          onSubmitApiKey={onSubmitApiKey}
        />,
      );
      expandAll();

      const providerName = providerNames[providerKind];
      fireEvent.click(
        screen.getByRole("button", { name: `Connect ${providerName}` }),
      );

      if (isApiKeyProviderKind(providerKind)) {
        expect(onConnectProvider).not.toHaveBeenCalled();
        expect(
          screen.getByRole("heading", {
            level: 1,
            name: `Connect ${providerName}`,
          }),
        ).toBeVisible();
        expect(
          screen.getByRole("heading", { level: 2, name: providerName }),
        ).toBeVisible();
        expect(
          document.querySelector(
            `.provider-mark--provider-${providerKind}`,
          ),
        ).not.toBeNull();
        if (providerPresentation(providerKind).apiKeySetupUrl) {
          expect(onOpenApiKeySetup).toHaveBeenCalledWith(providerKind);
          fireEvent.change(
            screen.getByLabelText(`${providerName} API key`),
            { target: { value: "candidate" } },
          );
        } else {
          expect(onOpenApiKeySetup).not.toHaveBeenCalled();
          fireEvent.change(
            screen.getByLabelText(
              providerKind === "newapi"
                ? "New API site URL"
                : `${providerName} instance URL`,
            ),
            { target: { value: "https://provider.example" } },
          );
          fireEvent.change(
            screen.getByLabelText(
              providerKind === "newapi"
                ? "New API relay key"
                : `${providerName} API key`,
            ),
            { target: { value: "candidate" } },
          );
        }
        fireEvent.click(
          screen.getByRole("button", { name: "Validate & connect" }),
        );
        await waitFor(() =>
          expect(onSubmitApiKey).toHaveBeenCalledWith(
            providerKind,
            "candidate",
            providerPresentation(providerKind).apiKeySetupUrl
              ? undefined
              : "https://provider.example",
          ),
        );
      } else {
        expect(onConnectProvider).toHaveBeenCalledWith(providerKind);
        expect(onOpenApiKeySetup).not.toHaveBeenCalled();
      }

      view.unmount();
    }
  });

  it("returns to Overview after a successful API-key connection", async () => {
    render(
      <Cockpit
        state={createEmptyFixtureState()}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
        onOpenApiKeySetup={vi.fn()}
        onSubmitApiKey={vi.fn(async () => "connected" as const)}
      />,
    );
    expandAll();

    fireEvent.click(
      screen.getByRole("button", { name: "Connect ElevenLabs" }),
    );
    fireEvent.change(screen.getByLabelText("ElevenLabs API key"), {
      target: { value: "not-a-real-key" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Validate & connect" }));

    expect(
      await screen.findByRole("heading", { name: "Connect your providers" }),
    ).toBeVisible();
  });

  it("opens New API onboarding without opening a tab and submits the normalized instance", async () => {
    const onOpenApiKeySetup = vi.fn();
    const onSubmitApiKey = vi.fn(async () => "connected" as const);
    render(
      <Cockpit
        state={createEmptyFixtureState()}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
        onOpenApiKeySetup={onOpenApiKeySetup}
        onSubmitApiKey={onSubmitApiKey}
      />,
    );
    expandAll();

    fireEvent.click(screen.getByRole("button", { name: "Connect New API" }));
    expect(onOpenApiKeySetup).not.toHaveBeenCalledWith("newapi");
    expect(screen.getByRole("heading", { name: "Connect New API" })).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Connect your providers" }),
    ).toBeVisible();

    fireEvent.change(screen.getByLabelText("New API site URL"), {
      target: { value: "https://api.example.com/gateway/v1/messages" },
    });
    fireEvent.change(screen.getByLabelText("New API relay key"), {
      target: { value: "sk-test" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Validate & connect" }));

    await waitFor(() =>
      expect(onSubmitApiKey).toHaveBeenCalledWith(
        "newapi",
        "sk-test",
        "https://api.example.com/gateway/v1/messages",
      ),
    );
    expect(
      await screen.findByRole("heading", { name: "Connect your providers" }),
    ).toBeVisible();
  });

  it("offers credential recovery from the provider card", () => {
    const state = createFixtureState(NOW);
    const elevenLabs = state.instances.find(
      (provider) => provider.providerKind === "elevenlabs",
    )!;
    elevenLabs.lastAttempt = {
      trigger: "scheduled",
      startedAt: NOW - 1_000,
      finishedAt: NOW,
      outcome: { kind: "failure", category: "credential_invalid" },
    };
    const onOpenApiKeySetup = vi.fn();

    render(
      <Cockpit
        state={state}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
        onOpenApiKeySetup={onOpenApiKeySetup}
      />,
    );
    const card = screen.getByRole("article", { name: "ElevenLabs" });
    expect(
      within(card).queryByRole("button", { name: "Refresh ElevenLabs" }),
    ).not.toBeInTheDocument();
    const replace = within(card).getByRole("button", {
      name: "Replace ElevenLabs API key",
    });
    expect(replace).toHaveTextContent("Replace key");
    expect(replace).toHaveClass("compact-row__repair");
    expect(replace).toHaveAttribute("title", "Replace ElevenLabs API key");
    expect(replace.querySelector('[data-icon="key"]')).not.toBeNull();
    expect(replace.querySelector('[data-icon="refresh"]')).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Expand ElevenLabs/ }));
    expect(
      within(card).getAllByRole("button", { name: "Replace ElevenLabs API key" }),
    ).toHaveLength(1);
    fireEvent.click(replace);

    expect(onOpenApiKeySetup).toHaveBeenCalledWith("elevenlabs");
    expect(
      screen.getByRole("heading", { name: "Replace ElevenLabs API key" }),
    ).toBeVisible();
  });

  it("lists ElevenLabs as one line and opens Manage instead of replacing the key", () => {
    const onOpenApiKeySetup = vi.fn();
    render(
      <Cockpit
        state={createFixtureState(NOW)}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
        onOpenApiKeySetup={onOpenApiKeySetup}
      />,
    );
    expandAll();

    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    const row = screen.getByRole("button", { name: "Open ElevenLabs" }).closest("li")!;
    expect(row).toHaveTextContent("ElevenLabs");
    expect(row).toHaveTextContent("Starter");
    expect(row).not.toHaveTextContent("Browser session");
    expect(row).not.toHaveTextContent(/\*|last|ending/i);
    expect(
      within(row).queryByRole("button", { name: "Disconnect ElevenLabs" }),
    ).not.toBeInTheDocument();
    expect(
      within(row).queryByRole("button", { name: "Replace ElevenLabs API key" }),
    ).not.toBeInTheDocument();
    fireEvent.click(within(row).getByRole("button", { name: "Open ElevenLabs" }));

    expect(onOpenApiKeySetup).not.toHaveBeenCalled();
    expect(screen.getByRole("region", { name: "Manage" })).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Replace ElevenLabs API key" }),
    ).toBeVisible();
  });

  it("restores focus to the invoker after Back from Add Provider", () => {
    const state = createEmptyFixtureState();
    state.instances[0] = createFixtureState(NOW).instances[0]!;

    renderCockpit(state);

    const addProvider = screen.getByRole("button", { name: "Add provider" });
    addProvider.focus();
    fireEvent.click(addProvider);
    fireEvent.click(screen.getByRole("button", { name: "Overview" }));

    expect(screen.getByRole("button", { name: "Add provider" })).toHaveFocus();
  });

  it("opens Add Provider from Settings and restores focus to its remounted invoker", () => {
    const state = createEmptyFixtureState();
    state.instances[0] = createFixtureState(NOW).instances[0]!;

    renderCockpit(state);
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));

    const settingsAddProvider = screen.getByRole("button", {
      name: "Add provider",
    });
    settingsAddProvider.focus();
    fireEvent.click(settingsAddProvider);

    expect(screen.getByRole("heading", { name: "Add provider" })).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Connect ChatGPT" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Connect Claude" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Connect Kimi" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Connect Cursor" })).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Settings" }));

    expect(
      screen.getByRole("region", { name: "Provider settings" }),
    ).toBeVisible();
    const remountedSettingsAddProvider = screen.getByRole("button", {
      name: "Add provider",
    });
    expect(remountedSettingsAddProvider).not.toBe(settingsAddProvider);
    expect(remountedSettingsAddProvider).toHaveFocus();

    fireEvent.click(screen.getByRole("button", { name: "Overview" }));
    expect(screen.getByRole("region", { name: "Overview" })).toBeVisible();
  });

  it("shows Kimi's sign-in token note and help link on First Run and Add Provider", () => {
    const connectionDisclosure =
      "Reads Kimi's sign-in tokens from kimi.com and renews them at auth.kimi.com. May briefly open a Kimi tab on Connect or Refresh.";

    renderCockpit(createEmptyFixtureState());
    let kimi = screen.getByRole("article", { name: "Kimi" });
    expect(within(kimi).queryByText(connectionDisclosure)).not.toBeInTheDocument();
    expect(within(kimi).getByRole("link", { name: "How Kimi connects" })).toHaveAttribute(
      "href",
      "https://get-ai-limits.com/connections/#kimi",
    );
    expect(
      within(kimi).getByRole("link", { name: "How Kimi connects" }),
    ).toHaveAccessibleDescription(new RegExp(connectionDisclosure));
    cleanup();

    const state = createEmptyFixtureState();
    state.instances[0] = createFixtureState(NOW).instances[0]!;
    renderCockpit(state);
    fireEvent.click(screen.getByRole("button", { name: "Add provider" }));

    kimi = screen.getByRole("article", { name: "Kimi" });
    expect(within(kimi).queryByText(connectionDisclosure)).not.toBeInTheDocument();
    expect(within(kimi).getByRole("link", { name: "How Kimi connects" })).toHaveAttribute(
      "href",
      "https://get-ai-limits.com/connections/#kimi",
    );
    expect(
      within(kimi).getByRole("link", { name: "How Kimi connects" }),
    ).toHaveAccessibleDescription(new RegExp(connectionDisclosure));
  });

  it("renders connected quota pace and credits", () => {
    renderCockpit();

    expect(screen.getAllByText("ChatGPT")[0]).toBeVisible();
    expect(screen.getAllByText("72% used")[0]).toBeVisible();
    expect(screen.getAllByText("5 / 7 days elapsed")[0]).toBeVisible();
    expect(screen.getByText("$8.20 / $20.00 spent")).toBeVisible();
    expect(screen.queryByText("Antigravity")).not.toBeInTheDocument();
  });

  it("renders the approved compact Overview anatomy on production data", () => {
    render(
      <Cockpit
        state={createFixtureState(NOW)}
        now={NOW}
        refreshAnnouncement="Updated 4 providers."
        refreshAnnouncementId={1}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
      />,
    );
    expandAll();

    const overview = screen.getByRole("region", { name: "Overview" });
    const appHeader = document.querySelector<HTMLElement>(".app-header");
    expect(appHeader).not.toBeNull();
    expect(appHeader).toHaveClass("app-header");
    expect(appHeader).toHaveClass("app-header--compact");
    expect(
      screen.queryByRole("heading", { level: 1, name: "AI Limits" }),
    ).not.toBeInTheDocument();
    expect(
      within(appHeader as HTMLElement).getByRole("radiogroup", {
        name: "Show used or left",
      }),
    ).toBeVisible();
    expect(
      within(appHeader as HTMLElement).getByText(
        "Last refresh just now · 7 providers",
      ),
    ).toBeVisible();
    expect(screen.queryAllByRole("heading", { level: 1 })).toHaveLength(0);
    expect(screen.getByRole("status")).toHaveTextContent("Updated 4 providers.");

    const chatGpt = within(overview).getByRole("article", { name: "ChatGPT" });
    // A fresh read is the row's ordinary state, so the body does not repeat it.
    expect(within(chatGpt).queryByText("Updated just now")).not.toBeInTheDocument();
    expect(
      within(chatGpt).getByRole("button", { name: "Open ChatGPT details" }),
    ).toBeVisible();
    const providerRefresh = within(chatGpt).getByRole("button", {
      name: "Refresh ChatGPT",
    });
    expect(providerRefresh).toHaveTextContent("");
    expect(
      within(chatGpt).getByRole("button", {
        name: "Open ChatGPT history for Weekly messages",
      }),
    ).toBeVisible();
    expect(within(chatGpt).getAllByRole("meter")).toHaveLength(4);
    expect(chatGpt.querySelector(".history-disclosure")).not.toBeInTheDocument();
    expect(
      within(chatGpt).queryByRole("button", { name: /^Refresh$/ }),
    ).not.toBeInTheDocument();

    const addProvider = within(overview).getByRole("button", {
      name: "Add provider",
    });
    expect(addProvider).toHaveClass("add-provider-action");
    expect(within(overview).queryByRole("heading", { name: "Built in the open" })).not.toBeInTheDocument();
    expect(within(overview).queryByRole("link", { name: "View source" })).not.toBeInTheDocument();
    const settings = within(appHeader as HTMLElement).getByRole("button", {
      name: "Settings",
    });
    expect(settings).toHaveAccessibleName("Settings");
    expect(
      settings.querySelector("path")?.getAttribute("d")?.trim(),
    ).toMatch(/[zZ]$/);
    expect(
      within(appHeader as HTMLElement)
        .getByRole("radio", { name: "Used" })
        .querySelector(".segmented-control__option"),
    ).not.toBeNull();
    expect(settings.querySelector(".control-surface")).not.toBeNull();
  });

  it("dismisses only the visible Overview refresh summary", () => {
    const state = createFixtureState(NOW);
    const onRefresh = vi.fn();
    const view = render(
      <Cockpit
        state={state}
        now={NOW}
        refreshAnnouncement="Updated 4 providers."
        refreshAnnouncementId={11}
        onDisplayModeChange={vi.fn()}
        onRefresh={onRefresh}
        onConnectProvider={vi.fn()}
      />,
    );
    expandAll();

    const dismiss = screen.getByRole("button", {
      name: "Dismiss refresh summary",
    });
    expect(dismiss).toBeVisible();
    expect(dismiss).toHaveTextContent("×");
    fireEvent.click(dismiss);

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.getByRole("article", { name: "ChatGPT" })).toBeVisible();
    expect(state.instances).toHaveLength(7);
    expect(onRefresh).not.toHaveBeenCalled();

    view.rerender(
      <Cockpit
        state={state}
        now={NOW}
        refreshAnnouncement="Updated 7 providers."
        refreshAnnouncementId={12}
        onDisplayModeChange={vi.fn()}
        onRefresh={onRefresh}
        onConnectProvider={vi.fn()}
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "Updated 7 providers.",
    );
  });

  it("formats the known ChatGPT plan value at the display boundary", () => {
    const state = createFixtureState(NOW);
    state.instances[0]!.snapshot!.planLabel = "plus";

    renderCockpit(state);

    const chatGpt = within(screen.getByRole("article", { name: "ChatGPT" }));
    expect(chatGpt.getByText("Plus")).toBeVisible();
    expect(chatGpt.queryByText("plus")).not.toBeInTheDocument();
  });

  it("formats known Cursor and ElevenLabs plan values at the display boundary", () => {
    const state = createFixtureState(NOW);
    const cursor = state.instances.find(
      (instance) => instance.providerKind === "cursor",
    )!;
    const elevenLabs = state.instances.find(
      (instance) => instance.providerKind === "elevenlabs",
    )!;
    cursor.snapshot!.planLabel = "ultra";
    elevenLabs.snapshot!.planLabel = "free";

    renderCockpit(state);

    expect(
      within(screen.getByRole("article", { name: "Cursor" })).getByText("Ultra"),
    ).toBeVisible();
    expect(
      within(screen.getByRole("article", { name: "ElevenLabs" })).getByText("Free"),
    ).toBeVisible();
  });

  it("formats known plan values in Settings", () => {
    const state = createFixtureState(NOW);
    const elevenLabs = state.instances.find(
      (instance) => instance.providerKind === "elevenlabs",
    )!;
    elevenLabs.snapshot!.planLabel = "free";

    renderCockpit(state);
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));

    const row = screen.getByRole("button", { name: "Open ElevenLabs" }).closest("li")!;
    expect(within(row).getByText("Free")).toBeVisible();
    expect(within(row).queryByText("free")).not.toBeInTheDocument();
  });

  it("preserves an unknown provider plan label", () => {
    const state = createFixtureState(NOW);
    const newApi = state.instances.find(
      (instance) => instance.providerKind === "newapi",
    )!;
    newApi.snapshot!.planLabel = "iCloud Partner";

    renderCockpit(state);

    expect(
      within(
        screen.getByRole("article", { name: "New API Demo relay A" }),
      ).getByText("iCloud Partner"),
    ).toBeVisible();
  });

  it("describes pace deltas as over or under pace", () => {
    const state = createFixtureState(NOW);
    const weekly = state.instances[0]!.snapshot!.metrics.find(
      (metric) => metric.type === "quota" && metric.id === "weekly",
    );
    if (!weekly || weekly.type !== "quota") {
      throw new Error("Expected the weekly quota fixture.");
    }
    weekly.usedRatio = 0.5;

    renderCockpit(state);

    expect(screen.getByText("12 pts over pace")).toBeVisible();
    expect(screen.getByText("21 pts under pace")).toBeVisible();
    expect(screen.queryByText(/points? ahead|points? behind/)).not.toBeInTheDocument();
  });

  it("shows the most recent finished attempt in the idle header", () => {
    const state = createFixtureState(NOW);
    state.instances.forEach((provider) => {
      provider.snapshot!.fetchedAt = NOW - 10 * 60 * 1_000;
    });
    state.instances[1]!.lastAttempt = {
      trigger: "scheduled",
      startedAt: NOW - 3 * 60 * 1_000 - 2_000,
      finishedAt: NOW - 3 * 60 * 1_000,
      outcome: { kind: "success" },
    };

    renderCockpit(state);

    expect(
      screen.getByText("Last refresh 3 minutes ago · 7 providers"),
    ).toBeVisible();
  });

  it("keeps counter and balance values unchanged in Used and Left modes", () => {
    const state = createFixtureState(NOW);
    state.instances[0]!.snapshot!.metrics.push(
      {
        type: "counter",
        id: "extra-usage",
        label: "Extra usage",
        scope: "product",
        semantic: "spent",
        unit: "USD",
        value: 12.5,
      },
      {
        type: "balance",
        id: "credits",
        label: "Credits",
        scope: "product",
        unit: "credits",
        value: 414,
      },
    );
    const view = render(
      <Cockpit
        state={state}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
      />,
    );
    expandAll();

    expect(screen.getByText("$12.50 spent")).toBeVisible();
    expect(screen.getByText("414 credits remaining")).toBeVisible();

    view.rerender(
      <Cockpit
        state={{
          ...state,
          preferences: { ...state.preferences, displayMode: "left" },
        }}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
      />,
    );
    expect(screen.getByText("$12.50 spent")).toBeVisible();
    expect(screen.getByText("414 credits remaining")).toBeVisible();
  });

  it("requests left mode and renders the complementary percentage", () => {
    const onDisplayModeChange = vi.fn();
    const state = createFixtureState(NOW);
    const view = render(
      <Cockpit
        state={state}
        now={NOW}
        onDisplayModeChange={onDisplayModeChange}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
      />,
    );
    expandAll();

    const weekly = within(
      within(screen.getByRole("article", { name: "ChatGPT" })).getByRole(
        "group",
        { name: "Weekly messages" },
      ),
    );
    const pace = weekly.getByText(/pts (over|under) pace|On pace/).textContent;

    expect(
      weekly.getByRole("meter", { name: "Weekly messages time elapsed" }),
    ).toHaveAttribute("aria-valuenow", "71.4286");
    expect(weekly.getByText("5 / 7 days elapsed")).toBeVisible();

    const reset = weekly.getByText(/^Resets /);
    expect(reset.tagName).toBe("TIME");
    expect(reset).toHaveAttribute(
      "datetime",
      new Date(
        state.instances[0]!.snapshot!.metrics.find(
          (metric) => metric.type === "quota" && metric.id === "weekly",
        )!.cycle!.resetsAt!,
      ).toISOString(),
    );

    fireEvent.click(screen.getByRole("radio", { name: "Left" }));
    expect(onDisplayModeChange).toHaveBeenCalledWith("left");

    view.rerender(
      <Cockpit
        state={{
          ...state,
          preferences: { ...state.preferences, displayMode: "left" },
        }}
        now={NOW}
        onDisplayModeChange={onDisplayModeChange}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
      />,
    );

    expect(screen.getAllByText("28% left")[0]).toBeVisible();
    const remainingWeekly = within(
      within(screen.getByRole("article", { name: "ChatGPT" })).getByRole(
        "group",
        { name: "Weekly messages" },
      ),
    );
    expect(
      remainingWeekly.getByRole("meter", {
        name: "Weekly messages time remaining",
      }),
    ).toHaveAttribute("aria-valuenow", "28.5714");
    expect(remainingWeekly.getByText("2 / 7 days remaining")).toBeVisible();
    expect(remainingWeekly.getByText(pace!)).toBeVisible();
  });

  it("keeps the display selector with the global header actions", () => {
    renderCockpit();

    const header = document.querySelector<HTMLElement>(".app-header");
    expect(header).not.toBeNull();
    expect(
      within(header as HTMLElement).getByRole("radiogroup", {
        name: "Show used or left",
      }),
    ).toBeVisible();
    expect(screen.queryByText("Show")).not.toBeInTheDocument();
  });

  it("shows refresh progress inside the existing global action", () => {
    render(
      <Cockpit
        state={createFixtureState(NOW)}
        now={NOW}
        isRefreshing
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
      />,
    );
    expandAll();

    const refresh = screen.getByRole("button", { name: "Refreshing usage" });
    expect(refresh).toBeDisabled();
    expect(refresh).toHaveAttribute("aria-busy", "true");
    expect(refresh.querySelector("svg")).not.toBeNull();
    expect(screen.getByText("Refreshing providers…")).toBeVisible();
    expect(screen.getAllByText("72% used")[0]).toBeVisible();
  });

  it("omits the wall-time track when a window has no timing bounds", () => {
    const state = createFixtureState(NOW);
    const chatGpt = state.instances[0];

    if (!chatGpt?.snapshot) {
      throw new Error("Expected the ChatGPT fixture snapshot.");
    }

    const untimedState: AppViewState = {
      ...state,
      instances: [
        {
          ...chatGpt,
          snapshot: {
            ...chatGpt.snapshot,
            metrics: [
              {
                ...chatGpt.snapshot.metrics[0]!,
                cycle: undefined,
              },
            ],
          },
        },
      ],
    };

    renderCockpit(untimedState);

    const quotaGroup = screen.getByRole("group", { name: "5-hour messages" });
    expect(
      within(quotaGroup).getByRole("meter", {
        name: "5-hour messages quota used",
      }),
    ).toBeVisible();
    expect(
      within(quotaGroup).queryByRole("meter", {
        name: "5-hour messages time elapsed",
      }),
    ).not.toBeInTheDocument();
  });

  it("labels all icon actions for assistive technology", () => {
    renderCockpit();

    expect(screen.getByRole("button", { name: "Refresh usage" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Refresh ChatGPT" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Settings" })).toBeVisible();
  });

  it("dispatches session checks with the selected provider identity", () => {
    const onConnectProvider = vi.fn();
    render(
      <Cockpit
        state={createEmptyFixtureState()}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={onConnectProvider}
      />,
    );
    expandAll();

    const connect = screen.getByRole("button", { name: "Connect Claude" });
    expect(connect).toHaveTextContent("Connect");
    fireEvent.click(connect);
    expect(onConnectProvider).toHaveBeenCalledWith("claude");
  });

  it("renders a neutral not-connected state and disclosures before permission", () => {
    const state = createEmptyFixtureState();

    renderCockpit(state);

    const chatGpt = screen.getByRole("article", { name: "ChatGPT" });
    expect(
      screen.getByRole("button", { name: "Connect ChatGPT" }),
    ).toBeVisible();
    expect(within(chatGpt).queryByText(/Browser session/)).not.toBeInTheDocument();
    expect(
      within(chatGpt).getByRole("link", { name: "How ChatGPT connects" }),
    ).toHaveAccessibleDescription("Message limits, Credits");
    expect(
      within(screen.getByRole("article", { name: "Warp" }))
        .getByRole("link", { name: "How Warp connects" }),
    ).toHaveAccessibleDescription(
      /Warp keys can start runs billed to you\. Use a separate key with an expiry\./,
    );
  });

  it("removes redundant source and connection badges after collection", () => {
    const state = createFixtureState(NOW);
    state.instances[0]!.snapshot!.source = "web-session";

    renderCockpit(state);

    expect(screen.queryByText("Live")).not.toBeInTheDocument();
    expect(screen.queryByText("Connected")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Connect ChatGPT" }),
    ).not.toBeInTheDocument();
  });

  it("shows failed snapshot-free health in the padded empty state", () => {
    const state = createEmptyFixtureState();
    const { snapshot: _snapshot, ...chatGpt } = createFixtureState(NOW).instances[0]!;
    state.instances = [{ ...chatGpt, access: "granted" }];
    state.instances[0]!.lastAttempt = {
      trigger: "manual_provider",
      startedAt: NOW - 1_000,
      finishedAt: NOW,
      outcome: {
        kind: "failure",
        category: "signed_out",
        message: "secret-bearing persisted message",
      },
    };

    renderCockpit(state);

    const card = screen.getByRole("article", { name: "ChatGPT" });
    const emptyState = card.querySelector(".provider-card__empty");
    expect(emptyState).not.toBeNull();
    expect(
      within(emptyState as HTMLElement).getByText(
        "Sign in to the provider and try again.",
      ),
    ).toBeVisible();
    expect(screen.queryByText(/secret-bearing/)).not.toBeInTheDocument();
    expect(screen.queryByText("72% used")).not.toBeInTheDocument();
    expect(within(card).getByText("Needs attention")).toBeVisible();
    expect(within(card).queryByText("Current")).not.toBeInTheDocument();
  });

  it("marks data stale only after 35 minutes", () => {
    const state = createFixtureState(NOW);
    state.instances = [state.instances[0]!];
    state.instances[0]!.snapshot!.fetchedAt = NOW - 35 * 60 * 1_000;
    const view = render(
      <Cockpit
        state={state}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
      />,
    );
    expandAll();

    // One millisecond short of stale is still an ordinary read, so the body
    // does not repeat the freshness line the row already implies.
    expect(screen.queryByText("Updated 35 minutes ago")).not.toBeInTheDocument();
    expect(screen.queryByText(/Stale/)).not.toBeInTheDocument();

    view.rerender(
      <Cockpit
        state={state}
        now={NOW + 1}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
      />,
    );
    expandAll();
    expect(screen.getByText("Stale")).toBeVisible();
    expect(screen.getByText(/Stale · Updated 35 minutes ago/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Refresh ChatGPT" })).toHaveTextContent("");
  });

  it("keeps a fresh scheduled Kimi session deferral quiet", () => {
    const state = createFixtureState(NOW);
    state.instances = [state.instances[2]!];
    state.instances[0]!.snapshot!.fetchedAt = NOW - 34 * 60 * 1_000;
    state.instances[0]!.lastAttempt = {
      trigger: "scheduled",
      startedAt: NOW - 2_000,
      finishedAt: NOW - 1_000,
      outcome: { kind: "deferred", reason: "session_required" },
    };

    renderCockpit(state);

    expect(
      screen.queryByText(
        "Automatic refresh couldn't update Kimi. Manual Refresh may briefly open an inactive Kimi tab.",
      ),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Refresh Kimi" }),
    ).toBeVisible();
  });

  it("keeps a fresh scheduled temporary failure quiet but shows it once stale", () => {
    const state = createFixtureState(NOW);
    state.instances = [state.instances[0]!];
    state.instances[0]!.snapshot!.fetchedAt = NOW - 34 * 60 * 1_000;
    state.instances[0]!.lastAttempt = {
      trigger: "scheduled",
      startedAt: NOW - 2_000,
      finishedAt: NOW - 1_000,
      outcome: { kind: "failure", category: "temporary_error" },
    };

    const view = render(
      <Cockpit
        state={state}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
      />,
    );
    expandAll();
    expect(
      screen.queryByText(
        "AI Limits could not refresh this provider. Try again later.",
      ),
    ).not.toBeInTheDocument();

    view.rerender(
      <Cockpit
        state={state}
        now={NOW + 60_001}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
      />,
    );
    expect(
      screen.getByText(
        "AI Limits could not refresh this provider. Try again later.",
      ),
    ).toBeVisible();
  });

  it("offers provider-scoped refresh on every connected card", () => {
    const state = createFixtureState(NOW);
    const onRefreshProvider = vi.fn();
    render(
      <Cockpit
        state={state}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
        onRefreshProvider={onRefreshProvider}
      />,
    );
    expandAll();

    fireEvent.click(screen.getByRole("button", { name: "Refresh Claude" }));
    expect(onRefreshProvider).toHaveBeenCalledWith("claude");
    expect(
      screen.getByRole("button", { name: "Refresh ChatGPT" }),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Refresh Kimi" })).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Refresh Cursor" }),
    ).toBeVisible();
  });

  it("opens an accessible dedicated history screen from each connected card", () => {
    const state = createFixtureState(NOW);
    state.instances[0]!.history.push({
      observedAt: NOW - 15 * 60 * 1_000,
      metrics: [
        { type: "quota", metricId: "retired-window", usedRatio: 0.9 },
      ],
    });

    renderCockpit(state);

    expect(
      screen.getAllByRole("button", { name: /^Open .* history for / }),
    ).toHaveLength(12);
    const chatGpt = screen.getByRole("article", { name: "ChatGPT" });
    const historyButton = within(chatGpt).getByRole("button", {
      name: "Open ChatGPT history for 5-hour messages",
    });
    expect(
      within(chatGpt).queryByRole("img", {
        name: /ChatGPT .* usage history/,
      }),
    ).not.toBeInTheDocument();

    fireEvent.click(historyButton);

    expect(screen.queryByRole("article", { name: "ChatGPT" })).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Overview" }),
    ).toBeVisible();
    const windowSelect = windowCombobox();
    expect(windowSelect).toBeVisible();
    fireEvent.click(windowSelect);
    expect(
      screen.getAllByRole("option").map((option) => option.textContent),
    ).toEqual(["5-hour messages", "Weekly messages"]);
    expect(
      screen.queryByRole("option", {
        name: "retired-window",
      }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("group", {
        name: /ChatGPT 5-hour messages usage history/,
      }),
    ).toBeVisible();
  });

  it("says a first-use window has not started and never contradicts a known reset", () => {
    const state = createFixtureState(NOW);
    const chatGpt = state.instances.find((instance) => instance.providerKind === "chatgpt")!;
    chatGpt.snapshot!.metrics = chatGpt.snapshot!.metrics.map((metric) =>
      metric.type !== "quota"
        ? metric
        : metric.id === "five-hour"
          ? { ...metric, usedRatio: 0, cycle: { cadence: "rolling" } }
          : { ...metric, usedRatio: 0.03, cycle: { cadence: "rolling", resetsAt: NOW + 2 * 24 * 60 * 60 * 1_000 } },
    );
    chatGpt.history = [];
    render(
      <Cockpit
        state={state}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
      />,
    );
    expandAll();

    const card = within(screen.getByRole("article", { name: "ChatGPT" }));
    const fiveHour = within(card.getByRole("group", { name: /5-hour/ }));
    expect(fiveHour.getByText("Starts at first use")).toBeVisible();
    expect(fiveHour.queryByText("No reset timing")).not.toBeInTheDocument();

    const weekly = within(card.getByRole("group", { name: /Weekly/ }));
    expect(weekly.getByText(/^Resets /)).toBeVisible();
    expect(weekly.queryByText("No reset timing")).not.toBeInTheDocument();
    expect(weekly.queryByText("Starts at first use")).not.toBeInTheDocument();
  });

  it("shows a past reset as an estimate on the overview and the current cycle", () => {
    const state = createFixtureState(NOW);
    const closedAt = NOW - 2 * 60 * 60 * 1_000;
    const kimi = state.instances.find((instance) => instance.providerKind === "kimi")!;
    const claude = state.instances.find((instance) => instance.providerKind === "claude")!;
    for (const instance of [kimi, claude]) {
      instance.snapshot!.metrics = instance.snapshot!.metrics.map((metric) =>
        metric.type === "quota"
          ? { ...metric, usedRatio: 0.3125, cycle: { ...metric.cycle, resetsAt: closedAt } }
          : metric,
      );
      instance.history = [];
    }
    const view = render(
      <Cockpit
        state={state}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
      />,
    );
    expandAll();

    const kimiCard = within(screen.getByRole("article", { name: "Kimi" }));
    const weekly = within(kimiCard.getByRole("group", { name: "7-day usage" }));
    expect(weekly.getByText("0% used")).toBeVisible();
    expect(weekly.getByText(/Reset .* · waiting for a new reading/)).toBeVisible();
    expect(weekly.getByText("Waiting for a new reading")).toBeVisible();
    expect(weekly.getByText(/^Resets /)).toBeVisible();
    expect(weekly.queryByText("No reset timing")).not.toBeInTheDocument();
    expect(weekly.queryByText("Pace unavailable")).not.toBeInTheDocument();
    expect(weekly.queryByText("31.25% used")).not.toBeInTheDocument();

    const fiveHour = within(kimiCard.getByRole("group", { name: "5-hour usage" }));
    expect(fiveHour.getByText("0% used")).toBeVisible();
    expect(fiveHour.getByText(/Reset .* · waiting for a new reading/)).toBeVisible();
    expect(fiveHour.getByText(/^Resets /)).toBeVisible();
    expect(fiveHour.queryByText("No reset timing")).not.toBeInTheDocument();

    const claudeCard = within(screen.getByRole("article", { name: "Claude" }));
    const claudeWeekly = within(claudeCard.getByRole("group", { name: /Weekly/ }));
    expect(claudeWeekly.getByText("0% used")).toBeVisible();
    expect(claudeWeekly.getByText(/Reset .* · waiting for a new reading/)).toBeVisible();
    expect(claudeWeekly.getByText(/^Resets /)).toBeVisible();

    fireEvent.click(kimiCard.getByRole("button", { name: "Open Kimi history for 7-day usage" }));
    const cycle = within(screen.getByRole("region", { name: "Current cycle" }));
    expect(cycle.getByText("0% used")).toBeVisible();
    expect(cycle.getByText(/Reset .* · waiting for a new reading/)).toBeVisible();
    expect(cycle.getByText("Waiting for a new reading")).toBeVisible();
    expect(cycle.getByText(/^Resets /)).toBeVisible();
    expect(cycle.queryByText("No reset timing")).not.toBeInTheDocument();

    view.rerender(
      <Cockpit
        state={{ ...state, preferences: { ...state.preferences, displayMode: "left" } }}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
      />,
    );
    expect(within(screen.getByRole("region", { name: "Current cycle" })).getByText("100% left")).toBeVisible();
  });

  it("does not offer history without both provider access and a current snapshot", () => {
    const disconnected = createFixtureState(NOW);
    disconnected.instances = [
      { ...disconnected.instances[0]!, access: "required" },
    ];
    const firstView = render(
      <Cockpit
        state={disconnected}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
      />,
    );
    expandAll();

    expect(
      screen.queryByRole("button", { name: /^Open ChatGPT history/ }),
    ).not.toBeInTheDocument();

    const snapshotFree = createEmptyFixtureState();
    const { snapshot: _snapshot, ...chatGpt } = createFixtureState(NOW).instances[0]!;
    snapshotFree.instances = [{ ...chatGpt, access: "granted" }];
    firstView.rerender(
      <Cockpit
        state={snapshotFree}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
      />,
    );

    expect(
      screen.queryByRole("button", { name: /^Open ChatGPT history/ }),
    ).not.toBeInTheDocument();

    expandOverview("ChatGPT");
    fireEvent.click(
      screen.getByRole("button", { name: "Open ChatGPT details" }),
    );
    expect(
      screen.queryByRole("button", { name: /^Open ChatGPT history/ }),
    ).not.toBeInTheDocument();
  });

  it.each([
    ["stale", true],
    ["empty", false],
  ])("offers a manual Kimi refresh for a %s scheduled deferral", (_label, hasSnapshot) => {
    const source = createFixtureState(NOW).instances[2]!;
    const provider = {
      ...source,
      ...(hasSnapshot
        ? {
            snapshot: {
              ...source.snapshot!,
              fetchedAt: NOW - 36 * 60 * 1_000,
            },
          }
        : { snapshot: undefined }),
      lastAttempt: {
        trigger: "scheduled" as const,
        startedAt: NOW - 2_000,
        finishedAt: NOW - 1_000,
        outcome: { kind: "deferred" as const, reason: "session_required" as const },
      },
    };
    const state: AppViewState = {
      ...createEmptyFixtureState(),
      instances: [provider],
    };
    const onRefreshProvider = vi.fn();

    render(
      <Cockpit
        state={state}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
        onRefreshProvider={onRefreshProvider}
      />,
    );
    expandAll();

    expect(
      screen.getByText(
        "Automatic refresh couldn't update Kimi. Manual Refresh may briefly open an inactive Kimi tab.",
      ),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Refresh Kimi" }));
    expect(onRefreshProvider).toHaveBeenCalledWith("kimi");
  });

  it("hides only an active provider's refresh without hiding usage", () => {
    const state = createFixtureState(NOW);
    state.instances = [state.instances[0]!, state.instances[2]!];

    render(
      <Cockpit
        state={state}
        now={NOW}
        providerOperations={{ kimi: "waiting_for_session" }}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
      />,
    );
    expandAll();

    const waiting = screen.getByText("Waiting for Kimi…");
    expect(waiting).toBeVisible();
    expect(waiting.closest(".status-chip")).toHaveClass(
      "status-chip--attention",
    );
    expect(screen.getAllByText("55% used")[0]).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Refresh Kimi" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Refresh ChatGPT" }),
    ).toBeVisible();
  });

  it("disables Connect while that provider operation is active", () => {
    const state = createEmptyFixtureState();

    render(
      <Cockpit
        state={state}
        now={NOW}
        providerOperations={{ chatgpt: "fetching" }}
        onDisplayModeChange={() => undefined}
        onRefresh={() => undefined}
        onConnectProvider={() => undefined}
      />,
    );
    expandAll();

    expect(
      screen.getByRole("button", { name: "Connect ChatGPT" }),
    ).toBeDisabled();
  });

  it("opens and closes a labelled in-panel provider manager", () => {
    renderCockpit();

    const settings = screen.getByRole("button", { name: "Settings" });
    fireEvent.click(settings);

    const panel = screen.getByRole("region", { name: "Provider settings" });
    expect(panel).toBeVisible();
    expect(
      screen.queryByRole("heading", { level: 2, name: "Overview" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "Overview" }),
    ).not.toBeInTheDocument();
    fireEvent.click(within(panel).getByRole("button", { name: "Overview" }));
    expect(screen.queryByRole("region", { name: "Provider settings" })).not.toBeInTheDocument();
    const remountedSettings = screen.getByRole("button", { name: "Settings" });
    expect(remountedSettings).not.toBe(settings);
    expect(remountedSettings).toHaveFocus();
  });

  it("omits a permission-required Cursor from the Settings provider list", () => {
    const state = createFixtureState(NOW);
    state.instances = state.instances.map((instance) =>
      instance.providerKind === "cursor"
        ? { ...instance, access: "required" }
        : instance,
    );
    const cursorBefore = structuredClone(
      state.instances.find((instance) => instance.providerKind === "cursor"),
    );
    const onConnectProvider = vi.fn();
    render(
      <Cockpit
        state={state}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={onConnectProvider}
      />,
    );
    expandAll();

    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    expect(
      screen.queryByRole("button", { name: "Open Cursor" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Reconnect Cursor" }),
    ).not.toBeInTheDocument();
    expect(onConnectProvider).not.toHaveBeenCalled();
    expect(
      state.instances.find((instance) => instance.providerKind === "cursor"),
    ).toEqual(cursorBefore);
  });

  it("offers Reconnect on a saved-sign-in card whose account the browser isn't on", () => {
    const state = createFixtureState(NOW);
    state.providers = state.providers.map((provider) =>
      provider.providerKind === "cursor"
        ? { ...provider, cardinality: "multiple", savedSignIns: true }
        : provider,
    );
    const cursor = state.instances.find((instance) => instance.providerKind === "cursor")!;
    const otherId = "cursor:33333333-3333-4333-8333-333333333333" as ProviderInstanceId;
    state.instances = [
      ...state.instances.map((instance) =>
        instance.id === cursor.id
          ? {
              ...instance,
              lastAttempt: {
                trigger: "scheduled" as const,
                startedAt: NOW - 2_000,
                finishedAt: NOW - 1_000,
                outcome: { kind: "failure" as const, category: "other_account" as const },
              },
            }
          : instance,
      ),
      { ...cursor, id: otherId, lastAttempt: undefined },
    ];
    const onConnectProvider = vi.fn();
    render(
      <Cockpit
        state={state}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={onConnectProvider}
      />,
    );
    expandAll();

    const reconnect = screen.getAllByRole("button", { name: /^Reconnect Cursor/ });
    expect(reconnect).toHaveLength(1);
    expect(reconnect[0]).toHaveTextContent("Reconnect");
    expect(reconnect[0]).toHaveClass("compact-row__repair");
    expect(reconnect[0]!.querySelector('[data-icon="refresh"]')).toBeNull();
    expect(reconnect[0]).toHaveAttribute("data-focus-key", `overview-reconnect-${cursor.id}`);
    fireEvent.click(reconnect[0]!);
    expect(onConnectProvider).toHaveBeenCalledWith("cursor", cursor.id);

    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    expect(
      screen.queryByRole("button", { name: /^Reconnect Cursor/ }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open Cursor" })).toBeVisible();
  });

  it("says a signed-out saved-sign-in card's sign-in ended and offers Reconnect", () => {
    const state = createFixtureState(NOW);
    state.providers = state.providers.map((provider) =>
      provider.providerKind === "cursor"
        ? { ...provider, cardinality: "multiple", savedSignIns: true }
        : provider,
    );
    const cursor = state.instances.find((instance) => instance.providerKind === "cursor")!;
    state.instances = [
      ...state.instances.map((instance) =>
        instance.id === cursor.id
          ? {
              ...instance,
              savedSignIn: true as const,
              lastAttempt: {
                trigger: "manual_provider" as const,
                startedAt: NOW - 2_000,
                finishedAt: NOW - 1_000,
                outcome: { kind: "failure" as const, category: "signed_out" as const },
              },
            }
          : instance,
      ),
      {
        ...cursor,
        id: "cursor:44444444-4444-4444-8444-444444444444" as ProviderInstanceId,
        lastAttempt: undefined,
      },
    ];
    render(
      <Cockpit
        state={state}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
      />,
    );
    const reconnect = screen.getByRole("button", { name: /^Reconnect Cursor/ });
    expect(reconnect).toHaveTextContent("Reconnect");
    expect(reconnect).toHaveClass("compact-row__repair");
    expandAll();

    expect(screen.getByText("The saved sign-in ended.")).toBeVisible();
    expect(screen.queryByText("Sign in to the provider and try again.")).not.toBeInTheDocument();
    expect(screen.queryByText(/Log out on the site ends it/)).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^Reconnect Cursor/ })).toHaveLength(1);
  });

  it("does not say a sign-in ended when the signed-out card has no saved copy", () => {
    const state = createFixtureState(NOW);
    state.providers = state.providers.map((provider) =>
      provider.providerKind === "cursor"
        ? { ...provider, cardinality: "multiple", savedSignIns: true }
        : provider,
    );
    const cursor = state.instances.find((instance) => instance.providerKind === "cursor")!;
    state.instances = [
      ...state.instances.map((instance) =>
        instance.id === cursor.id
          ? {
              ...instance,
              lastAttempt: {
                trigger: "manual_provider" as const,
                startedAt: NOW - 2_000,
                finishedAt: NOW - 1_000,
                outcome: { kind: "failure" as const, category: "signed_out" as const },
              },
            }
          : instance,
      ),
      {
        ...cursor,
        id: "cursor:44444444-4444-4444-8444-444444444444" as ProviderInstanceId,
        lastAttempt: undefined,
      },
    ];
    render(
      <Cockpit
        state={state}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
      />,
    );
    expandAll();

    expect(screen.getByText("No saved sign-in.")).toBeVisible();
    expect(screen.queryByText("The saved sign-in ended.")).not.toBeInTheDocument();
  });

  it("tags each account's recorded read source on the provider page only", () => {
    const state = createFixtureState(NOW);
    const cursor = state.instances.find((instance) => instance.providerKind === "cursor")!;
    const savedId = "cursor:55555555-5555-4555-8555-555555555555" as ProviderInstanceId;
    const absentId = "cursor:66666666-6666-4666-8666-666666666666" as ProviderInstanceId;
    state.instances = [
      ...state.instances.map((instance) =>
        instance.id === cursor.id ? { ...instance, readSource: "browser" as const } : instance,
      ),
      { ...cursor, id: savedId, userLabel: "Cursor saved", readSource: "saved" as const },
      { ...cursor, id: absentId, userLabel: "Cursor new", readSource: undefined },
    ];

    renderCockpit(state);

    expect(screen.queryByText("In this browser")).not.toBeInTheDocument();
    expect(screen.queryByText("Saved sign-in")).not.toBeInTheDocument();

    expandOverview(/^Expand Cursor/);
    fireEvent.click(screen.getAllByRole("button", { name: /^Open Cursor.*details$/ })[0]!);

    const browserAccount = screen.getByRole("article", { name: "Cursor" });
    const savedAccount = screen.getByRole("article", { name: "Cursor saved" });
    const absentAccount = screen.getByRole("article", { name: "Cursor new" });
    expect(within(browserAccount).getByText("In this browser")).toBeVisible();
    expect(within(browserAccount).queryByText("Saved sign-in")).not.toBeInTheDocument();
    expect(within(savedAccount).getByText("Saved sign-in")).toBeVisible();
    expect(within(savedAccount).queryByText("In this browser")).not.toBeInTheDocument();
    expect(within(absentAccount).queryByText("In this browser")).not.toBeInTheDocument();
    expect(within(absentAccount).queryByText("Saved sign-in")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Overview" }));
    expect(screen.queryByText("In this browser")).not.toBeInTheDocument();
    expect(screen.queryByText("Saved sign-in")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    expect(screen.queryByText("In this browser")).not.toBeInTheDocument();
    expect(screen.queryByText("Saved sign-in")).not.toBeInTheDocument();
  });

  it("labels Manage sign-in again with a one-line reason and keeps the handler", () => {
    const state = createFixtureState(NOW);
    state.providers = state.providers.map((provider) =>
      provider.providerKind === "cursor"
        ? { ...provider, cardinality: "multiple", savedSignIns: true }
        : provider,
    );
    const cursor = state.instances.find((instance) => instance.providerKind === "cursor")!;
    const replacedId = cursor.id;
    const endedId = "cursor:77777777-7777-4777-8777-777777777777" as ProviderInstanceId;
    const failure = (
      category: "other_account" | "signed_out",
    ): ProviderInstanceView["lastAttempt"] => ({
      trigger: "scheduled",
      startedAt: NOW - 2_000,
      finishedAt: NOW - 1_000,
      outcome: { kind: "failure", category },
    });
    state.instances = [
      ...state.instances.map((instance) =>
        instance.id === replacedId
          ? { ...instance, readSource: "browser" as const, lastAttempt: failure("other_account") }
          : instance,
      ),
      {
        ...cursor,
        id: endedId,
        userLabel: "Cursor ended",
        readSource: "saved" as const,
        lastAttempt: failure("signed_out"),
      },
    ];
    const onConnectProvider = vi.fn();
    render(
      <Cockpit
        state={state}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={onConnectProvider}
      />,
    );
    expandAll();

    expandOverview(/^Expand Cursor/);
    fireEvent.click(screen.getAllByRole("button", { name: /^Open Cursor.*details$/ })[0]!);
    const page = screen.getByRole("region", { name: "Cursor detail" });
    const manage = within(page).getByRole("region", { name: "Manage" });
    const replaced = within(manage).getByRole("button", {
      name: "Sign in to Cursor again",
    });
    const ended = within(manage).getByRole("button", {
      name: "Sign in to Cursor ended again",
    });
    expect(replaced).toBeVisible();
    expect(replaced).not.toHaveClass("icon-button");
    expect(within(manage).getByText("The browser is signed in to a different account.")).toBeVisible();
    expect(within(manage).getByText("The saved sign-in ended.")).toBeVisible();
    expect(within(manage).queryByText(/cookie/i)).not.toBeInTheDocument();
    expect(within(page).queryByRole("button", { name: /^Reconnect/ })).not.toBeInTheDocument();

    const refresh = within(page).getByRole("button", { name: "Refresh Cursor" });
    expect(refresh).not.toBe(replaced);
    expect(refresh).toHaveClass("icon-button");

    fireEvent.click(replaced);
    expect(onConnectProvider).toHaveBeenCalledWith("cursor", replacedId);
    replaced.focus();
    expect(replaced).toHaveFocus();
    fireEvent.click(ended);
    expect(onConnectProvider).toHaveBeenCalledWith("cursor", endedId);
  });

  it("shows a saved sign-in end count in Manage only when it is not zero", () => {
    const state = createFixtureState(NOW);
    const cursor = state.instances.find((instance) => instance.providerKind === "cursor")!;
    const countedId = "cursor:88888888-8888-4888-8888-888888888888" as ProviderInstanceId;
    state.instances = [
      ...state.instances,
      { ...cursor, id: countedId, userLabel: "Cursor counted", savedSignInEnds: 3 },
    ];

    renderCockpit(state);
    expect(screen.queryByText(/Saved sign-in ended/)).not.toBeInTheDocument();

    expandOverview(/^Expand Cursor/);
    fireEvent.click(screen.getAllByRole("button", { name: /^Open Cursor.*details$/ })[0]!);
    const manage = within(screen.getByRole("region", { name: "Cursor detail" })).getByRole(
      "region",
      { name: "Manage" },
    );
    const line = within(manage).getByRole("status", {
      name: "Saved sign-in ended 3 times in 30 days",
    });
    expect(line).toBeVisible();
    expect(line.tagName).toBe("P");
    expect(line).toHaveTextContent("Saved sign-in ended 3 times in 30 days");
    expect(within(manage).getAllByText(/Saved sign-in ended \d/)).toHaveLength(1);

    const quiet = manage.querySelector(".provider-manage__ended");
    expect(quiet).toBe(line);
    const zeroRow = within(manage).getByRole("listitem", { name: "Cursor" });
    expect(zeroRow.querySelector(".provider-manage__ended")).toBeNull();
  });

  it("controls automatic refresh and opens a provider from its one-line row", () => {
    const onAutoRefreshChange = vi.fn();
    const onDisconnectProvider = vi.fn();
    render(
      <Cockpit
        state={createFixtureState(NOW)}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
        onAutoRefreshChange={onAutoRefreshChange}
        onDisconnectProvider={onDisconnectProvider}
      />,
    );
    expandAll();

    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    const autoRefresh = screen.getByRole("switch", { name: "Automatic refresh" });
    expect(autoRefresh).toBeChecked();
    expect(autoRefresh.closest(".settings-toggle__control")).not.toBeNull();
    expect(
      autoRefresh.parentElement?.querySelector(".settings-toggle__track"),
    ).not.toBeNull();
    fireEvent.click(autoRefresh);
    expect(onAutoRefreshChange).toHaveBeenCalledWith(false);

    const claudeRow = screen.getByRole("button", { name: "Open Claude" }).closest("li")!;
    expect(
      claudeRow.querySelector('img[src="/provider-marks/claude.svg"]'),
    ).not.toBeNull();
    expect(claudeRow).toHaveTextContent("Claude");
    expect(claudeRow).toHaveTextContent("Max");
    expect(claudeRow).not.toHaveTextContent(/refreshes about every 15 minutes/);
    expect(claudeRow.querySelector(".settings-provider-actions")).toBeNull();
    expect(claudeRow.querySelector(".status-chip__dot")).not.toBeNull();
    fireEvent.click(within(claudeRow).getByRole("button", { name: "Open Claude" }));
    expect(onDisconnectProvider).not.toHaveBeenCalled();
    expect(screen.getByRole("region", { name: "Manage" })).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Disconnect Claude" }),
    ).toBeVisible();
  });

  it("requires inline confirmation before deleting stored usage and disconnecting providers", () => {
    const onDeleteLocalData = vi.fn();
    render(
      <Cockpit
        state={createFixtureState(NOW)}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
        onDeleteLocalData={onDeleteLocalData}
      />,
    );
    expandAll();

    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    const deleteTrigger = screen.getByRole("button", { name: "Delete all local data" });
    expect(deleteTrigger.tagName).toBe("BUTTON");
    expect(deleteTrigger).toHaveAttribute("type", "button");
    expect(deleteTrigger).toHaveClass(
      "button",
      "button--danger-outline",
      "danger-zone__trigger",
    );
    expect(deleteTrigger.querySelector('[data-icon="trash"]')).not.toBeNull();
    expect(deleteTrigger.querySelector(".danger-zone__trigger-surface")).not.toBeNull();
    deleteTrigger.focus();
    fireEvent.click(deleteTrigger);

    expect(onDeleteLocalData).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "Confirm delete all local data" }),
    ).toHaveFocus();
    expect(
      screen.getByText("This can't be undone."),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Cancel delete all local data" }));
    expect(
      screen.queryByRole("button", { name: "Confirm delete all local data" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete all local data" })).toHaveFocus();

    fireEvent.click(screen.getByRole("button", { name: "Delete all local data" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm delete all local data" }));
    expect(onDeleteLocalData).toHaveBeenCalledTimes(1);
  });

  it("exposes safe community links and the secret warning on Settings, not Overview", () => {
    renderCockpit();

    const overview = screen.getByRole("region", { name: "Overview" });
    expect(within(overview).queryByRole("link", { name: "View source" })).not.toBeInTheDocument();
    expect(within(overview).queryByRole("heading", { name: "Built in the open" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    const repository = screen.getByRole("link", { name: "View source" });
    const issues = screen.getByRole("link", {
      name: "Share feedback",
    });
    expect(repository).toHaveAttribute("href", "https://github.com/get-ai-limits/ai-limits");
    expect(issues).toHaveAttribute("href", "https://github.com/get-ai-limits/ai-limits/issues");
    for (const link of [repository, issues]) {
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", expect.stringContaining("noopener"));
      expect(link).toHaveAttribute("rel", expect.stringContaining("noreferrer"));
    }
    expect(
      screen.getByText(
        "Don't paste cookies or keys in an issue.",
      ),
    ).toBeVisible();
    const footerMark = document.querySelector<HTMLImageElement>(
      '.open-source-footer img[src="/provider-marks/github.svg"]',
    );
    expect(footerMark).toHaveClass("open-source-footer__mark");
    expect(footerMark).not.toHaveClass("local-mark-tile", "mark-contrast-tile");

    expect(
      screen.getByRole("link", { name: "View source" }),
    ).toHaveAttribute("href", "https://github.com/get-ai-limits/ai-limits");
    expect(
      screen.getByRole("link", {
        name: "Share feedback",
      }),
    ).toHaveAttribute("href", "https://github.com/get-ai-limits/ai-limits/issues");
    expect(
      screen.getByText(
        "Don't paste cookies or keys in an issue.",
      ),
    ).toBeVisible();
  });

  it("renders local provider marks beside names with Provider Detail navigation", () => {
    renderCockpit();

    const chatGpt = screen.getByRole("article", { name: "ChatGPT" });
    const identity = chatGpt.querySelector(".compact-row__identity");
    expect(identity).not.toBeNull();
    expect(identity?.querySelector('img[src="/provider-marks/chatgpt.svg"]')).not.toBeNull();
    const localMarks = Array.from(
      document.querySelectorAll<HTMLImageElement>("img.provider-mark"),
    );
    // The compact row is the only identity. The expanded body does not add a second mark.
    expect(localMarks).toHaveLength(7);
    expect(
      localMarks.every((mark) => mark.classList.contains("provider-mark")),
    ).toBe(true);
    expect(
      localMarks.some((mark) => mark.classList.contains("local-mark-tile")),
    ).toBe(false);
    expect(
      localMarks.some((mark) => mark.classList.contains("mark-contrast-tile")),
    ).toBe(false);
    expect(within(chatGpt).queryByRole("link", { name: /detail/i })).not.toBeInTheDocument();
    expect(
      within(chatGpt).getByRole("button", { name: "Open ChatGPT details" }),
    ).toBeVisible();
  });
});
