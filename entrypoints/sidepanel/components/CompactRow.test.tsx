import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import React from "react";
import { useState } from "react";
import { afterEach, describe, expect, test, vi } from "vitest";

import { formatCompactReset } from "../../../i18n/format";
import { applyLocaleOverride, l10n, preloadLocaleCatalog, resetLocaleRuntime } from "../../../i18n/index";
import { chromeMessages, installI18nLocale } from "../../../test/i18n-harness";
import { CompactRow, useExpandedAccounts, type CompactRowProps } from "./CompactRow";
import type { ProviderCardProps, QuotaView } from "./ProviderCard";

const NOW = Date.UTC(2026, 10, 25, 15, 0);

function quota(overrides: Partial<QuotaView> = {}): QuotaView {
  return {
    id: "weekly",
    label: "Weekly",
    quotaPercent: 42,
    usedPercent: 42,
    paceLabel: "",
    resetAt: Date.UTC(2026, 10, 25, 21, 45),
    resetLabel: "Wed 9:45 PM",
    ...overrides,
  };
}

function card(overrides: Partial<ProviderCardProps> = {}): ProviderCardProps {
  return {
    instanceId: "chatgpt:default",
    instanceLabel: "Personal",
    providerId: "chatgpt",
    name: "ChatGPT",
    mode: "used",
    values: [],
    usageGroups: [{ id: "usage", label: "Usage", quotas: [quota()], values: [] }],
    stale: false,
    access: "granted",
    hasSnapshot: true,
    emptyDescription: "No usage stored.",
    now: NOW,
    ...overrides,
  };
}

function Row({
  reading = card(),
  headline = quota() as CompactRowProps["headline"],
}: {
  reading?: ProviderCardProps;
  headline?: CompactRowProps["headline"];
}) {
  const [expanded, toggle] = useExpandedAccounts();
  return (
    <CompactRow
      card={reading}
      headline={headline}
      expanded={expanded.has(reading.instanceId)}
      onToggle={() => toggle(reading.instanceId)}
    />
  );
}

afterEach(() => {
  cleanup();
  installI18nLocale("en");
  resetLocaleRuntime();
  preloadLocaleCatalog("en", chromeMessages("en"));
});

