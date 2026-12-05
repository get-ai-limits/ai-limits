import type {
  BalanceMetric,
  QuotaMetric,
  UsageMetric,
  UsageSnapshot,
} from "./model";
import {
  providerBalanceCategories,
  providerPoolSpecs,
  type ProviderPoolSpec,
} from "./provider-presentation";

export type PlanExhaustion =
  | { exhausted: false }
  | {
      exhausted: true;
      /** When the first pool opens again, given only when every pool's reset is known. */
      reopensAt?: number;
    };

// Cards show percentages to two decimals, so a window that reads "100% used"
// counts as at its limit even when fractional usage leaves a sliver unused.
const USED_UP_RATIO = 0.99995;

function windowBlocks(quota: QuotaMetric, now: number): boolean {
  const resetsAt = quota.cycle?.resetsAt;
  // A window whose reset time has passed has reopened, even before the next
  // refresh reports it.
  if (resetsAt !== undefined && Number.isFinite(resetsAt) && resetsAt <= now) {
    return false;
  }
  return quota.usedRatio >= USED_UP_RATIO;
}

function overflowAvailable(metric: UsageMetric): boolean {
  if (metric.type === "balance") return metric.value > 0;
  if (metric.type === "counter") {
    if (metric.semantic !== "spent") return false;
    return metric.limit === undefined || metric.value < metric.limit;
  }
  return false;
}

function presentPools(
  spec: ProviderPoolSpec,
  quotas: readonly QuotaMetric[],
): string[][] {
  const quotaById = new Map(quotas.map((quota) => [quota.id, quota]));
  return spec
    .pools(quotas)
    .map((ids) => ids.filter((id) => quotaById.has(id)))
    .filter((pool) => pool.length > 0);
}

// Not a real metric id. Used only to ask a spec where a window the snapshot
// does not carry would sit.
const ROLE_PROBE_ID = "\0pool-role-probe";

/**
 * Whether the spec defines separate lanes or one gating pool.
 *
 * `pools` only groups the quotas it is given, so a lane that is the only one
 * present comes back as a single pool. That count answers exhaustion, not
 * what a full bar means. A window the snapshot does not carry tells them
 * apart: a single gating pool takes it in beside the present windows, and a
 * lane spec gives it a pool of its own. A spec that ignores it (a fixed gate,
 * such as monthly credits, or Grok's shared pool) is a gate.
 */
function specDefinesSeparateLanes(
  spec: ProviderPoolSpec,
  quotas: readonly QuotaMetric[],
): boolean {
  if (spec.pools(quotas).length > 1) return true;
  // Kimi's coding-only path is one pool of whatever scope is reported, and a
  // general window switches it to the monthly gate. Match a reported scope so
  // that path stays one pool. Claude and GLM still drop a non-general probe.
  const probe: QuotaMetric = {
    type: "quota",
    id: ROLE_PROBE_ID,
    label: ROLE_PROBE_ID,
    scope: quotas[0]?.scope ?? "general",
    usedRatio: 0,
  };
  const probePool = spec
    .pools([...quotas, probe])
    .find((ids) => ids.includes(ROLE_PROBE_ID));
  if (probePool === undefined) return false;
  return probePool.every((id) => id === ROLE_PROBE_ID);
}

export function planExhaustion(
  snapshot: UsageSnapshot | undefined,
  now: number,
): PlanExhaustion {
  if (snapshot === undefined) return { exhausted: false };
  const spec: ProviderPoolSpec | null = providerPoolSpecs[snapshot.providerKind];
  if (spec === null) return { exhausted: false };

  const quotas = snapshot.metrics.filter(
    (metric): metric is QuotaMetric => metric.type === "quota",
  );
  const quotaById = new Map(quotas.map((quota) => [quota.id, quota]));
  const pools = presentPools(spec, quotas).map((ids) =>
    ids.flatMap((id) => {
      const quota = quotaById.get(id);
      return quota === undefined ? [] : [quota];
    }),
  );
  if (pools.length === 0) return { exhausted: false };

  const overflow = new Set(spec.overflowMetricIds);
  if (
    snapshot.metrics.some(
      (metric) => overflow.has(metric.id) && overflowAvailable(metric),
    )
  ) {
    return { exhausted: false };
  }

  // The plan comes back when its first pool reopens. A pool with no known
  // reset could reopen at any time, so then no reopening time is given.
  let reopensAt: number | undefined;
  let reopeningKnown = true;
  for (const pool of pools) {
    const blocking = pool.filter((quota) => windowBlocks(quota, now));
    if (blocking.length === 0) return { exhausted: false };
    // A pool opens once every window holding it shut has reset.
    const resets = blocking.map((quota) => quota.cycle?.resetsAt);
    if (resets.every((value): value is number => Number.isFinite(value))) {
      const poolOpensAt = Math.max(...resets);
      reopensAt =
        reopensAt === undefined ? poolOpensAt : Math.min(reopensAt, poolOpensAt);
    } else {
      reopeningKnown = false;
    }
  }
  return reopeningKnown && reopensAt !== undefined
    ? { exhausted: true, reopensAt }
    : { exhausted: true };
}

