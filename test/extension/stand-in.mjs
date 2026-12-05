/**
 * Local HTTPS stand-ins for cursor.com and chatgpt.com.
 *
 * Chrome reaches them with `--host-resolver-rules` (MAP host 127.0.0.1:port),
 * so the browser still requests https://cursor.com and https://chatgpt.com.
 * Route interception is not used: it would hide the Cookie header that a
 * declarativeNetRequest rule sets.
 *
 * Each sign-in mints a new session: an HttpOnly auth cookie, a stable account
 * id, and bot-protection cookies that are not part of the sign-in. Usage
 * endpoints reject a foreign website Origin. Log out revokes every session
 * tied to that browser's bot-protection cookie, so a saved copy of an earlier
 * sign-in stops working too.
 *
 * Cursor also sets `cursor_page` (not HttpOnly, so the extension does not park
 * or clear it). `/api/auth/me` honors it only for a same-origin page fetch.
 * After the auth cookie is removed, the extension sees signed out while an
 * open tab of the site still does.
 */
import { execFile } from "node:child_process";
import fs from "node:fs";
import https from "node:https";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const CURSOR_AUTH = "WorkosCursorSessionToken";
const CURSOR_PAGE = "cursor_page";
const CF_COOKIE = "__cf_bm";
const CHATGPT_AUTH = "__Secure-next-auth.session-token";
const CHATGPT_DEVICE = "oai-did";

const CURSOR_ORIGIN = "https://cursor.com";
const CHATGPT_ORIGIN = "https://chatgpt.com";

function cookieHeader(name, value, { httpOnly = false, sameSite = "Lax", clear = false } = {}) {
  const parts = [`${name}=${clear ? "cleared" : value}`, "Secure", "Path=/", `SameSite=${sameSite}`];
  if (httpOnly) parts.push("HttpOnly");
  if (clear) parts.push("Max-Age=0");
  return parts.join("; ");
}

function readCookies(header) {
  const cookies = {};
  for (const part of (header ?? "").split(";")) {
    const index = part.indexOf("=");
    if (index <= 0) continue;
    const name = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (name) cookies[name] = value;
  }
  return cookies;
}

function originAllowed(origin, siteOrigin) {
  if (!origin) return true;
  if (origin === siteOrigin) return true;
  return origin.startsWith("chrome-extension://");
}

function cookieFlags(header) {
  const present = (name) =>
    (header ?? "").split(";").some((part) => part.trimStart().startsWith(`${name}=`));
  return {
    authCookie: present("WorkosCursorSessionToken") || present("__Secure-next-auth.session-token"),
    pageCookie: present("cursor_page"),
    botCookie: present("__cf_bm"),
  };
}

function originClass(origin) {
  if (!origin) return "none";
  if (origin.startsWith("chrome-extension://")) return "extension";
  if (origin === "https://cursor.com") return "cursor";
  if (origin === "https://chatgpt.com") return "chatgpt";
  return "other";
}

/** Failure output. Fixed fields only, so a cookie value cannot be printed. */
export function publicRequestLog(entries) {
  return entries.map((entry) => ({
    method: entry.method,
    path: entry.path,
    status: entry.status,
    origin: originClass(entry.origin),
    authCookie: Boolean(entry.authCookie),
    pageCookie: Boolean(entry.pageCookie),
    botCookie: Boolean(entry.botCookie),
    tagged: Boolean(entry.tagged),
  }));
}

function isSameOriginPage(req, siteOrigin) {
  const origin = req.headers.origin;
  const site = req.headers["sec-fetch-site"];
  return origin === siteOrigin || site === "same-origin";
}

