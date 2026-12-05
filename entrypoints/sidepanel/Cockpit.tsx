import React, { useEffect, useRef, useState } from "react";

import { l10n, type AnnouncementTone, type SupportedLocale } from "../../i18n/index";
import { formatAmount, formatDateTime, formatNumber } from "../../i18n/format";
import {
  localizeBalanceValue,
  localizeCounterValue,
  localizeFailure,
  localizeMetricLabel,
  localizePlanLabel,
  localizeProviderName,
  localizeQuotaValue,
  localizeRecoveryGuidance,
  localizeSegmentLabel,
} from "../../i18n/presentation";
import {
  canCreateProviderInstance,
  closedWindowReading,
  displayRatio,
  elapsedRatio,
  fallbackPolicy,
  headlinePool,
  meterPolicy,
  paceStatus,
  providerAvailability,
  providerKinds,
  poolRoles,
  providerPresentation,
  shouldDisplayBalance,
  type PoolRole,
  type ApiKeyProviderKind,
  type AppViewState,
  type BrowserSessionProviderKind,
  type BalanceMetric,
  type CounterMetric,
  type DisplayMode,
  type PaceStatus,
  type ProviderInstanceId,
  type ProviderInstanceView,
  type ProviderKind,
  type ProviderOperation,
  type QuotaMetric,
} from "../../domain/public-protocol";
import {
  type MetricValueView,
  type ProviderCardProps,
  type QuotaView,
} from "./components/ProviderCard";
import { AppHeader } from "./components/AppHeader";
import {
  RefreshAnnouncement,
  SummaryBar,
} from "./components/SummaryBar";
import {
  navigateCockpit,
  screenUsesInstance,
  type CockpitNavigationState,
  type CockpitScreen,
  loadNavigation,
  navigationDepth,
  parseHistoryState,
  saveNavigation,
} from "./navigation";
import { AddProviderView } from "./views/AddProviderView";
import { FirstRunView } from "./views/FirstRunView";
import { HistoryView } from "./views/HistoryView";
import { OverviewView } from "./views/OverviewView";
import { ProviderDetailView } from "./views/ProviderDetailView";
import { SettingsView } from "./views/SettingsView";
import {
  ApiKeyConnectView,
  type ApiKeyConnectAttemptResult,
} from "./views/ApiKeyConnectView";
import { NewApiConnectView } from "./views/NewApiConnectView";
import { AddAccountView, type AddAccountStart } from "./views/AddAccountView";
import { usageGroupViews } from "./usage-groups";
import { balanceMetrics, counterMetrics, historyMetricIds, historyMetrics, quotaMetrics } from "./metrics";
import { instanceLabels } from "./instance-label";
import { needsSignInSwitch } from "./sign-in-switch";
import { mergeSubsetOrder } from "./arrangement";
import { overviewModel } from "./model/overview";

export interface ApiKeySubmission {
  providerKind: ApiKeyProviderKind;
  apiKey: string;
  baseUrl?: string;
  instanceId?: ProviderInstanceId;
  userLabel?: string;
}

export interface CockpitProps {
  state: AppViewState;
  now: number;
  isRefreshing?: boolean;
  refreshAnnouncement?: string;
  refreshAnnouncementTone?: AnnouncementTone;
  refreshAnnouncementId?: number;
  autoRefreshPending?: boolean;
  localeOverride?: SupportedLocale;
  providerOperations?: Partial<Record<ProviderInstanceId, ProviderOperation>>;
  onDisplayModeChange: (mode: DisplayMode) => void;
  onRefresh: () => void;
  onConnectProvider: (
    providerKind: ProviderKind,
    instanceId?: ProviderInstanceId,
  ) => void;
  onOpenApiKeySetup?: (providerKind: ApiKeyProviderKind) => void;
  onSubmitApiKey?: (submission: ApiKeySubmission) => Promise<ApiKeyConnectAttemptResult>;
  onRefreshInstance?: (instanceId: ProviderInstanceId) => void;
  /** Adds another account of a provider with saved sign-ins, step by step. */
  onStartAddAccount?: (
    providerKind: BrowserSessionProviderKind,
  ) => Promise<AddAccountStart>;
  onOpenSignIn?: (providerKind: BrowserSessionProviderKind) => Promise<boolean>;
  onAutoRefreshChange?: (enabled: boolean) => void;
  onLocaleOverrideChange?: (locale: SupportedLocale | undefined) => void;
  onDisconnectInstance?: (instanceId: ProviderInstanceId) => void;
  onRenameInstance?: (
    instanceId: ProviderInstanceId,
    userLabel?: string,
  ) => Promise<boolean>;
  onDeleteLocalData?: () => void;
  onReorderInstances?: (instanceIds: ProviderInstanceId[]) => void;
  onSetInstanceHidden?: (instanceId: ProviderInstanceId, hidden: boolean) => void;
  onSetInstancePinned?: (instanceId: ProviderInstanceId, pinned: boolean) => void;
}

const STALE_AFTER_MS = 35 * 60 * 1_000;

function percent(ratio: number): number {
  return Number((ratio * 100).toFixed(4));
}

function formatDuration(
  metric: QuotaMetric,
  ratio: number,
  noun: "elapsed" | "remaining",
): string | undefined {
  const duration =
    metric.cycle?.startedAt !== undefined && metric.cycle.resetsAt !== undefined
      ? metric.cycle.resetsAt - metric.cycle.startedAt
      : metric.cycle?.durationMs;

  if (!duration || duration <= 0) {
    return undefined;
  }

  const hour = 60 * 60 * 1_000;
  const day = 24 * hour;
  const unitMs = duration >= day ? day : hour;
  const total = Math.round(duration / unitMs);
  const amount = Math.round((duration * ratio) / unitMs);
  const family =
    duration >= day
      ? noun === "elapsed"
        ? "quota.elapsedDays"
        : "quota.remainingDays"
      : noun === "elapsed"
        ? "quota.elapsedHours"
        : "quota.remainingHours";

  return l10n.count(family, total, {
    amount: formatNumber(amount),
    total: formatNumber(total),
  });
}

function formatReset(resetsAt: number): string {
  return l10n.t("quota.resets", { when: formatDateTime(resetsAt) });
}

function formatPace(status: PaceStatus | undefined, closed: boolean): string {
  if (closed) return l10n.t("pace.waiting");
  if (!status) {
    return l10n.t("pace.unavailable");
  }

  if (status.kind === "on-pace") {
    return l10n.t("pace.onPace");
  }

  const points = formatNumber(Math.abs(status.deltaPoints));
  return status.kind === "ahead"
    ? l10n.t("pace.ahead", { points })
    : l10n.t("pace.behind", { points });
}

