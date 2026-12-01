import React from "react";

import { formatDateTime } from "../../../i18n/format";
import { l10n } from "../../../i18n/index";
import { localizeOperation } from "../../../i18n/presentation";
import type {
  DetailTable,
  DisplayMode,
  PaceKind,
  PoolRole,
  ProviderInstanceView,
  ProviderInstanceId,
  ProviderKind,
  ProviderOperation,
  QuotaMetric,
  UsageHistoryObservation,
} from "../../../domain/public-protocol";
import { helpPageUrl } from "../../../i18n/presentation";
import { Icon, type IconName } from "./Icon";
import { InteractionBanner } from "./InteractionBanner";
import { ProviderMark } from "./ProviderMark";
import { QuotaBars, type QuotaSegmentView } from "./QuotaBars";
import { StatusChip } from "./StatusChip";

export interface QuotaView {
  id: string;
  label: string;
  quotaPercent: number;
  usedPercent: number;
  valueLabel?: string;
  timePercent?: number;
  timeLabel?: string;
  resetAt?: number;
  resetLabel?: string;
  paceKind?: PaceKind;
  paceLabel: string;
  segments?: QuotaSegmentView[];
  /** From `poolRoles`. `side` draws no icon. Absent on views that predate cues. */
  role?: PoolRole;
  /** The pool's own age, shown only when its reading trails the card's. */
  ageLabel?: string;
}

export interface MetricValueView {
  id: string;
  label: string;
  value: string;
}

export interface UsageGroupView {
  id: string;
  label: string;
  description?: string;
  quotas: QuotaView[];
  values: MetricValueView[];
}

export interface ProviderCardProps {
  instanceId: ProviderInstanceId;
  instanceLabel: string;
  providerId: ProviderKind;
  name: string;
  plan?: string;
  mode: DisplayMode;
  values: MetricValueView[];
  usageGroups: UsageGroupView[];
  /** First meter History can chart, a quota or a primary balance. */
  historyMetricId?: string;
  freshness?: string;
  stale: boolean;
  access: ProviderInstanceView["access"];
  operation?: ProviderOperation;
  attemptMessage?: string;
  hasSnapshot: boolean;
  /**
   * The plan is used up. The Overview replaces its bars with when it reopens.
   * Absent `reopensAt` means a blocking window has no known reset.
   */
  usedUp?: { reopensAt?: number };
  history?: {
    metrics: QuotaMetric[];
    observations: UsageHistoryObservation[];
    now: number;
  };
  emptyDescription: string;
  detailTables?: DetailTable[];
  now?: number;
  action?: {
    label: string;
    accessibleLabel: string;
    icon?: IconName;
    title?: string;
    focusKey?: string;
    onClick: () => void;
  };
  headingLevel?: 2 | 3;
  usagePageUrl?: string;
  /**
   * Last good read path from the instance view. Shown only on the provider
   * page. Absent when no source was recorded.
   */
  readSource?: "browser" | "saved";
  openDetailsFocusKey?: string;
  onOpenDetails?: () => void;
  onOpenHistory?: (metricId: string) => void;
}

