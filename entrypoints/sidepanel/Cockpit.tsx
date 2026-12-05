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
  meterPolicy,
  paceStatus,
  planExhaustion,
  providerAvailability,
  providerKinds,
  providerPresentation,
  shouldDisplayBalance,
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
import { mergeSubsetOrder, moveInstanceId } from "./arrangement";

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
  onHideExhaustedChange?: (enabled: boolean) => void;
  onLocaleOverrideChange?: (locale: SupportedLocale | undefined) => void;
  onDisconnectInstance?: (instanceId: ProviderInstanceId) => void;
  onRenameInstance?: (
    instanceId: ProviderInstanceId,
    userLabel?: string,
  ) => Promise<boolean>;
  onDeleteLocalData?: () => void;
  onReorderInstances?: (instanceIds: ProviderInstanceId[]) => void;
  onSetInstanceHidden?: (instanceId: ProviderInstanceId, hidden: boolean) => void;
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
  const quotas = snapshot?.metrics
    ? quotaMetrics(snapshot)
        .filter((metric) => !hiddenQuotaIds?.has(metric.id))
        .map((metric) => quotaView(provider.providerKind, metric, mode, now, snapshot.fetchedAt))
    : [];
  const currentHistoryMetrics = snapshot
    ? historyMetricIds(snapshot, provider.providerKind, provider.history)
    : [];
  const values = snapshot?.metrics
    ? [
        ...counterMetrics(snapshot).map((metric) =>
          counterView(provider.providerKind, metric),
        ),
        ...balanceMetrics(snapshot)
          .filter((metric) =>
            shouldDisplayBalance(provider.providerKind, metric.value) &&
            (provider.providerKind !== "opendesign" ||
              (metric.cycle?.resetsAt !== undefined && now < metric.cycle.resetsAt)),
          )
          .map((metric) => balanceView(provider.providerKind, metric)),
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
  onHideExhaustedChange = () => undefined,
  onLocaleOverrideChange = () => undefined,
  onDisconnectInstance = () => undefined,
  onRenameInstance = async () => true,
  onDeleteLocalData = () => undefined,
  onReorderInstances = () => undefined,
  onSetInstanceHidden = () => undefined,
}: CockpitProps) {
  const mode = state.preferences.displayMode;
  const [navigation, setNavigation] = useState<CockpitNavigationState>({
    current: { name: "overview" },
    backStack: [],
  });
  const view = navigation.current;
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
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;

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
      // A target in a collapsed list, such as a used-up plan's View button,
      // can't take focus until its list is open again.
      const collapsed = dynamicTarget?.closest("details");
      if (!staticTarget && collapsed) collapsed.open = true;
      (staticTarget ?? dynamicTarget)?.focus();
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

    restoreFocusTarget.current = focusBackStack.current.pop() ?? null;
    setConfirmDelete(false);
    setNavigation(next);
  };

  const goHome = () => {
    focusBackStack.current = [];
    restoreFocusTarget.current = null;
    setConfirmDelete(false);
    setNavigation((current) => navigateCockpit(current, { type: "home" }));
  };

  const disconnectInstance = (instanceId: ProviderInstanceId) => {
    onDisconnectInstance(instanceId);
    const next = navigateCockpit(navigation, {
      type: "dropInstance",
      instanceId,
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
  ) => {
    const focusKey =
      view.name === "settings"
        ? `settings-replace-api-key-${instanceId}`
        : mode === "replace"
          ? `overview-replace-api-key-${instanceId}`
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
  ) => {
    if (providerAvailability(state, providerKind).credentialKind === "api-key") {
      openApiKeyConnect(providerKind as ApiKeyProviderKind, "connect", instanceId);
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
        `connect-provider-${providerKind}`,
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
  // A signed-out card that Reconnect can fix says why it is signed out: its
  // saved sign-in is missing or ended (the site's Log out ends it).
  const withSignInSwitch = <T extends { attemptMessage?: string }>(
    card: T,
    instance: ProviderInstanceView,
  ): T =>
    instance.lastAttempt?.outcome.kind === "failure" &&
    instance.lastAttempt.outcome.category === "signed_out" &&
    needsSignInSwitch(instance, state.instances, state.providers)
      ? { ...card, attemptMessage: l10n.t("errors.savedSignInEnded") }
      : card;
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
    // A plan whose last refresh failed keeps its card, so its error and any
    // reconnect or replace-key action stay on the Overview.
    const exhaustion =
      state.preferences.hideExhausted &&
      instance.hidden !== true &&
      failureCategory === undefined
        ? planExhaustion(instance.snapshot, now)
        : undefined;
    return {
      instanceId: instance.id,
      providerKind: instance.providerKind,
      card,
      hidden: instance.hidden === true,
      ...(exhaustion?.exhausted
        ? {
            exhausted: {
              ...(exhaustion.reopensAt === undefined
                ? {}
                : { reopensLabel: formatReset(exhaustion.reopensAt) }),
            },
          }
        : {}),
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
      ? labelForInstance(previousScreen.instanceId)
      : previousScreen?.name === "overview"
        ? l10n.t("common.overview")
        : previousScreen?.name === "settings"
          ? l10n.t("common.settings")
          : l10n.t("common.back");
  const apiKeyBackLabel =
    previousScreen?.name === "provider"
      ? labelForInstance(previousScreen.instanceId)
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
  const detailRecord =
    view.name === "provider"
      ? state.instances.find(
          (instance) =>
            instance.id === view.instanceId &&
            instance.access === "granted",
        )
      : undefined;
  const detailProvider = detailRecord
    ? withSignInSwitch(
        providerView(
          detailRecord,
          mode,
          now,
          labelsByInstance.get(detailRecord.id)!,
          providerAvailability(state, detailRecord.providerKind).recoveryGuidance,
        ),
        detailRecord,
      )
    : undefined;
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
          hideExhausted={state.preferences.hideExhausted}
          autoRefreshPending={autoRefreshPending}
          localeOverride={localeOverride}
          instances={state.instances}
          providers={state.providers}
          now={now}
          confirmDelete={confirmDelete}
          addProviderButtonRef={settingsAddProviderButton}
          closeLabel={
            previousScreen?.name === "provider"
              ? labelForInstance(previousScreen.instanceId)
              : l10n.t("common.overview")
          }
          onClose={popScreen}
          onAddProvider={() =>
            pushScreen({ name: "add-provider" }, "settings-add-provider")
          }
          onAutoRefreshChange={onAutoRefreshChange}
          onHideExhaustedChange={onHideExhaustedChange}
          onLocaleOverrideChange={onLocaleOverrideChange}
          onReconnectProvider={connectProvider}
          onDisconnectInstance={disconnectInstance}
          onRenameInstance={onRenameInstance}
          onReplaceApiKey={(providerKind, instanceId) =>
            openApiKeyConnect(providerKind, "replace", instanceId)
          }
          onMoveInstance={(instanceId, offset) =>
            onReorderInstances(moveInstanceId(allInstanceIds, instanceId, offset))
          }
          onSetInstanceHidden={onSetInstanceHidden}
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
          provider={detailProvider}
          operation={providerOperations[view.instanceId]}
          onBack={popScreen}
          onHome={goHome}
          onRefreshInstance={onRefreshInstance}
          onOpenHistory={(instanceId, metricId, focusKey) =>
            openHistory(
              instanceId,
              focusKey ?? `provider-history-${instanceId}`,
              metricId ??
                (detailRecord?.snapshot
                  ? historyMetricIds(detailRecord.snapshot, detailRecord.providerKind, detailRecord.history)[0]
                  : undefined),
            )
          }
          onOpenSettings={() =>
            pushScreen(
              { name: "settings" },
              `provider-settings-${view.instanceId}`,
            )
          }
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
          providerOperations={providerOperations}
          addProviderButtonRef={addProviderButton}
          onAddProvider={() =>
            pushScreen({ name: "add-provider" }, "overview-add-provider")
          }
          onRefreshInstance={onRefreshInstance}
          onOpenProvider={(instanceId) =>
            pushScreen(
              { name: "provider", instanceId },
              `overview-provider-${instanceId}`,
            )
          }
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
          onReconnectInstance={connectProvider}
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