function quotaView(
  providerKind: ProviderKind,
  metric: QuotaMetric,
  mode: DisplayMode,
  now: number,
  _fetchedAt?: number,
): QuotaView {
  if (providerKind === "opendesign") {
    const selectedRatio = mode === "used" ? metric.usedRatio : 1 - metric.usedRatio;
    const closed = metric.cycle?.resetsAt !== undefined && now >= metric.cycle.resetsAt;
    const active = metric.cycle?.startedAt !== undefined && metric.cycle.resetsAt !== undefined &&
      metric.cycle.startedAt <= now && now < metric.cycle.resetsAt;
    const elapsed = active ? elapsedRatio(metric.cycle!, now) : undefined;
    const pace = elapsed === undefined ? undefined : paceStatus(metric.usedRatio, elapsed);
    const shownCount = closed || metric.used === undefined || metric.limit === undefined
      ? undefined
      : mode === "used" ? metric.used : Math.max(0, metric.limit - metric.used);
    const notStarted = metric.usedRatio === 0 && metric.cycle?.cadence === "rolling" &&
      metric.cycle.durationMs !== undefined && metric.cycle.startedAt === undefined &&
      metric.cycle.resetsAt === undefined;
    return {
      id: metric.id,
      label: localizeMetricLabel(providerKind, metric),
      quotaPercent: percent(displayRatio(metric.usedRatio, mode)),
      usedPercent: percent(metric.usedRatio),
      ...(shownCount === undefined || metric.limit === undefined ? {} : {
        valueLabel: l10n.t("quota.creditPair", {
          count: formatNumber(shownCount),
          limit: formatNumber(metric.limit),
        }),
      }),
      ...(elapsed === undefined ? {} : { timePercent: percent(displayRatio(elapsed, mode)) }),
      ...(closed ? {
        timeLabel: l10n.t("quota.openDesignWindowEnded", { when: formatDateTime(_fetchedAt ?? now) }),
      } : notStarted ? { timeLabel: l10n.t("quota.startsAtFirstUse") } : {}),
      ...(!closed && metric.cycle?.resetsAt !== undefined ? {
        resetAt: metric.cycle.resetsAt,
        resetLabel: formatReset(metric.cycle.resetsAt),
      } : !closed && !notStarted && metric.cycle?.resetsAt === undefined ? {
        resetLabel: l10n.t("quota.openDesignResetUnavailable"),
      } : {}),
      paceKind: pace?.kind,
      paceLabel: closed || notStarted ? l10n.t("pace.unavailable") : formatPace(pace, false),
      ...(selectedRatio > 0 && selectedRatio < 0.0001 ? { smallShare: mode } : {}),
    };
  }
  const knownPolicy = meterPolicy(providerKind, metric.id)?.policy;
  const policy = knownPolicy
    ?? (metric.cycle
      ? fallbackPolicy(metric.cycle.cadence, metric.cycle.durationMs)
      : undefined);
  const reading = closedWindowReading({
    usedRatio: metric.usedRatio,
    resetsAt: metric.cycle?.resetsAt,
    now,
    policy,
    durationMs: metric.cycle?.durationMs,
  });
  const usedRatio = reading.usedRatio;
  const elapsed = !reading.closed && metric.cycle ? elapsedRatio(metric.cycle, now) : undefined;
  const pace = elapsed === undefined ? undefined : paceStatus(usedRatio, elapsed);
  const timeRatio = elapsed === undefined ? undefined : displayRatio(elapsed, mode);
  const timeNoun = mode === "used" ? "elapsed" : "remaining";
  const shownCount =
    reading.closed || metric.used === undefined || metric.limit === undefined
      ? undefined
      : mode === "used"
        ? metric.used
        : Math.max(0, metric.limit - metric.used);
  const valueLabel =
    shownCount === undefined || metric.limit === undefined
      ? undefined
      : localizeQuotaValue(shownCount, metric.limit);
  const waitingWhen = reading.resetsAt === undefined ? "" : formatDateTime(reading.resetsAt);
  // Only a known first-use meter may say so; an unknown meter without a clock
  // could just be missing its reset time.
  const notStarted =
    !reading.closed &&
    reading.resetsAt === undefined &&
    usedRatio === 0 &&
    knownPolicy === "first-use";

  return {
    id: metric.id,
    label: localizeMetricLabel(providerKind, metric),
    quotaPercent: percent(displayRatio(usedRatio, mode)),
    usedPercent: percent(usedRatio),
    valueLabel,
    timePercent: timeRatio === undefined ? undefined : percent(timeRatio),
    // A closed window is one sentence, shared with the History header.
    // Leaving this empty would fall through to "No reset timing".
    timeLabel: reading.closed
      ? reading.resetsAt === undefined
        ? l10n.t("quota.expiredEstimate")
        : l10n.t("quota.expiredWaiting", { when: waitingWhen })
      : timeRatio !== undefined
        ? formatDuration(metric, timeRatio, timeNoun)
        : notStarted
          ? l10n.t("quota.startsAtFirstUse")
          : undefined,
    resetAt: reading.closed ? reading.nextResetAt : reading.resetsAt,
    resetLabel: reading.closed
      ? reading.nextResetAt === undefined
        ? undefined
        : formatReset(reading.nextResetAt)
      : reading.resetsAt === undefined
        ? undefined
        : formatReset(reading.resetsAt),
    paceKind: reading.closed ? undefined : pace?.kind,
    paceLabel: formatPace(pace, reading.closed),
    segments: metric.segments?.map((segment) => ({
      id: segment.id,
      label: localizeSegmentLabel(providerKind, segment),
      percent: percent(segment.usedRatio),
    })),
  };
}

function counterView(
  providerKind: ProviderKind,
  metric: CounterMetric,
): MetricValueView {
  const amount = formatAmount(metric.value, metric.unit);
  const limit =
    metric.limit === undefined
      ? undefined
      : formatAmount(metric.limit, metric.unit);
  const value = limit
    ? l10n.t("quota.withLimit", { value: amount, limit })
    : amount;
  return {
    id: metric.id,
    label: localizeMetricLabel(providerKind, metric),
    value: localizeCounterValue(value, metric.semantic),
  };
}

function balanceView(
  providerKind: ProviderKind,
  metric: BalanceMetric,
): MetricValueView {
  return {
    id: metric.id,
    label: localizeMetricLabel(providerKind, metric),
    value: localizeBalanceValue(formatAmount(metric.value, metric.unit)),
  };
}