export function ProviderCard({
  providerId,
  instanceId,
  instanceLabel,
  name,
  plan,
  mode,
  values,
  usageGroups,
  freshness,
  stale,
  access,
  operation,
  attemptMessage,
  hasSnapshot,
  usedUp,
  history: _history,
  emptyDescription,
  action,
  headingLevel = 2,
  openDetailsFocusKey,
  onOpenDetails,
  onOpenHistory,
}: ProviderCardProps) {
  const identitySuffix = instanceId.replace(/[^a-zA-Z0-9_-]/g, "-");
  const headingId = `provider-name-${identitySuffix}`;
  const quotaGroups = usageGroups.filter((group) => group.quotas.length > 0);
  const statusLabel = operation
    ? localizeOperation(operation)
    : stale
      ? l10n.t("status.stale", {
          freshness: freshness ?? l10n.t("status.staleFallback"),
        })
      : attemptMessage
        ? freshness
          ? l10n.t("status.attention", { freshness })
          : l10n.t("status.needsAttention")
        : freshness ??
          (access === "required"
            ? l10n.t("status.notConnected")
            : l10n.t("status.noUsageYet"));
  const statusAttention =
    operation === "waiting_for_session" || stale || Boolean(attemptMessage);
  const usedUpLabel =
    usedUp === undefined
      ? undefined
      : usedUp.reopensAt === undefined
        ? l10n.t("overview.usedUp")
        : l10n.t("quota.resets", {
            when: formatDateTime(usedUp.reopensAt),
          });

  const ROLE_ICONS: Partial<Record<PoolRole, IconName>> = {
  gate: "lock",
  lane: "fork",
  overflow: "wallet",
};

function roleName(role: PoolRole | undefined): string | undefined {
  if (role === "gate") return l10n.t("quota.roleGate");
  if (role === "lane") return l10n.t("quota.roleLane");
  if (role === "overflow") return l10n.t("quota.roleOverflow");
  return undefined;
}

const identity = (
    <>
      <ProviderMark providerId={providerId} size="sm" />
      <span
        className="provider-card__name"
        id={headingId}
        role="heading"
        aria-level={headingLevel}
      >
        {name}
      </span>
      {instanceLabel !== name ? (
        <span className="provider-card__instance">
          {instanceLabel}
        </span>
      ) : null}
      {plan ? <span className="provider-card__plan">{plan}</span> : null}
      <span className="provider-card__status">
        <StatusChip
          label={statusLabel}
          tone={statusAttention ? "attention" : "neutral"}
        />
      </span>
    </>
  );

  return (
    <article
      className={usedUp ? "provider-card provider-card--used-up" : "provider-card"}
      aria-label={
        instanceLabel === name
          ? name
          : l10n.t("card.identityNamed", {
              provider: name,
              instance: instanceLabel,
            })
      }
    >
      <header className="provider-card__header">
        {onOpenDetails ? (
          <button
            className="provider-card__details provider-card__identity"
            type="button"
            aria-label={l10n.t("card.openDetails", { label: instanceLabel })}
            data-focus-key={openDetailsFocusKey}
            onClick={onOpenDetails}
          >
            {identity}
            <Icon name="chevron-right" />
          </button>
        ) : (
          <div className="provider-card__details provider-card__details--static provider-card__identity">
            {identity}
          </div>
        )}
        {action ? (
          <button
            className="provider-card__refresh"
            type="button"
            aria-label={action.accessibleLabel}
            title={action.title ?? action.accessibleLabel}
            data-focus-key={action.focusKey}
            disabled={operation !== undefined}
            onClick={action.onClick}
          >
            <Icon
              name={action.icon ?? "refresh"}
              className={operation ? "icon--spin" : ""}
            />
          </button>
        ) : null}
      </header>

      {!hasSnapshot ? (
        <section className="provider-card__empty">
          <p>{emptyDescription}</p>
          {attemptMessage ? <InteractionBanner>{attemptMessage}</InteractionBanner> : null}
        </section>
      ) : attemptMessage ? (
        <InteractionBanner>{attemptMessage}</InteractionBanner>
      ) : null}

      {hasSnapshot && access === "required" ? (
        <div className="permission-disclosure">
          <p>{emptyDescription}</p>
        </div>
      ) : null}

      {usedUpLabel ? (
        <p className="provider-card__used-up">{usedUpLabel}</p>
      ) : quotaGroups.length ? (
        <div className="provider-card__quotas">
          {quotaGroups.map((group) => (
            <section
              className="provider-card__quota-group"
              aria-label={group.label}
              key={group.id}
            >
              {group.description ? (
                <p className="provider-card__group-description">
                  {group.description}
                </p>
              ) : null}
              {group.quotas.map((quota) => {
                const icon = quota.role ? ROLE_ICONS[quota.role] : undefined;
                const name = roleName(quota.role);
                const cue = Boolean((icon && name) || quota.ageLabel);
                return (
                  <div className="provider-card__pool" key={quota.id}>
                    {cue ? (
                      <div className="provider-card__pool-cue">
                        {icon && name ? (
                          <span className="provider-card__role" role="img" aria-label={name}>
                            <Icon name={icon} />
                          </span>
                        ) : null}
                        {quota.ageLabel ? (
                          <span className="provider-card__pool-age">{quota.ageLabel}</span>
                        ) : null}
                      </div>
                    ) : null}
                    <QuotaBars
                      {...quota}
                      mode={mode}
                      historyLabel={l10n.t("quota.historyNamed", {
                        instance: instanceLabel,
                        label: quota.label,
                      })}
                      historyFocusKey={`provider-history-${instanceId}-${quota.id}`}
                      onOpenHistory={onOpenHistory}
                    />
                  </div>
                );
              })}
            </section>
          ))}
          <p className="provider-card__full-bar">
            <a
              href={helpPageUrl(l10n.t("quota.whatFullMeansAnchor"))}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Icon name="info" />
              {l10n.t("quota.whatFullMeans")}
            </a>
          </p>
        </div>
      ) : null}

      {values.length ? (
        <section
          className="metric-values"
          aria-label={l10n.t("card.values", { provider: name })}
        >
          <h3 className="visually-hidden">
            {l10n.t("card.countersAndBalances")}
          </h3>
          {values.map((metric) => (
            <div className="credit-row" key={metric.id}>
              <span>{metric.label}</span>
              <strong>{metric.value}</strong>
            </div>
          ))}
        </section>
      ) : null}
    </article>
  );
}
