import type {
  MetricCycle,
  ProviderHealth,
  QuotaMetric,
  UsageSnapshot,
} from "../../domain/model";
import { retryAtFromResponse } from "../retry-after";
import type {
  CollectionContext,
  CollectionResult,
  ProviderCollector,
} from "../types";
import {
  minimaxCnEnvelopeSchema,
  minimaxCnRemainSchema,
  type MinimaxCnRemain,
} from "./schema";

const REMAINS_PERCENT_URL =
  "https://api.minimax.cn/backend/account/token_plan/remains_percent";

const MINUTE_MS = 60 * 1_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const FIVE_HOURS_MS = 5 * HOUR_MS;
const WEEK_MS = 7 * DAY_MS;
// Reset times are allowed one minute of clock skew past a full window.
const RESET_SKEW_MS = MINUTE_MS;

// Documented window status: 1 active, 2 exhausted, 3 no limit.
const STATUS_ACTIVE = 1;
const STATUS_EXHAUSTED = 2;
const STATUS_NO_LIMIT = 3;

// Documented body codes. MiniMax reports some failures as HTTP 200.
const BODY_AUTH_CODES = new Set([1003, 1016]);

const PERCENT_TEXT = /^(\d+(?:\.\d+)?)%$/;

type PlanWindow = {
  id: "five-hour" | "weekly";
  label: string;
  durationMs: number;
  usedPercent: string | null | undefined;
  totalPercent: string | null | undefined;
  status: number | null | undefined;
  endTime: number | null | undefined;
  remainsTime: number | null | undefined;
};

function requestHeaders(apiKey: string): Record<string, string> {
  return {
    Accept: "application/json",
    Authorization: `Bearer ${apiKey}`,
  };
}

function healthForResponse(response: Response, now: number): ProviderHealth {
  if (response.status === 401 || response.status === 403) {
    return { kind: "credential_invalid" };
  }

  if (response.status === 429 || response.status >= 500) {
    const retryAt = retryAtFromResponse(response, now);
    return {
      kind: "temporary_error",
      ...(retryAt === undefined ? {} : { retryAt }),
    };
  }

  return { kind: "provider_changed" };
}

function healthForBodyError(code: number | undefined): ProviderHealth {
  if (code !== undefined && BODY_AUTH_CODES.has(code)) {
    return { kind: "credential_invalid" };
  }
  return { kind: "provider_changed" };
}

