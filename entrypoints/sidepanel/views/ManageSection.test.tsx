import { cleanup, render, screen } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, test, vi } from "vitest";

import { installI18nLocale } from "../../../test/i18n-harness";
import { ManageSection, type ManageAccount } from "./ManageSection";

const account: ManageAccount = {
  instanceId: "newapi:11111111-1111-4111-8111-111111111111",
  label: "Personal relay",
  hidden: false,
  replaceKey: true,
  reconnect: false,
};

function renderManage(
  addAccountUnavailable?: "single-account" | "cannot-create",
) {
  render(
    <ManageSection
      providerKind="newapi"
      accounts={[account]}
      onRenameInstance={vi.fn(async () => true)}
      onSetInstanceHidden={vi.fn()}
      onReconnectInstance={vi.fn()}
      onReplaceApiKey={vi.fn()}
      addAccountUnavailable={addAccountUnavailable}
      onDisconnectInstance={vi.fn()}
    />,
  );
}

afterEach(() => {
  cleanup();
  installI18nLocale("en");
});

describe("Manage add-account absence", () => {
  test("states one account only for a single-account provider", () => {
    renderManage("single-account");
    expect(screen.getByText("AI Limits holds one account for this provider.")).toBeVisible();
    expect(screen.queryByRole("button", { name: /Add another/ })).not.toBeInTheDocument();

    cleanup();
    installI18nLocale("zh_CN");
    renderManage("single-account");
    expect(screen.getByText("AI Limits 对这个服务只保存一个账号。")).toBeVisible();
  });

  test("says nothing when a multiple provider cannot be created right now", () => {
    renderManage("cannot-create");
    expect(
      screen.queryByText("AI Limits holds one account for this provider."),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Add another/ })).not.toBeInTheDocument();
  });
});
