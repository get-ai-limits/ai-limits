import {
  isApiKeyProviderKind,
  isProviderKind,
  type ApiKeyProviderKind,
  type BrowserSessionProviderKind,
  type ProviderInstanceId,
  type ProviderKind,
} from "../../domain/public-protocol";

/**
 * Where a provider page opens. `account` scrolls to that account;
 * `manage` scrolls to the Manage anchor at the foot of the page.
 * Absent means the top of the page.
 */
export type ProviderDeepLink =
  | { at: "account"; instanceId: ProviderInstanceId }
  | { at: "manage" };

export type CockpitScreen =
  | { name: "overview" }
  | {
      name: "provider";
      providerKind: ProviderKind;
      deepLink?: ProviderDeepLink;
    }
  | { name: "history"; instanceId: ProviderInstanceId; metricId?: string }
  | { name: "settings" }
  | { name: "add-provider" }
  | { name: "add-account"; providerKind: BrowserSessionProviderKind }
  | {
      name: "api-key-connect";
      providerKind: ApiKeyProviderKind;
      mode: "connect" | "replace";
      instanceId?: ProviderInstanceId;
    };

export interface CockpitNavigationState {
  current: CockpitScreen;
  backStack: CockpitScreen[];
}

export type CockpitAction =
  | { type: "push"; screen: CockpitScreen }
  | { type: "pop" }
  | { type: "home" }
  | {
      type: "dropInstance";
      instanceId: ProviderInstanceId;
      /**
       * Accounts of the open provider that remain after this drop. Absent
       * means the caller does not know, and the provider page stays.
       */
      remainingProviderAccounts?: number;
      /**
       * Connections that remain after this drop. Zero means the panel has
       * nothing left to show, so it returns to the empty Overview.
       */
      remainingConnections?: number;
    };

/** True when this screen is about one account, not the whole provider page. */
export function screenUsesInstance(
  screen: CockpitScreen,
  instanceId: ProviderInstanceId,
): boolean {
  return (
    (screen.name === "provider" &&
      screen.deepLink?.at === "account" &&
      screen.deepLink.instanceId === instanceId) ||
    (screen.name === "history" && screen.instanceId === instanceId) ||
    (screen.name === "api-key-connect" && screen.instanceId === instanceId)
  );
}

/**
 * The provider page lists every account, so it stays when one account goes.
 * A deep link to that account is cleared; the page opens at its top.
 */
export function screenWithoutInstance(
  screen: CockpitScreen,
  instanceId: ProviderInstanceId,
): CockpitScreen {
  if (
    screen.name === "provider" &&
    screen.deepLink?.at === "account" &&
    screen.deepLink.instanceId === instanceId
  ) {
    return { name: "provider", providerKind: screen.providerKind };
  }
  return screen;
}

export function screenUsesProvider(
  screen: CockpitScreen,
  providerKind: ProviderKind,
): boolean {
  return screen.name === "provider" && screen.providerKind === providerKind;
}

function sameDeepLink(
  left: ProviderDeepLink | undefined,
  right: ProviderDeepLink | undefined,
): boolean {
  if (left === undefined || right === undefined) return left === right;
  if (left.at === "manage" || right.at === "manage") return left.at === right.at;
  return left.instanceId === right.instanceId;
}

function sameScreen(left: CockpitScreen, right: CockpitScreen): boolean {
  if (left.name !== right.name) {
    return false;
  }

  if (left.name === "provider" && right.name === "provider") {
    return (
      left.providerKind === right.providerKind &&
      sameDeepLink(left.deepLink, right.deepLink)
    );
  }

  if (left.name === "history" && right.name === "history") {
    return (
      left.instanceId === right.instanceId && left.metricId === right.metricId
    );
  }

  if (left.name === "add-account" && right.name === "add-account") {
    return left.providerKind === right.providerKind;
  }

  if (left.name === "api-key-connect" && right.name === "api-key-connect") {
    return (
      left.providerKind === right.providerKind &&
      left.mode === right.mode &&
      left.instanceId === right.instanceId
    );
  }

  return true;
}

export function navigateCockpit(
  state: CockpitNavigationState,
  action: CockpitAction,
): CockpitNavigationState {
  switch (action.type) {
    case "push":
      return sameScreen(state.current, action.screen)
        ? state
        : {
            current: action.screen,
            backStack: [...state.backStack, state.current],
          };
    case "pop": {
      const previous = state.backStack.at(-1);
      return previous
        ? {
            current: previous,
            backStack: state.backStack.slice(0, -1),
          }
        : state;
    }
    case "home":
      return state.current.name === "overview" && state.backStack.length === 0
        ? state
        : { current: { name: "overview" }, backStack: [] };
    case "dropInstance": {
      const cleared = screenWithoutInstance(state.current, action.instanceId);
      // A provider page stays, opened at its top instead of the account that
      // left. It leaves only when that account was the provider's last one.
      // History and an API-key screen are about one account, so they leave.
      const currentLeaves =
        (state.current.name === "provider" &&
          action.remainingProviderAccounts === 0) ||
        (cleared === state.current &&
          screenUsesInstance(state.current, action.instanceId));
      const backStack = state.backStack.flatMap((screen) => {
        if (screen.name === "provider") {
          return [screenWithoutInstance(screen, action.instanceId)];
        }
        return screenUsesInstance(screen, action.instanceId) ? [] : [screen];
      });
      // The last connection leaves an empty panel, so every screen that was
      // about a connection goes too. First Run is the Overview. This comes
      // before the unchanged check: Settings itself does not name the account.
      if (action.remainingConnections === 0) {
        return { current: { name: "overview" }, backStack: [] };
      }
      const unchanged =
        !currentLeaves &&
        cleared === state.current &&
        backStack.length === state.backStack.length &&
        backStack.every((screen, index) => screen === state.backStack[index]);
      if (unchanged) return state;
      if (!currentLeaves) return { current: cleared, backStack };
      const previous = backStack.at(-1);
      return previous
        ? { current: previous, backStack: backStack.slice(0, -1) }
        : { current: { name: "overview" }, backStack: [] };
    }
  }
}

