/**
 * Tier 1 extension suite. Builds the extension, loads it in Chromium, and
 * drives the side panel against the local HTTPS stand-ins.
 *
 * Run: pnpm test:extension [--only <scenario>]
 *
 *   --only <scenario>  first-connect, add-account, replay, log-out,
 *                      still-signed-in, add-account-guide, or
 *                      refresh-confirmation. The first four are one story; an
 *                      earlier one runs the story up to that point.
 *                      still-signed-in, add-account-guide, and
 *                      refresh-confirmation run on their own.
 *
 * Chromium comes from playwright-core (`pnpm exec playwright-core install
 * chromium`) or AI_LIMITS_CHROME_PATH (Chrome for Testing; branded Chrome
 * rejects --load-extension). The permission prompt is a native dialog, so
 * the browser is headed. On Linux, run under xvfb-run. The harness starts
 * Openbox, screenshots the browser window, and clicks only after OCR reads
 * Allow on the permission dialog for the host that scenario is granting
 * (cursor.com or chatgpt.com). That needs xdotool, xauth,
 * openbox, ImageMagick, and tesseract.
 * Set AI_LIMITS_EXTENSION_HEADLESS=1 to force headless.
 * --prove-refuse reads that label and does not click it.
 * If playwright-core is missing, Chromium cannot launch, or DISPLAY is
 * missing without headless, the suite prints that it was skipped and exits 0,
 * unless CI is set.
 */
import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import https from "node:https";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";

import { publicRequestLog, startStandIn } from "./stand-in.mjs";
import {
  extensionDisplayMissing,
  loadPlaywrightChromium,
  playwrightMissingReason,
  skipBrowserSuite,
  skipIfChromiumDidNotStart,
} from "../skip-browser.mjs";

const execFileAsync = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const require = createRequire(import.meta.url);
const playwright = loadPlaywrightChromium(require);
const chromium = playwright.chromium;

const STORY = ["first-connect", "add-account", "replay", "log-out"];
const STANDALONE = ["still-signed-in", "add-account-guide", "refresh-confirmation"];
const SCENARIOS = [...STORY, ...STANDALONE];
const REFRESH_SUCCESS = "Updated 1 provider.";
const CONFIRMATION_WARNING = /Couldn.t confirm the .+ result/;
const CURSOR_ORIGINS = ["https://cursor.com/*"];
const CHATGPT_ORIGINS = ["https://chatgpt.com/*"];
const CONNECT_PERMISSIONS = { origins: CURSOR_ORIGINS, permissions: ["scripting"] };
const ADD_ACCOUNT_PERMISSIONS = { origins: CURSOR_ORIGINS, permissions: ["cookies", "scripting"] };
// ChatGPT's package asks for its origin only. Add account also asks for the
// cookies permission. It does not ask for scripting, unlike Cursor.
const CHATGPT_CONNECT_PERMISSIONS = { origins: CHATGPT_ORIGINS };
const CHATGPT_ADD_ACCOUNT_PERMISSIONS = {
  origins: CHATGPT_ORIGINS,
  permissions: ["cookies"],
};