/**
 * What one metric means for the plan, derived from the same pool spec
 * `planExhaustion` uses.
 *
 * - `gate`: a window in the spec's single gating pool. A full bar blocks the plan.
 * - `lane`: a window in one of the spec's separate allowances. A full bar
 *   blocks only that lane, even when the snapshot reports just one of them.
 * - `overflow`: extra credit or spend that keeps the plan usable.
 * - `side`: reported, but not counted toward the plan.
 */
export type PoolRole = "gate" | "lane" | "overflow" | "side";

export function poolRoles(
  snapshot: UsageSnapshot | undefined,
): Record<string, PoolRole> {
  if (snapshot === undefined) return {};
  const spec: ProviderPoolSpec | null = providerPoolSpecs[snapshot.providerKind];
  const roles: Record<string, PoolRole> = {};
  for (const metric of snapshot.metrics) roles[metric.id] = "side";
  if (spec === null) return roles;

  const quotas = snapshot.metrics.filter(
    (metric): metric is QuotaMetric => metric.type === "quota",
  );
  const pools = presentPools(spec, quotas);
  const role: PoolRole = specDefinesSeparateLanes(spec, quotas) ? "lane" : "gate";
  for (const pool of pools) {
    for (const id of pool) roles[id] = role;
  }
  const overflow = new Set(spec.overflowMetricIds);
  for (const metric of snapshot.metrics) {
    if (overflow.has(metric.id)) roles[metric.id] = "overflow";
  }
  return roles;
}

function windowHasReset(quota: QuotaMetric, now: number): boolean {
  const resetsAt = quota.cycle?.resetsAt;
  return resetsAt !== undefined && Number.isFinite(resetsAt) && resetsAt <= now;
}

export type HeadlinePool =
  | { kind: "quota"; metric: QuotaMetric }
  | { kind: "balance"; metric: BalanceMetric }
  | undefined;

/**
 * The metric that best answers "how much room is left": the most-used gating
 * window that has not reset. A window that has reset reads as open again, so
 * it cannot be the headline. Balance-first providers, which have no pool spec,
 * fall back to their first balance.
 */
export function headlinePool(
  snapshot: UsageSnapshot | undefined,
  now: number,
): HeadlinePool {
  if (snapshot === undefined) return undefined;
  const spec: ProviderPoolSpec | null = providerPoolSpecs[snapshot.providerKind];
  if (spec === null) {
    if (providerBalanceCategories[snapshot.providerKind] !== "balance-primary") {
      return undefined;
    }
    const balance = snapshot.metrics.find(
      (metric): metric is BalanceMetric => metric.type === "balance",
    );
    return balance === undefined ? undefined : { kind: "balance", metric: balance };
  }

  const quotas = snapshot.metrics.filter(
    (metric): metric is QuotaMetric => metric.type === "quota",
  );
  const pools = presentPools(spec, quotas);
  if (pools.length === 0) return undefined;

  const quotaById = new Map(quotas.map((quota) => [quota.id, quota]));
  // Several pools are separate lanes. Each lane answers with its most-used
  // window, then the headline is the most-used of those open lanes.
  const candidates =
    pools.length === 1
      ? pools[0]!.flatMap((id) => {
          const quota = quotaById.get(id);
          return quota === undefined ? [] : [quota];
        })
      : pools.map((ids) => {
          const windows = ids.flatMap((id) => {
            const quota = quotaById.get(id);
            return quota === undefined ? [] : [quota];
          });
          return windows.reduce((tightest, quota) =>
            quota.usedRatio > tightest.usedRatio ? quota : tightest,
          );
        });

  const open = candidates.filter((quota) => !windowHasReset(quota, now));
  if (open.length === 0) return undefined;
  const tightest = open.reduce((best, quota) =>
    quota.usedRatio > best.usedRatio ? quota : best,
  );
  return { kind: "quota", metric: tightest };
}
