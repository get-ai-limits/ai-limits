import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ProviderInstanceView } from "../../../domain/public-protocol";
import { AddAccountView, type AddAccountStart } from "./AddAccountView";

afterEach(cleanup);

const SAVED = "cursor:11111111-1111-4111-8111-111111111111" as const;
const OLDER = "cursor:22222222-2222-4222-8222-222222222222" as const;
const WAITING = "cursor:8d0fec33-3f1f-4637-93a5-4e9f976dc204" as const;

function card(
  id: typeof SAVED | typeof OLDER | typeof WAITING,
  outcome: "signed_out" | "success" | "none",
  extras: {
    savedSignIn?: true;
    signInStatus?: "saving" | "saved" | "not-saved";
    planLabel?: string;
    userLabel?: string;
    readSource?: "browser" | "saved";
  } = {},
): ProviderInstanceView {
  return {
    id,
    providerKind: "cursor",
    access: "granted",
    hidden: false,
    history: [],
    ...(extras.savedSignIn ? { savedSignIn: true } : {}),
    ...(extras.signInStatus ? { signInStatus: extras.signInStatus } : {}),
    ...(extras.readSource ? { readSource: extras.readSource } : {}),
    ...(extras.userLabel ? { userLabel: extras.userLabel } : {}),
    ...(extras.planLabel
      ? { snapshot: { planLabel: extras.planLabel, fetchedAt: 1 } }
      : {}),
    ...(outcome === "none"
      ? {}
      : {
          lastAttempt: {
            trigger: "connect",
            startedAt: 1,
            finishedAt: 2,
            outcome:
              outcome === "success"
                ? { kind: "success" }
                : { kind: "failure", category: "signed_out" },
          },
        }),
  } as unknown as ProviderInstanceView;
}

function savedCurrent() {
  return card(SAVED, "success", {
    savedSignIn: true,
    userLabel: "Cursor · work",
    readSource: "browser",
  });
}

function renderView(
  start: AddAccountStart,
  instances: ProviderInstanceView[] = [savedCurrent()],
  overrides: Partial<React.ComponentProps<typeof AddAccountView>> = {},
) {
  const props: React.ComponentProps<typeof AddAccountView> = {
    providerKind: "cursor",
    instances,
    labelForInstance: (instanceId) =>
      instanceId === SAVED ? "Cursor · work" : "Cursor",
    backLabel: "Back",
    onBack: vi.fn(),
    onFinish: vi.fn(),
    onStart: vi.fn(async () => start),
    onOpenSignIn: vi.fn(async () => true),
    onCancel: vi.fn(),
    onRename: vi.fn(async () => true),
    ...overrides,
  };
  const view = render(<AddAccountView {...props} />);
  return { props, view };
}