function parseArgs(argv) {
  let only;
  let proveRefuse = false;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--only") {
      only = argv[++index];
      if (!only || !SCENARIOS.includes(only)) {
        throw new Error(`--only needs one of ${SCENARIOS.join(", ")}`);
      }
    } else if (arg === "--prove-refuse") {
      proveRefuse = true;
    } else {
      throw new Error(`Unknown option ${arg}`);
    }
  }
  return { only, proveRefuse };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function runCommand(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: root, stdio: "inherit", env: process.env });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} ${args.join(" ")} exited ${code}`));
    });
  });
}

async function httpsRequest({ port, host, method = "GET", path: requestPath, headers = {}, body }) {
  return new Promise((resolve, reject) => {
    const request = https.request(
      {
        host: "127.0.0.1",
        port,
        servername: host,
        method,
        path: requestPath,
        rejectUnauthorized: false,
        headers: { host, ...headers, ...(body ? { "content-length": Buffer.byteLength(body) } : {}) },
      },
      (response) => {
        const chunks = [];
        response.on("data", (chunk) => chunks.push(chunk));
        response.on("end", () => {
          resolve({
            status: response.statusCode ?? 0,
            headers: response.headers,
            body: Buffer.concat(chunks).toString("utf8"),
          });
        });
      },
    );
    request.on("error", reject);
    if (body) request.write(body);
    request.end();
  });
}

function setCookieList(response) {
  const raw = response.headers["set-cookie"] ?? [];
  const lines = Array.isArray(raw) ? raw : [raw];
  return lines.map((line) => {
    const pair = line.split(";")[0] ?? "";
    const index = pair.indexOf("=");
    return { name: pair.slice(0, index), value: pair.slice(index + 1), line };
  });
}

function cookieHeader(cookies, names) {
  return cookies
    .filter(({ name }) => !names || names.includes(name))
    .map(({ name, value }) => `${name}=${value}`)
    .join("; ");
}

async function checkStandIn(standIn) {
  const port = standIn.port;
  const foreign = await httpsRequest({
    port,
    host: "cursor.com",
    path: "/api/usage-summary",
    headers: { origin: "https://evil.example" },
  });
  if (foreign.status !== 403) throw new Error(`cursor usage accepted a foreign origin (${foreign.status})`);

  const signedOut = await httpsRequest({ port, host: "cursor.com", path: "/api/auth/me" });
  if (signedOut.status !== 401) throw new Error(`cursor identity without a session was ${signedOut.status}`);

  const signedIn = await httpsRequest({
    port,
    host: "cursor.com",
    method: "POST",
    path: "/sign-in",
    body: "",
  });
  const cookies = setCookieList(signedIn);
  const names = cookies.map(({ name }) => name);
  for (const name of ["WorkosCursorSessionToken", "cursor_page", "__cf_bm"]) {
    if (!names.includes(name)) throw new Error(`cursor sign-in did not set ${name}`);
  }
  const auth = cookies.find(({ name }) => name === "WorkosCursorSessionToken");
  const page = cookies.find(({ name }) => name === "cursor_page");
  const bot = cookies.find(({ name }) => name === "__cf_bm");
  if (!auth.line.includes("HttpOnly") || !bot.line.includes("HttpOnly")) {
    throw new Error("cursor auth and bot cookies must be HttpOnly");
  }
  if (page.line.includes("HttpOnly")) throw new Error("cursor_page must stay visible to the page only");

  const usage = await httpsRequest({
    port,
    host: "cursor.com",
    path: "/api/usage-summary",
    headers: {
      origin: "chrome-extension://standincheck",
      cookie: cookieHeader(cookies, ["WorkosCursorSessionToken"]),
    },
  });
  if (usage.status !== 200 || !usage.body.includes("\"Pro\"")) {
    throw new Error(`cursor usage with the auth cookie was ${usage.status}`);
  }
  const blocked = await httpsRequest({
    port,
    host: "cursor.com",
    path: "/api/usage-summary",
    headers: {
      origin: "https://evil.example",
      cookie: cookieHeader(cookies, ["WorkosCursorSessionToken"]),
    },
  });
  if (blocked.status !== 403) throw new Error(`cursor usage with a foreign origin was ${blocked.status}`);
  const savedOnly = await httpsRequest({
    port,
    host: "cursor.com",
    path: "/api/usage-summary",
    headers: { cookie: cookieHeader(cookies, ["WorkosCursorSessionToken"]) },
  });
  if (savedOnly.status !== 403) {
    throw new Error(`usage with only the saved cookie and no Origin was ${savedOnly.status}`);
  }
  const ruleShaped = await httpsRequest({
    port,
    host: "cursor.com",
    path: "/api/usage-summary",
    headers: { cookie: cookieHeader(cookies, ["WorkosCursorSessionToken", "__cf_bm"]) },
  });
  if (ruleShaped.status !== 200) {
    throw new Error(`usage with the saved-session header was ${ruleShaped.status}`);
  }

  const pageIdentity = await httpsRequest({
    port,
    host: "cursor.com",
    path: "/api/auth/me",
    headers: {
      origin: "https://cursor.com",
      "sec-fetch-site": "same-origin",
      cookie: cookieHeader(cookies, ["cursor_page"]),
    },
  });
  if (pageIdentity.status !== 200) throw new Error("an open tab should still read identity from cursor_page");
  const extensionIdentity = await httpsRequest({
    port,
    host: "cursor.com",
    path: "/api/auth/me",
    headers: {
      origin: "chrome-extension://standincheck",
      cookie: cookieHeader(cookies, ["cursor_page"]),
    },
  });
  if (extensionIdentity.status !== 401) {
    throw new Error("the extension must not treat cursor_page as a sign-in");
  }

  await httpsRequest({
    port,
    host: "cursor.com",
    method: "POST",
    path: "/logout",
    headers: { cookie: cookieHeader(cookies, ["WorkosCursorSessionToken", "__cf_bm"]) },
    body: "",
  });
  const replay = await httpsRequest({
    port,
    host: "cursor.com",
    path: "/api/usage-summary",
    headers: {
      origin: "chrome-extension://standincheck",
      cookie: cookieHeader(cookies, ["WorkosCursorSessionToken"]),
    },
  });
  if (replay.status !== 401) throw new Error(`logout left the saved cursor session usable (${replay.status})`);

  const chatForeign = await httpsRequest({
    port,
    host: "chatgpt.com",
    path: "/backend-api/codex/usage",
    headers: { origin: "https://evil.example" },
  });
  if (chatForeign.status !== 403) throw new Error(`chatgpt usage accepted a foreign origin (${chatForeign.status})`);
  const chatSignIn = await httpsRequest({
    port,
    host: "chatgpt.com",
    method: "POST",
    path: "/sign-in",
    body: "",
  });
  const chatCookies = setCookieList(chatSignIn);
  const chatNames = chatCookies.map(({ name }) => name);
  for (const name of ["__Secure-next-auth.session-token", "__cf_bm", "oai-did"]) {
    if (!chatNames.includes(name)) throw new Error(`chatgpt sign-in did not set ${name}`);
  }
  const chatSession = await httpsRequest({
    port,
    host: "chatgpt.com",
    path: "/api/auth/session",
    headers: {
      origin: "chrome-extension://standincheck",
      cookie: cookieHeader(chatCookies, ["__Secure-next-auth.session-token"]),
    },
  });
  if (chatSession.status !== 200 || !chatSession.body.includes("accessToken")) {
    throw new Error(`chatgpt session was ${chatSession.status}`);
  }
  const poisoned = "semicolon;stolen=value";
  standIn.clearRequests();
  await httpsRequest({
    port,
    host: "cursor.com",
    path: "/api/usage-summary",
    headers: {
      origin: "chrome-extension://standincheck",
      cookie: `WorkosCursorSessionToken=${poisoned}`,
    },
  });
  const logged = JSON.stringify(publicRequestLog(standIn.requests()));
  if (logged.includes("stolen") || logged.includes("semicolon") || logged.includes(poisoned)) {
    throw new Error("failure log included a cookie value");
  }
  console.log("stand-in: cursor and chatgpt origins, cookies, and logout ok");
}

function resolverRules(port) {
  return ["cursor.com", "*.cursor.com", "chatgpt.com", "*.chatgpt.com"]
    .map((host) => `MAP ${host} 127.0.0.1:${port}`)
    .join(", ");
}

async function launchExtension(extensionDir, port) {
  if (!chromium) {
    skipBrowserSuite(playwrightMissingReason(playwright.error));
  }
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "ai-limits-ext-"));
  const executablePath = process.env.AI_LIMITS_CHROME_PATH;
  const headless = process.env.AI_LIMITS_EXTENSION_HEADLESS === "1";
  try {
    const context = await chromium.launchPersistentContext(userDataDir, {
      headless,
      executablePath: executablePath || undefined,
      ignoreHTTPSErrors: true,
      viewport: { width: 1100, height: 800 },
      ignoreDefaultArgs: ["--disable-extensions"],
      args: [
        `--disable-extensions-except=${extensionDir}`,
        `--load-extension=${extensionDir}`,
        `--host-resolver-rules=${resolverRules(port)}`,
        "--ignore-certificate-errors",
        "--no-proxy-server",
      ],
    });
    return { context, userDataDir, headless };
  } catch (error) {
    fs.rmSync(userDataDir, { recursive: true, force: true });
    const reason = error instanceof Error ? error.message : String(error);
    skipIfChromiumDidNotStart(
      `Chromium did not start (${reason}). Install it with: pnpm exec playwright-core install chromium, or set AI_LIMITS_CHROME_PATH to Chrome for Testing.`,
    );
  }
}

async function waitForWorker(context) {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    const worker = context.serviceWorkers()[0];
    if (worker) return worker;
    await sleep(200);
  }
  return context.waitForEvent("serviceworker", { timeout: 10_000 });
}

async function openPanel(context, extensionDir) {
  const worker = await waitForWorker(context);
  const id = new URL(worker.url()).host;
  const manifest = JSON.parse(fs.readFileSync(path.join(extensionDir, "manifest.json"), "utf8"));
  const sidePanel = manifest.side_panel?.default_path ?? "sidepanel.html";
  const panel = await context.newPage();
  panel.setDefaultTimeout(20_000);
  const errors = [];
  panel.on("pageerror", (error) => errors.push(error.message));
  await panel.goto(`chrome-extension://${id}/${sidePanel}`, { waitUntil: "domcontentloaded" });
  return { panel, errors };
}

