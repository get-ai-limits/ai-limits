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
import { Icon, type IconName } from "./Icon";
import { PinButton } from "./PinButton";
import { FullBarHelp, PoolCue } from "./PoolCue";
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
  smallShare?: "used" | "left";
  /** From `poolRoles`. `side` draws no icon. Absent on views that predate cues. */
  role?: PoolRole;
  /** The pool's own age, shown only when its reading trails the card's. */
  ageLabel?: string;
}

export interface MetricValueView {
  id: string;
  label: string;
  value: string;
  /** From `poolRoles`. Overflow draws the wallet; `side` draws no icon. */
  role?: PoolRole;
  /** Set when this balance or counter was read earlier than the card. */
  ageLabel?: string;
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
    /** A labelled repair, not the refresh icon. */
    repair?: boolean;
    title?: string;
    focusKey?: string;
    onClick: () => void;
  };
  headingLevel?: 2 | 3;
  usagePageUrl?: string;
  snapshotNotice?: string;
  /**
   * Last good read path from the instance view. Shown only on the provider
   * page. Absent when no source was recorded.
   */
  readSource?: "browser" | "saved";
  openDetailsFocusKey?: string;
  onOpenDetails?: () => void;
  onOpenHistory?: (metricId: string) => void;
  /**
   * Rendered under a compact row that already shows the identity. Skips the
   * mark, name, instance, plan and heading, and keeps both actions.
   */
  embedded?: boolean;
  /**
   * A compact row already shows the labelled repair beside the disclosure.
   * The expanded body then omits its own copy.
   */
  repairInBody?: boolean;
  /** A full card in the pinned group. The star unpins it. */
  pinned?: boolean;
  onTogglePinned?: () => void;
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
  snapshotNotice,
  emptyDescription,
  action,
  headingLevel = 2,
  openDetailsFocusKey,
  onOpenDetails,
  onOpenHistory,
  embedded = false,
  repairInBody = false,
  pinned = false,
  onTogglePinned,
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
  // A compact body and a pinned Overview card both sit where a fresh read is
  // already implied, so the ordinary success label stays off. An in-progress
  // read, a stale reading, or a failure still says so. A provider page keeps
  // the label: it is the only place that page says when it was read.
  const showStatus =
    (!embedded && !pinned) || statusAttention || operation !== undefined;
  const usedUpLabel =
    usedUp === undefined
      ? undefined
      : usedUp.reopensAt === undefined
        ? l10n.t("overview.usedUp")
        : l10n.t("quota.resets", {
            when: formatDateTime(usedUp.reopensAt),
          });

  const statusChip = showStatus ? (
    <span className="provider-card__status">
      <StatusChip
        label={statusLabel}
        tone={statusAttention ? "attention" : "neutral"}
      />
    </span>
  ) : null;
  const identity = embedded ? null : (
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
      {statusChip}
    </>
  );

  return (
    <article
      id={pinned ? `pinned-card-${identitySuffix}` : undefined}
      tabIndex={pinned ? -1 : undefined}
      className={usedUp ? "provider-card provider-card--used-up" : "provider-card"}
      {...(headingLevel === 3
        ? {}
        : {
            "aria-label":
              instanceLabel === name
                ? name
                : l10n.t("card.identityNamed", {
                    provider: name,
                    instance: instanceLabel,
                  }),
          })}
    >
      <header className="provider-card__header">
        {embedded ? (
          onOpenDetails ? (
            <button
              className="provider-card__details provider-card__view"
              type="button"
              aria-label={l10n.t("card.openDetails", { label: instanceLabel })}
              data-focus-key={openDetailsFocusKey}
              onClick={onOpenDetails}
            >
              <Icon name="external" />
            </button>
          ) : null
        ) : onOpenDetails ? (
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
        {embedded ? statusChip : null}
        {!embedded && onTogglePinned ? (
          <PinButton
            pinned={pinned}
            label={
              instanceLabel === name ? name : `${name} · ${instanceLabel}`
            }
            focusKey={`overview-pin-${instanceId}`}
            onToggle={onTogglePinned}
          />
        ) : null}
        {action ? (
          action.repair !== true ? (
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
                name="refresh"
                className={operation ? "icon--spin" : ""}
              />
            </button>
          ) : repairInBody ? null : (
            <button
              className="button button--secondary provider-card__repair"
              type="button"
              aria-label={action.accessibleLabel}
              title={action.title ?? action.accessibleLabel}
              data-focus-key={action.focusKey}
              disabled={operation !== undefined}
              onClick={action.onClick}
            >
              <Icon name="key" />
              <span aria-hidden="true">{action.label}</span>
            </button>
          )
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

      {hasSnapshot && snapshotNotice ? (
        <p className="illustrative-note">{snapshotNotice}</p>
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
              {group.quotas.map((quota) => (
                <PoolCue
                  key={quota.id}
                  role={quota.role}
                  ageLabel={quota.ageLabel}
                >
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
                </PoolCue>
              ))}
            </section>
          ))}
          <FullBarHelp />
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
            <PoolCue
              key={metric.id}
              role={metric.role}
              ageLabel={metric.ageLabel}
            >
              <div className="credit-row">
                <span>{metric.label}</span>
                <strong>{metric.value}</strong>
              </div>
            </PoolCue>
          ))}
        </section>
      ) : null}
    </article>
  );
}
