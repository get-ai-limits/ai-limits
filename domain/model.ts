import {
  isProviderKind,
  type ProviderKind,
} from "./provider-kind";

export type { ProviderKind } from "./provider-kind";

export type DisplayMode = "used" | "left";

export type ProviderInstanceId = string;

export type ProviderInstanceConfig =
  | { kind: "fixed" }
  | { kind: "dynamic-origin"; baseUrl: string };

export interface ProviderInstanceRecord {
  id: ProviderInstanceId;
  providerKind: ProviderKind;
  userLabel?: string;
  hidden?: true;
  /** Kept across reconnect, key replacement, rename, and reorder. Cleared on disconnect. */
  pinned?: true;
  config: ProviderInstanceConfig;
  connectionRevision?: string;
  access: "required" | "granted";
  createdAt: number;
  history: UsageHistoryObservation[];
  snapshot?: UsageSnapshot;
  lastAttempt?: ProviderAttempt;
  /**
   * Opaque hash of the provider login this connection belongs to. Set on the
   * first successful read for providers that report a login identity, then
   * used to keep another signed-in account's usage out of this connection.
   */
  accountKey?: string;
  /**
   * Which path served the last successful read for a provider that keeps a
   * saved sign-in. Absent for every other provider, and left unchanged when a
   * later read fails. Never a cookie or an account identifier.
   */
  readSource?: "browser" | "saved";
  /**
   * Login email for a ChatGPT or Cursor account, kept only as the default
   * display name. Not an identifier, and absent for every other provider.
   * A later read that does not include one leaves it unchanged. Cleared when
   * the account is disconnected and when all local data is deleted.
   */
  loginEmail?: string;
  /**
   * Times a saved sign-in ended in the last 30 days: a refresh finished
   * `signed_out` or `other_account` and no working copy remained. Timestamps
   * only. Pruned on write and on read. Cleared when the account is
   * disconnected and when all local data is deleted. Never sent anywhere.
   */
  savedSignInEnds?: number[];
  /**
   * An ending was already counted for the current stretch with no copy.
   * Set only when an ending is appended. Cleared by a successful read, by
   * an attempt that still has a copy, and when the account is cleared.
   * An attempt that does not know about the copy leaves it unchanged.
   * Internal. Never projected.
   */
  savedSignInEndReported?: true;
}

export interface InstanceAppState {
  version: 5;
  preferences: {
    displayMode: DisplayMode;
    autoRefresh: boolean;
  };
  instances: ProviderInstanceRecord[];
}

export function isConnectionRevision(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= 128 &&
    value.trim() === value &&
    !/[\u0000-\u001f\u007f]/.test(value)
  );
}

const UUID_SUFFIX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isProviderInstanceId(
  value: unknown,
): value is ProviderInstanceId {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > 128 ||
    value.trim() !== value ||
    /[\u0000-\u001f\u007f\\/]/.test(value)
  ) {
    return false;
  }

  const separator = value.indexOf(":");
  if (separator <= 0 || value.indexOf(":", separator + 1) !== -1) {
    return false;
  }
  const providerKind = value.slice(0, separator);
  const suffix = value.slice(separator + 1);
  return (
    isProviderKind(providerKind) &&
    (suffix === "default" || UUID_SUFFIX.test(suffix))
  );
}

export interface UsageGroup {
  id: string;
  label: string;
  description?: string;
  metricIds: string[];
}

export type MetricScope = "general" | "model" | "feature" | "product";

export interface MetricCycle {
  cadence?: "rolling" | "calendar";
  startedAt?: number;
  resetsAt?: number;
  durationMs?: number;
}

export interface MetricSegment {
  id: string;
  label: string;
  usedRatio: number;
}

interface MetricBase {
  id: string;
  label: string;
  scope: MetricScope;
  cycle?: MetricCycle;
  /** Original collection time. Older than snapshot.fetchedAt means carried. */
  observedAt?: number;
}

export interface QuotaMetric extends MetricBase {
  type: "quota";
  usedRatio: number;
  used?: number;
  limit?: number;
  unit?: string;
  segments?: MetricSegment[];
}

export interface CounterMetric extends MetricBase {
  type: "counter";
  semantic: "consumed" | "spent";
  value: number;
  unit: string;
  limit?: number;
}

export interface BalanceMetric extends MetricBase {
  type: "balance";
  value: number;
  unit: string;
  initialLimit?: number;
}

export type UsageMetric = QuotaMetric | CounterMetric | BalanceMetric;

export const DETAIL_TABLE_ROW_CAP = 10;
export const DETAIL_TABLE_MAX_TABLES = 4;

export type DetailCellType = "text" | "tokens" | "percent" | "money" | "timestamp";

export interface DetailColumn {
  key: string;
  labelKey: string;
  type: DetailCellType;
}

export interface DetailRow {
  id: string;
  cells: Record<string, string | number>;
  badgeKey?: string;
}

