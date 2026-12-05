import React, { useLayoutEffect, useRef } from "react";

import { l10n } from "../../../i18n/index";
import {
  connectionHelpUrl,
  localizeOperation,
} from "../../../i18n/presentation";
import {
  type ProviderInstanceId,
  type ProviderKind,
  type ProviderOperation,
} from "../../../domain/public-protocol";
import { localizeProviderName } from "../../../i18n/presentation";
import { Icon } from "../components/Icon";
import { InteractionBanner } from "../components/InteractionBanner";
import { PageHeader } from "../components/PageHeader";
import type { ProviderCardProps } from "../components/ProviderCard";
import { ProviderMark } from "../components/ProviderMark";
import { DetailTables } from "../components/DetailTables";
import { FullBarHelp, PoolCue } from "../components/PoolCue";
import { QuotaBars } from "../components/QuotaBars";
import { StatusChip } from "../components/StatusChip";
import type { ProviderDeepLink } from "../navigation";
import {
  MANAGE_SECTION_ID,
  ManageSection,
  manageRowId,
  type ManageAccount,
} from "./ManageSection";

export { MANAGE_SECTION_ID };

export interface ProviderDetailViewProps {
  providerKind: ProviderKind;
  /** Every connected account of this provider, in saved order. */
  accounts: ProviderCardProps[];
  /** The same accounts, with the options Manage needs. */
  manageAccounts: ManageAccount[];
  operations: Partial<Record<ProviderInstanceId, ProviderOperation>>;
  /** Opens the page at one account, or at the Manage anchor. */
  deepLink?: ProviderDeepLink;
  onBack: () => void;
  onHome: () => void;
  onRefreshInstance: (instanceId: ProviderInstanceId) => void;
  onOpenHistory: (
    instanceId: ProviderInstanceId,
    metricId?: string,
    focusKey?: string,
  ) => void;
  onRenameInstance: (
    instanceId: ProviderInstanceId,
    userLabel?: string,
  ) => Promise<boolean>;
  onSetInstanceHidden: (instanceId: ProviderInstanceId, hidden: boolean) => void;
  onReconnectInstance: (instanceId: ProviderInstanceId) => void;
  onReplaceApiKey: (instanceId: ProviderInstanceId) => void;
  /** Absent when this provider cannot take another account. */
  onAddAccount?: () => void;
  addAccountUnavailable?: "single-account" | "cannot-create";
  onDisconnectInstance: (instanceId: ProviderInstanceId) => void;
}