function withPoolCue<T extends { role?: PoolRole }>(
  view: T,
  role: PoolRole | undefined,
): T {
  return role === undefined ? view : { ...view, role };
}

/** A balance or counter read earlier than the card, labelled like a pool. */
function valueAgeLabel(
  metric: { observedAt?: number },
  fetchedAt: number,
): string | undefined {
  if (metric.observedAt === undefined || metric.observedAt >= fetchedAt) {
    return undefined;
  }
  const ageMs = fetchedAt - metric.observedAt;
  return ageMs > 0 ? poolAgeLabel(ageMs) : undefined;
}

/**
 * The model's pool age, on every window of a pool that trails the read.
 * The same labels the Overview and the provider page show.
 */
export function withPoolAges<T extends ProviderCardProps>(
  card: T,
  pools: readonly { metricIds: readonly string[]; ageMs?: number }[],
): T {
  const ageByMetric = new Map<string, string>();
  for (const pool of pools) {
    if (pool.ageMs === undefined || pool.ageMs <= 0) continue;
    const label = poolAgeLabel(pool.ageMs);
    for (const id of pool.metricIds) ageByMetric.set(id, label);
  }
  if (ageByMetric.size === 0) return card;
  const aged = (metric: { id: string; ageLabel?: string }) => {
    const ageLabel = ageByMetric.get(metric.id);
    return ageLabel === undefined ? metric : { ...metric, ageLabel };
  };
  return {
    ...card,
    values: card.values.map(aged),
    usageGroups: card.usageGroups.map((group) => ({
      ...group,
      quotas: group.quotas.map(aged),
      values: group.values.map(aged),
    })),
  };
}

/** A pool's own muted age. Under an hour stays in minutes; a day and over uses days. */
export function poolAgeLabel(ageMs: number): string {
  const minutes = Math.floor(ageMs / 60_000);
  const age =
    minutes < 60
      ? l10n.count("freshness.poolMinutesAgo", Math.max(1, minutes))
      : minutes < 24 * 60
        ? l10n.count("freshness.hoursAgo", Math.floor(minutes / 60))
        : l10n.count("freshness.daysAgo", Math.floor(minutes / (24 * 60)));
  return l10n.t("freshness.poolAge", { age });
}

function formatFreshness(fetchedAt: number, now: number): string {
  const minutes = Math.max(0, Math.floor((now - fetchedAt) / 60_000));

  if (minutes < 1) {
    return l10n.t("freshness.updatedJustNow");
  }

  return l10n.t("freshness.updatedAge", {
    age: l10n.count("freshness.minutesAgo", minutes),
  });
}

function freshnessAge(fetchedAt: number, now: number): string {
  const minutes = Math.max(0, Math.floor((now - fetchedAt) / 60_000));
  if (minutes < 1) {
    return l10n.t("freshness.justNow");
  }
  return l10n.count("freshness.minutesAgo", minutes);
}

function lastRefreshLabel(state: AppViewState, now: number): string {
  const latest = state.instances.reduce<number | undefined>((current, instance) => {
    const providerLatest = Math.max(
      instance.snapshot?.fetchedAt ?? -1,
      instance.lastAttempt?.finishedAt ?? -1,
    );
    return providerLatest < 0
      ? current
      : current === undefined
        ? providerLatest
        : Math.max(current, providerLatest);
  }, undefined);

  return latest === undefined
    ? l10n.t("freshness.unavailable")
    : freshnessAge(latest, now);
}

function attemptMessage(
  provider: ProviderInstanceView,
  stale: boolean,
): string | undefined {
  const outcome = provider.lastAttempt?.outcome;
  if (!outcome || outcome.kind === "success") {
    return undefined;
  }

  if (outcome.kind === "deferred") {
    if (outcome.reason === "backoff") {
      return l10n.t("refresh.retryLater");
    }

    if (
      provider.providerKind === "kimi" &&
      provider.lastAttempt?.trigger === "scheduled"
    ) {
      return stale || !provider.snapshot
        ? l10n.t("refresh.kimiScheduledNeedsTab")
        : undefined;
    }

    return provider.providerKind === "kimi"
      ? l10n.t("refresh.kimiNeedsSession")
      : l10n.t("refresh.waitingForSession");
  }

  if (
    outcome.category === "temporary_error" &&
    provider.lastAttempt?.trigger === "scheduled" &&
    provider.snapshot &&
    !stale
  ) {
    return undefined;
  }

  if (outcome.guidance === "retry_session") {
    return localizeRecoveryGuidance(provider.providerKind);
  }

  return localizeFailure(outcome.category);
}

