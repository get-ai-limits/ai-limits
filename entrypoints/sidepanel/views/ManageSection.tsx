import React, { useEffect, useRef, useState } from "react";

import { l10n } from "../../../i18n/index";
import type { ProviderInstanceId, ProviderKind } from "../../../domain/public-protocol";
import { localizeProviderName } from "../../../i18n/presentation";

/** One connected account's options. The same actions Settings shows for it. */
export interface ManageAccount {
  instanceId: ProviderInstanceId;
  label: string;
  /** The saved name, empty when the account still uses the provider name. */
  userLabel?: string;
  hidden: boolean;
  /** An API-key account offers Replace key. */
  replaceKey: boolean;
  /** A session account offers sign-in again when Settings would. */
  reconnect: boolean;
  /**
   * Why the account needs signing in again. Absent when reconnect is false.
   * `replaced` is another account in the browser; `ended` is a saved sign-in
   * that is missing or finished.
   */
  reconnectReason?: "replaced" | "ended";
  /**
   * Saved sign-ins that ended in the last 30 days. Absent when the count is
   * zero, so the row does not reserve a line.
   */
  savedSignInEnds?: number;
}

export const MANAGE_SECTION_ID = "provider-manage";

export function manageRowId(instanceId: ProviderInstanceId): string {
  return `manage-account-${instanceId.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
}

export function ManageSection({
  providerKind,
  accounts,
  onRenameInstance,
  onSetInstanceHidden,
  onReconnectInstance,
  onReplaceApiKey,
  onAddAccount,
  addAccountUnavailable,
  onDisconnectInstance,
}: {
  providerKind: ProviderKind;
  accounts: ManageAccount[];
  onRenameInstance: (
    instanceId: ProviderInstanceId,
    userLabel?: string,
  ) => Promise<boolean>;
  onSetInstanceHidden: (instanceId: ProviderInstanceId, hidden: boolean) => void;
  onReconnectInstance: (instanceId: ProviderInstanceId) => void;
  onReplaceApiKey: (instanceId: ProviderInstanceId) => void;
  /** Absent when this provider cannot take another account right now. */
  onAddAccount?: () => void;
  /**
   * Why Add account is absent. The one-account sentence is only for a
   * provider that holds a single account. A multiple provider that cannot
   * be created right now says nothing.
   */
  addAccountUnavailable?: "single-account" | "cannot-create";
  onDisconnectInstance: (instanceId: ProviderInstanceId) => void;
}) {
  const sectionRef = useRef<HTMLElement>(null);
  const [renamingInstanceId, setRenamingInstanceId] =
    useState<ProviderInstanceId>();
  const [labelDraft, setLabelDraft] = useState("");
  const [renamePending, setRenamePending] = useState(false);
  const [renameError, setRenameError] = useState("");
  const renameTriggerRefs = useRef<
    Partial<Record<ProviderInstanceId, HTMLButtonElement | null>>
  >({});
  const restoreRenameFocus = useRef<ProviderInstanceId | undefined>(undefined);
  const renameInputRef = useRef<HTMLInputElement>(null);
  const restoreRenameInputFocus = useRef(false);
  const [confirmDisconnectId, setConfirmDisconnectId] =
    useState<ProviderInstanceId>();
  const disconnectTriggerRefs = useRef<
    Partial<Record<ProviderInstanceId, HTMLButtonElement | null>>
  >({});
  const restoreDisconnectFocus = useRef<ProviderInstanceId | undefined>(
    undefined,
  );

  useEffect(() => {
    if (!renamingInstanceId && restoreRenameFocus.current) {
      const instanceId = restoreRenameFocus.current;
      restoreRenameFocus.current = undefined;
      renameTriggerRefs.current[instanceId]?.focus();
    }
  }, [renamingInstanceId]);

  useEffect(() => {
    if (!renamePending && renameError && restoreRenameInputFocus.current) {
      restoreRenameInputFocus.current = false;
      renameInputRef.current?.focus();
    }
  }, [renameError, renamePending]);

  useEffect(() => {
    if (
      renamingInstanceId &&
      !accounts.some((account) => account.instanceId === renamingInstanceId)
    ) {
      setRenamingInstanceId(undefined);
    }
  }, [accounts, renamingInstanceId]);

  useEffect(() => {
    if (
      confirmDisconnectId &&
      !accounts.some((account) => account.instanceId === confirmDisconnectId)
    ) {
      setConfirmDisconnectId(undefined);
      sectionRef.current?.focus();
    }
  }, [accounts, confirmDisconnectId]);

  useEffect(() => {
    if (!confirmDisconnectId && restoreDisconnectFocus.current) {
      const instanceId = restoreDisconnectFocus.current;
      restoreDisconnectFocus.current = undefined;
      disconnectTriggerRefs.current[instanceId]?.focus();
    }
  }, [confirmDisconnectId]);

  return (
    <section
      ref={sectionRef}
      className="provider-manage"
      id={MANAGE_SECTION_ID}
      tabIndex={-1}
      aria-label={l10n.t("providerDetail.manageTitle")}
    >
      <h2>{l10n.t("providerDetail.manageTitle")}</h2>
      <ul className="provider-manage__accounts">
        {accounts.map((account) => {
          const editing = renamingInstanceId === account.instanceId;
          const confirmingDisconnect = confirmDisconnectId === account.instanceId;
          const inputId = `manage-label-${account.instanceId.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
          return (
            <li
              key={account.instanceId}
              id={manageRowId(account.instanceId)}
              className="provider-manage__account"
              aria-label={account.label}
            >
              {accounts.length > 1 ? <h3>{account.label}</h3> : null}
              {account.savedSignInEnds ? (
                <p
                  className="provider-manage__ended"
                  role="status"
                  aria-label={l10n.count(
                    "providerDetail.savedSignInEndedCount",
                    account.savedSignInEnds,
                  )}
                >
                  <span aria-hidden="true">
                    {l10n.count(
                      "providerDetail.savedSignInEndedCount",
                      account.savedSignInEnds,
                    )}
                  </span>
                </p>
              ) : null}
              <div className="settings-provider-actions">
                {editing ? (
                  <div
                    className="settings-rename"
                    role="group"
                    aria-label={l10n.t("settings.renameGroup", {
                      label: account.label,
                    })}
                  >
                    <label htmlFor={inputId}>{l10n.t("settings.instanceLabel")}</label>
                    <input
                      ref={renameInputRef}
                      id={inputId}
                      type="text"
                      maxLength={128}
                      value={labelDraft}
                      disabled={renamePending}
                      autoFocus
                      onChange={(event) => {
                        setLabelDraft(event.currentTarget.value);
                        setRenameError("");
                      }}
                    />
                    <button
                      type="button"
                      aria-label={l10n.t("settings.saveLabelNamed", {
                        label: account.label,
                      })}
                      aria-busy={renamePending}
                      disabled={renamePending}
                      onClick={() => {
                        const trimmed = labelDraft.trim();
                        setRenamePending(true);
                        setRenameError("");
                        void onRenameInstance(
                          account.instanceId,
                          trimmed || undefined,
                        )
                          .then((success) => {
                            if (!success) {
                              restoreRenameInputFocus.current = true;
                              setRenameError(l10n.t("settings.renameFailed"));
                              return;
                            }
                            restoreRenameFocus.current = account.instanceId;
                            setRenamingInstanceId(undefined);
                          })
                          .catch(() => {
                            restoreRenameInputFocus.current = true;
                            setRenameError(l10n.t("settings.renameFailed"));
                          })
                          .finally(() => setRenamePending(false));
                      }}
                    >
                      <span aria-hidden="true">{l10n.t("common.save")}</span>
                    </button>
                    <button
                      type="button"
                      aria-label={l10n.t("settings.cancelRenameNamed", {
                        label: account.label,
                      })}
                      disabled={renamePending}
                      onClick={() => {
                        restoreRenameInputFocus.current = false;
                        setRenameError("");
                        restoreRenameFocus.current = account.instanceId;
                        setRenamingInstanceId(undefined);
                      }}
                    >
                      <span aria-hidden="true">{l10n.t("common.cancel")}</span>
                    </button>
                    {renamePending ? (
                      <p className="settings-rename__feedback" role="status">
                        {l10n.t("settings.renaming")}
                      </p>
                    ) : renameError ? (
                      <p className="settings-rename__feedback" role="alert">
                        {renameError}
                      </p>
                    ) : null}
                  </div>
                ) : (
                  <button
                    ref={(element) => {
                      renameTriggerRefs.current[account.instanceId] = element;
                    }}
                    type="button"
                    aria-label={l10n.t("settings.renameNamed", {
                      label: account.label,
                    })}
                    data-focus-key={`manage-rename-${account.instanceId}`}
                    onClick={() => {
                      restoreRenameInputFocus.current = false;
                      setRenameError("");
                      setLabelDraft(account.userLabel ?? "");
                      setConfirmDisconnectId(undefined);
                      setRenamingInstanceId(account.instanceId);
                    }}
                  >
                    <span aria-hidden="true">{l10n.t("common.rename")}</span>
                  </button>
                )}
                {account.replaceKey ? (
                  <button
                    type="button"
                    aria-label={l10n.t("settings.replaceKeyNamed", {
                      label: account.label,
                    })}
                    data-focus-key={`manage-replace-${account.instanceId}`}
                    onClick={() => onReplaceApiKey(account.instanceId)}
                  >
                    <span aria-hidden="true">{l10n.t("common.replaceKey")}</span>
                  </button>
                ) : null}
                {account.reconnect ? (
                  <div className="provider-manage__signin">
                    <button
                      type="button"
                      className="provider-manage__signin-action"
                      aria-label={l10n.t("providerDetail.signInAgainNamed", {
                        label: account.label,
                      })}
                      data-focus-key={`manage-reconnect-${account.instanceId}`}
                      onClick={() => onReconnectInstance(account.instanceId)}
                    >
                      <span aria-hidden="true">
                        {l10n.t("providerDetail.signInAgain")}
                      </span>
                    </button>
                    {account.reconnectReason ? (
                      <p className="provider-manage__signin-reason">
                        {l10n.t(
                          account.reconnectReason === "replaced"
                            ? "providerDetail.signInAgainReplaced"
                            : "providerDetail.signInAgainEnded",
                        )}
                      </p>
                    ) : null}
                  </div>
                ) : null}
                {confirmingDisconnect ? null : (
                  <button
                    ref={(element) => {
                      disconnectTriggerRefs.current[account.instanceId] = element;
                    }}
                    type="button"
                    aria-label={l10n.t("settings.disconnectNamed", {
                      label: account.label,
                    })}
                    data-focus-key={`manage-disconnect-${account.instanceId}`}
                    className="settings-provider-actions__disconnect"
                    onClick={() => {
                      setRenamingInstanceId(undefined);
                      setConfirmDisconnectId(account.instanceId);
                    }}
                  >
                    <span aria-hidden="true">{l10n.t("common.disconnect")}</span>
                  </button>
                )}
              </div>
              <label className="settings-provider-arrange__visibility">
                <span aria-hidden="true">{l10n.t("settings.showOnOverview")}</span>
                <span className="settings-toggle__control">
                  <input
                    type="checkbox"
                    role="switch"
                    aria-label={l10n.t("settings.showOnOverviewNamed", {
                      label: account.label,
                    })}
                    checked={!account.hidden}
                    onChange={(event) =>
                      onSetInstanceHidden(
                        account.instanceId,
                        !event.currentTarget.checked,
                      )
                    }
                  />
                  <span className="settings-toggle__track" aria-hidden="true">
                    <span />
                  </span>
                </span>
              </label>
              {confirmingDisconnect ? (
                <div
                  className="delete-confirmation settings-disconnect-confirm"
                  role="group"
                  aria-label={l10n.t("providerDetail.disconnectConfirmGroup")}
                >
                  <p>{l10n.t("providerDetail.disconnectConfirmWarning")}</p>
                  <div className="confirmation-actions">
                    <button
                      className="button button--danger"
                      type="button"
                      aria-label={l10n.t("providerDetail.disconnectConfirmNamed", {
                        label: account.label,
                      })}
                      autoFocus
                      onClick={() => onDisconnectInstance(account.instanceId)}
                    >
                      {l10n.t("providerDetail.disconnectConfirm")}
                    </button>
                    <button
                      className="button button--secondary"
                      type="button"
                      aria-label={l10n.t("providerDetail.disconnectCancelNamed", {
                        label: account.label,
                      })}
                      onClick={() => {
                        restoreDisconnectFocus.current = account.instanceId;
                        setConfirmDisconnectId(undefined);
                      }}
                    >
                      {l10n.t("common.cancel")}
                    </button>
                  </div>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      {onAddAccount ? (
        <button
          className="button button--secondary provider-manage__add"
          type="button"
          aria-label={l10n.t("connections.addAccountFor", {
            provider: localizeProviderName(providerKind),
          })}
          data-focus-key={`manage-add-account-${providerKind}`}
          onClick={onAddAccount}
        >
          {l10n.t("connections.addAccount")}
        </button>
      ) : addAccountUnavailable === "single-account" ? (
        <p className="provider-manage__single">{l10n.t("connections.oneAccountOnly")}</p>
      ) : null}
    </section>
  );
}