function parsePercent(value: string | null | undefined): number | undefined {
  if (typeof value !== "string") return undefined;
  const match = PERCENT_TEXT.exec(value.trim());
  if (!match) return undefined;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function usedRatioFromPercents(
  usedText: string | null | undefined,
  totalText: string | null | undefined,
): number | undefined {
  const used = parsePercent(usedText);
  const total = parsePercent(totalText);
  if (used === undefined || total === undefined || total <= 0) return undefined;
  if (used < 0 || used > total) return undefined;
  return used / total;
}

function resetsAtWithin(
  endTime: number | null | undefined,
  remainsTime: number | null | undefined,
  now: number,
  durationMs: number,
): number | undefined {
  const maxReset = now + durationMs + RESET_SKEW_MS;
  if (typeof endTime === "number" && Number.isFinite(endTime) && endTime > now) {
    return endTime <= maxReset ? endTime : undefined;
  }
  if (
    typeof remainsTime === "number" &&
    Number.isFinite(remainsTime) &&
    remainsTime > 0
  ) {
    const reset = now + remainsTime;
    return reset <= maxReset ? reset : undefined;
  }
  return undefined;
}

function windowFromRemain(
  remain: MinimaxCnRemain,
  kind: PlanWindow["id"],
): PlanWindow {
  if (kind === "five-hour") {
    return {
      id: "five-hour",
      label: "5-hour",
      durationMs: FIVE_HOURS_MS,
      usedPercent: remain.current_interval_used_percent,
      totalPercent: remain.current_interval_total_percent,
      status: remain.current_interval_status,
      endTime: remain.end_time,
      remainsTime: remain.remains_time,
    };
  }
  return {
    id: "weekly",
    label: "Weekly",
    durationMs: WEEK_MS,
    usedPercent: remain.current_weekly_used_percent,
    totalPercent: remain.current_weekly_total_percent,
    status: remain.current_weekly_status,
    endTime: remain.weekly_end_time,
    remainsTime: remain.weekly_remains_time,
  };
}

function metricFromWindow(
  window: PlanWindow,
  now: number,
): QuotaMetric | { health: ProviderHealth } | undefined {
  if (window.status === STATUS_NO_LIMIT) return undefined;
  if (window.status !== STATUS_ACTIVE && window.status !== STATUS_EXHAUSTED) {
    return { health: { kind: "provider_changed" } };
  }
  const usedRatio = usedRatioFromPercents(window.usedPercent, window.totalPercent);
  if (usedRatio === undefined) {
    return { health: { kind: "provider_changed" } };
  }
  const resetsAt = resetsAtWithin(
    window.endTime,
    window.remainsTime,
    now,
    window.durationMs,
  );
  const cycle: MetricCycle = {
    cadence: "rolling",
    ...(resetsAt === undefined
      ? {}
      : { resetsAt, durationMs: window.durationMs }),
  };
  return {
    id: window.id,
    label: window.label,
    scope: "general",
    type: "quota",
    usedRatio,
    cycle,
  };
}

function snapshotFromBody(
  body: unknown,
  now: number,
): { snapshot: UsageSnapshot } | { health: ProviderHealth } {
  const envelope = minimaxCnEnvelopeSchema.safeParse(body);
  if (!envelope.success) {
    return { health: { kind: "provider_changed" } };
  }
  const code = envelope.data.base_resp?.status_code;
  if (code !== 0) {
    return { health: healthForBodyError(code) };
  }
  const remains = envelope.data.model_remains;
  if (!remains) {
    return { health: { kind: "provider_changed" } };
  }

  let general: MinimaxCnRemain | undefined;
  for (const raw of remains) {
    const parsed = minimaxCnRemainSchema.safeParse(raw);
    if (!parsed.success) continue;
    if (parsed.data.model_name === "general") {
      general = parsed.data;
      break;
    }
  }
  if (!general) {
    return { health: { kind: "provider_changed" } };
  }

  const metrics: QuotaMetric[] = [];
  for (const kind of ["five-hour", "weekly"] as const) {
    const metric = metricFromWindow(windowFromRemain(general, kind), now);
    if (metric === undefined) continue;
    if ("health" in metric) return metric;
    metrics.push(metric);
  }
  if (metrics.length === 0) {
    return { health: { kind: "provider_changed" } };
  }

  return {
    snapshot: {
      providerKind: "minimaxCn",
      source: "api-key",
      fetchedAt: now,
      metrics,
      usageGroups: [
        {
          id: "usage",
          label: "Usage",
          metricIds: metrics.map((metric) => metric.id),
        },
      ],
    },
  };
}

async function collectMinimaxCn({
  credential,
  fetch,
  now,
  signal,
}: CollectionContext): Promise<CollectionResult> {
  const apiKey =
    credential?.kind === "api-key" ? credential.value.trim() : "";
  if (!apiKey) {
    return { ok: false, health: { kind: "signed_out" } };
  }

  let response: Response;
  try {
    response = await fetch(REMAINS_PERCENT_URL, {
      method: "GET",
      headers: requestHeaders(apiKey),
      signal,
    });
  } catch {
    return { ok: false, health: { kind: "temporary_error" } };
  }

  if (!response.ok) {
    return { ok: false, health: healthForResponse(response, now) };
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return { ok: false, health: { kind: "provider_changed" } };
  }

  const result = snapshotFromBody(body, now);
  return "snapshot" in result
    ? { ok: true, snapshot: result.snapshot }
    : { ok: false, health: result.health };
}

export const minimaxCnAdapter: ProviderCollector<"minimaxCn"> = {
  id: "minimaxCn",
  collect: collectMinimaxCn,
};