export function providerView(
  provider: ProviderInstanceView,
  mode: DisplayMode,
  now: number,
  resolvedInstanceLabel = instanceLabels([provider]).get(provider.id)!,
  _recoveryGuidance?: string,
): ProviderCardProps {
  const snapshot = provider.snapshot;
  const stale = snapshot ? now - snapshot.fetchedAt > STALE_AFTER_MS : false;
  const hiddenQuotaIds =
    provider.providerKind === "grok"
      ? new Set(
          snapshot?.usageGroups
            ?.filter((group) => group.id === "rate-limits")
            .flatMap((group) => group.metricIds) ?? [],
        )
      : undefined;
  const roles = poolRoles(snapshot);
  const quotas = snapshot?.metrics
    ? quotaMetrics(snapshot)
        .filter((metric) => !hiddenQuotaIds?.has(metric.id))
        .map((metric) =>
          withPoolCue(
            quotaView(provider.providerKind, metric, mode, now, snapshot.fetchedAt),
            roles[metric.id],
          ),
        )
    : [];
  const currentHistoryMetrics = snapshot
    ? historyMetricIds(snapshot, provider.providerKind, provider.history)
    : [];
  const valueWithCue = (
    metric: CounterMetric | BalanceMetric,
    view: MetricValueView,
  ): MetricValueView => {
    const ageLabel = valueAgeLabel(metric, snapshot!.fetchedAt);
    return withPoolCue(
      ageLabel === undefined ? view : { ...view, ageLabel },
      roles[metric.id],
    );
  };
  const values = snapshot?.metrics
    ? [
        ...counterMetrics(snapshot).map((metric) =>
          valueWithCue(
            metric,
            counterView(provider.providerKind, metric),
          ),
        ),
        ...balanceMetrics(snapshot)
          .filter((metric) =>
            shouldDisplayBalance(provider.providerKind, metric.value) &&
            (provider.providerKind !== "opendesign" ||
              (metric.cycle?.resetsAt !== undefined && now < metric.cycle.resetsAt)),
          )
          .map((metric) =>
            valueWithCue(
              metric,
              balanceView(provider.providerKind, metric),
            ),
          ),
      ]
    : [];
  const plan = localizePlanLabel(provider.providerKind, snapshot?.planLabel);

  return {
    instanceId: provider.id,
    instanceLabel: resolvedInstanceLabel,
    providerId: provider.providerKind,
    name: localizeProviderName(provider.providerKind),
    plan,
    mode,
    values,
    ...(snapshot === undefined
      ? {}
      : { historyMetricId: currentHistoryMetrics[0] }),
    usageGroups:
      snapshot === undefined
        ? []
        : usageGroupViews(provider.providerKind, snapshot.usageGroups, quotas, values),
    freshness: snapshot ? formatFreshness(snapshot.fetchedAt, now) : undefined,
    stale,
    access: provider.access,
    attemptMessage: attemptMessage(provider, stale),
    hasSnapshot: snapshot !== undefined,
    history: snapshot
      ? {
          metrics: quotaMetrics(snapshot),
          observations: provider.history,
          now,
        }
      : undefined,
    emptyDescription:
      provider.access === "required"
        ? l10n.t("card.reconnectToUpdate")
        : l10n.t("card.noUsageStored", {
            provider: localizeProviderName(provider.providerKind),
          }),
    detailTables: snapshot?.detailTables,
    now,
    usagePageUrl: providerPresentation(provider.providerKind).usagePageUrl,
    ...(snapshot?.openDesignState === undefined ? {} : {
      snapshotNotice: [
        l10n.t(`providers.opendesign.states.${snapshot.openDesignState.coding}`),
        snapshot.openDesignState.workspaceTotals === true ? l10n.t("providers.opendesign.workspaceTotals") : undefined,
      ].filter(Boolean).join(" "),
    }),
    ...(provider.readSource === "browser" || provider.readSource === "saved"
      ? { readSource: provider.readSource }
      : {}),
  };
}

/**
 * When a provider that allows several accounts already has one connected, the
 * connect form asks for a name so the new card is distinguishable. Returns
 * the prefilled suggestion, or undefined when no name field is needed.
 */
function suggestedAccountLabel(
  state: AppViewState,
  view: {
    providerKind: ApiKeyProviderKind;
    mode: "connect" | "replace";
    instanceId?: ProviderInstanceId;
  },
): string | undefined {
  if (
    view.mode !== "connect" ||
    view.instanceId !== undefined ||
    providerAvailability(state, view.providerKind).cardinality !== "multiple"
  ) {
    return undefined;
  }
  const existing = state.instances.filter(
    (instance) => instance.providerKind === view.providerKind,
  ).length;
  return existing > 0
    ? l10n.t("apiKey.defaultAccountName", { number: existing + 1 })
    : undefined;
}

