import { pruneSavedSignInEnds } from "../domain/saved-sign-in-ends";
import type {
  InstanceAppState,
} from "../domain/model";
import { providerKinds, providerRegistry } from "../providers/registry";
import type {
  AppViewState,
  ProviderInstanceView,
} from "../domain/public-protocol";
import type {
  RefreshReport,
  MetricCycle,
  MetricHistorySample,
  ProviderAttempt,
  UsageHistoryObservation,
  UsageMetric,
  UsageSnapshot,
} from "../domain/model";
export type { AppViewState, ProviderInstanceView } from "../domain/public-protocol";

function projectCycle(cycle: MetricCycle | undefined): MetricCycle | undefined {
  if (!cycle) return undefined;
  return {
    ...(cycle.cadence === undefined ? {} : { cadence: cycle.cadence }),
    ...(cycle.startedAt === undefined ? {} : { startedAt: cycle.startedAt }),
    ...(cycle.resetsAt === undefined ? {} : { resetsAt: cycle.resetsAt }),
    ...(cycle.durationMs === undefined ? {} : { durationMs: cycle.durationMs }),
  };
}

function projectMetric(metric: UsageMetric): UsageMetric {
  const base = {
    type: metric.type,
    id: metric.id,
    label: metric.label,
    scope: metric.scope,
    ...(projectCycle(metric.cycle) ? { cycle: projectCycle(metric.cycle) } : {}),
  };
  if (metric.type === "quota") {
    return {
      ...base,
      type: "quota",
      usedRatio: metric.usedRatio,
      ...(metric.used === undefined ? {} : { used: metric.used }),
      ...(metric.limit === undefined ? {} : { limit: metric.limit }),
      ...(metric.unit === undefined ? {} : { unit: metric.unit }),
      ...(metric.segments === undefined
        ? {}
        : {
            segments: metric.segments.map((segment) => ({
              id: segment.id,
              label: segment.label,
              usedRatio: segment.usedRatio,
            })),
          }),
    };
  }
  if (metric.type === "counter") {
    return {
      ...base,
      type: "counter",
      semantic: metric.semantic,
      value: metric.value,
      unit: metric.unit,
      ...(metric.limit === undefined ? {} : { limit: metric.limit }),
    };
  }
  return {
    ...base,
    type: "balance",
    value: metric.value,
    unit: metric.unit,
    ...(metric.initialLimit === undefined
      ? {}
      : { initialLimit: metric.initialLimit }),
  };
}

function projectSnapshot(snapshot: UsageSnapshot): UsageSnapshot {
  return {
    providerKind: snapshot.providerKind,
    ...(snapshot.accountLabel === undefined
      ? {}
      : { accountLabel: snapshot.accountLabel }),
    ...(snapshot.planLabel === undefined ? {} : { planLabel: snapshot.planLabel }),
    source: snapshot.source,
    fetchedAt: snapshot.fetchedAt,
    metrics: snapshot.metrics.map(projectMetric),
    ...(snapshot.usageGroups === undefined
      ? {}
      : {
          usageGroups: snapshot.usageGroups.map((group) => ({
            id: group.id,
            label: group.label,
            ...(group.description === undefined
              ? {}
              : { description: group.description }),
            metricIds: [...group.metricIds],
          })),
        }),
  };
}

function projectHistoryMetric(metric: MetricHistorySample): MetricHistorySample {
  const cycle = projectCycle(metric.cycle);
  if (metric.type === "quota") {
    return {
      type: "quota",
      metricId: metric.metricId,
      usedRatio: metric.usedRatio,
      ...(metric.limit === undefined ? {} : { limit: metric.limit }),
      ...(cycle ? { cycle } : {}),
    };
  }
  if (metric.type === "counter") {
    return {
      type: "counter",
      metricId: metric.metricId,
      semantic: metric.semantic,
      value: metric.value,
      unit: metric.unit,
      ...(metric.limit === undefined ? {} : { limit: metric.limit }),
      ...(cycle ? { cycle } : {}),
    };
  }
  return {
    type: "balance",
    metricId: metric.metricId,
    value: metric.value,
    unit: metric.unit,
    ...(metric.initialLimit === undefined
      ? {}
      : { initialLimit: metric.initialLimit }),
    ...(cycle ? { cycle } : {}),
  };
}

function projectHistory(
  history: readonly UsageHistoryObservation[],
): UsageHistoryObservation[] {
  return history.map((observation) => ({
    observedAt: observation.observedAt,
    metrics: observation.metrics.map(projectHistoryMetric),
  }));
}