async function hasPermissions(context, expected) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const worker = context.serviceWorkers()[0];
    if (!worker) {
      await context.waitForEvent("serviceworker", { timeout: 5_000 }).catch(() => undefined);
      continue;
    }
    try {
      return await worker.evaluate(async ({ origins, permissions }) => {
        return chrome.permissions.contains({ origins, permissions });
      }, expected);
    } catch {
      // Granting a permission restarts the service worker. The next loop
      // reads the replacement.
      await context.waitForEvent("serviceworker", { timeout: 5_000 }).catch(() => undefined);
    }
  }
  return false;
}

let keySenderNote = "";

const ALLOW_SCRIPT = `using terms from application "System Events"
  on btnName(el)
    set resultText to ""
    try
      set resultText to (name of el) as text
    end try
    if resultText is "" then
      try
        set resultText to (description of el) as text
      end try
    end if
    return resultText
  end btnName

  on findAllow(el)
    try
      set elRole to (role of el) as text
      if elRole is "AXButton" then
        set label to my btnName(el)
        if label is "Allow" then
          tell application "System Events" to click el
          return "clicked"
        end if
      end if
    end try
    try
      set children to UI elements of el
      repeat with child in children
        set found to my findAllow(child)
        if found is "clicked" then return "clicked"
      end repeat
    end try
    return "miss"
  end findAllow
end using terms from

tell application "System Events"
  set targetName to ""
  if exists process "Google Chrome for Testing" then
    set targetName to "Google Chrome for Testing"
  else if exists process "Chromium" then
    set targetName to "Chromium"
  end if
  if targetName is "" then error "browser process not found"
  set frontmost of process targetName to true
  tell process targetName
    repeat with w in windows
      set found to my findAllow(w)
      if found is "clicked" then return "clicked"
    end repeat
  end tell
end tell
return "miss"
`;

function clickFailure(error) {
  const message = error instanceof Error ? error.message : String(error);
  const line = message.split("\n").map((part) => part.trim()).filter(Boolean).at(-1) ?? message;
  return line.replace(/\S+\.applescript:\d+:\d+:\s*/, "");
}

let windowManagerReady = false;

async function ensureWindowManager() {
  if (windowManagerReady) return;
  await execFileAsync("openbox", ["--version"]);
  const child = spawn("openbox", [], { stdio: "ignore", detached: true });
  child.unref();
  windowManagerReady = true;
  await sleep(400);
}

function parseTsv(tsv) {
  const words = [];
  for (const line of tsv.split("\n").slice(1)) {
    if (!line.trim()) continue;
    const parts = line.split("\t");
    if (parts.length < 12) continue;
    const text = parts.slice(11).join("\t").trim();
    if (!text) continue;
    words.push({
      left: Number(parts[6]),
      top: Number(parts[7]),
      width: Number(parts[8]),
      height: Number(parts[9]),
      conf: Number(parts[10]),
      text,
    });
  }
  return words;
}

