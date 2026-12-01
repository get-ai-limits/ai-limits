import type { Ref } from "react";
import React, { useEffect, useRef } from "react";

import {
  isSupportedLocale,
  l10n,
  localeDisplayName,
  SUPPORTED_LOCALES,
  type SupportedLocale,
} from "../../../i18n/index";
import {
  localizePlanLabel,
  localizeProviderName,
} from "../../../i18n/presentation";
import {
  type ProviderInstanceView,
  type ProviderKind,
} from "../../../domain/public-protocol";
import { Icon } from "../components/Icon";
import { OpenSourceFooter } from "../components/OpenSourceFooter";
import { PageHeader } from "../components/PageHeader";
import { ProviderMark } from "../components/ProviderMark";

export interface SettingsViewProps {
  autoRefresh: boolean;
  autoRefreshPending: boolean;
  localeOverride?: SupportedLocale;
  instances: ProviderInstanceView[];
  now: number;
  confirmDelete: boolean;
  addProviderButtonRef: Ref<HTMLButtonElement>;
  closeLabel?: string;
  onClose: () => void;
  onAddProvider: () => void;
  onAutoRefreshChange: (enabled: boolean) => void;
  onLocaleOverrideChange: (locale: SupportedLocale | undefined) => void;
  /** A provider row opens that provider's page at Manage. */
  onOpenProvider: (providerKind: ProviderKind) => void;
  onDeleteLocalData: () => void;
  onConfirmDeleteChange: (confirm: boolean) => void;
}

const STALE_AFTER_MS = 35 * 60 * 1_000;

interface ProviderLine {
  providerKind: ProviderKind;
  name: string;
  accountCount: number;
  plan?: string;
  attention: boolean;
  statusLabel: string;
}

function providerLines(
  instances: ProviderInstanceView[],
  now: number,
): ProviderLine[] {
  const lines: ProviderLine[] = [];
  for (const instance of instances) {
    const existing = lines.find(
      (line) => line.providerKind === instance.providerKind,
    );
    const attention = instanceNeedsAttention(instance, now);
    if (existing) {
      existing.accountCount += 1;
      if (attention) {
        existing.attention = true;
        existing.statusLabel = l10n.t("status.needsAttention");
      }
      continue;
    }
    const plan = localizePlanLabel(
      instance.providerKind,
      instance.snapshot?.planLabel,
    )?.trim();
    lines.push({
      providerKind: instance.providerKind,
      name: localizeProviderName(instance.providerKind),
      accountCount: 1,
      ...(plan ? { plan } : {}),
      attention,
      statusLabel: attention
        ? l10n.t("status.needsAttention")
        : l10n.t("status.connected"),
    });
  }
  return lines;
}

function instanceNeedsAttention(
  instance: ProviderInstanceView,
  now: number,
): boolean {
  const snapshot = instance.snapshot;
  if (!snapshot) return true;
  if (now - snapshot.fetchedAt > STALE_AFTER_MS) return true;
  const outcome = instance.lastAttempt?.outcome;
  if (!outcome || outcome.kind === "success") return false;
  if (
    outcome.kind === "failure" &&
    outcome.category === "temporary_error" &&
    instance.lastAttempt?.trigger === "scheduled"
  ) {
    return false;
  }
  return true;
}

function lineMeta(line: ProviderLine): string {
  if (line.accountCount > 1) {
    return l10n.count("settings.accountCount", line.accountCount);
  }
  return line.plan ?? l10n.count("settings.accountCount", 1);
}

