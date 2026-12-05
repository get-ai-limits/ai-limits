import {
  providerBalanceCategories,
  type BalanceMetric,
  type CounterMetric,
  type ProviderKind,
  type QuotaMetric,
  type UsageHistoryObservation,
  type UsageSnapshot,
} from "../../domain/public-protocol";

export function quotaMetrics(snapshot: UsageSnapshot): QuotaMetric[] {
  return snapshot.metrics.filter(
    (metric): metric is QuotaMetric => metric.type === "quota",
  );
}

export function counterMetrics(snapshot: UsageSnapshot): CounterMetric[] {
  return snapshot.metrics.filter(
    (metric): metric is CounterMetric => metric.type === "counter",
  );
}

export function balanceMetrics(snapshot: UsageSnapshot): BalanceMetric[] {
  return snapshot.metrics.filter(
    (metric): metric is BalanceMetric => metric.type === "balance",
  );
}

/**
 * Meters History can chart: quotas, plus balances for providers whose balance
 * is the primary signal. A pool-primary extra-credit balance stays off the
 * chart list.
 */
export function historyMetrics(
  snapshot: UsageSnapshot,
  providerKind: ProviderKind,
): (QuotaMetric | BalanceMetric)[] {
  const balances =
    providerBalanceCategories[providerKind] === "balance-primary"
      ? balanceMetrics(snapshot)
      : [];
  const quotas = quotaMetrics(snapshot);
  return [...quotas, ...balances];
}

export function historyMetricIds(
  snapshot: UsageSnapshot,
  providerKind: ProviderKind,
  history: readonly UsageHistoryObservation[],
): string[] {
  const ids = historyMetrics(snapshot, providerKind).map((metric) => metric.id);
  if (providerKind !== "opendesign") return ids;
  return [...new Set([...ids, ...history.flatMap((observation) =>
    observation.metrics.flatMap((sample) => sample.type === "quota" ? [sample.metricId] : []),
  )])];
}