function sitePattern(host) {
  if (typeof host !== "string" || !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(host)) return null;
  const source = host
    .split(".")
    .map((label) => label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("\\.?");
  return new RegExp(source, "i");
}

/** Host named by the single origin the scenario is about to grant. */
function permissionHost(expected) {
  const origins = expected?.origins ?? [];
  const match = origins.length === 1 ? /^https:\/\/([a-z0-9.-]+)\/\*$/i.exec(origins[0]) : null;
  if (!match || match[1].includes("..") || match[1].startsWith(".") || match[1].endsWith(".")) {
    throw new Error("permission dialog needs one expected host");
  }
  return match[1];
}

export function allowWord(words, host) {
  const siteName = sitePattern(host);
  if (!siteName) return null;
  const text = words.map((word) => word.text).join(" ");
  if (!/additional permissions/i.test(text) || !siteName.test(text)) return null;
  const site = words.filter((word) => siteName.test(word.text) && word.conf >= 40);
  if (site.length === 0) return null;
  const siteBottom = Math.max(...site.map((word) => word.top + word.height));
  const siteLeft = Math.min(...site.map((word) => word.left));
  return (
    words.find(
      (word) =>
        word.text === "Allow" &&
        word.conf >= 70 &&
        word.top >= siteBottom - 10 &&
        word.top < siteBottom + 360 &&
        word.left > siteLeft - 800,
    ) ?? null
  );
}

async function windowOrigin(windowId) {
  const { stdout } = await execFileAsync("xdotool", ["getwindowgeometry", "--shell", windowId]);
  const values = Object.fromEntries(
    stdout
      .split("\n")
      .filter((line) => line.includes("="))
      .map((line) => {
        const [key, value] = line.split("=");
        return [key, Number(value)];
      }),
  );
  if (!Number.isFinite(values.X) || !Number.isFinite(values.Y)) {
    throw new Error("Chromium window geometry was not readable");
  }
  return values;
}

const PROMPT_SCALE = 3;

async function clickAllowLinux(host) {
  await ensureWindowManager();
  const windows = await chromiumWindows();
  if (windows.length === 0) throw new Error("Chromium window was not found");
  const shot = path.join(os.tmpdir(), "ai-limits-root.png");
  const cropped = path.join(os.tmpdir(), "ai-limits-prompt.png");
  const scaled = path.join(os.tmpdir(), "ai-limits-prompt-ocr.png");
  await execFileAsync("import", ["-window", "root", shot]);
  let verified = null;
  for (const windowId of windows) {
    const origin = await windowOrigin(windowId);
    await execFileAsync("convert", [
      shot,
      "-crop",
      `${origin.WIDTH}x${origin.HEIGHT}+${origin.X}+${origin.Y}`,
      "+repage",
      cropped,
    ]);
    await execFileAsync("convert", [cropped, "-resize", "300%", "-sharpen", "0x2", scaled]);
    const { stdout } = await execFileAsync("tesseract", [scaled, "stdout", "-l", "eng", "--psm", "11", "tsv"], {
      timeout: 20_000,
    });
    const word = allowWord(parseTsv(stdout), host);
    if (!word) continue;
    verified = { origin, word };
    break;
  }
  fs.rmSync(scaled, { force: true });
  if (!verified) {
    const kept = path.join(root, "artifacts", "extension", "permission-dialog.png");
    fs.mkdirSync(path.dirname(kept), { recursive: true });
    fs.copyFileSync(cropped, kept);
    fs.rmSync(shot, { force: true });
    fs.rmSync(cropped, { force: true });
    throw new Error("permission dialog was not verified; nothing was granted");
  }
  fs.rmSync(shot, { force: true });
  fs.rmSync(cropped, { force: true });
  if (process.env.AI_LIMITS_EXTENSION_REFUSE_ALLOW === "1") {
    throw new Error("Allow label was read and refused; nothing was granted");
  }
  const x = verified.origin.X + Math.round((verified.word.left + verified.word.width / 2) / PROMPT_SCALE);
  const y = verified.origin.Y + Math.round((verified.word.top + verified.word.height * 0.3) / PROMPT_SCALE);
  await execFileAsync("xdotool", ["mousemove", "--sync", String(x), String(y)]);
  await sleep(150);
  await execFileAsync("xdotool", ["click", "1"]);
}

async function chromiumWindows() {
  const ids = [];
  for (const className of ["Chromium-browser", "chromium-browser", "Google-chrome", "Chromium"]) {
    try {
      const { stdout } = await execFileAsync("xdotool", ["search", "--class", className]);
      ids.push(...stdout.trim().split("\n").filter(Boolean));
    } catch {
      // Try the next class. Chrome for Testing reports Chromium-browser.
    }
  }
  return [...new Set(ids)];
}

async function clickAllow(host) {
  if (process.platform !== "darwin") {
    await clickAllowLinux(host);
    return;
  }
  const script = path.join(os.tmpdir(), "ai-limits-allow.applescript");
  fs.writeFileSync(script, ALLOW_SCRIPT);
  const { stdout } = await execFileAsync("osascript", [script]);
  if (!stdout.includes("clicked")) throw new Error(`Allow button not found (${stdout.trim() || "no output"})`);
}

async function acceptPermissionPrompt(context, expected) {
  const host = permissionHost(expected);
  if (await hasPermissions(context, expected)) return "already-granted";
  const deadline = Date.now() + 25_000;
  while (Date.now() < deadline) {
    try {
      await clickAllow(host);
      await sleep(300);
      if (await hasPermissions(context, expected)) return "clicked-allow";
    } catch (error) {
      keySenderNote = clickFailure(error);
      if (/1002|assistive access|-1728|not allowed to send keystrokes|refused/.test(keySenderNote)) break;
    }
    await sleep(250);
  }
  throw new Error(
    `Permission prompt was not accepted${keySenderNote ? ` (${keySenderNote})` : ""}. The browser is headed; the dialog is native, so the operating system has to click Allow.`,
  );
}

async function clickAndAllow(context, locator, expected) {
  if (await hasPermissions(context, expected)) {
    await locator.click();
    return "already-granted";
  }
  const click = locator.click({ timeout: 20_000 });
  await sleep(700);
  const allow = acceptPermissionPrompt(context, expected);
  const [how, clickError] = await Promise.all([
    allow,
    click.then(() => undefined).catch((error) => error),
  ]);
  if (!(await hasPermissions(context, expected))) throw clickError ?? new Error("permission was not granted");
  console.log(`  permission prompt: ${how}`);
  return how;
}

async function waitForText(page, text, timeout = 45_000) {
  try {
    await page.getByText(text, { exact: false }).first().waitFor({ state: "visible", timeout });
  } catch {
    const body = await page.locator("body").innerText().catch(() => "");
    throw new Error(`Timed out waiting for ${JSON.stringify(text)}.\n${body.slice(0, 1_500)}`);
  }
}

async function signIn(context) {
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  await page.goto("https://cursor.com/api/auth/login", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("button", { name: "Log out" }).waitFor({ timeout: 15_000 });
  return page;
}

async function closeSiteTabs(context) {
  for (const page of [...context.pages()]) {
    const url = page.url();
    if (url.startsWith("https://cursor.com/") || url.startsWith("https://chatgpt.com/")) {
      await page.close().catch(() => undefined);
    }
  }
}

async function savedCookieNames(context) {
  const worker = context.serviceWorkers()[0];
  return worker.evaluate(async () => {
    const stored = await chrome.storage.local.get("aiLimitsSavedSessions");
    const sessions = stored.aiLimitsSavedSessions?.sessions ?? {};
    return Object.values(sessions).map((session) => session.cookies.map((cookie) => cookie.name));
  });
}

async function liveCursor(context) {
  const worker = context.serviceWorkers()[0];
  return worker.evaluate(async () => {
    const cookies = await chrome.cookies.getAll({ domain: "cursor.com" });
    return {
      names: cookies.map((cookie) => cookie.name).sort(),
      token: cookies.find((cookie) => cookie.name === "WorkosCursorSessionToken")?.value ?? null,
    };
  });
}

/** Refresh lives in the expanded card, not on the compact row. */
async function expandCard(card) {
  const disclosure = card.locator("button[aria-expanded]").first();
  if ((await disclosure.getAttribute("aria-expanded")) !== "true") {
    await disclosure.click();
  }
  await disclosure.getAttribute("aria-expanded").then((value) => {
    if (value !== "true") throw new Error("the compact row did not expand");
  });
}

function assertSavedExcludesBotCookies(groups) {
  if (groups.length === 0) throw new Error("no saved sign-in");
  for (const names of groups) {
    if (names.includes("__cf_bm") || names.includes("oai-did") || names.includes("cursor_page")) {
      throw new Error(`saved sign-in parked a non-session cookie (${names.join(", ")})`);
    }
    if (!names.includes("WorkosCursorSessionToken")) {
      throw new Error(`saved sign-in has no auth cookie (${names.join(", ")})`);
    }
  }
}

async function shot(page, name) {
  const directory = path.join(root, "artifacts", "extension");
  fs.mkdirSync(directory, { recursive: true });
  const file = path.join(directory, `${name}.png`);
  await page.screenshot({ path: file, fullPage: true }).catch(() => undefined);
  if (process.platform === "darwin") {
    await execFileAsync("screencapture", ["-x", path.join(directory, `${name}-screen.png`)]).catch(() => undefined);
  }
  return path.relative(root, file);
}

async function runStory(context, panel, errors, standIn, through) {
  const results = [];
  const wanted = new Set(STORY.slice(0, STORY.indexOf(through) + 1));
  const skipped = watchSkippedRules(context);
  await assertSavedReadRegexBudget(context);
  let seenErrors = 0;
  const record = async (name, fn) => {
    if (!wanted.has(name)) return;
    try {
      await fn();
      await skipped.assertClear(panel);
      if (errors.length > seenErrors) throw new Error(`side panel error: ${errors[seenErrors]}`);
      seenErrors = errors.length;
      results.push({ name, pass: true });
      console.log(`✓ ${name}`);
    } catch (error) {
      const skip = await skipped.pending(panel);
      const base = error instanceof Error ? error.message : String(error);
      const message = skip && !base.includes(skip) ? `${base} (${skip})` : base;
      const screenshot = await shot(panel, name).catch(() => undefined);
      results.push({ name, pass: false, message, screenshot });
      console.log(`✗ ${name}`);
      console.log(`    ${message.split("\n").join("\n    ")}`);
      if (screenshot) console.log(`    screenshot: ${screenshot}`);
      const recent = standIn.requests().slice(-8);
      if (recent.length > 0) console.log(`    recent: ${JSON.stringify(publicRequestLog(recent))}`);
    }
  };

  let storyFailed = false;
  const stop = () => storyFailed;

  await record("first-connect", async () => {
    await signIn(context);
    await panel.getByRole("button", { name: "Connect Cursor" }).waitFor({ timeout: 20_000 });
    await clickAndAllow(
      context,
      panel.getByRole("button", { name: "Connect Cursor" }),
      CONNECT_PERMISSIONS,
    );
    await panel.getByText("25% used", { exact: true }).first().waitFor({ timeout: 45_000 });
    await panel.getByText("Pro", { exact: true }).first().waitFor({ timeout: 10_000 });
  });
  storyFailed = results.some((result) => !result.pass);

  await record("add-account", async () => {
    if (stop()) throw new Error("skipped because an earlier scenario failed");
    await closeSiteTabs(context);
    await panel.bringToFront();
    await panel.getByRole("button", { name: "Add provider" }).click();
    await panel.getByRole("button", { name: "Add another Cursor account" }).click();
    await clickAndAllow(
      context,
      panel.getByRole("button", { name: "Allow", exact: true }),
      ADD_ACCOUNT_PERMISSIONS,
    );
    const signInPage = await waitForSitePage(context, "https://cursor.com/api/auth/login");
    await signInPage.getByRole("button", { name: "Sign in" }).click();
    await panel.getByRole("button", { name: "Done", exact: true }).waitFor({ timeout: 45_000 });
    assertSavedExcludesBotCookies(await savedCookieNames(context));
    const live = await liveCursor(context);
    if (!live.names.includes("__cf_bm")) throw new Error("bot-protection cookie was removed from the browser");
    const liveAccount = standIn.accountFor(live.token);
    if (liveAccount?.accountId !== "synthetic-cursor-2") {
      throw new Error(`browser is signed in as ${liveAccount?.accountId ?? "nobody"} after adding an account`);
    }
    await panel.getByRole("button", { name: "Done", exact: true }).click();
    await panel.getByText("Business", { exact: true }).first().waitFor({ timeout: 20_000 });
    await panel.getByText("Pro", { exact: true }).first().waitFor({ timeout: 10_000 });
  });
  storyFailed = results.some((result) => !result.pass);

  await record("replay", async () => {
    if (stop()) throw new Error("skipped because an earlier scenario failed");
    const dash = await context.newPage();
    dash.setDefaultTimeout(20_000);
    const mark = standIn.requests().length;
    await dash.goto("https://cursor.com/dashboard", { waitUntil: "domcontentloaded" });
    await dash.getByRole("heading", { name: "Dashboard" }).waitFor({ timeout: 15_000 });
    const pageLoad = standIn.requests().slice(mark).find((entry) => entry.path === "/dashboard");
    if (!pageLoad || pageLoad.tagged || pageLoad.accountId !== "synthetic-cursor-2") {
      throw new Error("the open tab's own dashboard request was rewritten");
    }
    const watched = watchSavedSessionRule(context);
    const card = panel.locator("article", { hasText: "Pro" }).first();
    await expandCard(card);
    await card.getByRole("button", { name: /^Refresh / }).click();
    const hit = await waitForUsage(standIn, mark, "synthetic-cursor-1");
    if (hit.origin || hit.secFetchSite !== "none") {
      throw new Error("usage replay was not the service-worker request");
    }
    if (!hit.authCookie || !hit.botCookie || hit.pageCookie) {
      throw new Error("usage replay did not have the saved-session cookie header");
    }
    const rule = await watched;
    if (!rule.found) throw new Error("replay did not install the saved-session DNR rule");
    if (!rule.removesSetCookie || !rule.domain || !rule.xhr || !rule.workerOnly) {
      throw new Error("saved-session DNR rule does not match the replay");
    }
    const live = await liveCursor(context);
    const liveAccount = standIn.accountFor(live.token);
    if (liveAccount?.accountId !== "synthetic-cursor-2") {
      throw new Error(`replay changed the browser sign-in to ${liveAccount?.accountId ?? "nobody"}`);
    }
    await panel.getByText("25% used", { exact: true }).first().waitFor({ timeout: 20_000 });
    await panel.getByText("70% used", { exact: true }).first().waitFor({ timeout: 20_000 });
    assertSavedPageRead(standIn, mark);
    await closeSiteTabs(context);
  });
  storyFailed = results.some((result) => !result.pass);

  await record("log-out", async () => {
    if (stop()) throw new Error("skipped because an earlier scenario failed");
    const page = await context.newPage();
    page.setDefaultTimeout(20_000);
    await page.goto("https://cursor.com/dashboard", { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Log out" }).click();
    await page.getByText("Signed out", { exact: false }).first().waitFor({ timeout: 15_000 });
    await page.close().catch(() => undefined);
    const mark = standIn.requests().length;
    const card = panel.locator("article", { hasText: "Pro" }).first();
    await expandCard(card);
    await card.getByRole("button", { name: /^Refresh / }).click();
    await waitForStatus(standIn, mark, "/api/usage-summary", 401);
    // The ended sentence is on the account whose saved copy was rejected.
    // A card that only never had a copy does not say this.
    await card.getByText("The saved sign-in ended.", { exact: true }).waitFor({
      timeout: 45_000,
    });
  });

  return results;
}

async function waitForSitePage(context, prefix) {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    const page = context.pages().find((candidate) => candidate.url().startsWith(prefix));
    if (page) {
      await page.getByRole("button", { name: "Sign in" }).waitFor({ timeout: 15_000 });
      return page;
    }
    await sleep(200);
  }
  throw new Error(`sign-in tab did not open (${prefix})`);
}

const SKIPPED_RULE = /was skipped|2KB memory limit|more complex regex than allowed|memoryLimitExceeded/;

function watchSkippedRules(context) {
  const found = [];
  const take = (text) => {
    const value = String(text);
    if (SKIPPED_RULE.test(value)) found.push(value.replace(/\s+/g, " ").trim().slice(0, 300));
  };
  const bindPage = (page) => {
    page.on("console", (message) => take(message.text()));
    page.on("pageerror", (error) => take(error.message));
  };
  for (const page of context.pages()) bindPage(page);
  context.on("page", bindPage);
  const bindWorker = (worker) => worker.on("console", (message) => take(message.text()));
  for (const worker of context.serviceWorkers()) bindWorker(worker);
  context.on("serviceworker", bindWorker);
  return {
    async pending(panel) {
      if (panel) take(await panel.locator("body").innerText().catch(() => ""));
      return found[0];
    },
    async assertClear(panel) {
      const message = await this.pending(panel);
      if (message) throw new Error(`a declarativeNetRequest rule was skipped: ${message}`);
    },
  };
}

/**
 * Chrome's own check. The combined pattern is the rule this extension used
 * to install; the four literals are what it installs now. isCaseSensitive
 * is false because a rule leaves isUrlFilterCaseSensitive unset.
 */
async function assertSavedReadRegexBudget(context) {
  const worker = context.serviceWorkers()[0] ?? (await waitForWorker(context));
  const result = await worker.evaluate(async () => {
    const marker = "a".repeat(32);
    const longMarker = "b".repeat(64);
    const legacy =
      "^https://cursor\\.com/api/(auth/me|dashboard/(get-sand-usage-status|get-credit-grants-balance|get-aggregated-usage-events))\\?ai-limits-read=" +
      marker +
      "$";
    const paths = [
      "auth/me",
      "dashboard/get-sand-usage-status",
      "dashboard/get-credit-grants-balance",
      "dashboard/get-aggregated-usage-events",
    ];
    const check = (regex) =>
      chrome.declarativeNetRequest.isRegexSupported({ regex, isCaseSensitive: false });
    const oldResult = await check(legacy);
    const split = [];
    for (const path of paths) {
      split.push(
        await check(
          `^https://cursor\\.com/api/${path}\\?ai-limits-read=${longMarker}$`,
        ),
      );
    }
    return {
      oldSupported: oldResult.isSupported,
      oldReason: oldResult.reason ?? "",
      split: split.map((item) => item.isSupported),
    };
  });
  if (result.oldSupported) throw new Error("the combined saved-read regex was accepted");
  if (result.oldReason !== "memoryLimitExceeded") {
    throw new Error(`the combined saved-read regex failed as ${result.oldReason || "unsupported"}`);
  }
  if (result.split.some((supported) => !supported)) {
    throw new Error("a per-endpoint saved-read regex was rejected");
  }
}

const SAVED_PAGE_READS = [
  ["GET", "/api/auth/me"],
  ["POST", "/api/dashboard/get-sand-usage-status"],
  ["POST", "/api/dashboard/get-credit-grants-balance"],
  ["POST", "/api/dashboard/get-aggregated-usage-events"],
];

function assertSavedPageRead(standIn, mark) {
  const hits = standIn.requests().slice(mark);
  for (const [method, requestPath] of SAVED_PAGE_READS) {
    const hit = hits.find(
      (entry) => entry.method === method && entry.path === requestPath && entry.tagged,
    );
    if (!hit) throw new Error(`saved page read missed ${method} ${requestPath}`);
    if (hit.status !== 200 || hit.accountId !== "synthetic-cursor-1") {
      throw new Error(`saved page read ${requestPath} was ${hit.status} for ${hit.accountId ?? "nobody"}`);
    }
    if (!hit.authCookie || hit.pageCookie) {
      throw new Error(`saved page read ${requestPath} did not use only the saved sign-in`);
    }
  }
}

function watchSavedSessionRule(context) {
  const worker = context.serviceWorkers()[0];
  return worker.evaluate(async () => {
    const deadline = Date.now() + 20_000;
    while (Date.now() < deadline) {
      const rules = await chrome.declarativeNetRequest.getSessionRules();
      const rule = rules.find((item) => item.id === 2);
      const setsCookie = (rule?.action?.requestHeaders ?? []).some(
        (header) =>
          header.header.toLowerCase() === "cookie" &&
          header.operation === "set" &&
          String(header.value).includes("WorkosCursorSessionToken="),
      );
      if (setsCookie && (rule.condition?.tabIds ?? []).includes(-1)) {
        return {
          found: true,
          removesSetCookie: (rule.action?.responseHeaders ?? []).some(
            (header) => header.header.toLowerCase() === "set-cookie" && header.operation === "remove",
          ),
          domain: (rule.condition?.requestDomains ?? []).includes("cursor.com"),
          xhr: (rule.condition?.resourceTypes ?? []).includes("xmlhttprequest"),
          workerOnly: (rule.condition?.tabIds ?? []).includes(-1),
        };
      }
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    return { found: false };
  });
}

async function waitForUsage(standIn, mark, accountId) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const hit = standIn.requests().slice(mark).find(
      (entry) => entry.path === "/api/usage-summary" && entry.accountId === accountId && entry.status === 200,
    );
    if (hit) return hit;
    await sleep(250);
  }
  throw new Error(`no successful usage read for ${accountId}`);
}

async function waitForStatus(standIn, mark, requestPath, status) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const hit = standIn.requests().slice(mark).find(
      (entry) => entry.path === requestPath && entry.status === status,
    );
    if (hit) return hit;
    await sleep(250);
  }
  throw new Error(`no ${requestPath} response with status ${status}`);
}

