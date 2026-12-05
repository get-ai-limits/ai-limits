import type { MetricCycle, ProviderHealth, QuotaMetric } from "../../domain/model";
import { accountKeyFor } from "../account-key";
import type { CollectionContext, CollectionResult, ProviderCollector } from "../types";
import {
  OPEN_DESIGN_RESPONSE_LIMIT,
  openDesignSnapshotSchema,
  openDesignWindowAmountSchema,
  openDesignWindowTimingSchema,
  openDesignWorkspaceSchema,
  type OpenDesignWindow,
} from "./schema";

const API_BASE = "https://amr-api.open-design.ai/api/v1";
const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1_000;

async function healthForResponse(response: Response, now: number): Promise<ProviderHealth> {
  if (response.status === 401) return { kind: "signed_out" };
  if (response.headers.get("cf-mitigated") === "challenge") return { kind: "challenge_blocked" };
  if (response.status === 429) {
    const hints: number[] = [];
    const header = response.headers.get("retry-after")?.trim();
    if (header) {
      const deadline = /^\d+$/.test(header) ? now + Number(header) * 1_000 : Date.parse(header);
      if (Number.isSafeInteger(deadline) && deadline >= now && deadline <= now + 86_400_000) hints.push(deadline);
    }
    const body = await boundedJson(response) as { retryAfterSeconds?: unknown } | undefined;
    const seconds = body?.retryAfterSeconds;
    if (typeof seconds === "number" && Number.isSafeInteger(seconds) && seconds >= 0) {
      const deadline = now + seconds * 1_000;
      if (Number.isSafeInteger(deadline) && deadline <= now + 86_400_000) hints.push(deadline);
    }
    return { kind: "temporary_error", ...(hints.length ? { retryAt: Math.max(...hints) } : {}) };
  }
  if (response.status === 403 || response.status === 503) {
    const text = await boundedText(response);
    if (!isJsonResponse(response) && /just a moment|verify you are human|cf-chl|turnstile/i.test(text ?? "")) {
      return { kind: "challenge_blocked" };
    }
    if (response.status === 503) return { kind: "temporary_error" };
  }
  return response.status >= 500
    ? { kind: "temporary_error" }
    : { kind: "provider_changed" };
}

async function healthForChallenge(response: Response): Promise<boolean> {
  if (response.headers.get("cf-mitigated") === "challenge") return true;
  if (isJsonResponse(response)) return false;
  const text = await boundedText(response.clone());
  return /just a moment|verify you are human|cf-chl|turnstile/i.test(text ?? "");
}

function isJsonResponse(response: Response): boolean {
  return response.headers.get("content-type")?.toLowerCase().startsWith("application/json") ?? false;
}

async function boundedText(response: Response): Promise<string | undefined> {
  const declaredLength = response.headers.get("content-length");
  const length = declaredLength === null ? Number.NaN : Number(declaredLength);
  if (Number.isFinite(length) && length > OPEN_DESIGN_RESPONSE_LIMIT) return undefined;
  if (!response.body) return undefined;
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (received > OPEN_DESIGN_RESPONSE_LIMIT) {
        await reader.cancel("Response exceeds the 1 MiB limit");
        return undefined;
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(received);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return new TextDecoder().decode(bytes);
  } catch {
    await reader.cancel().catch(() => undefined);
    return undefined;
  } finally {
    reader.releaseLock();
  }
}

