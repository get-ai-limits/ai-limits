import {
  headlinePool,
  planExhaustion,
  providerPoolSpecs,
  type PlanExhaustion,
  type ProviderInstanceId,
  type ProviderInstanceView,
  type ProviderKind,
  type QuotaMetric,
  type UsageSnapshot,
} from "../../../domain/public-protocol";

/**
 * One connected account as the Overview lists it.
 *
 * `exhausted` is set when the last refresh succeeded and every pool is used
 * up. The Overview dims that plan in place. A failed refresh leaves it unset
 * so the card keeps its error and reconnect. A plan the user hid is not
 * marked used up; manual hide is the only thing `hidden` means.
 */
export interface OverviewPlan {
  instanceId: ProviderInstanceId;
  providerKind: ProviderKind;
  hidden: boolean;
  exhausted?: { reopensAt?: number };
  pools: OverviewPool[];
  /**
   * The metric `headlinePool` picks for "how much room is left". Absent when
   * the plan has no headline. The compact row reads this, not the first bar.
   */
  headlineMetricId?: string;
}

/** One usage pool of a plan, with how far its reading trails the snapshot. */
export interface OverviewPool {
  /** Quota metric ids that gate this pool, in snapshot order. */
  metricIds: string[];
  /**
   * Milliseconds the pool's oldest trailing reading trails
   * `snapshot.fetchedAt`. Absent when every window was read with the snapshot.
   */
  ageMs?: number;
}

/** Every account of one provider, sitting where its first account sits. */
export interface OverviewProviderGroup {
  providerKind: ProviderKind;
  plans: OverviewPlan[];
}

export interface OverviewModel {
  /** Connected accounts in saved order. */
  plans: OverviewPlan[];
  /** Same accounts, grouped. A group takes its first account's place. */
  groups: OverviewProviderGroup[];
}

export interface OverviewModelInput {
  instances: readonly ProviderInstanceView[];
  now: number;
}

function poolAgeMs(
  pool: readonly QuotaMetric[],
  fetchedAt: number,
): number | undefined {
  let oldest: number | undefined;
  for (const quota of pool) {
    if (quota.observedAt === undefined || quota.observedAt >= fetchedAt) {
      continue;
    }
    oldest =
      oldest === undefined
        ? quota.observedAt
        : Math.min(oldest, quota.observedAt);
  }
  return oldest === undefined ? undefined : fetchedAt - oldest;
}

function overviewPools(snapshot: UsageSnapshot | undefined): OverviewPool[] {
  if (snapshot === undefined) return [];
  const spec = providerPoolSpecs[snapshot.providerKind];
  if (spec === null) return [];
  const quotas = snapshot.metrics.filter(
    (metric): metric is QuotaMetric => metric.type === "quota",
  );
  const quotaById = new Map(quotas.map((quota) => [quota.id, quota]));
  return spec
    .pools(quotas)
    .map((ids) =>
      ids.flatMap((id) => {
        const quota = quotaById.get(id);
        return quota === undefined ? [] : [quota];
      }),
    )
    .filter((pool) => pool.length > 0)
    .map((pool) => {
      const ageMs = poolAgeMs(pool, snapshot.fetchedAt);
      return {
        metricIds: pool.map((quota) => quota.id),
        ...(ageMs === undefined ? {} : { ageMs }),
      };
    });
}

function planUsedUp(
  instance: ProviderInstanceView,
  now: number,
): PlanExhaustion | undefined {
  if (instance.hidden === true) return undefined;
  if (instance.lastAttempt?.outcome.kind === "failure") return undefined;
  return planExhaustion(instance.snapshot, now);
}

/**
 * Connected accounts in saved order, grouped by provider. Every account of
 * one provider is one group, placed where that provider's first account sits.
 * Later accounts of the same provider join that group and keep their saved
 * relative order, so `[A1, B1, A2]` is `A[A1, A2]`, `B[B1]`.
 */
export function overviewModel(input: OverviewModelInput): OverviewModel {
  const plans: OverviewPlan[] = input.instances
    .filter((instance) => instance.access === "granted")
    .map((instance) => {
      const exhaustion = planUsedUp(instance, input.now);
      const headline = headlinePool(instance.snapshot, input.now);
      return {
        instanceId: instance.id,
        providerKind: instance.providerKind,
        hidden: instance.hidden === true,
        ...(exhaustion?.exhausted
          ? {
              exhausted: {
                ...(exhaustion.reopensAt === undefined
                  ? {}
                  : { reopensAt: exhaustion.reopensAt }),
              },
            }
          : {}),
        pools: overviewPools(instance.snapshot),
        ...(headline === undefined
          ? {}
          : { headlineMetricId: headline.metric.id }),
      };
    });

  const groups: OverviewProviderGroup[] = [];
  const groupByKind = new Map<ProviderKind, OverviewProviderGroup>();
  for (const plan of plans) {
    const existing = groupByKind.get(plan.providerKind);
    if (existing) {
      existing.plans.push(plan);
    } else {
      const group: OverviewProviderGroup = {
        providerKind: plan.providerKind,
        plans: [plan],
      };
      groupByKind.set(plan.providerKind, group);
      groups.push(group);
    }
  }

  return { plans, groups };
}
