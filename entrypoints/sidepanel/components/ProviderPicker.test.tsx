import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { applyLocaleOverride, resetLocaleRuntime } from "../../../i18n/index";
import { chromeMessages, installI18nLocale } from "../../../test/i18n-harness";
import { AddProviderView } from "../views/AddProviderView";
import { FirstRunView } from "../views/FirstRunView";
import {
  ProviderPicker,
  type ProviderPickerEntry,
} from "./ProviderPicker";

afterEach(() => {
  cleanup();
  resetLocaleRuntime();
  installI18nLocale("en");
});

const CATALOG: ProviderPickerEntry[] = [
  { providerKind: "chatgpt", credentialKind: "none" },
  { providerKind: "claude", credentialKind: "none" },
  { providerKind: "kimi", credentialKind: "none" },
  { providerKind: "elevenlabs", credentialKind: "api-key" },
  { providerKind: "deepseek", credentialKind: "api-key" },
  { providerKind: "openrouter", credentialKind: "api-key" },
];

function renderPicker(
  providers: ProviderPickerEntry[] = CATALOG,
  heading = `Available · ${providers.length}`,
) {
  const onConnectProvider = vi.fn();
  render(
    <ProviderPicker
      providers={providers}
      heading={heading}
      onConnectProvider={onConnectProvider}
    />,
  );
  return { onConnectProvider };
}

function searchBox(): HTMLElement {
  return screen.getByRole("searchbox", { name: "Search providers" });
}

describe("ProviderPicker", () => {
  it("groups browser sign-in and API-key providers and keeps one action line", () => {
    renderPicker();

    const subscriptions = screen.getByRole("region", { name: "Subscriptions" });
    const apiKeys = screen.getByRole("region", { name: "API keys" });
    expect(
      within(subscriptions).getByRole("heading", { name: "Subscriptions" }),
    ).toBeVisible();
    expect(
      within(apiKeys).getByRole("heading", { name: "API keys" }),
    ).toBeVisible();

    for (const name of ["ChatGPT", "Claude", "Kimi"]) {
      expect(within(subscriptions).getByRole("article", { name })).toBeVisible();
    }
    expect(
      within(subscriptions).queryByRole("article", { name: "ElevenLabs" }),
    ).not.toBeInTheDocument();
    for (const name of ["ElevenLabs", "DeepSeek", "OpenRouter"]) {
      expect(within(apiKeys).getByRole("article", { name })).toBeVisible();
    }

    const chatgpt = within(subscriptions).getByRole("article", { name: "ChatGPT" });
    expect(within(chatgpt).getByRole("button", { name: "Connect ChatGPT" })).toBeVisible();
    expect(within(chatgpt).queryByText(/Browser session/)).not.toBeInTheDocument();
    expect(chatgpt.querySelector("p")).toBeNull();
    expect(
      within(chatgpt).getByRole("link", { name: "How ChatGPT connects" }),
    ).toHaveAccessibleDescription("Message limits, Credits");

    const openRouter = within(apiKeys).getByRole("article", { name: "OpenRouter" });
    expect(openRouter.querySelector("p")).toBeNull();
    expect(
      within(openRouter).getByRole("link", { name: "How OpenRouter connects" }),
    ).toHaveAccessibleDescription(/promo credits/i);

    expect(screen.getByRole("heading", { name: "Available · 6" })).toBeVisible();
    expect(searchBox()).toHaveAccessibleName("Search providers");
  });

  it("filters by the English provider name and announces the result count", () => {
    renderPicker();

    const search = searchBox();
    expect(search).toHaveAttribute("aria-controls");
    const resultsId = search.getAttribute("aria-controls")!;
    const statusId = search.getAttribute("aria-describedby")!;
    expect(document.getElementById(resultsId)).not.toBeNull();
    const status = document.getElementById(statusId)!;
    expect(status).not.toHaveAttribute("role");

    fireEvent.change(search, { target: { value: "deep" } });

    expect(screen.getByRole("button", { name: "Connect DeepSeek" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Connect ChatGPT" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Subscriptions" })).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "API keys" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "1 match" })).toBeVisible();

    expect(status).toHaveAttribute("role", "status");
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(status).toHaveTextContent("1 match");

    search.focus();
    expect(search).toHaveFocus();
    fireEvent.keyDown(search, { key: "Tab" });
    const firstResult = screen.getByRole("button", { name: "Connect DeepSeek" });
    firstResult.focus();
    expect(firstResult).toHaveFocus();
    expect(document.getElementById(resultsId)).toContainElement(firstResult);

    fireEvent.change(search, { target: { value: "no-such-provider" } });
    expect(screen.getByText("No providers match “no-such-provider”.", { selector: ".empty-surface" })).toBeVisible();
    expect(screen.queryByRole("button", { name: /^Connect / })).not.toBeInTheDocument();
    expect(status).toHaveTextContent("No providers match “no-such-provider”.");
  });

  it("filters by the Simplified Chinese provider name", async () => {
    // Catalog names match English. Give this test one Chinese-only name so
    // the filter is proven to read the active locale, not a shared Latin name.
    const chinese = { ...chromeMessages("zh_CN") };
    chinese.providers_kimi_name = { message: "月之暗面" };
    const { preloadLocaleCatalog } = await import("../../../i18n/index");
    preloadLocaleCatalog("zh_CN", chinese);
    await applyLocaleOverride("zh_CN");
    renderPicker(CATALOG, "可添加 · 6");

    const search = screen.getByRole("searchbox", { name: "搜索服务" });
    expect(screen.getByRole("heading", { name: "月之暗面" })).toBeVisible();
    expect(screen.getByRole("region", { name: "订阅" })).toBeVisible();
    expect(screen.getByRole("region", { name: "API 密钥" })).toBeVisible();

    fireEvent.change(search, { target: { value: "月之暗" } });

    const subscriptions = screen.getByRole("region", { name: "订阅" });
    expect(within(subscriptions).getByRole("heading", { name: "月之暗面" })).toBeVisible();
    expect(within(subscriptions).getByRole("button", { name: "连接 Kimi" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "连接 ChatGPT" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "API 密钥" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "1 个匹配" })).toBeVisible();
    expect(
      document.getElementById(search.getAttribute("aria-describedby")!),
    ).toHaveTextContent("1 个匹配");

    fireEvent.change(search, { target: { value: "kimi" } });
    expect(screen.getByText("没有服务匹配“kimi”。", { selector: ".empty-surface" })).toBeVisible();
    expect(screen.queryByRole("button", { name: /^连接 / })).not.toBeInTheDocument();
  });

  it("offers Add account without leaving the one-line row", () => {
    const { onConnectProvider } = renderPicker([
      {
        providerKind: "cursor",
        credentialKind: "none",
        connectedCount: 1,
        savedSignIns: true,
      },
    ]);

    const row = screen.getByRole("article", { name: "Cursor" });
    expect(within(row).getByText("1 connected")).toBeVisible();
    fireEvent.click(
      within(row).getByRole("button", { name: "Add another Cursor account" }),
    );
    expect(onConnectProvider).toHaveBeenCalledWith("cursor");
  });
});

