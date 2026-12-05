import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import React, { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type {
  AppViewState,
  ProviderInstanceView,
} from "../../domain/public-protocol";
import { createEmptyFixtureState } from "../../providers/fixtures";
import { l10n } from "../../i18n/index";
import { installI18nLocale } from "../../test/i18n-harness";
import { withInstanceHidden, withInstanceOrder, withInstancePinned } from "./arrangement";
import { Cockpit } from "./Cockpit";

const NOW = Date.UTC(2026, 7, 7, 16);

afterEach(cleanup);

function instance(
  id: string,
  overrides: Partial<ProviderInstanceView> = {},
): ProviderInstanceView {
  return {
    id,
    providerKind: id.slice(0, id.indexOf(":")) as ProviderInstanceView["providerKind"],
    access: "granted",
    createdAt: NOW,
    history: [],
    ...overrides,
  };
}

function arrangedState(instances: ProviderInstanceView[]): AppViewState {
  return {
    preferences: { displayMode: "used", autoRefresh: true },
    providers: createEmptyFixtureState().providers,
    instances,
  };
}

function renderArranged(instances: ProviderInstanceView[]) {
  const onReorderInstances = vi.fn();
  const onSetInstanceHidden = vi.fn();
  const view = render(
    <Cockpit
      state={arrangedState(instances)}
      now={NOW}
      onDisplayModeChange={vi.fn()}
      onRefresh={vi.fn()}
      onConnectProvider={vi.fn()}
      onReorderInstances={onReorderInstances}
      onSetInstanceHidden={onSetInstanceHidden}
    />,
  );
  return { ...view, onReorderInstances, onSetInstanceHidden };
}

function usedUpClaude(resetsAt = NOW + 2 * 60 * 60 * 1_000): Partial<ProviderInstanceView> {
  return {
    snapshot: {
      providerKind: "claude",
      source: "web-session",
      fetchedAt: NOW,
      metrics: [
        {
          type: "quota",
          id: "five-hour",
          label: "5-hour messages",
          scope: "general",
          usedRatio: 1,
          cycle: { cadence: "rolling", resetsAt },
        },
      ],
    },
  };
}

function pinTest() {
  const onSetInstancePinned = vi.fn();
  const instances = [
    instance("chatgpt:default"),
    instance("claude:default"),
  ];
  const view = render(
    <Cockpit
      state={arrangedState(instances)}
      now={NOW}
      onDisplayModeChange={vi.fn()}
      onRefresh={vi.fn()}
      onConnectProvider={vi.fn()}
      onSetInstancePinned={onSetInstancePinned}
    />,
  );

  fireEvent.click(screen.getByRole("button", { name: "Pin Claude" }));
  expect(onSetInstancePinned).toHaveBeenCalledWith("claude:default", true);

  view.rerender(
    <Cockpit
      state={arrangedState([
        instances[0]!,
        { ...instances[1]!, pinned: true },
      ])}
      now={NOW}
      onDisplayModeChange={vi.fn()}
      onRefresh={vi.fn()}
      onConnectProvider={vi.fn()}
      onSetInstancePinned={onSetInstancePinned}
    />,
  );

  const pinned = document.querySelector(".pinned-group")!;
  expect(within(pinned as HTMLElement).getByRole("button", { name: "Unpin Claude" })).toBeVisible();
  // A fresh pinned card does not repeat the row's ordinary freshness line.
  expect(within(pinned as HTMLElement).queryByText("Updated just now")).not.toBeInTheDocument();
  expect(overviewCardNames()).toEqual(["ChatGPT"]);
  const placeholder = screen.getByRole("button", { name: "Show pinned Claude" });
  expect(placeholder).toHaveTextContent("Claude · pinned");

  fireEvent.click(placeholder);
  expect(document.activeElement?.id).toBe("pinned-card-claude-default");

  fireEvent.click(screen.getByRole("button", { name: "Unpin Claude" }));
  expect(onSetInstancePinned).toHaveBeenLastCalledWith("claude:default", false);
}

function overviewCardNames() {
  return screen
    .getAllByRole("button", { name: /^Expand / })
    .map((button) =>
      button.getAttribute("aria-label")?.replace(/^Expand /, ""),
    );
}

describe("provider arrangement", () => {
  it("pins a plan into a full card and leaves a placeholder that jumps to it", pinTest);

  it("keeps a pinned hidden account out of the Overview", () => {
    renderArranged([
      instance("chatgpt:default"),
      instance("claude:default", { hidden: true, pinned: true }),
    ]);
    expect(overviewCardNames()).toEqual(["ChatGPT"]);
    expect(document.querySelector(".pinned-group")).toBeNull();
    expect(screen.queryByRole("button", { name: /pinned/ })).not.toBeInTheDocument();
    expect(screen.getByText("1 hidden")).toBeInTheDocument();
  });

  it("keeps hidden providers off the Overview cards and offers to show them", () => {
    const { onSetInstanceHidden } = renderArranged([
      instance("chatgpt:default"),
      instance("claude:default", { hidden: true }),
      instance("kimi:default"),
    ]);

    expect(overviewCardNames()).toEqual(["ChatGPT", "Kimi"]);
    expect(screen.getByText("1 hidden")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Show Claude" }));
    expect(onSetInstanceHidden).toHaveBeenCalledWith("claude:default", false);
  });

  it("explains an all-hidden Overview and shows every provider again", () => {
    const { onSetInstanceHidden } = renderArranged([
      instance("chatgpt:default", { hidden: true }),
      instance("claude:default", { hidden: true }),
    ]);

    expect(
      screen.getByRole("heading", { name: "Every provider is hidden" }),
    ).toBeVisible();
    expect(
      screen.getByText(
        "They keep refreshing. Show them here or in Arrange or Manage.",
      ),
    ).toBeVisible();
    expect(screen.queryByText("2 hidden")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Show all" }));
    expect(onSetInstanceHidden.mock.calls).toEqual([
      ["chatgpt:default", false],
      ["claude:default", false],
    ]);
  });

  it("names Arrange and Manage, not Settings, in both locales", () => {
    expect(l10n.t("overview.allHiddenCopy")).toBe(
      "They keep refreshing. Show them here or in Arrange or Manage.",
    );
    expect(l10n.t("overview.allHiddenCopy")).not.toMatch(/Settings/);
    installI18nLocale("zh_CN");
    try {
      expect(l10n.t("overview.allHiddenCopy")).toBe(
        "它们会继续刷新。可在这里、排列或管理中重新显示。",
      );
      expect(l10n.t("overview.allHiddenCopy")).not.toMatch(/设置/);
    } finally {
      installI18nLocale("en");
    }
  });

  it("dims a used-up plan in place and replaces its bar with when it resets", () => {
    const resetsAt = NOW + 2 * 60 * 60 * 1_000;
    renderArranged([
      instance("chatgpt:default"),
      instance("claude:default", usedUpClaude(resetsAt)),
      instance("kimi:default", { hidden: true }),
    ]);

    expect(overviewCardNames()).toEqual(["ChatGPT", "Claude"]);
    expect(screen.getByText("1 hidden")).toBeInTheDocument();
    const claude = screen.getByRole("button", { name: /^Expand Claude/ }).closest("article")!;
    expect(claude).toHaveClass("compact-row--used-up");
    // A used-up row keeps the account and drops the plan label.
    expect(claude.querySelector(".compact-row__plan")).toBeNull();
    expect(claude).not.toHaveTextContent("Max");
    expect(within(claude).getByText(/^Resets /)).toBeVisible();
    expect(within(claude).queryByRole("meter")).toBeNull();
    expect(screen.getByRole("button", { name: "Show Kimi" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "View Claude" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /^Expand Claude/ }));
    fireEvent.click(screen.getByRole("button", { name: "Open Claude details" }));
    expect(
      screen.getByRole("heading", { level: 1, name: /Claude/ }),
    ).toBeVisible();
  });

  it("returns from a used-up plan to its card, not a hidden list", () => {
    renderArranged([
      instance("chatgpt:default"),
      instance("claude:default", usedUpClaude()),
    ]);
    fireEvent.click(screen.getByRole("button", { name: /^Expand Claude/ }));
    fireEvent.click(screen.getByRole("button", { name: "Open Claude details" }));
    fireEvent.click(screen.getByRole("button", { name: "Overview" }));

    const details = screen.getByRole("button", { name: /^Collapse Claude/ });
    expect(details.closest("details")).toBeNull();
    expect(details).toHaveFocus();
    expect(screen.queryByText(/hidden$/)).toBeNull();
  });

  it("keeps a failed refresh as a normal card", () => {
    renderArranged([
      instance("claude:default", {
        ...usedUpClaude(),
        lastAttempt: {
          trigger: "manual_provider",
          startedAt: NOW,
          finishedAt: NOW,
          outcome: { kind: "failure", category: "signed_out" },
        },
      }),
    ]);
    const claude = screen.getByRole("button", { name: /^Expand Claude/ }).closest("article")!;
    expect(claude).not.toHaveClass("compact-row--used-up");
    expect(overviewCardNames()).toEqual(["Claude"]);
  });

  it("keeps focus on a card that becomes used up", () => {
    const view = renderArranged([
      instance("chatgpt:default"),
      instance("claude:default"),
    ]);
    screen.getByRole("button", { name: /^Expand Claude/ }).focus();
    view.rerender(
      <Cockpit
        state={arrangedState([
          instance("chatgpt:default"),
          instance("claude:default", usedUpClaude()),
        ])}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: /^Expand Claude/ })).toHaveFocus();
    expect(screen.queryByText(/hidden$/)).toBeNull();
  });

  it("restores the bar once the used-up window resets", () => {
    renderArranged([instance("claude:default", usedUpClaude(NOW - 1))]);
    const claude = screen.getByRole("button", { name: /^Expand Claude/ }).closest("article")!;
    expect(claude).not.toHaveClass("compact-row--used-up");
    expect(within(claude).getByRole("img", { hidden: true })).toBeInTheDocument();
    expect(overviewCardNames()).toEqual(["Claude"]);
  });

  it("leaves every used-up plan on the Overview", () => {
    renderArranged([instance("claude:default", usedUpClaude())]);
    expect(
      screen.getByRole("button", { name: /^Expand Claude/ }).closest("article"),
    ).toHaveClass("compact-row--used-up");
    expect(screen.queryByRole("heading", { name: "Every plan is used up for now" })).toBeNull();
    expect(screen.queryByText(/hidden$/)).toBeNull();
  });

  it("does not offer a hide used-up setting", () => {
    renderArranged([instance("chatgpt:default")]);
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    expect(screen.queryByRole("switch", { name: "Hide used-up plans" })).toBeNull();
  });

  it("arranges connected providers by keyboard without moving ones awaiting reconnection", () => {
    const { onReorderInstances, onSetInstanceHidden } = renderArranged([
      instance("chatgpt:default"),
      instance("grok:default", { access: "required" }),
      instance("claude:default", { hidden: true }),
      instance("kimi:default"),
    ]);

    fireEvent.click(screen.getByRole("button", { name: "Arrange providers" }));
    const done = screen.getByRole("button", { name: "Done" });
    expect(done).toHaveFocus();

    expect(
      within(screen.getAllByRole("list")[0]!)
        .getAllByRole("listitem")
        .map((row) => row.textContent?.replace("Hidden", "").trim()),
    ).toEqual(["ChatGPT", "Claude", "Kimi"]);
    expect(
      screen.getByRole("switch", { name: "Show Claude on Overview" }),
    ).not.toBeChecked();

    fireEvent.keyDown(screen.getByRole("button", { name: "Move Kimi" }), {
      key: "ArrowUp",
    });
    expect(onReorderInstances).toHaveBeenLastCalledWith([
      "chatgpt:default",
      "grok:default",
      "kimi:default",
      "claude:default",
    ]);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Kimi moved to position 2 of 3.",
    );

    fireEvent.keyDown(screen.getByRole("button", { name: "Move Kimi" }), {
      key: "Home",
    });
    expect(onReorderInstances).toHaveBeenLastCalledWith([
      "kimi:default",
      "grok:default",
      "chatgpt:default",
      "claude:default",
    ]);

    fireEvent.click(screen.getByRole("switch", { name: "Show ChatGPT on Overview" }));
    expect(onSetInstanceHidden).toHaveBeenCalledWith("chatgpt:default", true);
    // A hidden row stays full contrast and says so, with the switch off.
    const hiddenRow = screen
      .getByRole("switch", { name: "Show Claude on Overview" })
      .closest(".arrange-row")!;
    expect(hiddenRow).toHaveTextContent("Hidden");
    expect(hiddenRow.querySelector(".arrange-row__hidden")).toHaveTextContent("Hidden");
    expect(getComputedStyle(hiddenRow).opacity).not.toBe("0.5");

    fireEvent.click(done);
    expect(screen.getByRole("button", { name: "Arrange providers" })).toHaveFocus();
  });

  it("drags a provider by its handle to the slot under the pointer", () => {
    const { onReorderInstances } = renderArranged([
      instance("chatgpt:default"),
      instance("claude:default"),
      instance("kimi:default"),
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Arrange providers" }));

    const rows = within(screen.getAllByRole("list")[0]!).getAllByRole("listitem");
    rows.forEach((row, index) => {
      vi.spyOn(row, "getBoundingClientRect").mockReturnValue({
        top: index * 50,
        height: 50,
        bottom: index * 50 + 50,
        left: 0,
        right: 300,
        width: 300,
        x: 0,
        y: index * 50,
        toJSON: () => ({}),
      });
    });

    const handle = screen.getByRole("button", { name: "Move ChatGPT" });
    fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientY: 25 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: 130 });
    expect(
      within(screen.getAllByRole("list")[0]!)
        .getAllByRole("listitem")
        .map((row) => row.textContent),
    ).toEqual(["Claude", "Kimi", "ChatGPT"]);
    expect(onReorderInstances).not.toHaveBeenCalled();

    fireEvent.pointerUp(window, { pointerId: 1, clientY: 130 });
    expect(onReorderInstances).toHaveBeenCalledWith([
      "claude:default",
      "kimi:default",
      "chatgpt:default",
    ]);
  });

  it("keeps a drag in step with providers that disconnect meanwhile", () => {
    const { onReorderInstances, rerender } = renderArranged([
      instance("chatgpt:default"),
      instance("claude:default"),
      instance("kimi:default"),
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Arrange providers" }));
    const handle = screen.getByRole("button", { name: "Move Kimi" });
    fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientY: 0 });

    rerender(
      <Cockpit
        state={arrangedState([instance("chatgpt:default"), instance("kimi:default")])}
        now={NOW}
        onDisplayModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onConnectProvider={vi.fn()}
        onReorderInstances={onReorderInstances}
      />,
    );
    expect(
      within(screen.getAllByRole("list")[0]!)
        .getAllByRole("listitem")
        .map((row) => row.textContent),
    ).toEqual(["ChatGPT", "Kimi"]);

    fireEvent.pointerMove(handle, { pointerId: 1, clientY: -10 });
    fireEvent.pointerUp(window, { pointerId: 1, clientY: -10 });
    expect(onReorderInstances).toHaveBeenCalledWith([
      "kimi:default",
      "chatgpt:default",
    ]);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Kimi moved to position 1 of 2.",
    );
  });

  it("drops a cancelled drag without saving", () => {
    const { onReorderInstances } = renderArranged([
      instance("chatgpt:default"),
      instance("claude:default"),
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Arrange providers" }));
    const handle = screen.getByRole("button", { name: "Move ChatGPT" });
    fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientY: 0 });
    fireEvent.pointerCancel(window, { pointerId: 1 });
    expect(onReorderInstances).not.toHaveBeenCalled();
  });

  it("does not move or hide providers from Settings", () => {
    const { onReorderInstances, onSetInstanceHidden } = renderArranged([
      instance("chatgpt:default"),
      instance("claude:default", { hidden: true }),
      instance("grok:default", { access: "required" }),
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));

    expect(
      screen.queryByRole("button", { name: /Move / }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("switch", { name: /Show .* on Overview/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Open Grok" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open ChatGPT" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Open Claude" })).toBeVisible();
    expect(onReorderInstances).not.toHaveBeenCalled();
    expect(onSetInstanceHidden).not.toHaveBeenCalled();
  });

  it("keeps keyboard focus on the handle as the row moves", () => {
    function Stateful() {
      const [state, setState] = useState(() =>
        arrangedState([
          instance("chatgpt:default"),
          instance("claude:default"),
          instance("kimi:default"),
        ]),
      );
      return (
        <Cockpit
          state={state}
          now={NOW}
          onDisplayModeChange={vi.fn()}
          onRefresh={vi.fn()}
          onConnectProvider={vi.fn()}
          onReorderInstances={(ids) =>
            setState((current) => withInstanceOrder(current, ids))
          }
        />
      );
    }
    render(<Stateful />);
    fireEvent.click(screen.getByRole("button", { name: "Arrange providers" }));
    const handle = screen.getByRole("button", { name: "Move ChatGPT" });
    handle.focus();

    fireEvent.keyDown(handle, { key: "ArrowDown" });
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });

    expect(screen.getByRole("button", { name: "Move ChatGPT" })).toHaveFocus();
    expect(
      within(screen.getAllByRole("list")[0]!)
        .getAllByRole("listitem")
        .map((row) => row.textContent),
    ).toEqual(["Claude", "Kimi", "ChatGPT"]);
  });

  it("moves focus to a provider's card after showing it", () => {
    function Stateful() {
      const [state, setState] = useState(() =>
        arrangedState([
          instance("chatgpt:default"),
          instance("claude:default", { hidden: true }),
        ]),
      );
      return (
        <Cockpit
          state={state}
          now={NOW}
          onDisplayModeChange={vi.fn()}
          onRefresh={vi.fn()}
          onConnectProvider={vi.fn()}
          onSetInstanceHidden={(id, hidden) =>
            setState((current) => withInstanceHidden(current, id, hidden))
          }
        />
      );
    }
    render(<Stateful />);
    fireEvent.click(screen.getByRole("button", { name: "Show Claude" }));
    expect(document.activeElement).toHaveAttribute(
      "data-focus-key",
      "overview-provider-claude:default",
    );
  });

  it("groups two accounts under one header and leaves a single account bare", () => {
    renderArranged([
      instance("chatgpt:11111111-1111-4111-8111-111111111111", {
        userLabel: "Work",
      }),
      instance("claude:default"),
      instance("chatgpt:22222222-2222-4222-8222-222222222222", {
        userLabel: "Personal",
        hidden: true,
      }),
      instance("chatgpt:33333333-3333-4333-8333-333333333333", {
        userLabel: "Relay",
        pinned: true,
      }),
    ]);

    expect(screen.getByRole("heading", { name: "ChatGPT · 2 accounts" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: /Claude/ })).toBeNull();
    expect(overviewCardNames()).toEqual(["ChatGPT Work", "Claude"]);
    expect(screen.getByRole("button", { name: "Show pinned ChatGPT · Relay" })).toHaveTextContent(
      "ChatGPT · Relay · pinned",
    );
    expect(document.querySelector(".pinned-group")).not.toBeNull();
    expect(screen.getByText("1 hidden")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Arrange providers" }));
    expect(screen.getByRole("button", { name: "Move ChatGPT" })).toBeVisible();
    expect(screen.getByText(/· 3 accounts/)).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Move ChatGPT · Personal" }),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Move Claude" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Move ChatGPT · Claude" })).toBeNull();
    expect(
      screen.getByRole("switch", { name: "Show Personal on Overview" }),
    ).not.toBeChecked();
    expect(
      screen.getByRole("switch", { name: "Show Relay on Overview" }),
    ).toBeChecked();
  });

  it("saves a whole-group move, then a within-group move, for interleaved accounts", () => {
    const a1 = "chatgpt:11111111-1111-4111-8111-111111111111";
    const b1 = "claude:default";
    const a2 = "chatgpt:22222222-2222-4222-8222-222222222222";
    function Stateful() {
      const [state, setState] = useState(() =>
        arrangedState([
          instance(a1, { userLabel: "Work" }),
          instance(b1),
          instance(a2, { userLabel: "Personal" }),
        ]),
      );
      return (
        <Cockpit
          state={state}
          now={NOW}
          onDisplayModeChange={vi.fn()}
          onRefresh={vi.fn()}
          onConnectProvider={vi.fn()}
          onReorderInstances={(ids) =>
            setState((current) => withInstanceOrder(current, ids))
          }
          onSetInstancePinned={(id, pinned) =>
            setState((current) => withInstancePinned(current, id, pinned))
          }
        />
      );
    }
    render(<Stateful />);

    expect(screen.getByRole("heading", { name: "ChatGPT · 2 accounts" })).toBeVisible();
    expect(overviewCardNames()).toEqual([
      "ChatGPT Work",
      "ChatGPT Personal",
      "Claude",
    ]);

    fireEvent.click(screen.getByRole("button", { name: "Arrange providers" }));
    const claude = screen.getByRole("button", { name: "Move Claude" });
    claude.focus();
    fireEvent.keyDown(claude, { key: "ArrowUp" });
    expect(screen.getByRole("status")).toHaveTextContent(
      "Claude moved to position 1 of 2.",
    );
    expect(screen.getByRole("button", { name: "Move Claude" })).toHaveFocus();

    const personal = screen.getByRole("button", {
      name: "Move ChatGPT · Personal",
    });
    personal.focus();
    fireEvent.keyDown(personal, { key: "ArrowUp" });
    expect(screen.getByRole("status")).toHaveTextContent(
      "ChatGPT · Personal moved to position 1 of 2.",
    );
    expect(personal).toHaveFocus();

    fireEvent.keyDown(personal, { key: "ArrowUp" });
    expect(screen.getByRole("status")).toHaveTextContent(
      "ChatGPT · Personal moved to position 1 of 2.",
    );

    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(overviewCardNames()).toEqual([
      "Claude",
      "ChatGPT Personal",
      "ChatGPT Work",
    ]);
  });

  it("names grouped moves in Chinese", () => {
    installI18nLocale("zh_CN");
    try {
      renderArranged([
        instance("chatgpt:11111111-1111-4111-8111-111111111111", {
          userLabel: "工作",
        }),
        instance("chatgpt:22222222-2222-4222-8222-222222222222", {
          userLabel: "个人",
        }),
      ]);
      expect(screen.getByRole("heading", { name: "ChatGPT · 2 个账号" })).toBeVisible();
      fireEvent.click(screen.getByRole("button", { name: "排列服务" }));
      expect(screen.getByText("拖动或按 ↑ ↓ 排列。账号仅可在同一服务内移动。")).toBeVisible();
      fireEvent.keyDown(screen.getByRole("button", { name: "移动 ChatGPT · 个人" }), {
        key: "ArrowUp",
      });
      expect(screen.getByRole("status")).toHaveTextContent(
        "ChatGPT · 个人 已移到第 1 位，共 2 位。",
      );
    } finally {
      installI18nLocale("en");
    }
  });
});
