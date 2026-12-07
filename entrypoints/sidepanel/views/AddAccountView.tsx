import React, { useEffect, useRef, useState } from "react";

import { l10n } from "../../../i18n/index";
import { localizePlanLabel, localizeProviderName } from "../../../i18n/presentation";
import type {
  BrowserSessionProviderKind,
  ProviderInstanceId,
  ProviderInstanceView,
} from "../../../domain/public-protocol";
import { PageHeader } from "../components/PageHeader";
import { ProviderMark } from "../components/ProviderMark";

/** What starting Add account did, as the side panel saw it. */
export type AddAccountStart =
  /** The browser is signed out and the sign-in page is open. */
  | { kind: "waiting"; instanceId: ProviderInstanceId }
  /** The browser is signed out, but the sign-in page did not open. */
  | { kind: "tab_failed"; instanceId: ProviderInstanceId }
  /** The browser was already signed in to a new account; it was added. */
  | { kind: "added"; instanceId: ProviderInstanceId }
  /** The current sign-in could not be saved; nothing changed. */
  | { kind: "not_saved" }
  /** Saved, but a tab of the site is still signed in to it. */
  | { kind: "still_signed_in" }
  /** The browser is signed in to an account that is already added. */
  | { kind: "same_account" }
  /** The permission prompt was declined. */
  | { kind: "declined" }
  | { kind: "failed" };

type Phase =
  | { name: "ready" }
  | { name: "starting" }
  | { name: "waiting"; instanceId: ProviderInstanceId; tabFailed: boolean }
  | { name: "done"; instanceId: ProviderInstanceId }
  | { name: "same_account" }
  | { name: "not_saved" }
  | { name: "still_signed_in" }
  | { name: "declined" }
  | { name: "failed" };

type StepStatus = "todo" | "active" | "done" | "error";

export interface AddAccountViewProps {
  providerKind: BrowserSessionProviderKind;
  instances: readonly ProviderInstanceView[];
  labelForInstance: (instanceId: ProviderInstanceId) => string;
  backLabel: string;
  onBack: () => void;
  onFinish: () => void;
  onStart: (providerKind: BrowserSessionProviderKind) => Promise<AddAccountStart>;
  onOpenSignIn: (providerKind: BrowserSessionProviderKind) => Promise<boolean>;
  onCancel: (instanceId: ProviderInstanceId) => void;
  /** Names the new account. An empty label clears a name the user set. */
  onRename?: (instanceId: ProviderInstanceId, userLabel?: string) => Promise<boolean>;
}

function phaseFromStart(start: AddAccountStart): Phase {
  switch (start.kind) {
    case "waiting":
      return { name: "waiting", instanceId: start.instanceId, tabFailed: false };
    case "tab_failed":
      return { name: "waiting", instanceId: start.instanceId, tabFailed: true };
    case "added":
      return { name: "done", instanceId: start.instanceId };
    case "not_saved":
      return { name: "not_saved" };
    case "still_signed_in":
      return { name: "still_signed_in" };
    case "same_account":
      return { name: "same_account" };
    case "declined":
      return { name: "declined" };
    case "failed":
      return { name: "failed" };
  }
}

/** Allow, sign in, Done. Saving the current account happens during sign-in. */
function statuses(phase: Phase): [StepStatus, StepStatus, StepStatus] {
  switch (phase.name) {
    case "ready":
      return ["active", "todo", "todo"];
    case "starting":
      return ["done", "active", "todo"];
    case "declined":
      return ["error", "todo", "todo"];
    case "not_saved":
    case "still_signed_in":
    case "failed":
      return ["done", "error", "todo"];
    case "waiting":
      return ["done", "active", "todo"];
    case "same_account":
      return ["done", "error", "todo"];
    case "done":
      return ["done", "done", "done"];
  }
}

function StepMarker({ index, status }: { index: number; status: StepStatus }) {
  const symbol = status === "done" ? "✓" : status === "error" ? "!" : String(index);
  return (
    <span
      className={`api-key-guide__number add-account-guide__marker add-account-guide__marker--${status}`}
      aria-hidden="true"
    >
      {symbol}
    </span>
  );
}

function providerAccounts(
  instances: readonly ProviderInstanceView[],
  providerKind: BrowserSessionProviderKind,
): readonly ProviderInstanceView[] {
  return instances.filter(
    (instance) =>
      instance.providerKind === providerKind && instance.access === "granted",
  );
}

function planPrefill(instance: ProviderInstanceView | undefined): string {
  if (!instance) return "";
  return localizePlanLabel(instance.providerKind, instance.snapshot?.planLabel) ?? "";
}

/**
 * Walks through adding another Cursor or ChatGPT account: allow saving
 * sign-ins (first time only), sign in to the other account while the current
 * one is saved, then name the new account. Each step shows what happened,
 * and the guide follows the sign-in on its own.
 */