const NAVIGATION_STORAGE_KEY = "ai-limits.cockpitNavigation";

/**
 * The side panel persists its own screen, not the extension's stored data.
 * A reload of the panel reads it back; the browser back button walks the
 * same stack because each screen is one history entry.
 */
export function loadNavigation(
  storage: Pick<Storage, "getItem"> | undefined,
): CockpitNavigationState {
  const fallback: CockpitNavigationState = {
    current: { name: "overview" },
    backStack: [],
  };
  if (!storage) return fallback;
  try {
    const parsed: unknown = JSON.parse(
      storage.getItem(NAVIGATION_STORAGE_KEY) ?? "",
    );
    const state = parseNavigation(parsed);
    return state ?? fallback;
  } catch {
    return fallback;
  }
}

export function saveNavigation(
  storage: Pick<Storage, "setItem"> | undefined,
  state: CockpitNavigationState,
): void {
  storage?.setItem(NAVIGATION_STORAGE_KEY, JSON.stringify(state));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseInstanceId(value: unknown): ProviderInstanceId | undefined {
  return typeof value === "string" && value.length > 0
    ? (value as ProviderInstanceId)
    : undefined;
}

function parseDeepLink(value: unknown): ProviderDeepLink | undefined {
  if (!isRecord(value)) return undefined;
  if (value.at === "manage") return { at: "manage" };
  const instanceId = parseInstanceId(value.instanceId);
  return value.at === "account" && instanceId
    ? { at: "account", instanceId }
    : undefined;
}

function parseScreen(value: unknown): CockpitScreen | undefined {
  if (!isRecord(value) || typeof value.name !== "string") return undefined;
  switch (value.name) {
    case "overview":
    case "add-provider":
      return { name: value.name };
    case "provider": {
      if (!isProviderKind(value.providerKind)) return undefined;
      const deepLink = parseDeepLink(value.deepLink);
      return {
        name: "provider",
        providerKind: value.providerKind,
        ...(deepLink ? { deepLink } : {}),
      };
    }
    case "history": {
      const instanceId = parseInstanceId(value.instanceId);
      if (!instanceId) return undefined;
      return {
        name: "history",
        instanceId,
        ...(typeof value.metricId === "string"
          ? { metricId: value.metricId }
          : {}),
      };
    }
    case "settings":
      return { name: "settings" };
    case "add-account":
      return isProviderKind(value.providerKind) &&
        !isApiKeyProviderKind(value.providerKind)
        ? {
            name: "add-account",
            providerKind: value.providerKind as BrowserSessionProviderKind,
          }
        : undefined;
    case "api-key-connect": {
      if (
        !isApiKeyProviderKind(value.providerKind) ||
        (value.mode !== "connect" && value.mode !== "replace")
      ) {
        return undefined;
      }
      const instanceId = parseInstanceId(value.instanceId);
      return {
        name: "api-key-connect",
        providerKind: value.providerKind,
        mode: value.mode,
        ...(instanceId ? { instanceId } : {}),
      };
    }
    default:
      return undefined;
  }
}

/** How many screens `from` sits ahead of `to`, or 0 when it does not. */
export function navigationDepth(
  from: CockpitNavigationState,
  to: CockpitNavigationState,
): number {
  const trail = [...from.backStack, from.current];
  let index = -1;
  for (let position = trail.length - 1; position >= 0; position -= 1) {
    if (sameScreen(trail[position]!, to.current)) {
      index = position;
      break;
    }
  }
  if (index === -1) return 0;
  return trail.length - 1 - index;
}

/** A browser history entry this panel wrote, or undefined for anything else. */
export function parseHistoryState(
  value: unknown,
): CockpitNavigationState | undefined {
  return isRecord(value) ? parseNavigation(value.cockpit) : undefined;
}

function parseNavigation(value: unknown): CockpitNavigationState | undefined {
  if (!isRecord(value) || !Array.isArray(value.backStack)) return undefined;
  const current = parseScreen(value.current);
  if (!current) return undefined;
  const backStack: CockpitScreen[] = [];
  for (const entry of value.backStack) {
    const screen = parseScreen(entry);
    if (!screen) return undefined;
    backStack.push(screen);
  }
  return { current, backStack };
}