async function runStillSignedIn(extensionDir, port, standIn) {
  const launched = await launchExtension(extensionDir, port);
  try {
    const { panel, errors } = await openPanel(launched.context, extensionDir);
    const skipped = watchSkippedRules(launched.context);
    await assertSavedReadRegexBudget(launched.context);
    await signIn(launched.context);
    await panel.getByRole("button", { name: "Connect Cursor" }).waitFor({ timeout: 20_000 });
    await clickAndAllow(
      launched.context,
      panel.getByRole("button", { name: "Connect Cursor" }),
      CONNECT_PERMISSIONS,
    );
    await panel.getByText("25% used", { exact: true }).first().waitFor({ timeout: 45_000 });
    await panel.bringToFront();
    await panel.getByRole("button", { name: "Add provider" }).click();
    await panel.getByRole("button", { name: "Add another Cursor account" }).click();
    await clickAndAllow(
      launched.context,
      panel.getByRole("button", { name: "Allow", exact: true }),
      ADD_ACCOUNT_PERMISSIONS,
    );
    await waitForText(panel, "still signed in.");
    assertSavedExcludesBotCookies(await savedCookieNames(launched.context));
    const live = await liveCursor(launched.context);
    if (live.token) throw new Error("the auth cookie was still in the browser");
    if (!live.names.includes("cursor_page")) throw new Error("the open tab's page cookie was cleared");
    if (!live.names.includes("__cf_bm")) throw new Error("the bot-protection cookie was cleared");
    if (errors.length > 0) throw new Error(`side panel error: ${errors[0]}`);
    await skipped.assertClear(panel);
    return { name: "still-signed-in", pass: true };
  } finally {
    await launched.context.close().catch(() => undefined);
    fs.rmSync(launched.userDataDir, { recursive: true, force: true });
  }
}

