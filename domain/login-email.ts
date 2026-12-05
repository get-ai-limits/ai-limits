import type { ProviderKind } from "./provider-kind";

/** Display-name length, the same cap as a user-set account label. */
const LOGIN_EMAIL_MAX = 128;

/**
 * ChatGPT and Cursor are the only providers whose sign-in response already
 * includes a login email. It is display text, not an account identifier.
 */
export function providerKeepsLoginEmail(
  kind: ProviderKind,
): kind is "chatgpt" | "cursor" {
  return kind === "chatgpt" || kind === "cursor";
}

/**
 * A trimmed login email safe to store as a label. Anything else, including a
 * name, a picture URL, or a raw user id, is dropped.
 */
export function normalizeLoginEmail(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (
    trimmed.length === 0 ||
    trimmed.length > LOGIN_EMAIL_MAX ||
    /[\u0000-\u001f\u007f]/.test(trimmed) ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)
  ) {
    return undefined;
  }
  return trimmed;
}