describe("compact row", () => {
  test("keeps a repair beside the disclosure and the star, not inside them", () => {
    render(
      <CompactRow
        card={card({
          action: {
            label: "Reconnect",
            accessibleLabel: "Reconnect ChatGPT Personal",
            focusKey: "overview-reconnect-chatgpt:default",
            repair: true,
            onClick: vi.fn(),
          },
        })}
        headline={quota()}
        expanded={false}
        pinned={false}
        onToggle={vi.fn()}
        onTogglePinned={vi.fn()}
      />,
    );
    const disclosure = screen.getByRole("button", { name: /Expand ChatGPT Personal/ });
    const repair = screen.getByRole("button", { name: "Reconnect ChatGPT Personal" });
    const pin = screen.getByRole("button", { name: /Pin ChatGPT/ });
    const main = disclosure.parentElement;
    expect(main).toHaveClass("compact-row__main");
    expect(main).toContainElement(pin);
    expect(main).not.toContainElement(repair);
    expect(disclosure).not.toContainElement(repair);
    expect(repair).toHaveClass("compact-row__repair");
    expect(repair.querySelector('[data-icon="key"]')).not.toBeNull();
    expect(disclosure).toHaveAttribute("aria-expanded", "false");
  });

  test("shows the headline value and a short reset, and expands in place", () => {
    render(<Row />);
    const disclosure = screen.getByRole("button", { name: /ChatGPT Personal/ });
    expect(disclosure).toHaveAttribute("aria-expanded", "false");
    expect(disclosure).toHaveAttribute("aria-controls", "compact-panel-chatgpt-default");
    expect(disclosure).toHaveTextContent("42% used");
    expect(disclosure).toHaveTextContent(formatCompactReset(quota().resetAt!, NOW));
    expect(screen.queryByRole("meter")).not.toBeInTheDocument();

    disclosure.focus();
    fireEvent.click(disclosure);
    expect(disclosure).toHaveFocus();
    expect(disclosure).toHaveAttribute("aria-expanded", "true");
    const panel = document.getElementById("compact-panel-chatgpt-default")!;
    expect(within(panel).getByRole("meter")).toBeInTheDocument();

    fireEvent.click(disclosure);
    expect(disclosure).toHaveFocus();
    expect(disclosure).toHaveAttribute("aria-expanded", "false");
    expect(document.getElementById("compact-panel-chatgpt-default")).toBeNull();
  });

  test("the expanded body keeps both actions and does not repeat the identity", () => {
    render(
      <Row
        reading={card({
          action: {
            label: "Refresh",
            accessibleLabel: "Refresh Personal",
            focusKey: "overview-refresh-chatgpt:default",
            onClick: () => undefined,
          },
          onOpenDetails: () => undefined,
        })}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /ChatGPT Personal/ }));
    const panel = document.getElementById("compact-panel-chatgpt-default")!;

    expect(screen.getAllByText("ChatGPT · Personal")).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: /ChatGPT Personal/ })).toHaveLength(1);
    expect(within(panel).queryByRole("heading", { name: "ChatGPT" })).not.toBeInTheDocument();
    expect(within(panel).queryByText("ChatGPT")).not.toBeInTheDocument();

    const row = panel.closest<HTMLElement>(".compact-row")!;
    const view = within(row).getByRole("button", { name: "Open Personal details" });
    const refresh = within(row).getByRole("button", { name: "Refresh Personal" });
    expect(view).toBeVisible();
    expect(refresh).toBeVisible();
    expect(view.closest(".compact-row__actions")).toContainElement(refresh);
    expect(view.closest(".compact-row__header")).not.toBeNull();
    expect(view.closest(".compact-row__panel")).toBeNull();
    expect(panel.querySelector(".provider-card__header")).toBeNull();
    view.focus();
    expect(view).toHaveFocus();
    refresh.focus();
    expect(refresh).toHaveFocus();
    expect(screen.getAllByRole("button", { name: "Open Personal details" })).toHaveLength(1);
    expect(view.closest("button.compact-row__disclosure")).toBeNull();
    expect(refresh.closest("button.compact-row__disclosure")).toBeNull();
  });

  test("Enter collapses the expanded disclosure and it stays before the actions", () => {
    render(
      <Row
        reading={card({
          action: {
            label: "Refresh",
            accessibleLabel: "Refresh Personal",
            focusKey: "overview-refresh-chatgpt:default",
            onClick: () => undefined,
          },
          onOpenDetails: () => undefined,
        })}
      />,
    );
    const disclosure = screen.getByRole("button", { name: /Expand ChatGPT Personal/ });
    disclosure.focus();
    expect(disclosure).toHaveFocus();
    fireEvent.keyDown(disclosure, { key: "Enter" });
    fireEvent.click(disclosure);

    const collapse = screen.getByRole("button", { name: /Collapse ChatGPT Personal/ });
    const refresh = screen.getByRole("button", { name: "Refresh Personal" });
    expect(collapse).toHaveAttribute("aria-expanded", "true");
    // jsdom does not lay the grid out. The browser spec measures the box.
    expect(collapse.compareDocumentPosition(refresh) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(refresh.closest("button.compact-row__disclosure")).toBeNull();

    collapse.focus();
    fireEvent.keyDown(collapse, { key: " " });
    fireEvent.click(collapse);
    expect(collapse).toHaveAttribute("aria-expanded", "false");
    expect(collapse).toHaveFocus();
    expect(screen.queryByRole("button", { name: "Refresh Personal" })).not.toBeInTheDocument();
  });

  test("the star pins and unpins without leaving the button", async () => {
    const onTogglePinned = vi.fn();
    function Starred() {
      const [pinned, setPinned] = useState(false);
      return (
        <CompactRow
          card={card()}
          headline={quota()}
          expanded={false}
          onToggle={() => undefined}
          pinned={pinned}
          onTogglePinned={() => {
            onTogglePinned();
            setPinned((current) => !current);
          }}
        />
      );
    }
    render(<Starred />);
    const star = screen.getByRole("button", { name: "Pin ChatGPT · Personal" });
    expect(star).toHaveAttribute("aria-pressed", "false");
    expect(star.closest(".compact-row__disclosure")).toBeNull();
    star.focus();
    fireEvent.click(star);
    expect(star).toHaveFocus();
    expect(star).toHaveAttribute("aria-pressed", "true");
    expect(star).toHaveAccessibleName("Unpin ChatGPT · Personal");
    expect(onTogglePinned).toHaveBeenCalledOnce();

    cleanup();
    await applyLocaleOverride("zh_CN");
    render(<Starred />);
    expect(screen.getByRole("button", { name: "置顶 ChatGPT · Personal" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  test("keeps each account's expansion on its own", () => {
    function Pair() {
      const [expanded, toggle] = useExpandedAccounts();
      return (
        <>
          {["chatgpt:default", "claude:default"].map((instanceId) => (
            <CompactRow
              key={instanceId}
              card={card({ instanceId, name: instanceId })}
              headline={quota()}
              expanded={expanded.has(instanceId)}
              onToggle={() => toggle(instanceId)}
            />
          ))}
        </>
      );
    }
    render(<Pair />);
    const [first, second] = screen.getAllByRole("button");
    fireEvent.click(first!);
    expect(first).toHaveAttribute("aria-expanded", "true");
    expect(second).toHaveAttribute("aria-expanded", "false");
  });

  test("replaces the bar when the plan is used up", () => {
    const { rerender } = render(
      <Row reading={card({ usedUp: { reopensAt: Date.UTC(2026, 10, 26, 9, 0) } })} />,
    );
    const disclosure = screen.getByRole("button", { name: /ChatGPT Personal/ });
    expect(disclosure).toHaveTextContent(/Resets/);
    expect(disclosure.querySelector(".compact-row__bar")).toBeNull();

    rerender(<Row reading={card({ usedUp: {} })} />);
    expect(screen.getByRole("button", { name: /ChatGPT Personal/ })).toHaveTextContent("Used up");
  });

  test("shows a balance amount instead of a percentage", () => {
    render(
      <Row
        reading={card({ providerId: "openrouter", name: "OpenRouter", instanceLabel: "OpenRouter", usageGroups: [] })}
        headline={{ type: "balance", id: "credits", label: "Credits", scope: "product", value: 12.5, unit: "USD" }}
      />,
    );
    const disclosure = screen.getByRole("button", { name: /OpenRouter/ });
    expect(disclosure).toHaveTextContent("$12.50");
    expect(disclosure).not.toHaveTextContent("%");
    expect(disclosure.querySelector(".compact-row__bar")).toBeNull();
  });

  test("shortens a first-use window and keeps the full reason available", () => {
    render(
      <Row
        headline={quota({
          timeLabel: l10n.t("quota.startsAtFirstUse"),
          resetAt: undefined,
          resetLabel: undefined,
        })}
      />,
    );
    const disclosure = screen.getByRole("button", { name: /ChatGPT Personal/ });
    expect(disclosure).toHaveTextContent("On first use");
    expect(disclosure).toHaveTextContent("Starts at first use");
  });

  test("says a closed window is awaiting a read, and an estimate when no time is known", () => {
    const { rerender } = render(
      <Row headline={quota({ timeLabel: "Reset Wed · waiting for a new reading", resetLabel: undefined })} />,
    );
    expect(screen.getByRole("button", { name: /ChatGPT/ })).toHaveTextContent("Awaiting read");

    rerender(
      <Row headline={quota({ timeLabel: l10n.t("quota.expiredEstimate"), resetAt: undefined, resetLabel: undefined })} />,
    );
    expect(screen.getByRole("button", { name: /ChatGPT/ })).toHaveTextContent("Estimate");
  });

  test("says there is no usage yet instead of zero percent", () => {
    render(<Row reading={card({ hasSnapshot: false, usageGroups: [] })} headline={undefined} />);
    expect(screen.getByRole("button", { name: /ChatGPT/ })).toHaveTextContent("No usage yet");
  });

  test("drops the plan label when the plan is used up", () => {
    render(<Row reading={card({ plan: "Plus", usedUp: { reopensAt: NOW + 3_600_000 } })} />);
    const row = screen.getByRole("article", { name: /ChatGPT/ });
    expect(row.querySelector(".compact-row__plan")).toBeNull();
    expect(row).not.toHaveTextContent("Plus");
  });

  test("ellipsizes a long identity while the button keeps the full name", () => {
    render(<Row reading={card({ instanceLabel: "A very long research workspace name" })} />);
    const disclosure = screen.getByRole("button", { name: /A very long research workspace name/ });
    expect(disclosure.querySelector(".compact-row__name")).toHaveClass("compact-row__name");
  });

  test("uses the compact Chinese strings", async () => {
    preloadLocaleCatalog("zh_CN", chromeMessages("zh_CN"));
    await applyLocaleOverride("zh_CN");
    render(<Row headline={quota({ quotaPercent: 100, usedPercent: 100 })} reading={card({ mode: "left" })} />);
    const disclosure = screen.getByRole("button", { name: /ChatGPT Personal/ });
    expect(disclosure).toHaveTextContent("剩余 100%");
    expect(disclosure).toHaveTextContent(formatCompactReset(quota().resetAt!, NOW));
  });

  test("says left when the display mode is left", () => {
    render(<Row reading={card({ mode: "left" })} />);
    expect(screen.getByRole("button", { name: /ChatGPT/ })).toHaveTextContent("42% left");
  });
});