async function boundedJson(response: Response): Promise<unknown> {
  if (!isJsonResponse(response)) return undefined;
  const text = await boundedText(response);
  if (text === undefined) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

function creditRatio(used: bigint, limit: bigint): number {
  if (used === 0n) return 0;
  if (used === limit) return 1;
  return Math.min(1 - Number.EPSILON, Math.max(1e-18, Number((used * 10n ** 18n) / limit) / 1e18));
}

function windowCycle(window: unknown, now: number): MetricCycle | undefined {
  const parsed = openDesignWindowTimingSchema.safeParse(window);
  if (!parsed.success) return undefined;
  const timing = parsed.data;
  if (timing.kind === "5h") return undefined;
  if (timing.windowStart === undefined || timing.resetsAt === undefined) return undefined;
  if (timing.windowStart === null && timing.resetsAt === null) return undefined;
  const startedAt = timing.windowStart === null ? undefined : Date.parse(timing.windowStart);
  const parsedReset = timing.resetsAt === null ? undefined : Date.parse(timing.resetsAt);
  if (parsedReset === undefined || !Number.isFinite(parsedReset)) return undefined;
  const resetsAt = parsedReset;
  if (startedAt === undefined) return { resetsAt };
  if (!Number.isFinite(startedAt) || startedAt >= resetsAt || resetsAt - startedAt !== SEVEN_DAYS) {
    return undefined;
  }
  return startedAt <= now && now < resetsAt
    ? { cadence: "rolling", startedAt, resetsAt, durationMs: SEVEN_DAYS }
    : { startedAt, resetsAt };
}

function normalizeWindow(window: OpenDesignWindow, rawWindow: unknown, now: number): QuotaMetric | undefined {
  const limit = BigInt(window.limitCredits);
  const remaining = BigInt(window.remainingCredits);
  if (limit <= 0n || remaining > limit) return undefined;
  const used = limit - remaining;
  const cycle = windowCycle(rawWindow, now);
  return {
    id: `coding-${window.kind}`,
    label: window.kind === "5h" ? "5-hour Coding Plan" : "7-day Coding Plan",
    type: "quota",
    scope: "product",
    unit: "credits",
    usedRatio: creditRatio(used, limit),
    ...(Number.isSafeInteger(Number(used)) && Number.isSafeInteger(Number(limit))
      ? { used: Number(used), limit: Number(limit) }
      : {}),
    ...(cycle === undefined || (cycle.startedAt === undefined && cycle.resetsAt === undefined && used !== 0n)
      ? {}
      : { cycle }),
  };
}

async function collectOpenDesign({ fetch: injectedFetch, now, signal }: CollectionContext): Promise<CollectionResult> {
  try {
    const contextResponse = await injectedFetch(`${API_BASE}/workspaces/current`, {
      method: "GET",
      credentials: "include",
      headers: { Accept: "application/json" },
      cache: "no-store",
      redirect: "error",
      signal,
    });
    if (!contextResponse.ok) return { ok: false, health: await healthForResponse(contextResponse, now) };
    if (await healthForChallenge(contextResponse)) return { ok: false, health: { kind: "challenge_blocked" } };
    const context = openDesignWorkspaceSchema.safeParse(await boundedJson(contextResponse));
    if (!context.success) return { ok: false, health: { kind: "provider_changed" } };
    const { appUserId, workspaceId, workspaceMemberId, workspaceType } = context.data;
    const snapshotResponse = await injectedFetch(
      `${API_BASE}/workspaces/${encodeURIComponent(workspaceId)}/billing/snapshot`,
      {
        method: "GET",
        credentials: "include",
        headers: {
          Accept: "application/json",
          "x-vela-workspace-id": workspaceId,
          "x-expected-app-user-id": appUserId,
        },
        cache: "no-store",
        redirect: "error",
        signal,
      },
    );
    if (!snapshotResponse.ok) return { ok: false, health: await healthForResponse(snapshotResponse, now) };
    if (await healthForChallenge(snapshotResponse)) return { ok: false, health: { kind: "challenge_blocked" } };
    const snapshot = openDesignSnapshotSchema.safeParse(await boundedJson(snapshotResponse));
    if (!snapshot.success) return { ok: false, health: { kind: "provider_changed" } };
    if (snapshot.data.workspaceId !== workspaceId || snapshot.data.workspaceMemberId !== workspaceMemberId) {
      return { ok: false, health: { kind: "other_account" } };
    }
    if (snapshot.data.appUserId !== undefined && snapshot.data.appUserId !== appUserId) {
      return { ok: false, health: { kind: "other_account" } };
    }
    const accountKey = await accountKeyFor("opendesign", JSON.stringify([appUserId, workspaceId]));
    if (!accountKey) return { ok: false, health: { kind: "provider_changed" } };
    const rows = snapshot.data.designPlanWindows;
    if (rows === undefined || rows === null) {
      return snapshot.data.plan?.tier
        ? { ok: true, snapshot: {
            providerKind: "opendesign",
            accountKey,
            planLabel: snapshot.data.plan.tier,
            source: "web-session",
            fetchedAt: now,
            metrics: [],
            openDesignState: { coding: "unavailable", workspaceType, ...(workspaceType === "team" && context.data.role === "member" ? { workspaceTotals: true as const } : {}) },
          } }
        : { ok: false, health: { kind: "provider_changed" } };
    }
    const windowRows = rows;
    const byKind = new Map<OpenDesignWindow["kind"], unknown[]>();
    for (const row of windowRows) {
      if (typeof row !== "object" || row === null || !("kind" in row)) continue;
      const kind = row.kind;
      if (kind !== "5h" && kind !== "7d") continue;
      byKind.set(kind, [...(byKind.get(kind) ?? []), row]);
    }
    let invalid = 0;
    const metrics = [...byKind.values()].flatMap((candidates) => {
      if (candidates.length !== 1) {
        invalid += candidates.length;
        return [];
      }
      const parsed = openDesignWindowAmountSchema.safeParse(candidates[0]);
      if (!parsed.success) {
        invalid += 1;
        return [];
      }
      const metric = normalizeWindow(parsed.data, candidates[0], now);
      if (!metric) invalid += 1;
      return metric ? [metric] : [];
    }).sort((left, right) => left.id === "coding-7d" ? -1 : right.id === "coding-7d" ? 1 : 0);
    const planLabel = snapshot.data.plan?.tier ?? (workspaceType === "personal"
      ? context.data.personalMembershipTier ?? context.data.planId ?? undefined
      : context.data.planId ?? undefined);
    const allowlistedPlan = planLabel && (workspaceType === "personal"
      ? ["free", "go", "plus", "pro", "max"].includes(planLabel)
      : ["team_basic", "team_plus", "team_pro", "team_max"].includes(planLabel))
      ? planLabel
      : undefined;
    if (planLabel !== undefined && allowlistedPlan === undefined) return { ok: false, health: { kind: "provider_changed" } };
    if (snapshot.data.plan?.tier === "free" && byKind.size > 0) return { ok: false, health: { kind: "provider_changed" } };
    if (metrics.length === 0 && invalid === 0 && windowRows.length === 0 && allowlistedPlan === undefined) {
      return { ok: false, health: { kind: "provider_changed" } };
    }
    if (windowRows.length > 0 && (invalid + metrics.length !== windowRows.length) && metrics.length === 0 && !allowlistedPlan) {
      return { ok: false, health: { kind: "provider_changed" } };
    }
    const coding = metrics.length > 0
      ? invalid > 0 || metrics.length !== windowRows.length ? "partial" : "reported"
      : invalid > 0 || windowRows.length > 0
        ? "unavailable"
        : planLabel === "free" || windowRows.length === 0
        ? "none"
        : "unavailable";
    return {
      ok: true,
      snapshot: {
        providerKind: "opendesign",
        accountKey,
        ...(allowlistedPlan === undefined ? {} : { planLabel: allowlistedPlan }),
        source: "web-session",
        fetchedAt: now,
        metrics,
        ...(metrics.length > 0 ? { usageGroups: [{ id: "coding-plan", label: "Coding Plan", metricIds: metrics.map((metric) => metric.id) }] } : {}),
        openDesignState: { coding, workspaceType, ...(workspaceType === "team" && context.data.role === "member" ? { workspaceTotals: true as const } : {}) },
      },
    };
  } catch {
    return { ok: false, health: { kind: "temporary_error" } };
  }
}

export const openDesignAdapter: ProviderCollector<"opendesign"> = {
  id: "opendesign",
  collect: collectOpenDesign,
};