function jwt(payload) {
  const part = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${part({ alg: "none", typ: "JWT" })}.${part(payload)}.synthetic`;
}

function cursorProfile(index) {
  return index % 2 === 1
    ? { membershipType: "Pro", auto: 25, api: 10 }
    : { membershipType: "Business", auto: 70, api: 40 };
}

function usageSummary(profile) {
  return {
    billingCycleStart: "2026-11-01T00:00:00.000Z",
    billingCycleEnd: "2026-12-31T00:00:00.000Z",
    membershipType: profile.membershipType,
    individualUsage: {
      plan: {
        enabled: true,
        autoPercentUsed: profile.auto,
        apiPercentUsed: profile.api,
      },
    },
  };
}

function chatGptUsage(profile) {
  return {
    plan_type: profile.plan,
    rate_limit: {
      primary_window: {
        used_percent: profile.used,
        reset_at: Math.floor(Date.now() / 1000) + 86_400,
        limit_window_seconds: 18_000,
      },
    },
  };
}

async function writeCertificate(directory) {
  const key = path.join(directory, "key.pem");
  const cert = path.join(directory, "cert.pem");
  await execFileAsync("openssl", [
    "req",
    "-x509",
    "-newkey",
    "rsa:2048",
    "-keyout",
    key,
    "-out",
    cert,
    "-days",
    "2",
    "-nodes",
    "-subj",
    "/CN=cursor.com",
    "-addext",
    "subjectAltName=DNS:cursor.com,DNS:chatgpt.com",
  ]);
  return { key: fs.readFileSync(key), cert: fs.readFileSync(cert) };
}

function html(title, body) {
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>${title}</title></head>
<body>
${body}
</body>
</html>`;
}