async function signInAt(context, url) {
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("button", { name: "Log out" }).waitFor({ timeout: 15_000 });
  return page;
}

/**
 * Drives the three-step Add account guide for one provider: connect the first
 * account, then Allow, sign in, and Done. Done lists every saved account and
 * prefills the new account's name with its plan.
 */
async function driveAddAccountGuide(extensionDir, port, provider) {
  const launched = await launchExtension(extensionDir, port);
  try {
    const { panel, errors } = await openPanel(launched.context, extensionDir);
    const skipped = watchSkippedRules(launched.context);
    await assertSavedReadRegexBudget(launched.context);
    await signInAt(launched.context, provider.signInUrl);
    await closeSiteTabs(launched.context);
    await panel.bringToFront();
    await panel.getByRole("button", { name: provider.connect }).waitFor({ timeout: 20_000 });
    await clickAndAllow(launched.context, panel.getByRole("button", { name: provider.connect }), provider.connectPermissions);
    await panel.getByText(provider.firstUsage, { exact: true }).first().waitFor({ timeout: 45_000 });
    await closeSiteTabs(launched.context);
    await panel.bringToFront();
    await panel.getByRole("button", { name: "Add provider" }).click();
    await panel.getByRole("button", { name: provider.addAnother }).click();
    const steps = panel.locator(".add-account-guide .api-key-guide__steps > li");
    if ((await steps.count()) !== 3) throw new Error(`${provider.name} guide is not three steps`);
    await clickAndAllow(
      launched.context,
      panel.getByRole("button", { name: "Allow", exact: true }),
      provider.addPermissions,
    );
    await waitForText(panel, "Saved");
    const signInPage = await waitForSitePage(launched.context, provider.signInUrl);
    await signInPage.getByRole("button", { name: "Sign in" }).click();
    const name = panel.getByRole("textbox", { name: "Name" });
    await name.waitFor({ timeout: 45_000 });
    if ((await name.inputValue()) !== provider.secondPlan) {
      throw new Error(
        `${provider.name} name was not prefilled with ${provider.secondPlan} (${await name.inputValue()})`,
      );
    }
    // The new account's saved copy is written after its read commits, so Done
    // can open while that row still says "Saving…". Wait for it to settle.
    const accountRows = panel.locator(".add-account-guide__accounts li");
    await accountRows.nth(1).waitFor({ timeout: 20_000 });
    let listed = await accountRows.allTextContents();
    const settled = listed.length === 2 && listed.every((line) => line.includes("Saved") && !line.includes("Saving"));
    if (!settled) {
      await panel
        .locator(".add-account-guide__accounts li", { hasText: "Saving" })
        .first()
        .waitFor({ state: "detached", timeout: 20_000 })
        .catch(() => undefined);
      listed = await accountRows.allTextContents();
    }
    if (listed.length !== 2 || !listed.every((line) => line.includes("Saved") && !line.includes("Saving"))) {
      throw new Error(`${provider.name} Done did not list both saved accounts (${listed.join(" | ")})`);
    }
    await name.fill(`${provider.name} two`);
    await panel.getByRole("button", { name: "Done", exact: true }).click();
    await panel.getByText(`${provider.name} two`, { exact: false }).first().waitFor({ timeout: 20_000 });
    await panel.getByText(provider.firstUsage, { exact: true }).first().waitFor({ timeout: 20_000 });
    if (errors.length > 0) throw new Error(`side panel error: ${errors[0]}`);
    await skipped.assertClear(panel);
    return { name: `add-account-guide:${provider.name}`, pass: true };
  } finally {
    await launched.context.close().catch(() => undefined);
    fs.rmSync(launched.userDataDir, { recursive: true, force: true });
  }
}

