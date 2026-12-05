import { describe, expect, it } from "vitest";

import type { ProviderInstanceId } from "../../domain/model";
import {
  loadNavigation,
  navigateCockpit,
  navigationDepth,
  parseHistoryState,
  saveNavigation,
  type CockpitNavigationState,
  type CockpitScreen,
} from "./navigation";

const overview: CockpitScreen = { name: "overview" };
const chatGptInstance: ProviderInstanceId = "chatgpt:default";
const personalRelay: ProviderInstanceId =
  "newapi:11111111-1111-4111-8111-111111111111";
const workRelay: ProviderInstanceId =
  "newapi:22222222-2222-4222-8222-222222222222";

describe("navigateCockpit", () => {
  it("keeps one page per provider and treats a different account as a deep link", () => {
    const personal: CockpitNavigationState = {
      current: {
        name: "provider",
        providerKind: "newapi",
        deepLink: { at: "account", instanceId: personalRelay },
      },
      backStack: [overview],
    };

    const work = navigateCockpit(personal, {
      type: "push",
      screen: {
        name: "provider",
        providerKind: "newapi",
        deepLink: { at: "account", instanceId: workRelay },
      },
    });

    expect(work).toEqual({
      current: {
        name: "provider",
        providerKind: "newapi",
        deepLink: { at: "account", instanceId: workRelay },
      },
      backStack: [overview, personal.current],
    });
  });

  it("treats the same provider page without a deep link as the same screen", () => {
    const page: CockpitNavigationState = {
      current: { name: "provider", providerKind: "chatgpt" },
      backStack: [overview],
    };

    expect(
      navigateCockpit(page, {
        type: "push",
        screen: { name: "provider", providerKind: "chatgpt" },
      }),
    ).toBe(page);
  });

  it("pushes Provider and History so Back returns to the exact provider origin", () => {
    const initial: CockpitNavigationState = {
      current: overview,
      backStack: [],
    };

    const provider = navigateCockpit(initial, {
      type: "push",
      screen: {
        name: "provider",
        providerKind: "chatgpt",
        deepLink: { at: "account", instanceId: chatGptInstance },
      },
    });
    const history = navigateCockpit(provider, {
      type: "push",
      screen: {
        name: "history",
        instanceId: chatGptInstance,
        metricId: "weekly",
      },
    });

    expect(history).toEqual({
      current: {
        name: "history",
        instanceId: chatGptInstance,
        metricId: "weekly",
      },
      backStack: [overview, provider.current],
    });
    expect(navigateCockpit(history, { type: "pop" })).toEqual(provider);
  });

  it("targets Manage on the provider page instead of Settings", () => {
    const provider: CockpitNavigationState = {
      current: {
        name: "provider",
        providerKind: "chatgpt",
        deepLink: { at: "account", instanceId: chatGptInstance },
      },
      backStack: [overview],
    };

    const manage = navigateCockpit(provider, {
      type: "push",
      screen: {
        name: "provider",
        providerKind: "chatgpt",
        deepLink: { at: "manage" },
      },
    });

    expect(manage.current).toEqual({
      name: "provider",
      providerKind: "chatgpt",
      deepLink: { at: "manage" },
    });
    expect(navigateCockpit(manage, { type: "pop" })).toEqual(provider);
  });

  it("opens Settings from Overview with no provider instance", () => {
    const initial: CockpitNavigationState = {
      current: overview,
      backStack: [],
    };

    const settings = navigateCockpit(initial, {
      type: "push",
      screen: { name: "settings" },
    });

    expect(settings.current).toEqual({ name: "settings" });
    expect(
      navigateCockpit(settings, {
        type: "push",
        screen: { name: "settings" },
      }),
    ).toBe(settings);
  });

  it("opens the provider page at Manage from a Settings row", () => {
    const settings: CockpitNavigationState = {
      current: { name: "settings" },
      backStack: [overview],
    };

    const manage = navigateCockpit(settings, {
      type: "push",
      screen: {
        name: "provider",
        providerKind: "newapi",
        deepLink: { at: "manage" },
      },
    });

    expect(manage.current).toEqual({
      name: "provider",
      providerKind: "newapi",
      deepLink: { at: "manage" },
    });
    expect(manage.backStack.at(-1)).toEqual({ name: "settings" });
    expect(navigateCockpit(manage, { type: "pop" })).toEqual(settings);
  });

  it("returns from Add Provider to Settings", () => {
    const settings: CockpitNavigationState = {
      current: { name: "settings" },
      backStack: [overview],
    };

    const addProvider = navigateCockpit(settings, {
      type: "push",
      screen: { name: "add-provider" },
    });

    expect(navigateCockpit(addProvider, { type: "pop" })).toEqual(settings);
  });

  it("pushes the ElevenLabs API-key guide and returns to its exact origin", () => {
    const addProvider: CockpitNavigationState = {
      current: { name: "add-provider" },
      backStack: [overview],
    };

    const apiKeyGuide = navigateCockpit(addProvider, {
      type: "push",
      screen: {
        name: "api-key-connect",
        providerKind: "elevenlabs",
        mode: "connect",
      },
    });

    expect(apiKeyGuide.current).toEqual({
      name: "api-key-connect",
      providerKind: "elevenlabs",
      mode: "connect",
    });
    expect(navigateCockpit(apiKeyGuide, { type: "pop" })).toEqual(addProvider);
  });

  it("does not add the current screen to the stack twice", () => {
    const provider: CockpitNavigationState = {
      current: {
        name: "provider",
        providerKind: "chatgpt",
        deepLink: { at: "account", instanceId: chatGptInstance },
      },
      backStack: [overview],
    };

    expect(
      navigateCockpit(provider, { type: "push", screen: provider.current }),
    ).toBe(provider);
  });

  it("keeps the root screen when popping an empty stack", () => {
    const initial: CockpitNavigationState = {
      current: overview,
      backStack: [],
    };

    expect(navigateCockpit(initial, { type: "pop" })).toBe(initial);
  });

  it("clears the stack when returning home", () => {
    const history: CockpitNavigationState = {
      current: { name: "history", instanceId: chatGptInstance },
      backStack: [
        overview,
        {
          name: "provider",
          providerKind: "chatgpt",
          deepLink: { at: "account", instanceId: chatGptInstance },
        },
      ],
    };

    expect(navigateCockpit(history, { type: "home" })).toEqual({
      current: overview,
      backStack: [],
    });
  });

  it("drops the disconnected provider from Settings so Back returns to Overview", () => {
    const settings: CockpitNavigationState = {
      current: { name: "settings" },
      backStack: [
        overview,
        {
          name: "provider",
          providerKind: "chatgpt",
          deepLink: { at: "account", instanceId: chatGptInstance },
        },
      ],
    };

    expect(
      navigateCockpit(settings, {
        type: "dropInstance",
        instanceId: chatGptInstance,
      }),
    ).toEqual({
      current: { name: "settings" },
      backStack: [overview, { name: "provider", providerKind: "chatgpt" }],
    });
  });

  it("leaves the provider page when its last account is dropped", () => {
    const provider: CockpitNavigationState = {
      current: {
        name: "provider",
        providerKind: "chatgpt",
        deepLink: { at: "account", instanceId: chatGptInstance },
      },
      backStack: [overview],
    };

    expect(
      navigateCockpit(provider, {
        type: "dropInstance",
        instanceId: chatGptInstance,
        remainingProviderAccounts: 0,
      }),
    ).toEqual({
      current: overview,
      backStack: [],
    });
  });

  it("keeps the provider page and clears the deep link when that account is dropped", () => {
    const provider: CockpitNavigationState = {
      current: {
        name: "provider",
        providerKind: "chatgpt",
        deepLink: { at: "account", instanceId: chatGptInstance },
      },
      backStack: [overview],
    };

    expect(
      navigateCockpit(provider, {
        type: "dropInstance",
        instanceId: chatGptInstance,
      }),
    ).toEqual({
      current: { name: "provider", providerKind: "chatgpt" },
      backStack: [overview],
    });
  });

  it("keeps Settings open when the provider behind it disconnects", () => {
    const settings: CockpitNavigationState = {
      current: { name: "settings" },
      backStack: [
        overview,
        {
          name: "provider",
          providerKind: "chatgpt",
          deepLink: { at: "account", instanceId: chatGptInstance },
        },
      ],
    };

    expect(
      navigateCockpit(settings, {
        type: "dropInstance",
        instanceId: chatGptInstance,
      }),
    ).toEqual({
      current: { name: "settings" },
      backStack: [overview, { name: "provider", providerKind: "chatgpt" }],
    });
  });

  it("keeps the provider page when a different account of it is dropped", () => {
    const page: CockpitNavigationState = {
      current: {
        name: "provider",
        providerKind: "newapi",
        deepLink: { at: "account", instanceId: personalRelay },
      },
      backStack: [overview],
    };

    expect(
      navigateCockpit(page, {
        type: "dropInstance",
        instanceId: workRelay,
      }),
    ).toBe(page);
  });

  it("keeps a provider page opened at Manage when an account is dropped", () => {
    const page: CockpitNavigationState = {
      current: { name: "provider", providerKind: "chatgpt", deepLink: { at: "manage" } },
      backStack: [overview],
    };

    expect(
      navigateCockpit(page, {
        type: "dropInstance",
        instanceId: chatGptInstance,
      }),
    ).toBe(page);
  });

  it("round-trips a provider deep link through panel storage", () => {
    const stored = new Map<string, string>();
    const storage = {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => {
        stored.set(key, value);
      },
    };
    const page: CockpitNavigationState = {
      current: {
        name: "provider",
        providerKind: "newapi",
        deepLink: { at: "manage" },
      },
      backStack: [
        overview,
        {
          name: "provider",
          providerKind: "newapi",
          deepLink: { at: "account", instanceId: personalRelay },
        },
      ],
    };

    saveNavigation(storage, page);

    expect(loadNavigation(storage)).toEqual(page);
  });

  it("falls back to Overview when stored navigation is unreadable", () => {
    const storage = { getItem: () => "not json" };

    expect(loadNavigation(storage)).toEqual({
      current: overview,
      backStack: [],
    });
    expect(loadNavigation({ getItem: () => "{\"current\":{\"name\":\"provider\"}}" })).toEqual({
      current: overview,
      backStack: [],
    });
  });

  it("reads a provider deep link back out of a browser history entry", () => {
    const page: CockpitNavigationState = {
      current: {
        name: "provider",
        providerKind: "chatgpt",
        deepLink: { at: "account", instanceId: chatGptInstance },
      },
      backStack: [overview],
    };

    expect(parseHistoryState({ cockpit: page })).toEqual(page);
    expect(parseHistoryState(null)).toBeUndefined();
    expect(navigationDepth(page, { current: overview, backStack: [] })).toBe(1);
  });

  it("returns to the empty Overview when the last connection disconnects from Settings", () => {
    const settings: CockpitNavigationState = {
      current: { name: "settings" },
      backStack: [overview],
    };

    expect(
      navigateCockpit(settings, {
        type: "dropInstance",
        instanceId: chatGptInstance,
        remainingConnections: 0,
      }),
    ).toEqual({ current: overview, backStack: [] });
  });

  it("leaves Settings opened from Overview unchanged when a provider disconnects", () => {
    const settings: CockpitNavigationState = {
      current: { name: "settings" },
      backStack: [overview],
    };

    expect(
      navigateCockpit(settings, {
        type: "dropInstance",
        instanceId: chatGptInstance,
      }),
    ).toBe(settings);
  });
});