/** DOM id for one account's section. Instance ids contain a colon. */
export function accountSectionId(instanceId: ProviderInstanceId): string {
  return `provider-account-${instanceId.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
}

function statusFor(
  provider: ProviderCardProps,
  operation: ProviderOperation | undefined,
): { label: string; attention: boolean } {
  if (operation) {
    return {
      label: localizeOperation(operation),
      attention: operation === "waiting_for_session",
    };
  }

  if (provider.stale) {
    return {
      label: l10n.t("status.stale", {
        freshness: provider.freshness ?? l10n.t("status.staleFallback"),
      }),
      attention: true,
    };
  }

  if (provider.attemptMessage) {
    return {
      label: provider.freshness
        ? l10n.t("status.attention", { freshness: provider.freshness })
        : l10n.t("status.needsAttention"),
      attention: true,
    };
  }

  return {
    label: provider.freshness ?? l10n.t("status.noUsageYet"),
    attention: false,
  };
}

function scrollToManage(instanceId: ProviderInstanceId): void {
  const row = document.getElementById(manageRowId(instanceId));
  const target = row ?? document.getElementById(MANAGE_SECTION_ID);
  if (!target) return;
  const reduced =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (typeof target.scrollIntoView === "function") {
    target.scrollIntoView({
      block: "start",
      inline: "nearest",
      behavior: reduced ? "auto" : "smooth",
    });
  }
  const rename = row?.querySelector<HTMLElement>(
    `[data-focus-key="manage-rename-${instanceId}"]`,
  );
  (rename ?? target).focus({ preventScroll: true });
}

function accountActions(
  provider: ProviderCardProps,
  operation: ProviderOperation | undefined,
  onRefreshInstance: (instanceId: ProviderInstanceId) => void,
): React.ReactNode {
  return (
    <>
      <button
        className="icon-button"
        type="button"
        aria-label={l10n.t("providerDetail.refreshNamed", {
          label: provider.instanceLabel,
        })}
        title={l10n.t("providerDetail.refreshNamed", {
          label: provider.instanceLabel,
        })}
        data-focus-key={`provider-refresh-${provider.instanceId}`}
        disabled={operation !== undefined}
        onClick={() => onRefreshInstance(provider.instanceId)}
      >
        <Icon name="refresh" className={operation ? "icon--spin" : ""} />
      </button>
      <button
        className="icon-button"
        type="button"
        aria-label={l10n.t("providerDetail.manageNamed", {
          label: provider.instanceLabel,
        })}
        title={l10n.t("providerDetail.manageNamed", {
          label: provider.instanceLabel,
        })}
        data-focus-key={`provider-manage-${provider.instanceId}`}
        onClick={() => scrollToManage(provider.instanceId)}
      >
        <Icon name="settings" />
      </button>
    </>
  );
}

function AccountSection({
  provider,
  operation,
  headed = true,
  actions,
  onOpenHistory,
}: {
  provider: ProviderCardProps;
  operation?: ProviderOperation;
  /** False when the page header already names this only account. */
  headed?: boolean;
  /**
   * The account's buttons. The page header holds them for one account;
   * each account holds its own when the page lists several.
   */
  actions?: React.ReactNode;
  onOpenHistory: (
    instanceId: ProviderInstanceId,
    metricId?: string,
    focusKey?: string,
  ) => void;
}) {
  const status = statusFor(provider, operation);
  const showingLastKnown =
    provider.hasSnapshot &&
    (operation !== undefined || provider.stale || Boolean(provider.attemptMessage));
  const historyMetricId =
    provider.usageGroups.flatMap((group) => group.quotas)[0]?.id ??
    provider.historyMetricId;
  const interactionMessage =
    provider.attemptMessage ??
    (operation === "waiting_for_session"
      ? l10n.t("refresh.kimiWaitingWithValues")
      : undefined);

  return (
    <article
      className="provider-detail"
      id={accountSectionId(provider.instanceId)}
      aria-label={provider.instanceLabel}
    >
      {headed ? (
      <div className="provider-account__heading">
        <h2>{provider.instanceLabel}</h2>
        {provider.plan ? <span>{provider.plan}</span> : null}
        <div className="provider-account__actions">{actions}</div>
      </div>
      ) : null}
        <div className="provider-detail__status">
          <ProviderMark providerId={provider.providerId} size="md" />
          <StatusChip
            label={status.label}
            tone={status.attention ? "attention" : "neutral"}
          />
          {provider.readSource ? (
            <span className="provider-detail__source">
              {l10n.t(
                provider.readSource === "saved"
                  ? "providerDetail.readSourceSaved"
                  : "providerDetail.readSourceBrowser",
              )}
            </span>
          ) : null}
          {showingLastKnown ? (
            <span>{l10n.t("providerDetail.showingLastKnown")}</span>
          ) : null}
        </div>

        {interactionMessage ? (
          <InteractionBanner>{interactionMessage}</InteractionBanner>
        ) : null}

        {provider.hasSnapshot && provider.snapshotNotice ? (
          <p className="illustrative-note">{provider.snapshotNotice}</p>
        ) : null}

        {provider.hasSnapshot
          ? provider.usageGroups.map((group) => {
              const headingId = `provider-detail-${provider.instanceId.replace(/[^a-zA-Z0-9_-]/g, "-")}-${group.id}`;
              return (
                <section
                  className="detail-group"
                  aria-labelledby={headingId}
                  key={group.id}
                >
                  <div className="detail-group__heading">
                    <h2 id={headingId}>{group.label}</h2>
                    <span>{l10n.t("providerDetail.usageGroup")}</span>
                  </div>
                  {group.description ? <p>{group.description}</p> : null}
                  {group.quotas.length ? (
                    <div className="detail-group__quotas">
                      {group.quotas.map((quota) => {
                        const historyFocusKey =
                          `provider-history-${provider.instanceId}-${quota.id}`;

                        return (
                          <PoolCue key={quota.id} role={quota.role} ageLabel={quota.ageLabel}>
                            <QuotaBars
                              {...quota}
                              mode={provider.mode}
                              historyLabel={l10n.t("quota.historyNamed", {
                                instance: provider.instanceLabel,
                                label: quota.label,
                              })}
                              historyFocusKey={historyFocusKey}
                              onOpenHistory={(metricId) =>
                                onOpenHistory(
                                  provider.instanceId,
                                  metricId,
                                  historyFocusKey,
                                )
                              }
                            />
                          </PoolCue>
                        );
                      })}
                      <FullBarHelp />
                    </div>
                  ) : null}
                  {group.values.length ? (
                    <div className="detail-group__credits">
                      {group.values.map((metric) => (
                        <div className="credit-row" key={metric.id}>
                          <span>{metric.label}</span>
                          <strong>{metric.value}</strong>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </section>
              );
            })
          : (
            <p className="illustrative-note">{provider.emptyDescription}</p>
          )}

        {provider.detailTables?.length ? (
          <DetailTables
            tables={provider.detailTables}
            now={provider.now ?? Date.now()}
          />
        ) : null}

        {historyMetricId || provider.usagePageUrl ? (
          <div className="detail-actions">
            {historyMetricId ? (
              <button
                className="detail-history-action"
                type="button"
                aria-label={l10n.t("providerDetail.openHistoryNamed", {
                  label: provider.instanceLabel,
                })}
                data-focus-key={`provider-history-${provider.instanceId}`}
                onClick={() => onOpenHistory(provider.instanceId, historyMetricId)}
              >
                <Icon name="trending-up" />
                {l10n.t("providerDetail.openHistory")}
              </button>
            ) : null}
            {provider.usagePageUrl ? (
              <a
                className="detail-history-action"
                href={provider.usagePageUrl}
                rel="noopener noreferrer"
                target="_blank"
                aria-label={l10n.t("providerDetail.openUsageNamed", {
                  label: provider.instanceLabel,
                })}
              >
                <Icon name="external" />
                {l10n.t("providerDetail.openUsage")}
              </a>
            ) : null}
          </div>
        ) : null}

        <section
          className="connection-surface"
          aria-labelledby={`${accountSectionId(provider.instanceId)}-connection`}
        >
          <h2 id={`${accountSectionId(provider.instanceId)}-connection`}>
            {l10n.t("providerDetail.connectionTitle")}
          </h2>
          <p>
            <a
              href={connectionHelpUrl(provider.providerId)}
              target="_blank"
              rel="noopener noreferrer"
            >
              {l10n.t("connections.howItConnects")}
            </a>
          </p>
        </section>
      </article>
  );
}

export function ProviderDetailView({
  providerKind,
  accounts,
  manageAccounts,
  operations,
  deepLink,
  onBack,
  onHome,
  onRefreshInstance,
  onOpenHistory,
  onRenameInstance,
  onSetInstanceHidden,
  onReconnectInstance,
  onReplaceApiKey,
  onAddAccount,
  addAccountUnavailable,
  onDisconnectInstance,
}: ProviderDetailViewProps) {
  const providerName = localizeProviderName(providerKind);
  // One account reads like today's page, named for that account. Several
  // accounts share one page, named for the provider.
  const pageTitle =
    accounts.length === 1
      ? (accounts[0]?.instanceLabel ?? providerName)
      : providerName;
  const pageRef = useRef<HTMLElement>(null);

  // A deep link opens the page at one account or at Manage during layout,
  // before the cockpit's screen effect. That effect leaves this position in
  // place. The target can be gone: a dropped or disconnected account falls
  // back to the page top.
  useLayoutEffect(() => {
    const page = pageRef.current;
    if (!page) return;
    const targetId =
      deepLink?.at === "manage"
        ? MANAGE_SECTION_ID
        : deepLink?.at === "account"
          ? accountSectionId(deepLink.instanceId)
          : undefined;
    const target = targetId
      ? page.querySelector<HTMLElement>(`#${CSS.escape(targetId)}`)
      : null;
    if (!target) {
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
      return;
    }
    const reduced =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (typeof target.scrollIntoView === "function") {
      target.scrollIntoView({
        block: "start",
        inline: "nearest",
        behavior: reduced ? "auto" : "smooth",
      });
    }
  }, [deepLink, accounts]);

  if (accounts.length === 0) {
    return (
      <section className="screen" aria-label={l10n.t("providerDetail.screenUnavailable")}>
        <PageHeader
          title={l10n.t("providerDetail.titleUnavailable")}
          subtitle={l10n.t("providerDetail.subtitleUnavailable")}
          backLabel={l10n.t("common.overview")}
          onBack={onBack}
        />
        <div className="screen-body">
          <p className="illustrative-note">
            {l10n.t("providerDetail.unavailableNote")}
          </p>
          <button className="button button--secondary" type="button" onClick={onHome}>
            {l10n.t("providerDetail.returnToOverview")}
          </button>
        </div>
      </section>
    );
  }

  return (
    <section
      className="screen"
      ref={pageRef}
      aria-label={l10n.t("providerDetail.screenNamed", { label: pageTitle })}
    >
      <PageHeader
        title={pageTitle}
        subtitle={
          accounts.length === 1
            ? accounts[0]?.plan
              ? l10n.t("providerDetail.subtitleWithPlan", {
                  provider: providerName,
                  plan: accounts[0].plan,
                })
              : l10n.t("providerDetail.subtitle", { provider: providerName })
            : l10n.t("providerDetail.accountsHeading")
        }
        backLabel={l10n.t("common.overview")}
        onBack={onBack}
        actions={
          accounts.length === 1 && accounts[0]
            ? accountActions(
                accounts[0],
                operations[accounts[0].instanceId],
                onRefreshInstance,
              )
            : undefined
        }
      />
      <div className="screen-body provider-accounts">
        {accounts.map((account) => (
          <AccountSection
            key={account.instanceId}
            provider={account}
            operation={operations[account.instanceId]}
            headed={accounts.length > 1}
            actions={
              accounts.length > 1
                ? accountActions(
                    account,
                    operations[account.instanceId],
                    onRefreshInstance,
                  )
                : undefined
            }
            onOpenHistory={onOpenHistory}
          />
        ))}
        <ManageSection
          providerKind={providerKind}
          accounts={manageAccounts}
          onRenameInstance={onRenameInstance}
          onSetInstanceHidden={onSetInstanceHidden}
          onReconnectInstance={onReconnectInstance}
          onReplaceApiKey={onReplaceApiKey}
          onAddAccount={onAddAccount}
          addAccountUnavailable={addAccountUnavailable}
          onDisconnectInstance={onDisconnectInstance}
        />
      </div>
    </section>
  );
}