describe("AddAccountView", () => {
  it("shows three steps and asks only to allow", () => {
    renderView({ kind: "failed" });
    expect(screen.getByRole("list").querySelectorAll(":scope > li")).toHaveLength(3);
    expect(screen.getByText("Allow, first time only")).toBeInTheDocument();
    expect(screen.getByText("Sign in to the other Cursor account")).toBeInTheDocument();
    expect(screen.getByText("Name the new account")).toBeInTheDocument();
    expect(
      screen.queryByText("Save your current account and sign this browser out"),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Allow" })).toBeInTheDocument();
  });

  it("shows the saved account while waiting, then lists every account and names the new one from its plan", async () => {
    const { props, view } = renderView({ kind: "waiting", instanceId: WAITING });
    fireEvent.click(screen.getByRole("button", { name: "Allow" }));

    await screen.findByText("Waiting for you to sign in…");
    view.rerender(
      <AddAccountView
        {...props}
        instances={[savedCurrent(), card(WAITING, "signed_out", { savedSignIn: true })]}
      />,
    );
    expect(screen.getByText("Saved Cursor · work.")).toBeInTheDocument();
    expect(screen.getByText("Waiting for you to sign in…")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Open Cursor sign-in" }));
    await waitFor(() => expect(props.onOpenSignIn).toHaveBeenCalledWith("cursor"));

    view.rerender(
      <AddAccountView
        {...props}
        instances={[
          savedCurrent(),
          card(WAITING, "success", { savedSignIn: true, planLabel: "Pro" }),
        ]}
      />,
    );
    await screen.findByRole("textbox", { name: "Name" });
    const accountList = document.querySelector(".add-account-guide__accounts");
    expect(accountList?.querySelectorAll(":scope > li")).toHaveLength(2);
    expect(accountList?.textContent).toContain("Cursor · work");
    expect(accountList?.textContent).toContain("Cursor");
    const name = screen.getByRole("textbox", { name: "Name" });
    expect(name).toHaveValue("Pro");
    fireEvent.change(name, { target: { value: "Work" } });
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() => expect(props.onRename).toHaveBeenCalledWith(WAITING, "Work"));
    expect(props.onFinish).toHaveBeenCalled();
  });

  it("keeps the plan prefill when the name is left as it is", async () => {
    const { props } = renderView({ kind: "added", instanceId: WAITING }, [
      savedCurrent(),
      card(WAITING, "success", { savedSignIn: true, planLabel: "Business" }),
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Allow" }));
    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("Business"),
    );
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() => expect(props.onRename).toHaveBeenCalledWith(WAITING, "Business"));
  });

  it("updates the prefill once the plan arrives, until the user edits it", async () => {
    const { props, view } = renderView({ kind: "added", instanceId: WAITING }, [
      savedCurrent(),
      card(WAITING, "success", { savedSignIn: true }),
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Allow" }));
    await screen.findByRole("textbox", { name: "Name" });
    view.rerender(
      <AddAccountView
        {...props}
        instances={[
          savedCurrent(),
          card(WAITING, "success", { savedSignIn: true, planLabel: "Business" }),
        ]}
      />,
    );
    const name = await screen.findByRole("textbox", { name: "Name" });
    expect(name).toHaveValue("Business");
    fireEvent.change(name, { target: { value: "Mine" } });
    view.rerender(
      <AddAccountView
        {...props}
        instances={[
          savedCurrent(),
          card(WAITING, "success", { savedSignIn: true, planLabel: "Ultra" }),
        ]}
      />,
    );
    expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("Mine");
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() => expect(props.onRename).toHaveBeenCalledWith(WAITING, "Mine"));
  });

  it("names the account saved for this attempt when an older account is already saved", async () => {
    const older = card(OLDER, "success", {
      savedSignIn: true,
      userLabel: "Cursor · older",
      readSource: "saved",
    });
    const { props, view } = renderView(
      { kind: "waiting", instanceId: WAITING },
      [older, savedCurrent()],
      {
        labelForInstance: (instanceId) =>
          instanceId === OLDER
            ? "Cursor · older"
            : instanceId === SAVED
              ? "Cursor · work"
              : "Cursor",
      },
    );
    fireEvent.click(screen.getByRole("button", { name: "Allow" }));
    await screen.findByText("Waiting for you to sign in…");
    view.rerender(
      <AddAccountView
        {...props}
        instances={[
          older,
          savedCurrent(),
          card(WAITING, "signed_out", { savedSignIn: true }),
        ]}
      />,
    );
    expect(screen.getByText("Saved Cursor · work.")).toBeInTheDocument();
    expect(screen.queryByText("Saved Cursor · older.")).not.toBeInTheDocument();
  });

  it("says the save is in flight instead of Not saved, then settles to Saved", async () => {
    const { props, view } = renderView({ kind: "added", instanceId: WAITING }, [
      savedCurrent(),
      card(WAITING, "success", { signInStatus: "saving", planLabel: "Pro" }),
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Allow" }));
    await screen.findByRole("textbox", { name: "Name" });
    const row = () =>
      [...view.container.querySelectorAll(".add-account-guide__accounts > li")].find(
        (item) => item.querySelector("input"),
      );
    expect(row()?.textContent).toContain("Saving…");
    expect(row()?.textContent).not.toContain("Not saved");
    view.rerender(
      <AddAccountView
        {...props}
        instances={[
          savedCurrent(),
          card(WAITING, "success", { savedSignIn: true, planLabel: "Pro" }),
        ]}
      />,
    );
    expect(row()?.textContent).toContain("Saved");
    expect(row()?.textContent).not.toContain("Saving…");
    expect(row()?.textContent).not.toContain("Not saved");
  });

  it("lists every account and marks only the ones with a saved sign-in", async () => {
    const { view } = renderView({ kind: "added", instanceId: WAITING }, [
      card(SAVED, "success", { userLabel: "Cursor · work" }),
      card(WAITING, "success", { savedSignIn: true, planLabel: "Pro" }),
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Allow" }));
    await screen.findByRole("textbox", { name: "Name" });
    const items = [
      ...view.container.querySelectorAll(".add-account-guide__accounts > li"),
    ];
    expect(items).toHaveLength(2);
    const unsaved = items.find((item) => item.textContent?.includes("Cursor · work"));
    const saved = items.find((item) => item.textContent?.includes("Pro") || item.querySelector("input"));
    expect(unsaved?.textContent).toContain("Not saved");
    expect(unsaved?.textContent).not.toContain("Saved");
    expect(saved?.textContent).toContain("Saved");
    expect(saved?.textContent).not.toContain("Not saved");
  });

  it("says so when the same account signs in again, and offers to try again", async () => {
    const { props, view } = renderView({ kind: "waiting", instanceId: WAITING });
    fireEvent.click(screen.getByRole("button", { name: "Allow" }));
    await screen.findByText("Waiting for you to sign in…");
    view.rerender(
      <AddAccountView
        {...props}
        instances={[savedCurrent(), card(WAITING, "signed_out", { savedSignIn: true })]}
      />,
    );
    view.rerender(<AddAccountView {...props} instances={[savedCurrent()]} />);

    await screen.findByText("You already added that Cursor account.");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(props.onStart).toHaveBeenCalledTimes(2));
  });

  it("tells the user nothing changed when the current sign-in could not be saved", async () => {
    renderView({ kind: "not_saved" });
    fireEvent.click(screen.getByRole("button", { name: "Allow" }));
    await screen.findByText("Couldn't save the current Cursor sign-in.");
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("says so when a tab of the site is still signed in", async () => {
    renderView({ kind: "still_signed_in" });
    fireEvent.click(screen.getByRole("button", { name: "Allow" }));
    await screen.findByText("A Cursor tab is still signed in.");
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("offers the permission again after it was declined", async () => {
    renderView({ kind: "declined" });
    fireEvent.click(screen.getByRole("button", { name: "Allow" }));
    await screen.findByText("Nothing changed. This needs the permission.");
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("keeps the tab-failed line and the generic failure line", async () => {
    const failed = renderView({ kind: "tab_failed", instanceId: WAITING });
    fireEvent.click(screen.getByRole("button", { name: "Allow" }));
    await screen.findByText("The sign-in page didn't open.");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(failed.props.onCancel).toHaveBeenCalledWith(WAITING);

    cleanup();
    renderView({ kind: "failed" });
    fireEvent.click(screen.getByRole("button", { name: "Allow" }));
    await screen.findByText("Something went wrong. Nothing changed; try again.");
  });

  it("keeps following the steps under StrictMode", async () => {
    const props: React.ComponentProps<typeof AddAccountView> = {
      providerKind: "cursor",
      instances: [savedCurrent()],
      labelForInstance: () => "Cursor · work",
      backLabel: "Back",
      onBack: vi.fn(),
      onFinish: vi.fn(),
      onStart: vi.fn(async () => ({ kind: "waiting", instanceId: WAITING }) as const),
      onOpenSignIn: vi.fn(async () => true),
      onCancel: vi.fn(),
    };
    render(
      <React.StrictMode>
        <AddAccountView {...props} />
      </React.StrictMode>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Allow" }));
    await screen.findByText("Waiting for you to sign in…");
  });
});
