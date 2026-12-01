# Extension tests

AI Limits has three test tiers for the extension itself. This directory is
Tier 1. Tiers 2 and 3 are out of scope here.

| Tier | What it drives | Where it runs |
| --- | --- | --- |
| 1 | The built extension: background worker, declarativeNetRequest rules, the `cookies` API, and the permission prompt. Local HTTPS stand-ins stand in for cursor.com and chatgpt.com. | This suite, `pnpm test:extension`. CI runs it next to the real-browser suite. |
| 2 | A live browser profile signed in to the real sites. | Not this suite. It needs a person and a real account. |
| 3 | Cloud computers. | A separate research task, not this suite. |

The Vitest suite (`pnpm test` / `pnpm test:run`) and the real-browser suite
(`pnpm test:browser`) do not load the extension. Tier 1 does.

## Running

Chromium has to be installed once. Branded Chrome rejects `--load-extension`;
use Playwright's Chromium or Chrome for Testing.

```bash
pnpm exec playwright-core install chromium
pnpm test:extension
```

`AI_LIMITS_CHROME_PATH` points at another Chrome for Testing binary when the
Playwright one is not installed.

The permission prompt is a native dialog, so the browser opens headed and the
harness clicks Allow. On macOS that click needs assistive access for the
process that runs the suite. On Linux the dialog ignores a click until a
window manager is running, and the focused button is Deny, so the harness
starts Openbox and clicks the button to the right of that blue button. That
needs `xvfb`, `xauth`, `xdotool`, `openbox`, and `imagemagick`. A machine
without a display runs `xvfb-run --auto-servernum pnpm test:extension`.
`AI_LIMITS_EXTENSION_HEADLESS=1` forces headless; the prompt then cannot be
accepted.

```bash
pnpm test:extension
pnpm test:extension --only first-connect
pnpm test:extension --only still-signed-in
```

`--only` takes `first-connect`, `add-account`, `replay`, `log-out`, or
`still-signed-in`. The first four are one story, so naming one of them runs
from the start through that scenario. `still-signed-in` runs on its own.

A failing scenario writes `artifacts/extension/<scenario>.png`.

## What the five scenarios cover

1. **first-connect.** Sign in on the cursor.com stand-in, connect Cursor from
   the side panel, accept the permission prompt, and read usage.
2. **add-account.** Add a second account: the extension parks the first
   sign-in (HttpOnly auth cookie only; bot-protection cookies stay in the
   browser and are not saved), signs the browser out locally, and the new
   sign-in completes the guide.
3. **replay.** Refresh the parked account. The stand-in sees that account's
   cookie on the usage request while the browser is still signed in as the
   other account.
4. **log-out.** Log out on the site. The stand-in revokes every session tied
   to that browser's bot-protection cookie, so the saved sign-in ends and the
   card says so.
5. **still-signed-in.** An open cursor.com tab is still signed in after the
   auth cookie is removed. Add account says so instead of waiting for a new
   sign-in.

The stand-ins are a real HTTPS server. Usage endpoints reject a website
Origin other than the site itself or the extension. Nothing here contacts
the real sites or uses a real cookie.

## Layout

- `run.mjs` builds the extension, starts the stand-ins, launches Chromium
  with `--load-extension`, `--host-resolver-rules`, `--ignore-certificate-errors`,
  and `--no-proxy-server`, and runs the scenarios.
- `stand-in.mjs` is the cursor.com and chatgpt.com server. Cookies are
  synthetic. `cursor_page` is how an open tab stays signed in after the
  HttpOnly auth cookie is removed; the extension does not treat it as a
  sign-in.