const GUIDE_PROVIDERS = [
  {
    name: "Cursor",
    signInUrl: "https://cursor.com/api/auth/login",
    connect: "Connect Cursor",
    addAnother: "Add another Cursor account",
    firstUsage: "25% used",
    secondPlan: "Business",
    connectPermissions: CONNECT_PERMISSIONS,
    addPermissions: ADD_ACCOUNT_PERMISSIONS,
  },
  {
    name: "ChatGPT",
    signInUrl: "https://chatgpt.com/auth/login",
    connect: "Connect ChatGPT",
    addAnother: "Add another ChatGPT account",
    firstUsage: "20% used",
    secondPlan: "team",
    connectPermissions: CHATGPT_CONNECT_PERMISSIONS,
    addPermissions: CHATGPT_ADD_ACCOUNT_PERMISSIONS,
  },
];

async function panelStatusText(panel) {
  return (await panel.locator("[role=status]").allTextContents()).join("\n");
}

async function waitForRefreshSettled(panel) {
  await panel.getByRole("button", { name: "Refresh usage" }).waitFor({ timeout: 45_000 });
}

async function assertSuccessfulRefresh(panel, label) {
  const deadline = Date.now() + 45_000;
  let text = "";
  while (Date.now() < deadline) {
    text = await panelStatusText(panel);
    if (CONFIRMATION_WARNING.test(text)) {
      throw new Error(`${label} still showed a confirmation warning: ${text}`);
    }
    if (text.includes(REFRESH_SUCCESS)) return;
    await sleep(200);
  }
  throw new Error(`${label} status was ${JSON.stringify(text)}`);
}

async function rejectRefreshMessages(panel) {
  await panel.evaluate(() => {
    const rejectRefresh = (message) =>
      message &&
      typeof message === "object" &&
      (message.type === "REFRESH_INSTANCE" || message.type === "REFRESH_ALL");
    const wrap = (original) =>
      function sendMessage(...args) {
        if (rejectRefresh(args[0])) {
          return Promise.reject(new Error("response channel closed"));
        }
        return original.apply(this, args);
      };
    if (globalThis.chrome?.runtime?.sendMessage) {
      chrome.runtime.sendMessage = wrap(chrome.runtime.sendMessage.bind(chrome.runtime));
    }
    if (globalThis.browser?.runtime?.sendMessage) {
      browser.runtime.sendMessage = wrap(browser.runtime.sendMessage.bind(browser.runtime));
    }
  });
}