export function Cockpit({
  state,
  now,
  isRefreshing = false,
  refreshAnnouncement = "",
  refreshAnnouncementTone = "success",
  refreshAnnouncementId = 0,
  autoRefreshPending = false,
  localeOverride,
  providerOperations = {},
  onDisplayModeChange,
  onRefresh,
  onConnectProvider,
  onOpenApiKeySetup = () => undefined,
  onSubmitApiKey = async () => "temporary_error",
  onRefreshInstance = () => undefined,
  onStartAddAccount,
  onOpenSignIn,
  onAutoRefreshChange = () => undefined,
  onLocaleOverrideChange = () => undefined,
  onDisconnectInstance = () => undefined,
  onRenameInstance = async () => true,
  onDeleteLocalData = () => undefined,
  onReorderInstances = () => undefined,
  onSetInstanceHidden = () => undefined,
  onSetInstancePinned = () => undefined,
}: CockpitProps) {
  const mode = state.preferences.displayMode;
  // One marker for this mount. The initializer reads it to tell this
  // panel's history entry from one an earlier mount left behind.
  const historyMarker = useRef<object | null>(null);
  if (historyMarker.current === null) historyMarker.current = {};
  const [navigation, setNavigation] = useState<CockpitNavigationState>(() => {
    const stored = loadNavigation(
      typeof sessionStorage === "undefined" ? undefined : sessionStorage,
    );
    if (typeof history === "undefined") return stored;
    const marker = historyMarker.current;
    const current = history.state as { marker?: object } | null;
    const sameMarker = current?.marker === marker;
    const fromHistory = sameMarker ? parseHistoryState(history.state) : undefined;
    return fromHistory ?? stored;
  });
  const view = navigation.current;
  const navigationRef = useRef(navigation);
  navigationRef.current = navigation;
  // The panel reloads into the same screen. The browser back button walks
  // the same stack, so every change is one history entry.
  const historyReady = useRef(false);
  const applyingHistory = useRef(false);
  const suppressHistory = useRef(false);
  useEffect(() => {
    saveNavigation(
      typeof sessionStorage === "undefined" ? undefined : sessionStorage,
      navigation,
    );
    if (typeof history === "undefined") return;
    // A popstate, or the in-panel Back, already moved the browser history.
    if (applyingHistory.current) {
      applyingHistory.current = false;
      return;
    }
    const entry = { cockpit: navigation, marker: historyMarker.current };
    if (!historyReady.current) {
      const current = history.state as { marker?: object } | null;
      if (current?.marker !== historyMarker.current) {
        history.replaceState(entry, "");
      }
      historyReady.current = true;
      return;
    }
    // Only a screen that actually changed earns a browser history entry.
    if (parseHistoryState(history.state)) {
      const same =
        JSON.stringify(parseHistoryState(history.state)) ===
        JSON.stringify(navigation);
      if (same) return;
    }
    if (suppressHistory.current) {
      suppressHistory.current = false;
      history.replaceState(entry, "");
      return;
    }
    history.pushState(entry, "");
  }, [navigation]);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onPopState = (event: PopStateEvent) => {
      const restored = parseHistoryState(event.state);
      if (!restored) return;
      applyingHistory.current = true;
      const depth = navigationDepth(navigationRef.current, restored);
      if (depth > 0) {
        restoreFocusTarget.current =
          focusBackStack.current[focusBackStack.current.length - depth] ?? null;
        focusBackStack.current = focusBackStack.current.slice(0, -depth);
      }
      setConfirmDelete(false);
      setNavigation(restored);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [historySelection, setHistorySelection] = useState<
    Partial<Record<ProviderInstanceId, string>>
  >({});
  const [dismissedRefreshAnnouncementId, setDismissedRefreshAnnouncementId] =
    useState<number>();
  const cockpitRef = useRef<HTMLElement>(null);
  const settingsButton = useRef<HTMLButtonElement>(null);
  const addProviderButton = useRef<HTMLButtonElement>(null);
  const settingsAddProviderButton = useRef<HTMLButtonElement>(null);
  const focusBackStack = useRef<string[]>([]);
  const restoreFocusTarget = useRef<string | null>(null);

  useEffect(() => {
    // A provider page opened at an account or at Manage scrolls that target
    // during layout. Leave that scroll position in place. Every other screen
    // still opens at the top.
    if (!(view.name === "provider" && view.deepLink)) {
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    }

    const focusKey = restoreFocusTarget.current;
    if (focusKey) {
      restoreFocusTarget.current = null;
      const staticTarget =
        focusKey === "overview-settings"
          ? settingsButton.current
          : focusKey === "overview-add-provider"
            ? addProviderButton.current
            : focusKey === "settings-add-provider"
              ? settingsAddProviderButton.current
              : undefined;
      const dynamicTarget = cockpitRef.current?.querySelector<HTMLElement>(
        `[data-focus-key="${focusKey}"]`,
      );
      // A target in a collapsed list, such as a hidden plan's Show button,
      // can't take focus until its list is open again.
      const collapsed = dynamicTarget?.closest("details");
      if (!staticTarget && collapsed) collapsed.open = true;
      // A card action restored from a compact row is inside the disclosure.
      // Open that row first, or the action is not there to take focus.
      const disclosures = [
        ...(cockpitRef.current?.querySelectorAll<HTMLElement>(
          ".compact-row__disclosure",
        ) ?? []),
      ];
      // `provider-history-{instanceId}-{metricId}`: the instance id is whichever
      // rendered account the key names, not a slice of the metric id.
      const disclosure = disclosures.find((button) => {
        const account = (button.getAttribute("data-focus-key") ?? "").slice(
          "overview-provider-".length,
        );
        return (
          account !== "" &&
          (focusKey === `provider-history-${account}` ||
            focusKey.startsWith(`provider-history-${account}-`) ||
            focusKey.endsWith(`-${account}`))
        );
      });
      if (disclosure?.getAttribute("aria-expanded") === "false") {
        disclosure.click();
      }
      const restored =
        staticTarget ??
        cockpitRef.current?.querySelector<HTMLElement>(
          `[data-focus-key="${focusKey}"]`,
        ) ??
        dynamicTarget;
      restored?.focus();
      // The history control is inside the card the disclosure mounts. Focus it
      // after that commit, or focus stays on the body.
      if (focusKey.startsWith("provider-history-") && disclosure) {
        const key = focusKey;
        window.setTimeout(() => {
          cockpitRef.current
            ?.querySelector<HTMLElement>(`[data-focus-key="${key}"]`)
            ?.focus();
        }, 0);
      }
    }
  }, [view]);

  const pushScreen = (screen: CockpitScreen, focusKey: string) => {
    const next = navigateCockpit(navigation, { type: "push", screen });
    if (next === navigation) {
      return;
    }

    focusBackStack.current.push(focusKey);
    setConfirmDelete(false);
    setNavigation(next);
  };

  const popScreen = () => {
    const next = navigateCockpit(navigation, { type: "pop" });
    if (next === navigation) {
      return;
    }

    // The in-panel Back and the browser Back land on the same screen. The
    // browser Back restores the entry it already holds, so this one only
    // moves the browser history without pushing a new entry.
    suppressHistory.current = true;
    restoreFocusTarget.current = focusBackStack.current.pop() ?? null;
    setConfirmDelete(false);
    setNavigation(next);
    if (typeof history !== "undefined" && historyReady.current) {
      history.back();
    }
  };

  const goHome = () => {
    focusBackStack.current = [];
    restoreFocusTarget.current = null;
    setConfirmDelete(false);
    setNavigation((current) => navigateCockpit(current, { type: "home" }));
  };

  const disconnectInstance = (instanceId: ProviderInstanceId) => {
    onDisconnectInstance(instanceId);
    const providerKind = state.instances.find(
      (instance) => instance.id === instanceId,
    )?.providerKind;
    const remainingProviderAccounts = providerKind
      ? state.instances.filter(
          (instance) =>
            instance.providerKind === providerKind &&
            instance.id !== instanceId &&
            instance.access === "granted",
        ).length
      : undefined;
    const next = navigateCockpit(navigation, {
      type: "dropInstance",
      instanceId,
      ...(remainingProviderAccounts !== undefined
        ? { remainingProviderAccounts }
        : {}),
      remainingConnections: state.instances.filter(
        (instance) =>
          instance.id !== instanceId && instance.access === "granted",
      ).length,
    });
    if (next === navigation) {
      return;
    }

    if (next.current.name === "overview" && next.backStack.length === 0) {
      focusBackStack.current = [];
      restoreFocusTarget.current = null;
    } else {
      focusBackStack.current = navigation.backStack.flatMap((screen, index) =>
        screenUsesInstance(screen, instanceId)
          ? []
          : [focusBackStack.current[index]!],
      );
    }
    setConfirmDelete(false);
    setNavigation(next);
  };

  const openApiKeyConnect = (
    providerKind: ApiKeyProviderKind,
    mode: "connect" | "replace",
    instanceId?: ProviderInstanceId,
    source: "group" | "list" = "list",
  ) => {
    const focusKey =
      view.name === "provider"
          ? mode === "replace"
            ? `manage-replace-${instanceId}`
            : `manage-add-account-${providerKind}`
          : mode === "replace"
            ? `overview-replace-api-key-${instanceId}`
            : source === "group"
              ? `overview-add-account-${providerKind}`
              : `connect-provider-${providerKind}`;
    pushScreen(
      {
        name: "api-key-connect",
        providerKind,
        mode,
        ...(instanceId ? { instanceId } : {}),
      },
      focusKey,
    );
    if (providerPresentation(providerKind).apiKeySetupUrl) {
      onOpenApiKeySetup(providerKind);
    }
  };

  const connectProvider = (
    providerKind: ProviderKind,
    instanceId?: ProviderInstanceId,
    source: "group" | "list" = "list",
  ) => {
    if (providerAvailability(state, providerKind).credentialKind === "api-key") {
      openApiKeyConnect(
        providerKind as ApiKeyProviderKind,
        "connect",
        instanceId,
        source,
      );
      return;
    }

    const availability = providerAvailability(state, providerKind);
    if (
      !instanceId &&
      onStartAddAccount &&
      availability.savedSignIns === true &&
      availability.cardinality === "multiple" &&
      state.instances.some((instance) => instance.providerKind === providerKind)
    ) {
      pushScreen(
        {
          name: "add-account",
          providerKind: providerKind as BrowserSessionProviderKind,
        },
        view.name === "provider"
          ? `manage-add-account-${providerKind}`
          : source === "group"
            ? `overview-add-account-${providerKind}`
            : `connect-provider-${providerKind}`,
      );
      return;
    }

    if (instanceId) onConnectProvider(providerKind, instanceId);
    else onConnectProvider(providerKind);
  };

  const connectedInstances = state.instances.filter(
    (instance) => instance.access === "granted",
  );
  const labelsByInstance = instanceLabels(state.instances);
  const availableProviderKinds = providerKinds.filter((providerKind) =>
    canCreateProviderInstance(state, providerKind),
  );
  const availableProviders = availableProviderKinds.map((providerKind) => {
    const availability = providerAvailability(state, providerKind);
    const ofKind = state.instances.filter(
      (instance) => instance.providerKind === providerKind,
    );
    const granted = ofKind.filter((instance) => instance.access === "granted");
    const required = ofKind.find((instance) => instance.access === "required");
    // Self-hosted providers already present each site as its own instance,
    // so only fixed-site providers say "Add account" and reconnect in place.
    const fixed = availability.configKind === "fixed";
    const reconnectInstanceId =
      fixed && availability.cardinality === "multiple" && granted.length === 0
        ? required?.id
        : undefined;
    const grantedIds = new Set(granted.map(({ id }) => id));
    return {
      providerKind,
      credentialKind: availability.credentialKind,
      isReconnect:
        availability.cardinality === "single" || !fixed
          ? required !== undefined
          : reconnectInstanceId !== undefined,
      ...(reconnectInstanceId ? { reconnectInstanceId } : {}),
      connectedCount: fixed ? granted.length : 0,
      ...(availability.savedSignIns ? { savedSignIns: true } : {}),
      operation:
        availability.cardinality === "single"
          ? providerOperations[`${providerKind}:default`]
          : fixed
            ? (Object.entries(providerOperations).find(
                ([instanceId]) =>
                  instanceId.startsWith(`${providerKind}:`) &&
                  !grantedIds.has(instanceId as ProviderInstanceId),
              )?.[1] as ProviderOperation | undefined)
            : undefined,
    };
  });
  // A signed-out card that can be signed in again says which it is. A copy
  // that exists and was rejected ended. A card with no copy is only missing.
  const withSignInSwitch = <T extends { attemptMessage?: string }>(
    card: T,
    instance: ProviderInstanceView,
  ): T =>
    instance.lastAttempt?.outcome.kind === "failure" &&
    instance.lastAttempt.outcome.category === "signed_out" &&
    needsSignInSwitch(instance, state.instances, state.providers)
      ? {
          ...card,
          attemptMessage: l10n.t(
            instance.savedSignIn
              ? "errors.savedSignInEnded"
              : "errors.savedSignInMissing",
          ),
        }
      : card;
  const overview = overviewModel({
    instances: connectedInstances,
    now,
  });
  const overviewProviders = connectedInstances.map((instance) => {
    const card = withSignInSwitch(
      providerView(
        instance,
        mode,
        now,
        labelsByInstance.get(instance.id)!,
        providerAvailability(state, instance.providerKind).recoveryGuidance,
      ),
      instance,
    );
    const failureCategory =
      instance.lastAttempt?.outcome.kind === "failure"
        ? instance.lastAttempt.outcome.category
        : undefined;
    const headline = headlinePool(instance.snapshot, now);
    return {
      instanceId: instance.id,
      providerKind: instance.providerKind,
      card,
      ...(headline?.kind === "balance"
        ? { headlineBalance: headline.metric }
        : {}),
      pinned: instance.pinned === true,
      needsSignIn: needsSignInSwitch(instance, state.instances, state.providers),
      needsApiKeyReplacement:
        providerAvailability(state, instance.providerKind).credentialKind === "api-key" &&
        (failureCategory === "credential_invalid" ||
          failureCategory === "credential_scope_required"),
    };
  });
  const isFirstRun = view.name === "overview" && connectedInstances.length === 0;
  const allInstanceIds = state.instances.map(({ id }) => id);
  const previousScreen = navigation.backStack.at(-1);
  const labelForInstance = (instanceId: ProviderInstanceId): string => {
    const instance = state.instances.find((candidate) => candidate.id === instanceId);
    return instance
      ? labelsByInstance.get(instance.id)!
      : l10n.t("common.provider");
  };
  const historyBackLabel =
    previousScreen?.name === "provider"
      ? localizeProviderName(previousScreen.providerKind)
      : previousScreen?.name === "overview"
        ? l10n.t("common.overview")
        : previousScreen?.name === "settings"
          ? l10n.t("common.settings")
          : l10n.t("common.back");
  const apiKeyBackLabel =
    previousScreen?.name === "provider"
      ? localizeProviderName(previousScreen.providerKind)
      : previousScreen?.name === "add-provider"
        ? l10n.t("common.addProvider")
      : previousScreen?.name === "settings"
          ? l10n.t("common.settings")
          : previousScreen?.name === "overview" &&
              connectedInstances.length === 0 &&
              view.name === "api-key-connect" &&
              providerAvailability(state, view.providerKind).configKind ===
                "dynamic-origin"
            ? l10n.t("navigation.connectYourProviders")
          : l10n.t("common.overview");
  const providerAccounts =
    view.name === "provider"
      ? state.instances.flatMap((instance) => {
          if (
            instance.providerKind !== view.providerKind ||
            instance.access !== "granted"
          ) {
            return [];
          }
          const plan = overview.plans.find((candidate) => candidate.instanceId === instance.id);
          return [
            withPoolAges(
              withSignInSwitch(
                providerView(
                  instance,
                  mode,
                  now,
                  labelsByInstance.get(instance.id)!,
                  providerAvailability(state, instance.providerKind)
                    .recoveryGuidance,
                ),
                instance,
              ),
              plan?.pools ?? [],
            ),
          ];
        })
      : [];
  const manageAccounts =
    view.name === "provider"
      ? state.instances.flatMap((instance) => {
          if (
            instance.providerKind !== view.providerKind ||
            instance.access !== "granted"
          ) {
            return [];
          }
          const availability = providerAvailability(state, instance.providerKind);
          const reconnect =
            availability.credentialKind !== "api-key" &&
            needsSignInSwitch(instance, state.instances, state.providers);
          return [
            {
              instanceId: instance.id,
              label: labelsByInstance.get(instance.id)!,
              ...(instance.userLabel ? { userLabel: instance.userLabel } : {}),
              hidden: instance.hidden === true,
              replaceKey: availability.credentialKind === "api-key",
              ...(instance.savedSignInEnds
                ? { savedSignInEnds: instance.savedSignInEnds }
                : {}),
              reconnect,
              ...(reconnect
                ? {
                    reconnectReason:
                      instance.lastAttempt?.outcome.kind === "failure" &&
                      instance.lastAttempt.outcome.category === "signed_out"
                        ? ("ended" as const)
                        : ("replaced" as const),
                  }
                : {}),
            },
          ];
        })
      : [];
  const addAccountUnavailable =
    view.name === "provider"
      ? providerAvailability(state, view.providerKind).cardinality === "single"
        ? ("single-account" as const)
        : canCreateProviderInstance(state, view.providerKind)
          ? undefined
          : ("cannot-create" as const)
      : undefined;
  const onAddAccount =
    view.name === "provider" && addAccountUnavailable === undefined
      ? () => connectProvider(view.providerKind)
      : undefined;
  // A provider page opened at an account that has since gone stays on the
  // page while another account remains. With none left, Overview is the
  // sensible landing: the page has nothing to show.
  const providerPageEmpty =
    view.name === "provider" && providerAccounts.length === 0;
  useEffect(() => {
    if (providerPageEmpty) goHome();
  }, [providerPageEmpty]);
  const activeHistoryInstanceId =
    view.name === "history" ? view.instanceId : undefined;
  const activeHistoryRecord = activeHistoryInstanceId
    ? state.instances.find(
        (instance) =>
          instance.id === activeHistoryInstanceId &&
          instance.access === "granted" &&
          instance.snapshot,
      )
    : undefined;
  const activeHistoryMetricId = activeHistoryInstanceId
    ? historySelection[activeHistoryInstanceId] ??
      (view.name === "history" && view.instanceId === activeHistoryInstanceId
        ? view.metricId
        : undefined) ??
      (activeHistoryRecord?.snapshot
        ? historyMetricIds(activeHistoryRecord.snapshot, activeHistoryRecord.providerKind, activeHistoryRecord.history)[0]
        : undefined)
    : undefined;
  const activeHistoryView = activeHistoryRecord
    ? providerView(
        activeHistoryRecord,
        mode,
        now,
        labelsByInstance.get(activeHistoryRecord.id)!,
        providerAvailability(state, activeHistoryRecord.providerKind).recoveryGuidance,
      )
    : undefined;
  const activeHistoryQuota = activeHistoryView?.usageGroups
    .flatMap((group) => group.quotas)
    .find((quota) => quota.id === activeHistoryMetricId);

  const openHistory = (
    instanceId: ProviderInstanceId,
    focusKey: string,
    requestedMetricId?: string,
  ) => {
    const record = state.instances.find((instance) => instance.id === instanceId);
    const providerMetrics = record?.snapshot
      ? historyMetricIds(record.snapshot, record.providerKind, record.history)
      : [];
    const explicitMetricId = providerMetrics.some(
      (id) => id === requestedMetricId,
    )
      ? requestedMetricId
      : undefined;
    const savedMetricId = historySelection[instanceId];
    const validSavedMetricId = providerMetrics.some(
      (id) => id === savedMetricId,
    )
      ? savedMetricId
      : undefined;
    const metricId =
      explicitMetricId ?? validSavedMetricId ?? providerMetrics[0];
    setHistorySelection((current) => ({
      ...current,
      ...(metricId ? { [instanceId]: metricId } : {}),
    }));
    pushScreen({ name: "history", instanceId, metricId }, focusKey);
  };

  return (
    <main className="cockpit" ref={cockpitRef}>
      {view.name === "overview" && !isFirstRun ? (
        <AppHeader
          mode={mode}
          isRefreshing={isRefreshing}
          settingsOpen={false}
          providerCount={connectedInstances.length}
          lastRefreshLabel={lastRefreshLabel(state, now)}
          settingsButtonRef={settingsButton}
          onDisplayModeChange={onDisplayModeChange}
          onRefresh={onRefresh}
          onOpenSettings={() =>
            pushScreen({ name: "settings" }, "overview-settings")
          }
        />
      ) : null}

      {view.name === "overview" && !isFirstRun ? (
        <SummaryBar
          key={refreshAnnouncementId}
          message={
            dismissedRefreshAnnouncementId === refreshAnnouncementId
              ? ""
              : refreshAnnouncement
          }
          tone={refreshAnnouncementTone}
          onDismiss={() =>
            setDismissedRefreshAnnouncementId(refreshAnnouncementId)
          }
        />
      ) : null}

      {view.name === "add-account" ? (
        <AddAccountView
          providerKind={view.providerKind}
          instances={state.instances}
          labelForInstance={labelForInstance}
          backLabel={l10n.t("addAccount.back")}
          onBack={popScreen}
          onFinish={goHome}
          onStart={
            onStartAddAccount ?? (async () => ({ kind: "failed" }) as const)
          }
          onOpenSignIn={onOpenSignIn ?? (async () => false)}
          onCancel={(instanceId) => onDisconnectInstance?.(instanceId)}
          onRename={onRenameInstance}
        />
      ) : view.name === "api-key-connect" ? (
        providerAvailability(state, view.providerKind).configKind ===
        "dynamic-origin" ? (
          <NewApiConnectView
            providerKind={view.providerKind}
            guideKind={
              providerPresentation(view.providerKind).apiKeyGuide === "newapi"
                ? "newapi"
                : undefined
            }
            mode={view.mode}
            initialBaseUrl={
              view.instanceId
                ? state.instances.find((instance) => instance.id === view.instanceId)
                    ?.baseUrl
                : undefined
            }
            initialUserLabel={
              view.instanceId
                ? state.instances.find((instance) => instance.id === view.instanceId)
                    ?.userLabel
                : undefined
            }
            instanceLabel={
              view.instanceId
                ? labelForInstance(view.instanceId)
                : undefined
            }
            backLabel={apiKeyBackLabel}
            onBack={popScreen}
            onSubmit={async (baseUrl, apiKey, userLabel) => {
              const result = await onSubmitApiKey({
                providerKind: view.providerKind,
                apiKey,
                baseUrl,
                ...(view.instanceId ? { instanceId: view.instanceId } : {}),
                ...(
                  view.mode === "replace" || userLabel
                    ? { userLabel }
                    : {}
                ),
              });
              if (result === "connected") goHome();
              return result;
            }}
          />
        ) : (
          <ApiKeyConnectView
            providerKind={view.providerKind}
            guideKind={
              providerPresentation(view.providerKind).apiKeyGuide === "elevenlabs"
                ? "elevenlabs"
                : undefined
            }
            mode={view.mode}
            backLabel={apiKeyBackLabel}
            suggestedUserLabel={suggestedAccountLabel(state, view)}
            onBack={popScreen}
            onOpenSetup={() => onOpenApiKeySetup(view.providerKind)}
            onSubmit={async (apiKey, userLabel) => {
              const result = await onSubmitApiKey({
                providerKind: view.providerKind,
                apiKey,
                ...(view.instanceId ? { instanceId: view.instanceId } : {}),
                ...(userLabel ? { userLabel } : {}),
              });
              if (result === "connected") goHome();
              return result;
            }}
          />
        )
      ) : view.name === "settings" ? (
        <SettingsView
          autoRefresh={state.preferences.autoRefresh}
          autoRefreshPending={autoRefreshPending}
          localeOverride={localeOverride}
          instances={state.instances.filter(
            (instance) => instance.access === "granted",
          )}
          now={now}
          confirmDelete={confirmDelete}
          addProviderButtonRef={settingsAddProviderButton}
          closeLabel={
            previousScreen?.name === "provider" &&
            state.instances.some(
              (instance) =>
                instance.providerKind === previousScreen.providerKind &&
                instance.access === "granted",
            )
              ? localizeProviderName(previousScreen.providerKind)
              : l10n.t("common.overview")
          }
          onClose={() => {
            // The provider page behind Settings is gone when its last
            // account was just disconnected. Back then means Overview.
            if (
              previousScreen?.name === "provider" &&
              !state.instances.some(
                (instance) =>
                  instance.providerKind === previousScreen.providerKind &&
                  instance.access === "granted",
              )
            ) {
              goHome();
              return;
            }
            popScreen();
          }}
          onAddProvider={() =>
            pushScreen({ name: "add-provider" }, "settings-add-provider")
          }
          onAutoRefreshChange={onAutoRefreshChange}
          onLocaleOverrideChange={onLocaleOverrideChange}
          onOpenProvider={(providerKind) =>
            pushScreen(
              {
                name: "provider",
                providerKind,
                deepLink: { at: "manage" },
              },
              `settings-provider-${providerKind}`,
            )
          }
          onDeleteLocalData={onDeleteLocalData}
          onConfirmDeleteChange={setConfirmDelete}
        />
      ) : view.name === "add-provider" ? (
        <AddProviderView
          providers={availableProviders}
          origin={previousScreen?.name === "settings" ? "settings" : "overview"}
          onBack={popScreen}
          onConnectProvider={connectProvider}
        />
      ) : view.name === "provider" ? (
        <ProviderDetailView
          providerKind={view.providerKind}
          accounts={providerAccounts}
          manageAccounts={manageAccounts}
          operations={providerOperations}
          deepLink={view.deepLink}
          onBack={popScreen}
          onHome={goHome}
          onRefreshInstance={onRefreshInstance}
          onOpenHistory={(instanceId, metricId, focusKey) =>
            openHistory(
              instanceId,
              focusKey ?? `provider-history-${instanceId}`,
              metricId,
            )
          }
          onRenameInstance={onRenameInstance}
          onSetInstanceHidden={onSetInstanceHidden}
          onReconnectInstance={(instanceId) =>
            connectProvider(view.providerKind, instanceId)
          }
          onReplaceApiKey={(instanceId) =>
            openApiKeyConnect(
              view.providerKind as ApiKeyProviderKind,
              "replace",
              instanceId,
            )
          }
          onAddAccount={onAddAccount}
          addAccountUnavailable={addAccountUnavailable}
          onDisconnectInstance={disconnectInstance}
        />
      ) : view.name === "history" ? (
        <HistoryView
          instances={state.instances}
          instanceId={activeHistoryInstanceId ?? view.instanceId}
          metricId={activeHistoryMetricId}
          currentQuota={activeHistoryQuota}
          mode={mode}
          now={now}
          backLabel={historyBackLabel}
          onBack={popScreen}
          onDisplayModeChange={onDisplayModeChange}
          onSelectionChange={(metricId) =>
            setHistorySelection((current) => ({
              ...current,
              [view.instanceId]: metricId,
            }))
          }
        />
      ) : isFirstRun ? (
        <FirstRunView
          providers={availableProviders}
          onConnectProvider={connectProvider}
        />
      ) : (
        <OverviewView
          providers={overviewProviders}
          model={overview}
          providerOperations={providerOperations}
          addProviderButtonRef={addProviderButton}
          onAddProvider={() =>
            pushScreen({ name: "add-provider" }, "overview-add-provider")
          }
          onRefreshInstance={onRefreshInstance}
          onOpenProvider={(instanceId) => {
            const kind = state.instances.find(
              (instance) => instance.id === instanceId,
            )?.providerKind;
            if (!kind) return;
            pushScreen(
              {
                name: "provider",
                providerKind: kind,
                deepLink: { at: "account", instanceId },
              },
              `overview-provider-${instanceId}`,
            );
          }}
          onOpenHistory={(instanceId, metricId) =>
            openHistory(
              instanceId,
              `provider-history-${instanceId}-${metricId}`,
              metricId,
            )
          }
          onReplaceApiKey={(providerKind, instanceId) =>
            openApiKeyConnect(providerKind, "replace", instanceId)
          }
          onReorderProviders={(instanceIds) =>
            onReorderInstances(mergeSubsetOrder(allInstanceIds, instanceIds))
          }
          onSetProviderHidden={onSetInstanceHidden}
          onSetProviderPinned={onSetInstancePinned}
          onReconnectInstance={connectProvider}
          addableProviderKinds={providerKinds.filter(
            (providerKind) =>
              providerAvailability(state, providerKind).cardinality === "multiple" &&
              canCreateProviderInstance(state, providerKind),
          )}
          onAddAccount={(providerKind) => connectProvider(providerKind, undefined, "group")}
        />
      )}
      {view.name !== "overview" || isFirstRun ? (
        <RefreshAnnouncement
          key={refreshAnnouncementId}
          message={
            dismissedRefreshAnnouncementId === refreshAnnouncementId
              ? ""
              : refreshAnnouncement
          }
        />
      ) : null}
    </main>
  );
}
