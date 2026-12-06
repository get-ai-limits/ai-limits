import React, { useState } from "react";

import { formatAmount, formatCompactReset, formatDateTime, formatPercent } from "../../../i18n/format";
import { l10n } from "../../../i18n/index";
import type { BalanceMetric } from "../../../domain/public-protocol";
import { Icon } from "./Icon";
import { PinButton } from "./PinButton";
import { ProviderCard, type ProviderCardProps, type QuotaView } from "./ProviderCard";
import { ProviderMark } from "./ProviderMark";

export interface CompactRowProps {
  card: ProviderCardProps;
  /** The model's headline metric. Absent when the plan has no headline pool. */
  headline?: QuotaView | BalanceMetric;
  expanded: boolean;
  onToggle: () => void;
  pinned?: boolean;
  onTogglePinned?: () => void;
}

function compactPercent(quota: QuotaView): string {
  return quota.quotaPercent >= 100
    ? "100"
    : formatPercent(quota.quotaPercent);
}

/**
 * The short reading under a compact identity. The full formatter stays on the
 * expanded card; these strings exist only for the row.
 */
function compactReading(
  card: ProviderCardProps,
  headline: CompactRowProps["headline"],
  now: number,
): { value?: string; reset?: string; resetAt?: number; described: string } {
  if (card.usedUp) {
    if (card.usedUp.reopensAt === undefined) {
      const usedUp = l10n.t("overview.usedUp");
      return { reset: usedUp, described: usedUp };
    }
    const when = formatCompactReset(card.usedUp.reopensAt, now);
    return {
      reset: l10n.t("quota.resets", { when }),
      resetAt: card.usedUp.reopensAt,
      described: l10n.t("quota.resets", { when: formatDateTime(card.usedUp.reopensAt) }),
    };
  }

  if (headline && "type" in headline) {
    const amount = formatAmount(headline.value, headline.unit);
    return { value: amount, described: `${headline.label} ${amount}` };
  }

  if (!card.hasSnapshot) {
    const none = l10n.t("status.noUsageYet");
    return { reset: none, described: none };
  }

  if (!headline) {
    return { described: "" };
  }

  const value =
    card.mode === "used"
      ? l10n.t("quota.compactPercentUsed", { percent: compactPercent(headline) })
      : l10n.t("quota.compactPercentLeft", { percent: compactPercent(headline) });

  if (headline.timeLabel === l10n.t("quota.startsAtFirstUse")) {
    const timing = l10n.t("quota.compactOnFirstUse");
    return {
      value,
      reset: timing,
      described: `${headline.label}, ${value}, ${l10n.t("quota.startsAtFirstUse")}`,
    };
  }
  // A closed window says it is waiting. The short row keeps only the cue;
  // the full reason stays in the accessible description and the expanded card.
  if (headline.timeLabel && !headline.resetLabel) {
    const estimate = headline.timeLabel === l10n.t("quota.expiredEstimate");
    const timing = estimate
      ? l10n.t("quota.compactEstimate")
      : l10n.t("quota.compactAwaiting");
    return { value, reset: timing, described: `${headline.label}, ${value}, ${headline.timeLabel}` };
  }

  if (headline.resetAt === undefined || headline.resetLabel === undefined) {
    return { value, described: `${headline.label}, ${value}` };
  }
  const short = formatCompactReset(headline.resetAt, now);
  return {
    value,
    reset: short,
    resetAt: headline.resetAt,
    described: `${headline.label}, ${value}, ${l10n.t("quota.resets", { when: formatDateTime(headline.resetAt) })}`,
  };
}