async function runRefreshConfirmation(extensionDir, port) {
  const launched = await launchExtension(extensionDir, port);
  let panel;
  try {
    const opened = await openPanel(launched.context, extensionDir);
    panel = opened.panel;
    const { errors } = opened;
    const skipped = watchSkippedRules(launched.context);
    await signIn(launched.context);
    await closeSiteTabs(launched.context);
    await panel.bringToFront();
    await panel.getByRole("button", { name: "Connect Cursor" }).waitFor({ timeout: 20_000 });
    await clickAndAllow(
      launched.context,
      panel.getByRole("button", { name: "Connect Cursor" }),
      CONNECT_PERMISSIONS,
    );
    await panel.getByText("25% used", { exact: true }).first().waitFor({ timeout: 45_000 });
    await waitForRefreshSettled(panel);

    await panel.getByRole("button", { name: "Refresh usage" }).click();
    await waitForRefreshSettled(panel);
    await assertSuccessfulRefresh(panel, "global refresh");

    const card = panel.locator("article", { hasText: "Pro" }).first();
    await expandCard(card);
    await card.getByRole("button", { name: "Refresh Cursor" }).click();
    await card.getByRole("button", { name: "Refresh Cursor" }).waitFor({ timeout: 45_000 });
    await assertSuccessfulRefresh(panel, "single-account refresh");

    await rejectRefreshMessages(panel);
    await panel.getByRole("button", { name: "Refresh usage" }).click();
    await panel.getByText(CONFIRMATION_WARNING).waitFor({ timeout: 15_000 });
    const failureText = await panelStatusText(panel);
    if (!CONFIRMATION_WARNING.test(failureText)) {
      throw new Error(`real refresh failure did not show the confirmation warning: ${failureText}`);
    }

    if (errors.length > 0) throw new Error(`side panel error: ${errors[0]}`);
    await skipped.assertClear(panel);
    return { name: "refresh-confirmation", pass: true };
  } catch (error) {
    await shot(panel, "refresh-confirmation").catch(() => undefined);
    throw error;
  } finally {
    await launched.context.close().catch(() => undefined);
    fs.rmSync(launched.userDataDir, { recursive: true, force: true });
  }
}

async function runAddAccountGuide(extensionDir, port) {
  const results = [];
  for (const provider of GUIDE_PROVIDERS) {
    try {
      results.push(await driveAddAccountGuide(extensionDir, port, provider));
      console.log(`✓ add-account-guide ${provider.name}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      results.push({ name: `add-account-guide:${provider.name}`, pass: false, message });
      console.log(`✗ add-account-guide ${provider.name}`);
      console.log(`    ${message.split("\n").join("\n    ")}`);
    }
  }
  return results;
}

async function proveRefuse(extensionDir, standIn) {
  process.env.AI_LIMITS_EXTENSION_REFUSE_ALLOW = "1";
  const launched = await launchExtension(extensionDir, standIn.port);
  try {
    const { panel } = await openPanel(launched.context, extensionDir);
    await signIn(launched.context);
    await panel.getByRole("button", { name: "Connect Cursor" }).waitFor({ timeout: 20_000 });
    let refused = false;
    try {
      await clickAndAllow(
        launched.context,
        panel.getByRole("button", { name: "Connect Cursor" }),
        CONNECT_PERMISSIONS,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!message.includes("refused")) throw error;
      refused = true;
      console.log(`prove-refuse: ${message}`);
    }
    if (!refused) throw new Error("the refused dialog was granted");
    if (await hasPermissions(launched.context, CONNECT_PERMISSIONS)) {
      throw new Error("refuse proof granted the permission");
    }
    console.log("prove-refuse: Allow was read and not clicked; permission stays ungranted");
  } finally {
    await launched.context.close().catch(() => undefined);
    fs.rmSync(launched.userDataDir, { recursive: true, force: true });
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (!chromium) skipBrowserSuite(playwrightMissingReason(playwright.error));
  if (extensionDisplayMissing()) {
    skipBrowserSuite("DISPLAY is missing. Run under xvfb-run, or set AI_LIMITS_EXTENSION_HEADLESS=1.");
  }
  console.log("building the extension");
  await runCommand("pnpm", ["exec", "wxt", "build"]);
  const extensionDir = path.join(root, ".output", "chrome-mv3");
  if (!fs.existsSync(path.join(extensionDir, "manifest.json"))) {
    throw new Error("Extension build did not produce a manifest");
  }

  const standIn = await startStandIn();
  const results = [];
  try {
    await checkStandIn(standIn);
    standIn.reset();
    if (options.proveRefuse) {
      await proveRefuse(extensionDir, standIn);
      return;
    }
    const through = !options.only || STANDALONE.includes(options.only)
      ? (options.only ? undefined : "log-out")
      : options.only;
    if (through) {
      const launched = await launchExtension(extensionDir, standIn.port);
      console.log(`browser: ${launched.headless ? "headless" : "headed"}`);
      try {
        const { panel, errors } = await openPanel(launched.context, extensionDir);
        results.push(...await runStory(launched.context, panel, errors, standIn, through));
      } finally {
        await launched.context.close().catch(() => undefined);
        fs.rmSync(launched.userDataDir, { recursive: true, force: true });
      }
    }
    if (!options.only || options.only === "add-account-guide") {
      results.push(...await runAddAccountGuide(extensionDir, standIn.port));
    }
    if (!options.only || options.only === "still-signed-in") {
      try {
        const result = await runStillSignedIn(extensionDir, standIn.port, standIn);
        results.push(result);
        console.log(`✓ ${result.name}`);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        results.push({ name: "still-signed-in", pass: false, message });
        console.log("✗ still-signed-in");
        console.log(`    ${message.split("\n").join("\n    ")}`);
      }
    }
    if (!options.only || options.only === "refresh-confirmation") {
      try {
        const result = await runRefreshConfirmation(extensionDir, standIn.port);
        results.push(result);
        console.log(`✓ ${result.name}`);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        results.push({ name: "refresh-confirmation", pass: false, message });
        console.log("✗ refresh-confirmation");
        console.log(`    ${message.split("\n").join("\n    ")}`);
      }
    }
  } finally {
    await standIn.close();
  }

  const failed = results.filter((result) => !result.pass);
  console.log(`${results.length - failed.length} passed, ${failed.length} failed`);
  if (failed.length > 0 || results.length === 0) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