describe("Add provider and first run share the picker", () => {
  it("renders the same grouped, searchable list on both screens", () => {
    const onConnectProvider = vi.fn();
    const { unmount } = render(
      <AddProviderView
        providers={CATALOG}
        origin="overview"
        onBack={vi.fn()}
        onConnectProvider={onConnectProvider}
      />,
    );

    expect(screen.getByRole("region", { name: "Add provider" })).toBeVisible();
    expect(screen.getByRole("searchbox", { name: "Search providers" })).toBeVisible();
    expect(screen.getByRole("region", { name: "Subscriptions" })).toBeVisible();
    expect(screen.getByRole("region", { name: "API keys" })).toBeVisible();
    expect(screen.getByText("Available · 6")).toBeVisible();
    const addProviderOrder = screen
      .getAllByRole("button", { name: /^Connect / })
      .map((button) => button.getAttribute("aria-label"));

    unmount();
    render(
      <FirstRunView providers={CATALOG} onConnectProvider={onConnectProvider} />,
    );

    expect(
      screen.getByRole("heading", { name: "Connect your providers" }),
    ).toHaveFocus();
    expect(document.querySelector(".open-source-footer")).not.toBeInTheDocument();
    expect(screen.getByRole("searchbox", { name: "Search providers" })).toBeVisible();
    expect(screen.getByRole("region", { name: "Subscriptions" })).toBeVisible();
    expect(screen.getByRole("region", { name: "API keys" })).toBeVisible();
    expect(screen.getByText("Supported providers · 6")).toBeVisible();
    expect(
      screen
        .getAllByRole("button", { name: /^Connect / })
        .map((button) => button.getAttribute("aria-label")),
    ).toEqual(addProviderOrder);

    fireEvent.change(screen.getByRole("searchbox", { name: "Search providers" }), {
      target: { value: "kimi" },
    });
    expect(screen.getByRole("button", { name: "Connect Kimi" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Connect Claude" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Connect Kimi" }));
    expect(onConnectProvider).toHaveBeenCalledWith("kimi");
  });
});