export function AddAccountView({
  providerKind,
  instances,
  labelForInstance,
  backLabel,
  onBack,
  onFinish,
  onStart,
  onOpenSignIn,
  onCancel,
  onRename = async () => true,
}: AddAccountViewProps) {
  const [phase, setPhase] = useState<Phase>({ name: "ready" });
  const [opening, setOpening] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [naming, setNaming] = useState(false);
  const [nameError, setNameError] = useState("");
  const nameTouched = useRef(false);
  /** The account the browser was signed into when this attempt started. */
  const parkedId = useRef<ProviderInstanceId | undefined>(undefined);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const provider = localizeProviderName(providerKind);

  // The sign-in is read in the background; follow the waiting card.
  const waitingId = phase.name === "waiting" ? phase.instanceId : undefined;
  const waitingInstance = waitingId
    ? instances.find((instance) => instance.id === waitingId)
    : undefined;
  const waitingOutcome = waitingInstance?.lastAttempt?.outcome;
  const seenWaiting = useRef<ProviderInstanceId | undefined>(undefined);
  useEffect(() => {
    if (!waitingId) return;
    if (waitingInstance) seenWaiting.current = waitingId;
    if (!waitingInstance && seenWaiting.current === waitingId) {
      // The card is removed when the sign-in turns out to be an account that
      // is already added.
      setPhase({ name: "same_account" });
    } else if (waitingOutcome?.kind === "success") {
      setPhase({ name: "done", instanceId: waitingId });
    }
  }, [waitingId, waitingInstance, waitingOutcome?.kind]);

  const doneId = phase.name === "done" ? phase.instanceId : undefined;
  const doneInstance = doneId
    ? instances.find((instance) => instance.id === doneId)
    : undefined;
  const prefill = planPrefill(doneInstance);
  useEffect(() => {
    if (!doneId || nameTouched.current) return;
    setNameDraft(prefill);
  }, [doneId, prefill]);

  const start = () => {
    parkedId.current = instances.find(
      (instance) =>
        instance.providerKind === providerKind &&
        instance.access === "granted" &&
        instance.readSource === "browser",
    )?.id;
    setPhase({ name: "starting" });
    void onStart(providerKind)
      .then((result) => {
        if (mounted.current) setPhase(phaseFromStart(result));
      })
      .catch(() => {
        if (mounted.current) setPhase({ name: "failed" });
      });
  };

  const openSignIn = () => {
    setOpening(true);
    void onOpenSignIn(providerKind)
      .then((opened) => {
        if (mounted.current) {
          setPhase((current) =>
            current.name === "waiting" ? { ...current, tabFailed: !opened } : current,
          );
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (mounted.current) setOpening(false);
      });
  };

  const saveName = () => {
    if (!doneId) return;
    const trimmed = nameDraft.trim();
    const current = doneInstance?.userLabel?.trim() ?? "";
    if (trimmed === current || (trimmed === "" && current === "")) {
      onFinish();
      return;
    }
    setNaming(true);
    setNameError("");
    void onRename(doneId, trimmed || undefined)
      .then((saved) => {
        if (!mounted.current) return;
        if (!saved) {
          setNameError(l10n.t("addAccount.nameFailed"));
          return;
        }
        onFinish();
      })
      .catch(() => {
        if (mounted.current) setNameError(l10n.t("addAccount.nameFailed"));
      })
      .finally(() => {
        if (mounted.current) setNaming(false);
      });
  };

  const [step1, step2, step3] = statuses(phase);
  const title = l10n.t("addAccount.title", { provider });
  const busy = phase.name === "starting";
  const accounts = providerAccounts(instances, providerKind);
  // The account saved for this attempt is the one the browser was signed into
  // when Add account started, once that copy exists.
  const savedLine =
    phase.name === "waiting" && parkedId.current
      ? accounts.find(
          (instance) =>
            instance.id === parkedId.current && instance.savedSignIn === true,
        )
      : undefined;

  return (
    <section className="screen api-key-guide add-account-guide" aria-label={title}>
      <PageHeader
        title={title}
        backLabel={backLabel}
        onBack={onBack}
      />

      <div className="screen-body api-key-guide__body">
        <div className="api-key-guide__identity">
          <ProviderMark providerId={providerKind} size="md" />
          <div>
            <h2>{provider}</h2>
          </div>
        </div>

        <ol className="api-key-guide__steps" aria-live="polite">
          <li data-status={step1}>
            <StepMarker index={1} status={step1} />
            <div>
              <h3>{l10n.t("addAccount.step1Title")}</h3>
              <p>{l10n.t("addAccount.step1Copy", { provider })}</p>
              {phase.name === "declined" ? (
                <p className="add-account-guide__problem" role="status">
                  {l10n.t("addAccount.declined")}
                </p>
              ) : null}
              {phase.name === "ready" || phase.name === "declined" ? (
                <button
                  className="button button--primary"
                  type="button"
                  onClick={start}
                >
                  {phase.name === "ready"
                    ? l10n.t("addAccount.start")
                    : l10n.t("addAccount.tryAgain")}
                </button>
              ) : null}
            </div>
          </li>
          <li data-status={step2}>
            <StepMarker index={2} status={step2} />
            <div>
              <h3>{l10n.t("addAccount.step2Title", { provider })}</h3>
              <p>{l10n.t("addAccount.step2Copy")}</p>
              {busy ? (
                <p className="add-account-guide__progress" role="status">
                  {l10n.t("addAccount.starting")}
                </p>
              ) : null}
              {savedLine ? (
                <p className="add-account-guide__saved" role="status">
                  {l10n.t("addAccount.savedLine", {
                    label: labelForInstance(savedLine.id),
                  })}
                </p>
              ) : null}
              {phase.name === "waiting" ? (
                <>
                  <p className="add-account-guide__progress" role="status">
                    {phase.tabFailed
                      ? l10n.t("addAccount.tabFailed")
                      : l10n.t("addAccount.step2Waiting")}
                  </p>
                  <div className="add-account-guide__actions">
                  <button
                    className="button button--secondary"
                    type="button"
                    disabled={opening}
                    aria-busy={opening}
                    onClick={openSignIn}
                  >
                    {l10n.t("addAccount.openSignIn", { provider })}
                  </button>
                  <button
                    className="button button--secondary"
                    type="button"
                    onClick={() => {
                      onCancel(phase.instanceId);
                      onBack();
                    }}
                  >
                    {l10n.t("addAccount.cancel")}
                  </button>
                  </div>
                </>
              ) : null}
              {phase.name === "not_saved" ||
              phase.name === "still_signed_in" ||
              phase.name === "failed" ||
              phase.name === "same_account" ? (
                <>
                  <p className="add-account-guide__problem" role="status">
                    {phase.name === "not_saved"
                      ? l10n.t("addAccount.notSaved", { provider })
                      : phase.name === "still_signed_in"
                        ? l10n.t("addAccount.stillSignedIn", { provider })
                        : phase.name === "same_account"
                          ? l10n.t("addAccount.sameAccount", { provider })
                          : l10n.t("addAccount.failed")}
                  </p>
                  <button
                    className="button button--primary"
                    type="button"
                    onClick={start}
                  >
                    {l10n.t("addAccount.tryAgain")}
                  </button>
                </>
              ) : null}
              {step2 === "active" || step2 === "error" ? (
                <small className="add-account-guide__note">
                  {l10n.t("addAccount.noLogout", { provider })}
                </small>
              ) : null}
            </div>
          </li>
          <li data-status={step3}>
            <StepMarker index={3} status={step3} />
            <div>
              <h3>{l10n.t("addAccount.step3Title")}</h3>
              <p>{l10n.t("addAccount.step3Copy")}</p>
              {phase.name === "done" ? (
                <>
                  <ul className="add-account-guide__accounts">
                    {accounts.map((instance) => {
                      const isNew = instance.id === phase.instanceId;
                      const inputId = `add-account-name-${instance.id.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
                      return (
                        <li key={instance.id}>
                          <span>{labelForInstance(instance.id)}</span>
                          <span className="add-account-guide__saved-mark">
                            {l10n.t(
                              instance.signInStatus === "saved" ||
                              (instance.signInStatus === undefined &&
                                instance.savedSignIn === true)
                                ? "addAccount.savedMark"
                                : instance.signInStatus === "saving"
                                  ? "addAccount.savingMark"
                                  : "addAccount.unsavedMark",
                            )}
                          </span>
                          {isNew ? (
                            <label className="add-account-guide__name" htmlFor={inputId}>
                              <span>{l10n.t("addAccount.nameLabel")}</span>
                              <input
                                id={inputId}
                                type="text"
                                maxLength={128}
                                value={nameDraft}
                                disabled={naming}
                                autoFocus
                                onChange={(event) => {
                                  nameTouched.current = true;
                                  setNameDraft(event.currentTarget.value);
                                  setNameError("");
                                }}
                              />
                            </label>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                  {nameError ? (
                    <p className="add-account-guide__problem" role="alert">
                      {nameError}
                    </p>
                  ) : null}
                  <button
                    className="button button--primary"
                    type="button"
                    disabled={naming}
                    aria-busy={naming}
                    onClick={saveName}
                  >
                    {l10n.t("addAccount.finish")}
                  </button>
                </>
              ) : null}
            </div>
          </li>
        </ol>
      </div>
    </section>
  );
}
