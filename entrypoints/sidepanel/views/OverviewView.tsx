import type { Ref } from "react";
import React, { useEffect, useRef, useState } from "react";

import { l10n } from "../../../i18n/index";
import type {
  ApiKeyProviderKind,
  ProviderInstanceId,
  ProviderKind,
  ProviderOperation,
} from "../../../domain/public-protocol";
import { ArrangeList } from "../components/ArrangeList";
import { CompactRow, useExpandedAccounts } from "../components/CompactRow";
import { Icon } from "../components/Icon";

import {
  ProviderCard,
  type ProviderCardProps,
  type QuotaView,
} from "../components/ProviderCard";
import { ProviderMark } from "../components/ProviderMark";
import { withPoolAges } from "../Cockpit";
import type { BalanceMetric } from "../../../domain/public-protocol";
import { groupByKey } from "../arrangement";
import type { OverviewModel, OverviewPool } from "../model/overview";

export interface OverviewProvider {
  instanceId: ProviderInstanceId;
  providerKind: ProviderKind;
  card: Omit<ProviderCardProps, "operation" | "action">;
  /** The headline balance, when the model picked a balance rather than a bar. */
  headlineBalance?: BalanceMetric;
  needsApiKeyReplacement?: boolean;
  /** The browser is on another account; Reconnect signs this card in again. */
  needsSignIn?: boolean;
  /** Saved pin. Hidden still wins, so a pinned hidden account stays out. */
  pinned?: boolean;
}

export interface OverviewViewProps {
  providers: OverviewProvider[];
  /**
   * Connected accounts in saved order, grouped by provider. The list renders
   * `providers`; the model is the same accounts with used-up state and pool age.
   */
  model: OverviewModel;
  providerOperations: Partial<Record<ProviderInstanceId, ProviderOperation>>;
  addProviderButtonRef: Ref<HTMLButtonElement>;
  onAddProvider: (invoker: HTMLButtonElement) => void;
  onRefreshInstance: (instanceId: ProviderInstanceId) => void;
  onOpenProvider: (instanceId: ProviderInstanceId) => void;
  onOpenHistory: (instanceId: ProviderInstanceId, metricId: string) => void;
  onReplaceApiKey: (
    providerKind: ApiKeyProviderKind,
    instanceId: ProviderInstanceId,
  ) => void;
  onReorderProviders?: (instanceIds: ProviderInstanceId[]) => void;
  onSetProviderHidden?: (instanceId: ProviderInstanceId, hidden: boolean) => void;
  onSetProviderPinned?: (instanceId: ProviderInstanceId, pinned: boolean) => void;
  onReconnectInstance?: (
    providerKind: ProviderKind,
    instanceId: ProviderInstanceId,
  ) => void;
  /**
   * Providers that can take another account. A group of two or more visible
   * accounts shows Add account only when its provider is in this list.
   */
  addableProviderKinds?: readonly ProviderKind[];
  onAddAccount?: (providerKind: ProviderKind) => void;
}

function cardProps(
  provider: OverviewProvider & { plan: OverviewModel["plans"][number] },
  providerOperations: OverviewViewProps["providerOperations"],
  handlers: Pick<
    OverviewViewProps,
    | "onOpenProvider"
    | "onOpenHistory"
    | "onRefreshInstance"
    | "onReplaceApiKey"
    | "onReconnectInstance"
  >,
): ProviderCardProps {
  const { instanceId, providerKind, card, plan, needsApiKeyReplacement, needsSignIn } = provider;
  const operation = providerOperations[instanceId];
  const aged = withPoolAges(card, plan.pools);
  return {
    ...aged,
    usedUp: plan.exhausted,
    operation,
    onOpenDetails: () => handlers.onOpenProvider(instanceId),
    onOpenHistory: card.hasSnapshot
      ? (metricId) => handlers.onOpenHistory(instanceId, metricId)
      : undefined,
    action: operation
      ? undefined
      : needsApiKeyReplacement
        ? {
            label: l10n.t("overview.replaceKey"),
            accessibleLabel: l10n.t("overview.replaceKeyNamed", {
              label: card.instanceLabel,
            }),
            title: l10n.t("overview.replaceKeyNamed", {
              label: card.instanceLabel,
            }),
            icon: "key",
            repair: true,
            focusKey: `overview-replace-api-key-${instanceId}`,
            onClick: () =>
              handlers.onReplaceApiKey(providerKind as ApiKeyProviderKind, instanceId),
          }
        : needsSignIn && handlers.onReconnectInstance
          ? {
              label: l10n.t("common.reconnect"),
              accessibleLabel: l10n.t("overview.reconnectNamed", {
                label: card.instanceLabel,
              }),
              title: l10n.t("overview.reconnectNamed", {
                label: card.instanceLabel,
              }),
              repair: true,
              focusKey: `overview-reconnect-${instanceId}`,
              onClick: () => handlers.onReconnectInstance!(providerKind, instanceId),
            }
          : {
              label: l10n.t("common.refresh"),
              accessibleLabel: l10n.t("overview.refreshNamed", {
                label: card.instanceLabel,
              }),
              focusKey: `overview-refresh-${instanceId}`,
              onClick: () => handlers.onRefreshInstance(instanceId),
            },
  };
}