export interface DetailTable {
  id: string;
  labelKey: string;
  columns: DetailColumn[];
  rows: DetailRow[];
  observedAt: number;
  expiresAt?: number;
  omittedRowCount?: number;
  description?: string;
}

export interface UsageSnapshot {
  providerKind: ProviderKind;
  accountLabel?: string;
  /** Opaque hash of the signed-in login that produced this reading. */
  accountKey?: string;
  planLabel?: string;
  source: "web-session" | "oauth" | "api-key" | "fixture";
  fetchedAt: number;
  metrics: UsageMetric[];
  usageGroups?: UsageGroup[];
  detailTables?: DetailTable[];
  openDesignState?: OpenDesignState;
}

export interface OpenDesignState {
  coding: "reported" | "partial" | "none" | "unavailable";
  workspaceType?: "personal" | "team";
  workspaceTotals?: true;
}

const OPEN_DESIGN_PERSONAL_TIERS = new Set(["free", "go", "plus", "pro", "max"]);
const OPEN_DESIGN_TEAM_TIERS = new Set([
  "team_basic",
  "team_plus",
  "team_pro",
  "team_max",
]);

export function copyOpenDesignState(
  state: OpenDesignState | undefined,
): OpenDesignState | undefined {
  return state
    ? {
        coding: state.coding,
        ...(state.workspaceType === undefined
          ? {}
          : { workspaceType: state.workspaceType }),
        ...(state.workspaceTotals === true ? { workspaceTotals: true } : {}),
      }
    : undefined;
}

export function hasValidOpenDesignSnapshot(
  snapshot: UsageSnapshot,
  requireAccountKey = false,
  openDesignStatePresent = true,
): boolean {
  if (snapshot.providerKind !== "opendesign") {
    return !openDesignStatePresent && snapshot.metrics.length > 0;
  }
  if (
    snapshot.source !== "web-session" ||
    snapshot.accountLabel !== undefined ||
    snapshot.detailTables !== undefined ||
    (requireAccountKey && !/^[0-9a-f]{64}$/.test(snapshot.accountKey ?? ""))
  ) {
    return false;
  }
  const state = snapshot.openDesignState;
  if (
    !state ||
    !["reported", "partial", "none", "unavailable"].includes(state.coding) ||
    (state.workspaceType !== undefined &&
      state.workspaceType !== "personal" &&
      state.workspaceType !== "team") ||
    (state.workspaceTotals !== undefined && (state.workspaceTotals !== true || state.workspaceType !== "team")) ||
    !Object.keys(state).every((key) => key === "coding" || key === "workspaceType" || key === "workspaceTotals")
  ) {
    return false;
  }
  const tiers = state.workspaceType === "team"
    ? OPEN_DESIGN_TEAM_TIERS
    : OPEN_DESIGN_PERSONAL_TIERS;
  if (snapshot.planLabel !== undefined && !tiers.has(snapshot.planLabel)) return false;
  if (state.coding === "reported" && snapshot.planLabel === "free") return false;
  if (state.coding === "partial" && snapshot.planLabel === "free") return false;
  const quotas = snapshot.metrics.filter((metric) => metric.type === "quota");
  const grants = snapshot.metrics.filter((metric) => metric.type === "balance");
  if (quotas.length + grants.length !== snapshot.metrics.length) return false;
  for (const metric of quotas) {
    const cycle = metric.cycle;
    if (
      (metric.id !== "coding-5h" && metric.id !== "coding-7d") ||
      metric.scope !== "product" ||
      metric.unit !== "credits" ||
      metric.observedAt !== undefined ||
      ((metric.id === "coding-5h" && cycle !== undefined) ||
      (cycle !== undefined &&
        ((cycle.cadence !== undefined && cycle.cadence !== "rolling") ||
        (cycle.durationMs !== undefined &&
          cycle.durationMs !== (metric.id === "coding-5h" ? 18_000_000 : 604_800_000)) ||
        (cycle.startedAt !== undefined && cycle.resetsAt === undefined) ||
        (cycle.startedAt === undefined && cycle.resetsAt === undefined &&
          (metric.id !== "coding-5h" || cycle.cadence !== "rolling" ||
            cycle.durationMs !== 18_000_000 || metric.usedRatio !== 0)) ||
        (cycle.startedAt !== undefined && cycle.resetsAt !== undefined &&
          (cycle.startedAt >= cycle.resetsAt ||
            cycle.resetsAt - cycle.startedAt !==
              (metric.id === "coding-5h" ? 18_000_000 : 604_800_000)))))) ||
      !Number.isFinite(metric.usedRatio) ||
      metric.usedRatio < 0 ||
      metric.usedRatio > 1 ||
      (metric.used === undefined) !== (metric.limit === undefined) ||
      (metric.used !== undefined &&
        (!Number.isSafeInteger(metric.used) ||
          !Number.isSafeInteger(metric.limit) ||
          metric.used < 0 ||
          metric.used > metric.limit!))
    ) {
      return false;
    }
  }
  if (new Set(quotas.map((metric) => metric.id)).size !== quotas.length) return false;
  if (grants.length > 0) return false;
  if (
    snapshot.usageGroups !== undefined &&
    (snapshot.usageGroups.length !== 1 ||
      snapshot.usageGroups[0]!.id !== "coding-plan" ||
      snapshot.usageGroups[0]!.label !== "Coding Plan" ||
      snapshot.usageGroups[0]!.metricIds.length !== snapshot.metrics.length ||
      new Set(snapshot.usageGroups[0]!.metricIds).size !== snapshot.metrics.length ||
      snapshot.usageGroups[0]!.metricIds.some(
        (id) => !snapshot.metrics.some((metric) => metric.id === id),
      ))
  ) {
    return false;
  }
  if (state.coding === "reported" || state.coding === "partial") {
    return quotas.length > 0;
  }
  return quotas.length === 0 && snapshot.planLabel !== undefined;
}

