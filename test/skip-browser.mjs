/**
 * Shared skip path for the Playwright browser suites.
 *
 * Local `pnpm test:browser` and `pnpm test:extension` skip and exit 0 when
 * playwright-core, Chromium, or (for the headed extension suite) DISPLAY is
 * missing. CI sets CI, so a missing browser still fails there after the
 * Chromium install step.
 */

export function skipBrowserSuite(reason) {
  const detail = reason ? String(reason).replace(/\s+/g, " ").trim() : "browser unavailable";
  if (process.env.CI) {
    console.error(`Browser suite cannot run: ${detail}`);
    process.exit(1);
  }
  console.log(`Browser suite skipped: ${detail}`);
  console.log("Other tests still run with pnpm test:run.");
  process.exit(0);
}

export function loadPlaywrightChromium(require) {
  try {
    return { chromium: require("playwright-core").chromium, error: null };
  } catch (error) {
    return { chromium: null, error };
  }
}

export function playwrightMissingReason(error) {
  const reason = error instanceof Error ? error.message : String(error ?? "module not found");
  return `playwright-core is missing (${reason})`;
}

export function skipIfChromiumDidNotStart(error) {
  const reason = error instanceof Error ? error.message : String(error);
  skipBrowserSuite(`Playwright Chromium cannot launch (${reason})`);
}

export function extensionDisplayMissing() {
  return (
    process.platform !== "darwin" &&
    !process.env.DISPLAY &&
    process.env.AI_LIMITS_EXTENSION_HEADLESS !== "1"
  );
}
