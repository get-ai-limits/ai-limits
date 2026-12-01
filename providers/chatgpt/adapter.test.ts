import { describe, expect, test, vi } from "vitest";

import { chatGptAdapter } from "./adapter";

const NOW = 1_800_000_000_000;
const RESET_SECONDS = 1_800_000_900;

function response(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function context(fetch: typeof globalThis.fetch, signal = new AbortController().signal) {
  return { fetch, now: NOW, signal };
}

function jwt(payload: Record<string, unknown>): string {
  const encoded = btoa(JSON.stringify(payload))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
  return `header.${encoded}.signature`;
}

function usageFixture() {
  return {
    plan_type: "plus",
    credits: { balance: 414 },
    rate_limit: {
      primary_window: {
        used_percent: 72,
        reset_at: RESET_SECONDS,
        limit_window_seconds: 18_000,
      },
      secondary_window: {
        used_percent: 71,
        reset_at: RESET_SECONDS + 604_800,
        limit_window_seconds: 604_800,
      },
    },
  };
}

describe("ChatGPT adapter", () => {
  test("normalizes usage without returning or sending the session token outside the usage request", async () => {
    const accessToken = jwt({
      "https://api.openai.com/auth": {
        chatgpt_account_id: "account-test",
      },
    });
    const injectedFetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(response({ accessToken }))
      .mockResolvedValueOnce(response(usageFixture()));

    const result = await chatGptAdapter.collect(context(injectedFetch));

    expect(result).toEqual({
      ok: true,
      snapshot: {
        providerKind: "chatgpt",
        planLabel: "plus",
        source: "web-session",
        fetchedAt: NOW,
        metrics: [
          {
            type: "quota",
            id: "five-hour",
            label: "5-hour messages",
            scope: "general",
            usedRatio: 0.72,
            cycle: {
              cadence: "rolling",
              resetsAt: RESET_SECONDS * 1_000,
              durationMs: 18_000_000,
            },
          },
          {
            type: "quota",
            id: "weekly",
            label: "Weekly messages",
            scope: "general",
            usedRatio: 0.71,
            cycle: {
              cadence: "rolling",
              resetsAt: (RESET_SECONDS + 604_800) * 1_000,
              durationMs: 604_800_000,
            },
          },
          {
            type: "balance",
            id: "credits",
            label: "Credits",
            scope: "product",
            unit: "credits",
            value: 414,
          },
        ],
        usageGroups: [
          {
            id: "usage",
            label: "Usage",
            metricIds: ["five-hour", "weekly", "credits"],
          },
        ],
      },
    });
    expect(injectedFetch).toHaveBeenNthCalledWith(
      1,
      "https://chatgpt.com/api/auth/session",
      expect.objectContaining({ method: "GET" }),
    );
    expect(injectedFetch.mock.calls[0]?.[1]).not.toHaveProperty("headers.Authorization");
    expect(injectedFetch).toHaveBeenNthCalledWith(
      2,
      "https://chatgpt.com/backend-api/codex/usage",
      expect.objectContaining({
        method: "GET",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "ChatGPT-Account-Id": "account-test",
        },
      }),
    );
    expect(JSON.stringify(result)).not.toContain(accessToken);
    expect(JSON.stringify(result)).not.toContain("account-test");
  });

  test("keys each login and workspace by a hash, never the raw ids", async () => {
    const read = async (payload: Record<string, unknown>) => {
      const injectedFetch = vi
        .fn<typeof globalThis.fetch>()
        .mockResolvedValueOnce(response({ accessToken: jwt(payload) }))
        .mockResolvedValueOnce(response(usageFixture()));
      const result = await chatGptAdapter.collect(context(injectedFetch));
      expect(JSON.stringify(result)).not.toContain("user-EXAMPLE");
      return result.ok ? result.snapshot.accountKey : undefined;
    };
    const workspace = (id: string) => ({
      sub: "user-EXAMPLE",
      "https://api.openai.com/auth": { chatgpt_account_id: id },
    });

    const personal = await read(workspace("workspace-1"));
    expect(personal).toMatch(/^[0-9a-f]{64}$/);
    expect(await read(workspace("workspace-1"))).toBe(personal);
    expect(await read(workspace("workspace-2"))).not.toBe(personal);
    expect(await read({ sub: "user-OTHER" })).toMatch(/^[0-9a-f]{64}$/);
    expect(await read({})).toBeUndefined();
  });

  test("keeps a valid primary window when the optional secondary window is null", async () => {
    const accessToken = jwt({ chatgpt_account_id: "account-test" });
    const usage = usageFixture();
    const injectedFetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(response({ accessToken }))
      .mockResolvedValueOnce(
        response({
          ...usage,
          rate_limit: { ...usage.rate_limit, secondary_window: null },
        }),
      );

    const result = await chatGptAdapter.collect(context(injectedFetch));
    expect(result).toMatchObject({
      ok: true,
      snapshot: {
        metrics: [
          expect.objectContaining({ type: "quota", id: "five-hour", usedRatio: 0.72 }),
          expect.objectContaining({ type: "balance", id: "credits", value: 414 }),
        ],
      },
    });
  });

  test("falls back to the legacy usage route when the current route is absent", async () => {
    const accessToken = jwt({ chatgpt_account_id: "account-direct" });
    const injectedFetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(response({ accessToken }))
      .mockResolvedValueOnce(response({}, 404))
      .mockResolvedValueOnce(response(usageFixture()));

    const result = await chatGptAdapter.collect(context(injectedFetch));
    expect(result).toMatchObject({
      ok: true,
      snapshot: { planLabel: "plus" },
    });
    expect(injectedFetch).toHaveBeenNthCalledWith(
      3,
      "https://chatgpt.com/backend-api/wham/usage",
      expect.objectContaining({
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "ChatGPT-Account-Id": "account-direct",
        },
      }),
    );
  });

  test("maps a missing session token to signed out", async () => {
    const injectedFetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(response({ user: { id: "redacted-user" } }));

    await expect(chatGptAdapter.collect(context(injectedFetch))).resolves.toEqual({
      ok: false,
      health: { kind: "signed_out" },
    });
    expect(injectedFetch).toHaveBeenCalledTimes(1);
  });

  test.each([
    ["session", 401],
    ["usage", 401],
  ] as const)("maps a %s HTTP 401 to signed out", async (stage, status) => {
    const injectedFetch = vi.fn<typeof globalThis.fetch>();
    if (stage === "usage") {
      injectedFetch.mockResolvedValueOnce(response({ accessToken: "redacted" }));
    }
    injectedFetch.mockResolvedValueOnce(response({}, status));

    await expect(chatGptAdapter.collect(context(injectedFetch))).resolves.toEqual({
      ok: false,
      health: { kind: "signed_out" },
    });
  });

  test.each([429, 500, 503])(
    "maps HTTP %i to a temporary error",
    async (status) => {
      const injectedFetch = vi
        .fn<typeof globalThis.fetch>()
        .mockResolvedValueOnce(response({ accessToken: "redacted" }))
        .mockResolvedValueOnce(response({}, status));

      await expect(chatGptAdapter.collect(context(injectedFetch))).resolves.toEqual({
        ok: false,
        health: { kind: "temporary_error" },
      });
    },
  );

  test("preserves Retry-After metadata on a transient usage response", async () => {
    const injectedFetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(response({ accessToken: "redacted" }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({}), {
          status: 429,
          headers: {
            "content-type": "application/json",
            "Retry-After": "120",
          },
        }),
      );

    await expect(chatGptAdapter.collect(context(injectedFetch))).resolves.toEqual({
      ok: false,
      health: { kind: "temporary_error", retryAt: NOW + 120_000 },
    });
  });

  test("maps a successful response with an invalid usage shape to provider changed", async () => {
    const injectedFetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(response({ accessToken: "redacted" }))
      .mockResolvedValueOnce(
        response({
          plan_type: "plus",
          rate_limit: {
            primary_window: {
              used_percent: "72",
              reset_at: RESET_SECONDS,
              limit_window_seconds: 18_000,
            },
          },
        }),
      );

    await expect(chatGptAdapter.collect(context(injectedFetch))).resolves.toEqual({
      ok: false,
      health: { kind: "provider_changed" },
    });
  });

  test("keeps valid quota metrics when the optional credit shape changes", async () => {
    const accessToken = jwt({ chatgpt_account_id: "account-test" });
    const injectedFetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(response({ accessToken }))
      .mockResolvedValueOnce(
        response({
          ...usageFixture(),
          credits: { balance: { unexpected: true } },
        }),
      );

    const result = await chatGptAdapter.collect(context(injectedFetch));
    expect(result).toMatchObject({
      ok: true,
      snapshot: {
        metrics: expect.arrayContaining([
          expect.objectContaining({ id: "five-hour" }),
          expect.objectContaining({ id: "weekly" }),
        ]),
      },
    });
    if (result.ok) {
      expect(result.snapshot.metrics).not.toEqual(
        expect.arrayContaining([expect.objectContaining({ type: "balance" })]),
      );
    }
  });

  test("keeps the session login email as display text and drops the name and picture", async () => {
    const accessToken = jwt({
      sub: "user-EXAMPLE",
      "https://api.openai.com/auth": { chatgpt_account_id: "account-test" },
    });
    const email = "user@example.test";
    const injectedFetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(
        response({
          accessToken,
          user: {
            id: "user-EXAMPLE",
            email: `  ${email}  `,
            name: "Fixture Person",
            picture: "https://cdn.example.test/avatar",
          },
        }),
      )
      .mockResolvedValueOnce(response(usageFixture()));

    const result = await chatGptAdapter.collect(context(injectedFetch));

    expect(result.ok && result.loginEmail).toBe(email);
    const snapshot = JSON.stringify(result.ok ? result.snapshot : result);
    expect(snapshot).not.toContain(email);
    expect(snapshot).not.toContain("Fixture Person");
    expect(snapshot).not.toContain("user-EXAMPLE");
    expect(snapshot).not.toContain(accessToken);
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain("Fixture Person");
    expect(serialized).not.toContain("user-EXAMPLE");
    expect(serialized).not.toContain("cdn.example.test");
    expect(serialized).not.toContain(accessToken);
  });

  test("maps an aborted request to a temporary error", async () => {
    const controller = new AbortController();
    controller.abort(new DOMException("Timed out", "AbortError"));
    const injectedFetch = vi.fn<typeof globalThis.fetch>().mockRejectedValue(controller.signal.reason);

    await expect(
      chatGptAdapter.collect(context(injectedFetch, controller.signal)),
    ).resolves.toEqual({
      ok: false,
      health: { kind: "temporary_error" },
    });
  });
});
