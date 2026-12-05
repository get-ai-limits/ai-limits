import type { BalanceMetric, ProviderHealth, QuotaMetric } from "../../domain/model";
import type {
  CollectionContext,
  CollectionResult,
  ProviderCollector,
} from "../types";
import { normalizeLoginEmail } from "../../domain/login-email";
import { accountKeyFor } from "../account-key";
import { retryAtFromResponse } from "../retry-after";
import {
  chatGptCreditsSchema,
  chatGptSessionSchema,
  chatGptUsageSchema,
  type ChatGptUsageWindow,
} from "./schema";

const SESSION_ENDPOINT = "https://chatgpt.com/api/auth/session";
const USAGE_ENDPOINT = "https://chatgpt.com/backend-api/codex/usage";
const LEGACY_USAGE_ENDPOINT = "https://chatgpt.com/backend-api/wham/usage";
const HOUR_SECONDS = 60 * 60;
const DAY_SECONDS = 24 * HOUR_SECONDS;
const WEEK_SECONDS = 7 * DAY_SECONDS;

function healthForResponse(response: Response, now: number): ProviderHealth {
  if (response.status === 401) {
    return { kind: "signed_out" };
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

function windowIdentity(durationSeconds: number): Pick<QuotaMetric, "id" | "label"> {
  if (durationSeconds === 5 * HOUR_SECONDS) {
    return { id: "five-hour", label: "5-hour messages" };
  }

  if (durationSeconds === WEEK_SECONDS) {
    return { id: "weekly", label: "Weekly messages" };
  }

  if (durationSeconds % DAY_SECONDS === 0) {
    const days = durationSeconds / DAY_SECONDS;
    return {
      id: `${days}-day`,
      label: `${days}-day messages`,
    };
  }

  const hours = durationSeconds / HOUR_SECONDS;
  return {
    id: `${hours}-hour`,
    label: `${hours}-hour messages`,
  };
}

function normalizeWindow(window: ChatGptUsageWindow): QuotaMetric {
  return {
    ...windowIdentity(window.limit_window_seconds),
    type: "quota",
    scope: "general",
    usedRatio: window.used_percent / 100,
    cycle: {
      cadence: "rolling",
      resetsAt: window.reset_at * 1_000,
      durationMs: window.limit_window_seconds * 1_000,
    },
  };
}

async function parseJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}

function decodeBase64Url(value: string): string {
  const base64 = value
    .replaceAll("-", "+")
    .replaceAll("_", "/")
    .padEnd(Math.ceil(value.length / 4) * 4, "=");
  const bytes = Uint8Array.from(atob(base64), (character) =>
    character.charCodeAt(0),
  );
  return new TextDecoder().decode(bytes);
}

function tokenPayload(accessToken: string): Record<string, unknown> | undefined {
  try {
    const payload: unknown = JSON.parse(
      decodeBase64Url(accessToken.split(".")[1] ?? ""),
    );
    return typeof payload === "object" && payload !== null
      ? (payload as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
}

/** The signed-in ChatGPT login's stable user id (the token's `sub`). */
function chatGptLoginId(accessToken: string): string | undefined {
  const sub = tokenPayload(accessToken)?.sub;
  return typeof sub === "string" && sub.trim() ? sub.trim() : undefined;
}

function chatGptAccountId(accessToken: string): string | undefined {
  try {
    const payload = tokenPayload(accessToken);
    if (!payload) return undefined;
    const auth = payload["https://api.openai.com/auth"];
    const nested =
      typeof auth === "object" && auth !== null
        ? (auth as Record<string, unknown>).chatgpt_account_id
        : undefined;
    const value = nested ?? payload.chatgpt_account_id;
    return typeof value === "string" && value.trim() ? value.trim() : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The opaque key for the login and workspace a session belongs to. Usage is
 * per workspace, so a login with several workspaces gets one key per
 * workspace it reads.
 */
async function chatGptSessionAccountKey(
  session: { accessToken?: string | null } & Record<string, unknown>,
): Promise<string | undefined> {
  const accessToken = session.accessToken;
  if (!accessToken) return undefined;
  const accountId = chatGptAccountId(accessToken);
  const sessionUser = session.user;
  const sessionUserId =
    typeof sessionUser === "object" && sessionUser !== null
      ? (sessionUser as Record<string, unknown>).id
      : undefined;
  const loginId =
    chatGptLoginId(accessToken) ??
    (typeof sessionUserId === "string" && sessionUserId.trim()
      ? sessionUserId.trim()
      : undefined);
  return loginId === undefined
    ? undefined
    : accountKeyFor(
        "chatgpt",
        accountId === undefined ? loginId : `${loginId}:${accountId}`,
      );
}

/** The session reply's login email, as display text. Name and picture are ignored. */
function chatGptLoginEmail(session: Record<string, unknown>): string | undefined {
  const user = session.user;
  if (typeof user !== "object" || user === null) return undefined;
  return normalizeLoginEmail((user as Record<string, unknown>).email);
}

/**
 * Reads which login the browser is signed in to, as the same opaque key a
 * reading carries. Undefined when signed out or unreadable.
 */
export async function chatGptLiveAccountKey(
  fetch: typeof globalThis.fetch,
  signal: AbortSignal,
): Promise<string | undefined> {
  try {
    const response = await fetch(SESSION_ENDPOINT, {
      method: "GET",
      credentials: "include",
      signal,
    });
    if (!response.ok) return undefined;
    const session = chatGptSessionSchema.safeParse(await parseJson(response));
    return session.success
      ? await chatGptSessionAccountKey(
          session.data as { accessToken?: string } & Record<string, unknown>,
        )
      : undefined;
  } catch {
    return undefined;
  }
}

async function collectChatGpt({
  fetch: injectedFetch,
  now,
  signal,
}: CollectionContext): Promise<CollectionResult> {
  try {
    const sessionResponse = await injectedFetch(SESSION_ENDPOINT, {
      method: "GET",
      credentials: "include",
      signal,
    });

    if (!sessionResponse.ok) {
      return { ok: false, health: healthForResponse(sessionResponse, now) };
    }

    const session = chatGptSessionSchema.safeParse(await parseJson(sessionResponse));
    if (!session.success || !session.data.accessToken) {
      return { ok: false, health: { kind: "signed_out" } };
    }

    const accountId = chatGptAccountId(session.data.accessToken);
    const accountKey = await chatGptSessionAccountKey(session.data);
    const loginEmail = chatGptLoginEmail(session.data);
    const headers = {
      Authorization: `Bearer ${session.data.accessToken}`,
      ...(accountId ? { "ChatGPT-Account-Id": accountId } : {}),
    };
    const usageRequest = {
      method: "GET",
      credentials: "include",
      signal,
      headers,
    } as const;
    let usageResponse = await injectedFetch(USAGE_ENDPOINT, usageRequest);
    if (usageResponse.status === 404 || usageResponse.status === 405) {
      usageResponse = await injectedFetch(LEGACY_USAGE_ENDPOINT, usageRequest);
    }

    if (!usageResponse.ok) {
      return { ok: false, health: healthForResponse(usageResponse, now) };
    }

    const usage = chatGptUsageSchema.safeParse(await parseJson(usageResponse));
    if (!usage.success) {
      return { ok: false, health: { kind: "provider_changed" } };
    }

    const quotas = [
      usage.data.rate_limit.primary_window,
      usage.data.rate_limit.secondary_window,
    ].flatMap((window) => (window ? [normalizeWindow(window)] : []));

    if (quotas.length === 0) {
      return { ok: false, health: { kind: "provider_changed" } };
    }

    const creditSection = chatGptCreditsSchema.safeParse(usage.data["credits"]);
    const balances: BalanceMetric[] = creditSection.success
      ? [
          {
            type: "balance",
            id: "credits",
            label: "Credits",
            scope: "product",
            unit: "credits",
            value: creditSection.data.balance,
          },
        ]
      : [];

    return {
      ok: true,
      ...(loginEmail === undefined ? {} : { loginEmail }),
      snapshot: {
        providerKind: "chatgpt",
        ...(accountKey === undefined ? {} : { accountKey }),
        planLabel: usage.data.plan_type,
        source: "web-session",
        fetchedAt: now,
        metrics: [...quotas, ...balances],
        usageGroups: [
          {
            id: "usage",
            label: "Usage",
            metricIds: [...quotas, ...balances].map((metric) => metric.id),
          },
        ],
      },
    };
  } catch {
    return { ok: false, health: { kind: "temporary_error" } };
  }
}

export const chatGptAdapter: ProviderCollector<"chatgpt"> = {
  id: "chatgpt",
  collect: collectChatGpt,
};