export async function startStandIn() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "ai-limits-stand-in-"));
  const tls = await writeCertificate(directory);
  const sessions = new Map();
  const requests = [];
  let nextCursor = 0;
  let nextChat = 0;
  let nextDevice = 0;

  function remember(entry) {
    requests.push({ at: new Date().toISOString(), ...entry });
    if (requests.length > 400) requests.shift();
  }

  function live(token) {
    const session = token ? sessions.get(token) : undefined;
    return session && !session.revoked ? session : undefined;
  }

  function mintDevice() {
    nextDevice += 1;
    return `synthetic-device-${nextDevice}`;
  }

  function mintCursor(deviceId) {
    nextCursor += 1;
    const token = `synthetic-cursor-token-${nextCursor}`;
    const session = {
      kind: "cursor",
      accountId: `synthetic-cursor-${nextCursor}`,
      deviceId,
      profile: cursorProfile(nextCursor),
      revoked: false,
    };
    sessions.set(token, session);
    return { token, session };
  }

  function mintChatGpt(deviceId) {
    nextChat += 1;
    const token = `synthetic-chatgpt-token-${nextChat}`;
    const session = {
      kind: "chatgpt",
      accountId: `synthetic-chatgpt-${nextChat}`,
      loginId: `synthetic-chatgpt-user-${nextChat}`,
      workspaceId: `synthetic-workspace-${nextChat}`,
      deviceId,
      profile: { plan: nextChat === 1 ? "pro" : "team", used: nextChat % 2 === 1 ? 20 : 55 },
      revoked: false,
    };
    sessions.set(token, session);
    return { token, session };
  }

  function revokeDevice(deviceId) {
    if (!deviceId) return;
    for (const session of sessions.values()) {
      if (session.deviceId === deviceId) session.revoked = true;
    }
  }

  function finish(res, status, body, { contentType = "application/json", cookies = [], origin, location } = {}) {
    if (origin?.startsWith("chrome-extension://")) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Access-Control-Allow-Credentials", "true");
      res.setHeader("Vary", "Origin");
    }
    res.setHeader("Cache-Control", "no-store");
    if (location) res.setHeader("Location", location);
    if (cookies.length > 0) res.setHeader("Set-Cookie", cookies);
    res.writeHead(status, { "Content-Type": contentType });
    res.end(typeof body === "string" ? body : JSON.stringify(body));
  }

  function rejectOrigin(req, res, siteOrigin) {
    const origin = typeof req.headers.origin === "string" ? req.headers.origin : "";
    if (originAllowed(origin, siteOrigin)) return false;
    finish(res, 403, { error: "invalid_origin" }, { origin });
    return true;
  }

  function handleOptions(req, res) {
    const origin = typeof req.headers.origin === "string" ? req.headers.origin : "";
    if (!origin.startsWith("chrome-extension://")) {
      res.writeHead(403);
      res.end();
      return true;
    }
    res.writeHead(204, {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Credentials": "true",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": req.headers["access-control-request-headers"] ?? "*",
      Vary: "Origin",
    });
    res.end();
    return true;
  }

  function cursorPageAccount(req) {
    const cookies = readCookies(req.headers.cookie);
    const auth = live(cookies[CURSOR_AUTH]);
    if (auth?.kind === "cursor") return { cookies, session: auth, via: "auth" };
    if (isSameOriginPage(req, CURSOR_ORIGIN)) {
      const page = live(cookies[CURSOR_PAGE]);
      if (page?.kind === "cursor") return { cookies, session: page, via: "page" };
    }
    return { cookies, session: undefined, via: undefined };
  }

  function cursorAuthAccount(req) {
    const cookies = readCookies(req.headers.cookie);
    const session = live(cookies[CURSOR_AUTH]);
    return { cookies, session: session?.kind === "cursor" ? session : undefined };
  }

  function chatAccount(req) {
    const cookies = readCookies(req.headers.cookie);
    const session = live(cookies[CHATGPT_AUTH]);
    return { cookies, session: session?.kind === "chatgpt" ? session : undefined };
  }

  function signInPage(site) {
    return html(
      "Sign in",
      `<h1>Sign in</h1>
<p>Synthetic stand-in for ${site}. This creates a new account.</p>
<form method="post" action="/sign-in">
  <button type="submit">Sign in</button>
</form>`,
    );
  }

  function dashboardPage(session) {
    return html(
      "Dashboard",
      `<h1>Dashboard</h1>
<p>Signed in as ${session.accountId}.</p>
<p>Plan ${session.profile.membershipType ?? session.profile.plan}.</p>
<form method="post" action="/logout">
  <button type="submit">Log out</button>
</form>`,
    );
  }

  function signedOutPage() {
    return html("Signed out", "<h1>Signed out</h1><p>Signed out.</p>");
  }

  function handleCursor(req, res, url) {
    const origin = typeof req.headers.origin === "string" ? req.headers.origin : "";
    if (req.method === "OPTIONS") return handleOptions(req, res);

    if (req.method === "GET" && url.pathname === "/api/auth/login") {
      finish(res, 200, signInPage("cursor.com"), { contentType: "text/html; charset=utf-8", origin });
      return { accountId: null, status: 200, cookieNames: Object.keys(readCookies(req.headers.cookie)) };
    }

    if (req.method === "POST" && url.pathname === "/sign-in") {
      const cookies = readCookies(req.headers.cookie);
      const deviceId = cookies[CF_COOKIE] || mintDevice();
      const { token, session } = mintCursor(deviceId);
      finish(res, 303, "", {
        contentType: "text/plain",
        origin,
        location: "/dashboard",
        cookies: [
          cookieHeader(CURSOR_AUTH, token, { httpOnly: true, sameSite: "None" }),
          cookieHeader(CURSOR_PAGE, token, { sameSite: "Lax" }),
          cookieHeader(CF_COOKIE, deviceId, { httpOnly: true, sameSite: "None" }),
        ],
      });
      return { accountId: session.accountId, status: 303, cookieNames: Object.keys(cookies) };
    }

    if (req.method === "POST" && url.pathname === "/logout") {
      const cookies = readCookies(req.headers.cookie);
      revokeDevice(cookies[CF_COOKIE]);
      finish(res, 303, "", {
        contentType: "text/plain",
        origin,
        location: "/signed-out",
        cookies: [
          cookieHeader(CURSOR_AUTH, "", { httpOnly: true, sameSite: "None", clear: true }),
          cookieHeader(CURSOR_PAGE, "", { sameSite: "Lax", clear: true }),
        ],
      });
      return { accountId: null, status: 303, cookieNames: Object.keys(cookies) };
    }

    if (req.method === "GET" && (url.pathname === "/dashboard" || url.pathname === "/dashboard/spending")) {
      const { cookies, session } = cursorPageAccount(req);
      if (!session) {
        finish(res, 302, "", { contentType: "text/plain", origin, location: "/api/auth/login" });
        return { accountId: null, status: 302, cookieNames: Object.keys(cookies) };
      }
      finish(res, 200, dashboardPage(session), { contentType: "text/html; charset=utf-8", origin });
      return { accountId: session.accountId, status: 200, cookieNames: Object.keys(cookies) };
    }

    if (req.method === "GET" && url.pathname === "/signed-out") {
      finish(res, 200, signedOutPage(), { contentType: "text/html; charset=utf-8", origin });
      return { accountId: null, status: 200, cookieNames: Object.keys(readCookies(req.headers.cookie)) };
    }

    if (req.method === "GET" && url.pathname === "/api/auth/me") {
      if (rejectOrigin(req, res, CURSOR_ORIGIN)) {
        return { accountId: null, status: 403, cookieNames: Object.keys(readCookies(req.headers.cookie)) };
      }
      const { cookies, session } = cursorPageAccount(req);
      if (!session) {
        finish(res, 401, { error: "signed_out" }, { origin });
        return { accountId: null, status: 401, cookieNames: Object.keys(cookies) };
      }
      finish(res, 200, { sub: session.accountId }, { origin });
      return { accountId: session.accountId, status: 200, cookieNames: Object.keys(cookies) };
    }

    if (req.method === "GET" && url.pathname === "/api/usage-summary") {
      if (rejectOrigin(req, res, CURSOR_ORIGIN)) {
        return { accountId: null, status: 403, cookieNames: Object.keys(readCookies(req.headers.cookie)) };
      }
      // A service-worker read has no Origin. The live browser jar includes the
      // page cookie. The saved-session rule replaces the jar with the auth
      // cookie plus the bot cookie. An auth cookie alone is not that request.
      const usageOrigin = typeof req.headers.origin === "string" ? req.headers.origin : "";
      const usageCookies = cookieFlags(typeof req.headers.cookie === "string" ? req.headers.cookie : "");
      if (!usageOrigin && !usageCookies.pageCookie && !(usageCookies.authCookie && usageCookies.botCookie)) {
        finish(res, 403, { error: "invalid_origin" }, { origin: usageOrigin });
        return { accountId: null, status: 403, cookieNames: [] };
      }
      const { cookies, session } = cursorAuthAccount(req);
      if (!session) {
        finish(res, 401, { error: "signed_out" }, { origin });
        return { accountId: null, status: 401, cookieNames: Object.keys(cookies) };
      }
      finish(res, 200, usageSummary(session.profile), { origin });
      return { accountId: session.accountId, status: 200, cookieNames: Object.keys(cookies) };
    }

    if (req.method === "POST" && url.pathname.startsWith("/api/dashboard/")) {
      if (rejectOrigin(req, res, CURSOR_ORIGIN)) {
        return { accountId: null, status: 403, cookieNames: Object.keys(readCookies(req.headers.cookie)) };
      }
      const { cookies, session } = cursorAuthAccount(req);
      if (!session) {
        finish(res, 401, { error: "signed_out" }, { origin });
        return { accountId: null, status: 401, cookieNames: Object.keys(cookies) };
      }
      finish(res, 200, {}, { origin });
      return { accountId: session.accountId, status: 200, cookieNames: Object.keys(cookies) };
    }

    finish(res, 404, { error: "not_found" }, { origin });
    return { accountId: null, status: 404, cookieNames: Object.keys(readCookies(req.headers.cookie)) };
  }

  function handleChatGpt(req, res, url) {
    const origin = typeof req.headers.origin === "string" ? req.headers.origin : "";
    if (req.method === "OPTIONS") return handleOptions(req, res);

    if (req.method === "GET" && url.pathname === "/auth/login") {
      finish(res, 200, signInPage("chatgpt.com"), { contentType: "text/html; charset=utf-8", origin });
      return { accountId: null, status: 200, cookieNames: Object.keys(readCookies(req.headers.cookie)) };
    }

    if (req.method === "POST" && url.pathname === "/sign-in") {
      const cookies = readCookies(req.headers.cookie);
      const deviceId = cookies[CHATGPT_DEVICE] || cookies[CF_COOKIE] || mintDevice();
      const { token, session } = mintChatGpt(deviceId);
      finish(res, 303, "", {
        contentType: "text/plain",
        origin,
        location: "/",
        cookies: [
          cookieHeader(CHATGPT_AUTH, token, { httpOnly: true, sameSite: "None" }),
          cookieHeader(CF_COOKIE, deviceId, { httpOnly: true, sameSite: "None" }),
          cookieHeader(CHATGPT_DEVICE, deviceId, { sameSite: "None" }),
        ],
      });
      return { accountId: session.accountId, status: 303, cookieNames: Object.keys(cookies) };
    }

    if (req.method === "POST" && url.pathname === "/logout") {
      const cookies = readCookies(req.headers.cookie);
      revokeDevice(cookies[CHATGPT_DEVICE] || cookies[CF_COOKIE]);
      finish(res, 303, "", {
        contentType: "text/plain",
        origin,
        location: "/signed-out",
        cookies: [
          cookieHeader(CHATGPT_AUTH, "", { httpOnly: true, sameSite: "None", clear: true }),
        ],
      });
      return { accountId: null, status: 303, cookieNames: Object.keys(cookies) };
    }

    if (req.method === "GET" && url.pathname === "/") {
      const { cookies, session } = chatAccount(req);
      const body = session
        ? dashboardPage(session)
        : html("ChatGPT", `<p>Signed out.</p><p><a href="/auth/login">Sign in</a></p>`);
      finish(res, 200, body, { contentType: "text/html; charset=utf-8", origin });
      return { accountId: session?.accountId ?? null, status: 200, cookieNames: Object.keys(cookies) };
    }

    if (req.method === "GET" && url.pathname === "/signed-out") {
      finish(res, 200, signedOutPage(), { contentType: "text/html; charset=utf-8", origin });
      return { accountId: null, status: 200, cookieNames: Object.keys(readCookies(req.headers.cookie)) };
    }

    if (req.method === "GET" && url.pathname === "/api/auth/session") {
      if (rejectOrigin(req, res, CHATGPT_ORIGIN)) {
        return { accountId: null, status: 403, cookieNames: Object.keys(readCookies(req.headers.cookie)) };
      }
      const { cookies, session } = chatAccount(req);
      if (!session) {
        finish(res, 401, { error: "signed_out" }, { origin });
        return { accountId: null, status: 401, cookieNames: Object.keys(cookies) };
      }
      const accessToken = jwt({
        sub: session.loginId,
        "https://api.openai.com/auth": { chatgpt_account_id: session.workspaceId },
      });
      finish(res, 200, { accessToken, user: { id: session.loginId } }, { origin });
      return { accountId: session.accountId, status: 200, cookieNames: Object.keys(cookies) };
    }

    if (
      req.method === "GET" &&
      (url.pathname === "/backend-api/codex/usage" || url.pathname === "/backend-api/wham/usage")
    ) {
      if (rejectOrigin(req, res, CHATGPT_ORIGIN)) {
        return { accountId: null, status: 403, cookieNames: Object.keys(readCookies(req.headers.cookie)) };
      }
      const { cookies, session } = chatAccount(req);
      if (!session) {
        finish(res, 401, { error: "signed_out" }, { origin });
        return { accountId: null, status: 401, cookieNames: Object.keys(cookies) };
      }
      finish(res, 200, chatGptUsage(session.profile), { origin });
      return { accountId: session.accountId, status: 200, cookieNames: Object.keys(cookies) };
    }

    finish(res, 404, { error: "not_found" }, { origin });
    return { accountId: null, status: 404, cookieNames: Object.keys(readCookies(req.headers.cookie)) };
  }

  const server = https.createServer(tls, (req, res) => {
    const host = (req.headers.host ?? "").replace(/:\d+$/, "");
    const url = new URL(req.url ?? "/", `https://${host || "cursor.com"}`);
    let result;
    try {
      if (host === "chatgpt.com") result = handleChatGpt(req, res, url);
      else if (host === "cursor.com") result = handleCursor(req, res, url);
      else {
        finish(res, 404, { error: "unknown_host" });
        result = { accountId: null, status: 404, cookieNames: [] };
      }
    } catch (error) {
      if (!res.headersSent) finish(res, 500, { error: "stand_in_error" });
      result = { accountId: null, status: 500, cookieNames: [] };
      result.error = error instanceof Error ? error.message : String(error);
    }
    if (req.method === "OPTIONS") return;
    remember({
      host,
      method: req.method,
      path: url.pathname,
      tagged: url.searchParams.has("ai-limits-read"),
      origin: typeof req.headers.origin === "string" ? req.headers.origin : "",
      secFetchSite: req.headers["sec-fetch-site"] ?? "",
      ...cookieFlags(typeof req.headers.cookie === "string" ? req.headers.cookie : ""),
      accountId: result?.accountId ?? null,
      status: result?.status ?? res.statusCode,
    });
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Stand-in did not bind");

  return {
    port: address.port,
    directory,
    requests() {
      return requests.map((entry) => ({ ...entry }));
    },
    clearRequests() {
      requests.length = 0;
    },
    accountFor(token) {
      const session = sessions.get(token);
      if (!session) return undefined;
      return { accountId: session.accountId, revoked: session.revoked, kind: session.kind };
    },
    reset() {
      sessions.clear();
      requests.length = 0;
      nextCursor = 0;
      nextChat = 0;
      nextDevice = 0;
    },
    async close() {
      await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
      fs.rmSync(directory, { recursive: true, force: true });
    },
  };
}