export function CompactRow({
  card,
  headline,
  expanded,
  onToggle,
  pinned = false,
  onTogglePinned,
}: CompactRowProps) {
  const panelId = `compact-panel-${card.instanceId.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
  const now = card.now ?? Date.now();
  const reading = compactReading(card, headline, now);
  const accessibleIdentity =
    card.instanceLabel === card.name
      ? card.name
      : l10n.t("card.identityNamed", {
          provider: card.name,
          instance: card.instanceLabel,
        });
  // The row shows the spec's middle dot. The button keeps the card's
  // accessible identity so "Open {label} details" still matches it.
  const identity =
    card.instanceLabel === card.name
      ? card.name
      : `${card.name} · ${card.instanceLabel}`;
  const stale = card.stale ? l10n.t("quota.compactStale") : undefined;
  const described = [stale, reading.described].filter(Boolean).join(", ");

  return (
    <article
      className={
        card.usedUp
          ? "compact-row compact-row--used-up"
          : "compact-row"
      }
      aria-label={accessibleIdentity}
    >
      <div className="compact-row__header">
        <div className="compact-row__main">
        <button
          className="compact-row__disclosure"
          type="button"
          aria-expanded={expanded}
          aria-controls={panelId}
          aria-label={l10n.t(expanded ? "overview.collapseNamed" : "overview.expandNamed", {
            label: accessibleIdentity,
          })}
          data-focus-key={`overview-provider-${card.instanceId}`}
          onClick={onToggle}
        >
          <span className="compact-row__identity">
            <ProviderMark providerId={card.providerId} size="sm" />
            <span className="compact-row__name">{identity}</span>
            {card.plan && !card.usedUp ? (
              <span className="compact-row__plan">{card.plan}</span>
            ) : null}
          </span>
          <span className="compact-row__reading">
            {card.usedUp || !headline || ("type" in headline) ? null : (
              <span
                className="compact-row__bar"
                role="img"
                aria-hidden="true"
              >
                <span style={{ width: `${Math.min(100, Math.max(0, headline.usedPercent))}%` }} />
              </span>
            )}
            {reading.value ? <span className="compact-row__value">{reading.value}</span> : null}
            {stale ? <span className="compact-row__stale">{stale}</span> : null}
            {reading.reset ? (
              reading.resetAt !== undefined ? (
                <time className="compact-row__reset" dateTime={new Date(reading.resetAt).toISOString()}>
                  {reading.reset}
                </time>
              ) : (
                <span className="compact-row__reset">{reading.reset}</span>
              )
            ) : null}
          </span>
          {described ? <span className="visually-hidden">. {described}</span> : null}
          <Icon name="chevron-right" className={expanded ? "compact-row__chevron compact-row__chevron--open" : "compact-row__chevron"} />
        </button>
        {expanded && (card.onOpenDetails || (card.action && card.action.repair !== true)) ? (
          <div className="compact-row__actions">
            {card.action && card.action.repair !== true ? (
              <button
                className="icon-button compact-row__action"
                type="button"
                aria-label={card.action.accessibleLabel}
                title={card.action.title ?? card.action.accessibleLabel}
                data-focus-key={card.action.focusKey}
                disabled={card.operation !== undefined}
                onClick={card.action.onClick}
              >
                <Icon name="refresh" className={card.operation ? "icon--spin" : ""} />
              </button>
            ) : null}
            {card.onOpenDetails ? (
              <button
                className="icon-button compact-row__action"
                type="button"
                aria-label={l10n.t("card.openDetails", { label: card.instanceLabel })}
                title={l10n.t("card.openDetails", { label: card.instanceLabel })}
                data-focus-key={card.openDetailsFocusKey}
                onClick={card.onOpenDetails}
              >
                <Icon name="external" />
              </button>
            ) : null}
            {onTogglePinned ? (
              <PinButton
                pinned={pinned}
                label={identity}
                focusKey={`overview-pin-${card.instanceId}`}
                onToggle={onTogglePinned}
              />
            ) : null}
          </div>
        ) : onTogglePinned ? (
          <PinButton
            pinned={pinned}
            label={identity}
            focusKey={`overview-pin-${card.instanceId}`}
            onToggle={onTogglePinned}
          />
        ) : null}
        </div>
        {card.action?.repair ? (
          <button
            className="button button--secondary compact-row__repair"
            type="button"
            aria-label={card.action.accessibleLabel}
            title={card.action.title ?? card.action.accessibleLabel}
            data-focus-key={card.action.focusKey}
            disabled={card.operation !== undefined}
            onClick={card.action.onClick}
          >
            <Icon name="key" />
            <span aria-hidden="true">{card.action.label}</span>
          </button>
        ) : null}
      </div>
      {expanded ? (
        <div className="compact-row__panel" id={panelId}>
          <ProviderCard {...card} headingLevel={3} embedded repairInBody={card.action?.repair === true} />
        </div>
      ) : null}
    </article>
  );
}

/** Session-only expansion, keyed by account so a re-render keeps it. */
export function useExpandedAccounts(): [
  ReadonlySet<string>,
  (instanceId: string) => void,
] {
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const toggle = (instanceId: string) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(instanceId)) next.delete(instanceId);
      else next.add(instanceId);
      return next;
    });
  };
  return [expanded, toggle];
}