export function SettingsView({
  autoRefresh,
  autoRefreshPending,
  localeOverride,
  instances,
  now,
  confirmDelete,
  addProviderButtonRef,
  closeLabel = l10n.t("common.overview"),
  onClose,
  onAddProvider,
  onAutoRefreshChange,
  onLocaleOverrideChange,
  onOpenProvider,
  onDeleteLocalData,
  onConfirmDeleteChange,
}: SettingsViewProps) {
  const deleteTriggerRef = useRef<HTMLButtonElement>(null);
  const restoreDeleteFocus = useRef(false);
  const lines = providerLines(instances, now);

  useEffect(() => {
    if (!confirmDelete && restoreDeleteFocus.current) {
      restoreDeleteFocus.current = false;
      deleteTriggerRef.current?.focus();
    }
  }, [confirmDelete]);

  return (
    <section
      className="screen settings-panel"
      aria-label={l10n.t("settings.screen")}
    >
      <PageHeader
        title={l10n.t("settings.title")}
        backLabel={closeLabel}
        onBack={onClose}
      />

      <div className="settings-screen screen-body">
        <section className="settings-surface" aria-labelledby="language-title">
          <div className="settings-language">
            <span className="settings-toggle__copy">
              <strong id="language-title">{l10n.t("settings.language")}</strong>
            </span>
            <select
              className="settings-language__select"
              aria-label={l10n.t("settings.language")}
              value={localeOverride ?? ""}
              onChange={(event) => {
                const value = event.currentTarget.value;
                onLocaleOverrideChange(
                  isSupportedLocale(value) ? value : undefined,
                );
              }}
            >
              <option value="">
                {l10n.t("settings.languageFollowChrome")}
              </option>
              {SUPPORTED_LOCALES.map((locale) => (
                <option key={locale} value={locale}>
                  {localeDisplayName(locale)}
                </option>
              ))}
            </select>
          </div>
        </section>

        <section className="settings-surface" aria-labelledby="automatic-refresh-title">
          <label className="settings-toggle">
            <span className="settings-toggle__copy">
              <strong id="automatic-refresh-title">
                {l10n.t("settings.automaticRefresh")}
              </strong>
            </span>
            <span className="settings-toggle__control">
              <input
                type="checkbox"
                role="switch"
                aria-label={l10n.t("settings.automaticRefresh")}
                checked={autoRefresh}
                disabled={autoRefreshPending}
                aria-busy={autoRefreshPending}
                onChange={(event) =>
                  onAutoRefreshChange(event.currentTarget.checked)
                }
              />
              <span className="settings-toggle__track" aria-hidden="true">
                <span />
              </span>
            </span>
          </label>
          <p className="settings-state">
            {autoRefresh
              ? l10n.t("settings.automaticOn")
              : l10n.t("settings.automaticOff")}
          </p>
        </section>

        <section className="settings-surface" aria-labelledby="connected-providers-title">
          <div className="settings-surface__heading">
            <h2 id="connected-providers-title">
              {l10n.t("settings.connectedProviders")}
            </h2>
            <button
              ref={addProviderButtonRef}
              className="settings-add-action"
              type="button"
              onClick={onAddProvider}
            >
              <span aria-hidden="true">+</span>
              {l10n.t("common.addProvider")}
            </button>
          </div>
          {lines.length ? (
            <ul className="settings-provider-list">
              {lines.map((line) => {
                const meta = lineMeta(line);
                return (
                  <li key={line.providerKind}>
                    <button
                      type="button"
                      className="settings-provider-row"
                      aria-label={l10n.t("settings.openProvider", {
                        provider: line.name,
                      })}
                      data-settings-provider={line.providerKind}
                      onClick={() => onOpenProvider(line.providerKind)}
                    >
                      <ProviderMark providerId={line.providerKind} size="sm" />
                      <span className="settings-provider-copy">
                        <strong>{line.name}</strong>
                        <p>{meta}</p>
                      </span>
                      <span
                        className={
                          line.attention
                            ? "status-chip status-chip--attention status-chip--dot settings-provider-status"
                            : "status-chip status-chip--dot settings-provider-status"
                        }
                        title={line.statusLabel}
                      >
                        <span aria-hidden="true" className="status-chip__dot" />
                        <span className="visually-hidden">{line.statusLabel}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="settings-copy">{l10n.t("settings.noProviders")}</p>
          )}
        </section>

        <section className="danger-zone settings-surface" aria-labelledby="local-data-title">
          <h2 id="local-data-title">{l10n.t("settings.deleteTitle")}</h2>
          <p>{l10n.t("settings.deleteExplanation")}</p>
          {confirmDelete ? (
            <div className="delete-confirmation" role="group" aria-label={l10n.t("settings.confirmGroup")}>
              <p>{l10n.t("settings.confirmWarning")}</p>
              <div className="confirmation-actions">
                <button
                  className="button button--danger"
                  type="button"
                  aria-label={l10n.t("settings.confirmDeleteNamed")}
                  autoFocus
                  onClick={() => {
                    onConfirmDeleteChange(false);
                    onDeleteLocalData();
                  }}
                >
                  {l10n.t("settings.confirmDelete")}
                </button>
                <button
                  className="button button--secondary"
                  type="button"
                  aria-label={l10n.t("settings.cancelDeleteNamed")}
                  onClick={() => {
                    restoreDeleteFocus.current = true;
                    onConfirmDeleteChange(false);
                  }}
                >
                  {l10n.t("common.cancel")}
                </button>
              </div>
            </div>
          ) : (
            <button
              ref={deleteTriggerRef}
              className="button button--danger-outline danger-zone__trigger"
              type="button"
              aria-label={l10n.t("settings.deleteAll")}
              onClick={() => onConfirmDeleteChange(true)}
            >
              <span className="danger-zone__trigger-surface">
                <Icon name="trash" />
                {l10n.t("settings.deleteAll")}
              </span>
            </button>
          )}
        </section>

        <section className="settings-surface community-surface" aria-labelledby="community-title">
          <h2 id="community-title">{l10n.t("settings.community")}</h2>
          <OpenSourceFooter />
        </section>

        <p className="illustrative-note">
          {l10n.t("settings.localOnlyNote")}
        </p>
      </div>
    </section>
  );
}