function projectAttempt(attempt: ProviderAttempt): ProviderAttempt {
  const outcome = attempt.outcome;
  return {
    trigger: attempt.trigger,
    startedAt: attempt.startedAt,
    finishedAt: attempt.finishedAt,
    outcome:
      outcome.kind === "success"
        ? { kind: "success" }
        : outcome.kind === "deferred"
          ? {
              kind: "deferred",
              reason: outcome.reason,
              ...(outcome.retryAt === undefined ? {} : { retryAt: outcome.retryAt }),
            }
          : {
              kind: "failure",
              category: outcome.category,
              ...(outcome.message === undefined ? {} : { message: outcome.message }),
              ...(outcome.guidance === undefined ? {} : { guidance: outcome.guidance }),
              ...(outcome.retryAt === undefined ? {} : { retryAt: outcome.retryAt }),
            },
  };
}

/**
 * A refresh report as the side panel may see it. The opaque account key stays
 * in the background, and so does the saved-session read path: the panel's
 * protocol accepts only `kind` and `snapshot` on a success, and the instance
 * view already carries `readSource` after the refresh writes it.
 */
export function projectRefreshReport(report: RefreshReport): RefreshReport {
  return {
    ...report,
    results: report.results.map(({ instanceId, outcome }) => {
      if (outcome.kind !== "success") return { instanceId, outcome };
      const { accountKey: _accountKey, ...snapshot } = outcome.snapshot;
      return { instanceId, outcome: { kind: "success", snapshot } };
    }),
  };
}

export function projectAppViewState(
  state: InstanceAppState,
  /** Connections that currently have a saved sign-in copy. */
  savedSignInIds: ReadonlySet<string> = new Set(),
  /** When the 30-day end window is measured. Defaults to this projection. */
  now: number = Date.now(),
): AppViewState {
  return {
    preferences: {
      displayMode: state.preferences.displayMode,
      autoRefresh: state.preferences.autoRefresh,
    },
    providers: providerKinds.map((providerKind) => {
      const provider = providerRegistry[providerKind];
      return {
        providerKind,
        cardinality: provider.cardinality,
        credentialKind: provider.credentialKind,
        configKind: provider.configKind,
        ...(provider.failureGuidance?.retry_session === undefined
          ? {}
          : { recoveryGuidance: provider.failureGuidance.retry_session }),
        ...(provider.savedSession ? { savedSignIns: true as const } : {}),
      };
    }),
    instances: state.instances.map((instance) => {
      const savedSignInEnds = pruneSavedSignInEnds(instance.savedSignInEnds, now);
      return {
        id: instance.id,
        providerKind: instance.providerKind,
        ...(instance.userLabel === undefined
          ? {}
          : { userLabel: instance.userLabel }),
        ...(instance.hidden ? { hidden: true as const } : {}),
        ...(instance.pinned ? { pinned: true as const } : {}),
        ...(providerRegistry[instance.providerKind].savedSession &&
        instance.readSource !== undefined
          ? { readSource: instance.readSource }
          : {}),
        ...(savedSignInIds.has(instance.id) ? { savedSignIn: true as const } : {}),
        // Derived. The internal marker is never copied onto the public view.
        // A copy wins over a marker that has not been cleared yet.
        ...(!providerRegistry[instance.providerKind].savedSession
          ? {}
          : {
              signInStatus: (savedSignInIds.has(instance.id)
                ? "saved"
                : instance.signInSaving === true
                  ? "saving"
                  : "not-saved") as "saving" | "saved" | "not-saved",
            }),
        ...(savedSignInEnds === undefined
          ? {}
          : { savedSignInEnds: savedSignInEnds.length }),
        ...(instance.loginEmail === undefined
          ? {}
          : { loginEmail: instance.loginEmail }),
        ...(instance.config.kind === "dynamic-origin"
          ? {
              baseUrl: instance.config.baseUrl,
              origin: new URL(instance.config.baseUrl).origin,
            }
          : {}),
        access: instance.access,
        createdAt: instance.createdAt,
        history: projectHistory(instance.history),
        ...(instance.snapshot === undefined
          ? {}
          : { snapshot: projectSnapshot(instance.snapshot) }),
        ...(instance.lastAttempt === undefined
          ? {}
          : { lastAttempt: projectAttempt(instance.lastAttempt) }),
      };
    }),
  };
}
