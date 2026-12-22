# Extension tests

AI Limits has three test tiers for the extension itself. This directory is
Tier 1. Tiers 2 and 3 are out of scope here.

| Tier | What it drives | Where it runs |
| --- | --- | --- |
| 1 | The built extension against the Cursor stand-in: background worker, declarativeNetRequest rules, the `cookies` API, and the permission prompt. The add-account-guide scenario also drives the ChatGPT stand-in. | This suite, `pnpm test:extension`. CI runs it next to the real-browser suite. |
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
window manager is running. The harness starts Openbox, screenshots the
browser window, and clicks only when OCR reads the Allow label beside
Deny on the permission dialog that names the host the scenario is
granting, `cursor.com` or `chatgpt.com`. A dialog for any other host is
left unclicked.
That needs `xvfb`, `xauth`, `xdotool`, `openbox`, `imagemagick`, and
`tesseract` (`tesseract-ocr`). A machine without a display runs
`xvfb-run --auto-servernum pnpm test:extension`.
`AI_LIMITS_EXTENSION_HEADLESS=1` forces headless; the prompt then cannot be
accepted.

If `playwright-core` is missing, Chromium cannot launch, or `DISPLAY` is
missing and headless was not requested, `pnpm test:extension` prints that the
browser suite was skipped and exits 0. `pnpm test:run` and `pnpm verify` stay
unchanged. CI installs Chromium before this suite, and a missing browser on CI
still fails.

```bash
pnpm test:extension
pnpm test:extension --only first-connect
pnpm test:extension --only still-signed-in
```

`--only` takes `first-connect`, `add-account`, `replay`, `log-out`,
`still-signed-in`, `add-account-guide`, or `refresh-confirmation`. The first
four are one story, so naming one of them runs from the start through that
scenario. `still-signed-in`, `add-account-guide`, and `refresh-confirmation`
run on their own.

A failing scenario writes `artifacts/extension/<scenario>.png`.

## What the scenarios cover

1. **first-connect.** Sign in on the cursor.com stand-in, connect Cursor from
   the side panel, accept the permission prompt, and read usage.
2. **add-account.** Add a second account: the extension parks the first
   sign-in (HttpOnly auth cookie only; bot-protection cookies stay in the
   browser and are not saved), signs the browser out locally, and the new
   sign-in completes the guide.
3. **replay.** Refresh the parked account. The suite reads the session
   declarativeNetRequest rule while the refresh runs. The stand-in sees a
   service-worker usage read whose cookie header is the saved auth cookie
   plus the bot cookie, not the browser's page cookie. A usage read with no
   Origin and only the saved cookie is rejected, so skipping the rule does
   not pass. An open cursor.com tab is left up during that refresh. The
   saved account's tagged page read hits the four dashboard endpoints as
   that account, and the tab's own untagged dashboard request stays the
   browser's account. A log line that a rule was skipped fails the run.
   The browser stays signed in as the other account.
4. **log-out.** Log out on the site. The stand-in revokes every session tied
   to that browser's bot-protection cookie, so the saved sign-in ends and the
   card says so.
5. **still-signed-in.** An open cursor.com tab is still signed in after the
   auth cookie is removed. Add account says so instead of waiting for a new
   sign-in.
6. **add-account-guide.** A fresh profile for Cursor, then one for ChatGPT.
   Each connects the first account, then walks the three visible steps:
   Allow, sign in to the other account (the saved account shows as a done
   line), and Done. Done lists both saved accounts and prefills the new
   account's name with its plan. The name is saved and shows on Overview.
7. **refresh-confirmation.** Connect Cursor, then refresh globally and from
   the expanded card. A successful refresh must announce `Updated 1 provider.`
   and must not show the confirmation warning. A rejected refresh message
   must still show that warning.

The stand-ins are a real HTTPS server. Usage endpoints reject a website
Origin other than the site itself or the extension. A cursor usage read
with no Origin is accepted for the live browser jar, which includes the
page cookie, and for the saved-session header, which is the auth cookie
plus the bot cookie. The saved cookie on its own is rejected. The
scenarios drive cursor.com. `add-account-guide` also drives the
chatgpt.com stand-in through the Add account guide. Nothing here contacts the real
sites or uses a real cookie.

## Layout

- `run.mjs` builds the extension, starts the stand-ins, launches Chromium
  with `--load-extension`, `--host-resolver-rules`, `--ignore-certificate-errors`,
  and `--no-proxy-server`, and runs the scenarios.
- `stand-in.mjs` is the cursor.com and chatgpt.com server. Cookies are
  synthetic. `cursor_page` is how an open tab stays signed in after the
  HttpOnly auth cookie is removed; the extension does not treat it as a
  sign-in.