export function OverviewView({
  providers,
  model,
  providerOperations,
  addProviderButtonRef,
  onAddProvider,
  onRefreshInstance,
  onOpenProvider,
  onOpenHistory,
  onReplaceApiKey,
  onReorderProviders = () => undefined,
  onSetProviderHidden = () => undefined,
  onSetProviderPinned = () => undefined,
  onReconnectInstance,
  addableProviderKinds = [],
  onAddAccount,
}: OverviewViewProps) {
  const [arranging, setArranging] = useState(false);
  const arrangeButtonRef = useRef<HTMLButtonElement>(null);
  const doneButtonRef = useRef<HTMLButtonElement>(null);
  const focusOnModeChange = useRef(false);
  const overviewRef = useRef<HTMLElement>(null);
  const focusShownProvider = useRef<ProviderInstanceId | undefined>(undefined);
  const planById = new Map(model.plans.map((plan) => [plan.instanceId, plan]));
  const listed = providers.flatMap((provider) => {
    const plan = planById.get(provider.instanceId);
    return plan === undefined ? [] : [{ ...provider, plan }];
  });
  const visibleProviders = listed.filter(({ plan }) => !plan.hidden);
  const pinnedProviders = visibleProviders.filter(({ pinned }) => pinned);
  const hiddenProviders = listed.filter(({ plan }) => plan.hidden);
  const hiddenSummaryRef = useRef<HTMLElement>(null);
  const [expandedAccounts, toggleExpanded] = useExpandedAccounts();

  useEffect(() => {
    if (!focusOnModeChange.current) return;
    focusOnModeChange.current = false;
    (arranging ? doneButtonRef : arrangeButtonRef).current?.focus();
  }, [arranging]);

  // Showing a provider removes the button that was pressed, so focus moves
  // to that provider's card once it is back on the Overview. Showing applies
  // at once, so a card missing from that next update means it failed, and
  // focus must not jump there if the provider appears much later.
  useEffect(() => {
    const instanceId = focusShownProvider.current;
    if (!instanceId) return;
    focusShownProvider.current = undefined;
    const row = overviewRef.current?.querySelector<HTMLElement>(
      `[data-focus-key="overview-provider-${instanceId}"]`,
    );
    if (!row) return;
    if (row.getAttribute("aria-expanded") === "false") {
      row.click();
    }
    row.focus();
  }, [providers]);

  const showPinned = (instanceId: ProviderInstanceId) => {
    const card = overviewRef.current?.querySelector<HTMLElement>(
      `#pinned-card-${instanceId.replace(/[^a-zA-Z0-9_-]/g, "-")}`,
    );
    if (!card) return;
    card.scrollIntoView?.({ block: "nearest" });
    card.focus();
  };

  const showProvider = (instanceId: ProviderInstanceId) => {
    focusShownProvider.current = instanceId;
    onSetProviderHidden(instanceId, false);
  };

  const setArrangingWithFocus = (next: boolean) => {
    focusOnModeChange.current = true;
    setArranging(next);
  };

  if (arranging) {
    return (
      <section aria-labelledby="overview-arrange-title">
        <h2 className="visually-hidden" id="overview-title">
          {l10n.t("overview.screen")}
        </h2>
        <div className="arrange-heading">
          <h3 id="overview-arrange-title">{l10n.t("overview.arrangeTitle")}</h3>
          <button
            ref={doneButtonRef}
            className="button button--secondary arrange-heading__done"
            type="button"
            onClick={() => setArrangingWithFocus(false)}
          >
            {l10n.t("overview.done")}
          </button>
        </div>
        <ArrangeList
          items={listed.map(({ instanceId, providerKind, card, plan }) => ({
            instanceId,
            providerKind,
            label: card.instanceLabel,
            hidden: plan.hidden,
          }))}
          onReorder={onReorderProviders}
          onSetHidden={onSetProviderHidden}
        />
      </section>
    );
  }

  return (
    <section aria-labelledby="overview-title" ref={overviewRef}>
      <h2 className="visually-hidden" id="overview-title">
        {l10n.t("overview.screen")}
      </h2>
      {visibleProviders.length === 0 && hiddenProviders.length > 0 ? (
        <div className="overview-all-hidden">
          <h3>{l10n.t("overview.allHiddenTitle")}</h3>
          <p>{l10n.t("overview.allHiddenCopy")}</p>
          <button
            className="button button--secondary"
            type="button"
            onClick={() =>
              hiddenProviders.forEach(({ instanceId }, index) =>
                index === 0
                  ? showProvider(instanceId)
                  : onSetProviderHidden(instanceId, false),
              )
            }
          >
            {l10n.t("overview.showAll")}
          </button>
        </div>
      ) : null}
      {pinnedProviders.length > 0 ? (
        <div className="pinned-group">
          {pinnedProviders.map((provider) => (
            <ProviderCard
              key={provider.instanceId}
              {...cardProps(provider, providerOperations, {
                onOpenProvider,
                onOpenHistory,
                onRefreshInstance,
                onReplaceApiKey,
                onReconnectInstance,
              })}
              pinned
              onTogglePinned={() => onSetProviderPinned(provider.instanceId, false)}
            />
          ))}
        </div>
      ) : null}
      <div className="provider-list">
        {groupByKey(visibleProviders, (provider) => provider.providerKind).map((group) => {
          const grouped = group.items.length > 1;
          const rows = group.items.map((provider) => {
          const { instanceId, card, plan, headlineBalance, pinned } = provider;
          const props = cardProps(provider, providerOperations, {
            onOpenProvider,
            onOpenHistory,
            onRefreshInstance,
            onReplaceApiKey,
            onReconnectInstance,
          });
          const quotas = props.usageGroups.flatMap((group) => group.quotas);
          const headlineQuota = plan.headlineMetricId
            ? quotas.find((quota) => quota.id === plan.headlineMetricId)
            : undefined;
          // A window that has already reset is not the model's headline — it
          // reads as open again — but it is still this plan's only bar. Show
          // it so the row can say the reading is waiting instead of going blank.
          const gatingQuota =
            headlineQuota === undefined && headlineBalance === undefined && !plan.exhausted
              ? quotas.find((quota) => plan.pools.some((pool) => pool.metricIds.includes(quota.id)))
              : undefined;
          const headline: QuotaView | BalanceMetric | undefined =
            headlineQuota ?? headlineBalance ?? gatingQuota;
          if (pinned) {
            const visible =
              card.instanceLabel === card.name
                ? card.name
                : `${card.name} · ${card.instanceLabel}`;
            return (
              <button
                key={instanceId}
                className="pinned-placeholder"
                type="button"
                aria-label={l10n.t("overview.showPinnedNamed", { label: visible })}
                onClick={() => showPinned(instanceId)}
              >
                <span aria-hidden="true">
                  {l10n.t("overview.pinnedPlaceholder", { label: visible })}
                </span>
                <Icon name="chevron-right" className="pinned-placeholder__chevron" />
              </button>
            );
          }
          return (
            <CompactRow
              key={instanceId}
              headline={headline}
              expanded={expandedAccounts.has(instanceId)}
              onToggle={() => toggleExpanded(instanceId)}
              pinned={false}
              onTogglePinned={() => onSetProviderPinned(instanceId, true)}
              card={props}
            />
          );
          });
          return (
            <section
              key={group.key}
              className={grouped ? "provider-group" : "provider-group provider-group--single"}
            >
              {grouped ? (
                <div className="provider-group__header">
                  <h3>
                    <ProviderMark providerId={group.key as ProviderKind} size="sm" />
                    <span>
                      {l10n.t("overview.groupNamed", {
                        provider: group.items[0]!.card.name,
                        count: l10n.count("settings.accountCount", group.items.length),
                      })}
                    </span>
                  </h3>
                  {onAddAccount &&
                  addableProviderKinds.includes(group.key as ProviderKind) ? (
                    <button
                      className="provider-group__add"
                      type="button"
                      aria-label={l10n.t("connections.addAccountFor", {
                        provider: group.items[0]!.card.name,
                      })}
                      data-focus-key={`overview-add-account-${group.key}`}
                      onClick={() => onAddAccount(group.key as ProviderKind)}
                    >
                      <span aria-hidden="true">+ {l10n.t("connections.addAccount")}</span>
                    </button>
                  ) : null}
                </div>
              ) : null}
              <div className={grouped ? "provider-group__rows" : undefined}>{rows}</div>
            </section>
          );
        })}
      </div>
      {hiddenProviders.length > 0 && visibleProviders.length > 0 ? (
        <details className="overview-hidden">
          <summary ref={hiddenSummaryRef}>
            {l10n.count("overview.hiddenCount", hiddenProviders.length)}
          </summary>
          <ul>
            {hiddenProviders.map(({ instanceId, providerKind, card }) => (
              <li key={instanceId}>
                <ProviderMark providerId={providerKind} size="sm" />
                <span>{card.instanceLabel}</span>
                <button
                  type="button"
                  aria-label={l10n.t("overview.showNamed", {
                    label: card.instanceLabel,
                  })}
                  onClick={() => showProvider(instanceId)}
                >
                  <span aria-hidden="true">{l10n.t("overview.show")}</span>
                </button>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      <div className="overview-actions">
        <button
          ref={addProviderButtonRef}
          className="add-provider-action"
          type="button"
          onClick={(event) => onAddProvider(event.currentTarget)}
        >
          <span aria-hidden="true">+</span>
          {l10n.t("overview.addProvider")}
        </button>
        <button
          ref={arrangeButtonRef}
          className="arrange-action"
          type="button"
          aria-label={l10n.t("overview.arrangeTitle")}
          onClick={() => setArrangingWithFocus(true)}
        >
          <Icon name="grip" />
          <span aria-hidden="true">{l10n.t("overview.arrange")}</span>
        </button>
      </div>
    </section>
  );
}