export type MetricHistorySample =
  | ({ metricId: string } & Pick<QuotaMetric, "type" | "usedRatio" | "limit" | "cycle">)
  | ({ metricId: string } & Pick<CounterMetric, "type" | "semantic" | "value" | "unit" | "limit" | "cycle">)
  | ({ metricId: string } & Pick<BalanceMetric, "type" | "value" | "unit" | "initialLimit" | "cycle">);

export interface UsageHistoryObservation {
  observedAt: number;
  metrics: MetricHistorySample[];
}

export type RefreshTrigger =
  | "connect"
  | "manual_provider"
  | "manual_all"
  | "scheduled";

export type DeferredReason = "session_required" | "backoff";

export type FailureCategory =
  | "signed_out"
  | "credential_invalid"
  | "credential_scope_required"
  | "challenge_blocked"
  | "provider_changed"
  | "temporary_error"
  | "other_account"
  | "duplicate_account";

export type FailureGuidance = "retry_session";

export function sanitizedFailureGuidance(
  value: unknown,
): FailureGuidance | undefined {
  return value === "retry_session" ? value : undefined;
}

export type ProviderRefreshOutcome =
  | {
      kind: "success";
      snapshot: UsageSnapshot;
      /** Which path served this read. Absent unless the provider saves sign-ins. */
      readSource?: "browser" | "saved";
    }
  | { kind: "deferred"; reason: DeferredReason; retryAt?: number }
  | {
      kind: "failure";
      category: FailureCategory;
      message?: string;
      guidance?: FailureGuidance;
      retryAt?: number;
    }
  | {
      kind: "skipped";
      reason: "permission_required" | "auto_refresh_disabled" | "superseded";
    };

export function sanitizedFailureMessage(
  category: FailureCategory,
  _requestedMessage?: string,
): string {
  switch (category) {
    case "signed_out":
      return "Sign in to the provider and try again.";
    case "credential_invalid":
      return "The API key is invalid. Enter a valid key and try again.";
    case "credential_scope_required":
      return "The API key cannot read usage. Update its permissions and try again.";
    case "challenge_blocked":
      return "Open the provider and complete its security check before trying again.";
    case "provider_changed":
      return "AI Limits could not read this provider's usage response.";
    case "temporary_error":
      return "AI Limits could not refresh this provider. Try again later.";
    case "other_account":
      return "A different account is signed in. Switch to this account on the provider's site to refresh it.";
    case "duplicate_account":
      return "The signed-in account is already connected. Sign in to a different account first.";
  }
}

export interface RefreshReport {
  trigger: RefreshTrigger;
  startedAt: number;
  finishedAt: number;
  results: InstanceRefreshResult[];
}

export interface InstanceRefreshResult {
  instanceId: ProviderInstanceId;
  outcome: ProviderRefreshOutcome;
}

export interface ProviderAttempt {
  trigger: RefreshTrigger;
  startedAt: number;
  finishedAt: number;
  outcome:
    | { kind: "success" }
    | { kind: "deferred"; reason: DeferredReason; retryAt?: number }
    | {
        kind: "failure";
        category: FailureCategory;
        message?: string;
        guidance?: FailureGuidance;
        retryAt?: number;
      };
}

export type ProviderHealth =
  | { kind: "permission_required" }
  | { kind: "connecting" }
  | { kind: "connected" }
  | { kind: "signed_out"; message?: string; guidance?: FailureGuidance }
  | { kind: "credential_invalid"; message?: string; guidance?: FailureGuidance }
  | { kind: "credential_scope_required"; message?: string; guidance?: FailureGuidance }
  | { kind: "challenge_blocked"; message?: string; guidance?: FailureGuidance }
  | { kind: "provider_changed"; message?: string; guidance?: FailureGuidance }
  | { kind: "temporary_error"; message?: string; guidance?: FailureGuidance; retryAt?: number }
  | { kind: "other_account"; message?: string; guidance?: FailureGuidance }
  | { kind: "duplicate_account"; message?: string; guidance?: FailureGuidance };
