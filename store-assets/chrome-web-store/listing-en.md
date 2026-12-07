# Chrome Web Store listing

This document describes AI Limits version 0.7.0. It is the complete
Chrome Web Store submission pack, including the paste-ready listing copy
and the reviewer reference material. It is not a claim that any provider
has approved the extension.

## Store configuration

- Category: Productivity
- Primary language: English
- Mature content: No
- Distribution: Public, all regions
- Pricing: Free
- Homepage: https://get-ai-limits.com/
- Privacy policy: https://get-ai-limits.com/privacy/
- Support: https://get-ai-limits.com/support/
- Remote hosted code: No

## Artwork inventory and upload order

All artwork is generated from the production side-panel UI with deterministic,
representative fixture data. Upload the files in this order:

1. `store-assets/chrome-web-store/screenshot-overview-1280x800.png` — product
   overview screenshot, 1280×800.
2. `store-assets/chrome-web-store/screenshot-pacing-1280x800.png` — quota,
   timing, and pace screenshot, 1280×800.
3. `store-assets/chrome-web-store/screenshot-history-1280x800.png` — dedicated
   local quota-History screen, 1280×800.
4. `store-assets/chrome-web-store/screenshot-privacy-1280x800.png` — Settings
   and local-data controls screenshot, 1280×800.
5. `store-assets/chrome-web-store/small-promo-440x280.png` — small promotional
   tile, 440×280; upload it to the small promotional tile slot rather than the
   screenshot carousel.

Regeneration and validation instructions are in
[`store-assets/README.md`](../README.md).

## Single purpose

AI Limits gives a user one Chrome side panel for viewing current subscription
usage as Used or Left, reset timing, pace, and local quota-history
graphs across twenty-four supported services. Browser-session services use an account
already signed in within the user's browser profile; API-key services use a key
the user connects through guided setup.

## Short description

Track subscription usage, resets, pace, and local history for your connected AI providers in one Chrome side panel.

## Detailed description

<!-- This store field is plain text: paste everything below this line, up to the next heading. -->

Stop guessing how much of your AI plan is left. AI Limits shows the usage limits of your AI subscriptions and API accounts in one Chrome side panel: what's left, when it resets, and whether you're on pace, before you hit a limit in the middle of your work.

WHY AI LIMITS
• Every plan in one panel: chat subscriptions, coding assistants, API credit balances, and self-hosted gateways side by side, instead of scattered across account pages.
• Used or Left: flip every meter to the view that makes sense to you, and see the plan name where the service reports it.
• Reset countdowns: see when each usage window refills, where the service reports a reset time, so you know whether to wait, slow down, or switch tools.
• Pace: for quota windows with a reliable reset time plus either a start time or window duration, a pace signal compares quota consumed with elapsed time, so you see early if you'll run out before the reset.
• History: open any quota window to see how usage climbed and reset, with up to 30 days kept on your device. Prepaid balances are charted too, with top-ups marked.
• Your layout: drag providers into the order you want, or hide one without disconnecting it. Hidden providers stay connected and keep refreshing.
• Several accounts of one service: where a service allows it, each account has its own card, history, and name. A self-hosted API gateway is its own site in Add provider, not an Add account label. A short Add account guide walks you through a second browser sign-in; API accounts each get their own key. Every saved account keeps refreshing, whichever account the browser is signed in to. For one service, extra usage and per-model detail refresh while that service's tab is open. Without one they can be missing or out of date: earlier weekly values stop at the weekly reset, and older detail expires. AI Limits does not switch the browser's account for you. If that account's refresh finds the browser signed out or signed in to another account, and you have another account of the same service, Manage offers Sign in to this account again. The card and its history stay.
• Overview groups accounts by service. Pin an account to keep it at the top. A plan whose every usage pool is at its limit, with no extra credits or spend left, stays visible and dimmed. A pool read earlier than the card shows its own age.
• Open a service's page for its accounts, with a link you can return to. Manage on an account holds that account's actions. Settings is shorter, and each account's actions are in Manage. Add provider can search by name.
• When a saved sign-in has ended, Manage shows how many times in the last 30 days. The panel shows only the count. Those timestamps stay on your device, are cleared with the account or with Delete all local data, and are never sent.
• Automatic refresh about every 15 minutes in the background for most services, even with the panel closed.
• English and Simplified Chinese. The panel follows Chrome's language or can be pinned in Settings.

24 SUPPORTED SERVICES
AI Limits supports 24 AI services: chat and coding subscriptions, API platforms with credits or balances, and self-hosted API gateways. Connect only the ones you use; every connection is opt-in and only gets the Chrome access you approve for it. Subscription services use the account you're already signed in to in Chrome, while API services use a key you provide through a guided setup.

See every supported service and what AI Limits shows for it:
https://get-ai-limits.com/providers/

PRIVATE BY DESIGN
• Stored locally: your usage history stays on your device and is never sent to the developer or anyone else. Requests go only to the services you connect and the sign-in services they use.
• AI Limits uses your sign-in session or API key only to fetch plan, usage, and balance data, and keeps only what it needs to show your limits. It never reads your prompts or conversations.
• No ads, no AI Limits account to create, no analytics or telemetry.
• Free and open source under the MIT license: https://get-ai-limits.com/source/

Questions, bugs, or a service you'd like supported: https://get-ai-limits.com/support/

WHAT'S NEW IN 0.7.0
• Several accounts of one service, each with its own card, history, and saved sign-in where the service supports it.
• A step-by-step Add account guide for a second browser sign-in. Every saved account keeps refreshing, whichever account the browser is signed in to.
• If that account's refresh finds the browser signed out or signed in to another account, and you have another account of the same service, Manage offers Sign in to this account again. The card and its history stay.
• Overview groups accounts by service, with accounts you can pin, used-up plans dimmed, and an earlier pool's own age.
• A page per service, with a return link, Manage on each account, shorter Settings, and search when adding a service.
• When a saved sign-in has ended, a local count of how many times in the last 30 days. Only the count is shown. Nothing from it is sent.

AI Limits is an independent project by TiantianFlow. It is not affiliated with, endorsed by, or authorized by any of the connected service providers, their parent companies, or their affiliates.

## Permission justifications

### Required permissions

- `storage`: saves display, language, and refresh preferences, provider order and
  Overview visibility, provider access state,
  normalized quota/counter/balance snapshots, up to 30 days of typed
  per-instance History, sanitized refresh status, and for ChatGPT and Cursor a
  SHA-256 hash of each connected login's user ID (for ChatGPT, with the
  workspace ID) plus that login's email, kept only as the account's default
  name in the panel, plus the timestamps of each time that account's saved
  sign-in ended in the last 30 days (the panel shows only the count; they are
  cleared with the account or with Delete all local data and never sent), in
  `chrome.storage.local`. It also holds temporary Kimi, Cursor, Grok, and Gumloop
  tab-cleanup lease metadata in `chrome.storage.session`, plus the Kimi refresh
  tokens (current and the one read from the page) and latest Kimi access token,
  and the Gumloop refresh token, latest ID token, user ID, and Firebase web API
  key, which the browser clears when it exits. Otherwise,
  browser-session cookies and access credentials are not stored, except
  Cursor and ChatGPT sign-ins saved once the optional `cookies` permission
  is granted (requested only when adding a second account; see `cookies`).
  After that grant, each such account is saved when it is added or first
  read, including when it is the only connection. After validation, each user-created provider API
  key is persisted in a separate `chrome.storage.local` credential record whose
  Chrome storage access level is restricted to trusted extension contexts. It
  is not OS-keychain encrypted and may be inspectable from an
  unlocked Chrome profile, extension DevTools, or profile files.
- `alarms`: schedules the approximately 15-minute refresh cycle only while
  automatic refresh is enabled and at least one provider is connected.
- `sidePanel`: displays the extension's only application interface in Chrome's
  side panel.
- `declarativeNetRequestWithHostAccess`: removes the `Origin` header from the
  extension's own POST to `https://app.warp.dev/graphql/v2?op=GetRequestLimitInfo`,
  because Warp's server refuses requests that carry an extension origin. The
  single session rule matches only that URL, only requests from this
  extension's service worker, and acts only after the user grants the optional
  `https://app.warp.dev/*` host permission. When a Cursor or ChatGPT
  connection has a saved sign-in (see `cookies` below), a second kind of session
  rule sets the Cookie header of the extension's own background request to
  that site to the saved sign-in of the connection being read, and drops any
  cookie the site sends back. The request is sent without the browser's own
  cookies. Each rule exists only while that one request runs, matches only
  `cursor.com` or `chatgpt.com` requests from this extension's service worker
  outside any tab, and never touches the browser's own sign-in. For a saved
  Cursor account's Grok Bot, extra-credit and usage-detail values, one rule
  per tagged request instead matches only requests in one open cursor.com tab
  whose URL carries a one-time marker that the extension's bundled read adds
  (see `scripting`),
  sets their Cookie header to that account's saved sign-in, drops any cookie
  returned, and is removed when the read ends. The page's own requests never
  match. No other request is changed.

### Optional host permissions

These origins are requested one provider at a time after the user clicks
**Connect**. None is required at installation.

- `https://chatgpt.com/*`: reads the signed-in user's ChatGPT session and usage
  responses.
- `https://claude.ai/*`: reads the signed-in user's Claude organization usage
  response.
- `https://www.kimi.com/*`: reads Kimi usage/subscription responses and supports
  the bounded interactive session-access and recovery flow. Renewing Kimi's
  access token calls Kimi's sign-in service at `auth.kimi.com` with only the
  refresh token and no cookies, and does not request an additional host
  permission. If Kimi stops accepting that request, refresh falls back to the
  page and tab paths described under `scripting` below.
- `https://cursor.com/*`: reads the signed-in user's base Cursor usage, and
  reads `/api/auth/me` to hash the signed-in user ID so several Cursor
  accounts stay separate, and keeps that reply's email on this device as the
  account's default name. The name and picture in that reply are
  discarded. It can
  also run bundled read-only code in one already-open exact-origin page to
  request Grok Bot, credit-grant, and aggregated included-usage JSON. Only
  during Connect or manual Refresh, if none is open, it may briefly open one
  inactive spending tab.
- `https://grok.com/*`: reads the signed-in user's Grok session, usage-pool,
  rate-limit, and subscription responses from an already-open grok.com page.
  During Connect or manual Refresh, if none is open, it may briefly open one
  inactive grok.com tab. This is consumer Grok on grok.com, not Cursor's Grok Bot.
- `https://www.gumloop.com/*` and `https://api.gumloop.com/*`: reads the
  Firebase sign-in entry from an already-open gumloop.com page (see `scripting`
  below), then reads the organization's remaining credits and monthly
  allotment from `api.gumloop.com` with that ID token, without cookies, the same
  requests Gumloop's own Credit Usage page sends. If the background
  request fails or Gumloop refuses it, the same reads run from inside the open gumloop.com page.
  Renewing the one-hour ID token calls Google's Firebase token service at
  `securetoken.googleapis.com`, which Gumloop's sign-in uses, with only the
  refresh token and Gumloop's public web API key and no cookies; it does not
  request an additional host permission.
- `https://admin.mistral.ai/*` and `https://console.mistral.ai/*`: read
  month-to-date usage and credits from the signed-in Mistral session.
- `https://www.perplexity.ai/*`: reads credit pools from the signed-in
  Perplexity session.
- `https://api.elevenlabs.io/*`: sends the user-created API key as the
  `xi-api-key` header only to the read-only subscription request, then
  normalizes monthly credits and supported voice limits. The extension does
  not request `https://elevenlabs.io/*`; the setup page opens as a normal page
  without extension host access.
- `https://api.deepseek.com/*`, `https://api.moonshot.ai/*`,
  `https://api.deepinfra.com/*`, `https://api.fireworks.ai/*`,
  `https://api.openai.com/*`, `https://api.groq.com/*`,
  `https://openrouter.ai/*`, `https://api.factory.ai/*`, `https://api.z.ai/*`, and `https://app.warp.dev/*`: send the selected provider's saved key only to its
  fixed read-only balance, usage, metrics, or billing endpoints. For
  OpenRouter, the extension also reads the signed-in Credits page, without the
  key, to show promotional credit grants when the signed-in account matches
  the key's account.
- `https://*/*`: optional dynamic host capability for New API, LiteLLM,
  ClawRouter, sub2api, and LLM Proxy instances. The extension never requests
  this wildcard at runtime; after URL normalization, Chrome is asked only for
  that instance's exact HTTPS origin.
- `http://localhost/*` and `http://127.0.0.1/*`: optional dynamic capability
  for local New API development. Runtime permission remains limited to the
  exact localhost origin and port entered by the user. Public HTTP origins are
  rejected.

### Optional API permissions

- `cookies`: requested only when the user adds a second Cursor or ChatGPT
  account (never for a first connection), and used only for `cursor.com` and
  `chatgpt.com`. A browser holds one sign-in per site, so AI Limits copies the
  site's sign-in cookies and saves them for the connection they belong to:
  Cursor's `WorkosCursorSessionToken`, ChatGPT's
  `__Secure-next-auth.session-token` (including numbered chunks) and
  `_account` workspace cookie, and other HttpOnly cookies on that site
  except bot protection, since a second sign-in cookie can restore the first.
  It then removes those cookies so the user can
  sign in to the next account, and opens the sign-in page. For 15 minutes
  after that, it watches only for that site's sign-in cookie, so it can read
  the new connection once the sign-in lands. Whenever a connection is read
  with the browser's own sign-in and has no saved copy yet (such as that new
  connection, or the provider's only connection), its sign-in is saved the
  same way, without signing the browser out, once that permission is granted,
  whatever the number of connections. Without the permission, no sign-in is
  saved. Dropping back to one connection keeps that account's saved copy.
  Saved sign-ins are kept in a
  `chrome.storage.local` record restricted to trusted extension contexts. They
  are sent only to the site they came from, as described under
  `declarativeNetRequestWithHostAccess`. They are deleted with their connection, on Delete all
  local data, or when this permission is removed, and the permission is given
  back when no Cursor or ChatGPT connection remains. It also reads that
  site's bot-protection cookies (Cloudflare `__cf_bm`, `cf_clearance`,
  `_cfuvid`, `__cflb`; ChatGPT `oai-did`) to send alongside a saved sign-in;
  those are not saved. For a saved Cursor account, Grok Bot, extra-credit
  and usage-detail values are read through an already-open cursor.com tab
  (see `scripting`). Without one they can be missing or out of date: earlier
  Grok Bot values stop at the weekly reset, and older usage detail expires.
- `scripting`: requested with Kimi, Cursor, Grok, or Gumloop access. For Kimi, it reads only
  the exact `access_token` and `refresh_token` browser-storage entries from an already-open or
  recovery-created matching Kimi page. If a credential is missing or rejected,
  interactive recovery may create one inactive Kimi homepage tab. Recovery
  waits until Kimi's client app has mounted, stops waiting for a credential
  after 30 seconds, and attempts best-effort cleanup of only its owned tab;
  shutdown or browser API errors can delay or
  prevent cleanup. For Cursor, refresh can run a bundled exact-origin function
  in one already-open `cursor.com` page. If none is open, only Connect or
  manual Refresh may create one inactive
  `https://cursor.com/dashboard/spending` tab, wait up to 10 seconds, and close
  only the tab it created. It never activates a tab and never closes a tab the
  user opened. That function sends POST requests with the fixed `{}` body only
  to the Grok Bot, credit-grant, and aggregated-usage dashboard endpoints,
  returns only their JSON, and does not inspect rendered content, browser
  storage, or cookie values directly. Chrome attaches the signed-in Cursor
  cookies to those same-origin requests. Scheduled refresh may inject into an
  already-open cursor.com tab and never opens a new one. During Add account
  for a second Cursor account, a second bundled function asks up to three
  open cursor.com tabs whether they are still signed in, by requesting
  `/api/auth/me` and returning only whether it names a signed-in account.
  For a saved Cursor account the browser is not signed in to, a third bundled
  function runs in one already-open cursor.com tab (never a new one): it
  requests `/api/auth/me` and the same three dashboard endpoints with a
  one-time marker in each URL, which the `declarativeNetRequestWithHostAccess`
  rule uses to give only those requests that account's saved sign-in. It
  returns the identity's `sub` (hashed to check the account, never stored)
  and the three JSON answers. For Grok, Connect or manual Refresh can run a
  bundled exact-origin function in one already-open `grok.com` page. If none is
  open, that interactive path may create one inactive `https://grok.com/` tab,
  wait up to 10 seconds, and close only the tab it created. It never activates
  a tab and never closes a tab the user opened. That function sends the
  signed-in session, usage-pool, subscription, and chat-mode rate-limit
  requests and returns only those responses. It does not inspect rendered
  content, browser storage, or cookie values directly. Chrome attaches the
  signed-in Grok cookies to those same-origin requests. Scheduled refresh may
  inject into an already-open grok.com tab and never opens a new one. For
  Gumloop, refresh runs a bundled exact-origin function in an already-open
  `gumloop.com` page that reads only the Firebase sign-in entry (ID token and
  expiry, refresh token, web API key, user ID) from the page's
  `firebaseLocalStorageDb` IndexedDB database, and, only if the background
  request fails or Gumloop refuses it, a second function that sends the same three read-only
  GET requests from the page and returns only their status codes and JSON. If
  no gumloop.com page is open and no session is held, only Connect or manual
  Refresh may create one inactive
  `https://www.gumloop.com/settings/profile/general` tab, wait up to 15
  seconds, and close only the tab it created. Scheduled refresh may read an
  already-open gumloop.com tab and never opens a new one.

The manifest does not request the broad `tabs` permission. Scheduled refresh
does not create or activate provider tabs. Grok scheduled refresh may inject
into an already-open grok.com tab; Kimi scheduled refresh may read
`access_token`/`refresh_token` from an already-open Kimi tab; Cursor scheduled
refresh may inject into an already-open cursor.com tab; Gumloop scheduled
refresh may read the sign-in entry from an already-open gumloop.com tab.

## Data-disclosure answers

- **Authentication information:** Yes. This includes provider API keys that
  the user creates and AI Limits saves locally after successful
  validation. Browser-session JSON, cookies, and access credentials for the
  other providers, and the openrouter.ai session cookies Chrome attaches to
  OpenRouter's promotional-credit page read, are handled only for the selected
  collection sequence and are not persisted. The exception is Kimi: its
  refresh tokens (current and the one read from the page) and latest access
  token are held in memory-backed
  `chrome.storage.session` across scheduled refreshes until the browser exits,
  Kimi rejects the refresh token, a Kimi page shows a sign-out, or the user removes Kimi
  access or deletes all local data.
  The refresh token is sent only to Kimi's sign-in service at `auth.kimi.com`.
  Once the optional `cookies` permission is granted (requested only when the
  user adds a second Cursor or ChatGPT account), each such connection's
  sign-in cookies are saved, including when it is the only connection, in a
  trusted-context `chrome.storage.local` record (see `cookies` above). It is
  sent only to that same site and deleted with its connection.
  Gumloop is handled the same way: its refresh token, latest ID token, user ID,
  and Firebase web API key are held in memory-backed `chrome.storage.session`
  until the browser exits, the token service rejects the refresh token, a
  gumloop.com page shows a sign-out, or the user removes Gumloop access or
  deletes all local data. The Gumloop refresh token is sent only to Google's
  Firebase token service at `securetoken.googleapis.com`, and the ID token only
  to `api.gumloop.com`. A Gumloop organization ID is request-local and not
  persisted.
  API keys are stored in the separate
  trusted-context credential record, sent only to the selected provider API,
  and never sent to the developer.
- **Website content:** Yes. AI Limits handles private provider session, usage,
  subscription, and organization-response JSON plus Kimi's exact
  `access_token` and `refresh_token` browser-storage entries and Cursor's page-context
  dashboard JSON responses (Grok Bot, credit-grant, and aggregated included
  usage), plus Grok page-origin session, usage-pool, subscription, and
  rate-limit responses, plus Gumloop's Firebase sign-in entry and its project,
  credits, and subscription JSON, plus the promotional credit pools in OpenRouter's
  signed-in Credits page server-component payload. It does not read rendered page text, prompts,
  conversations, or generated responses.
- **Account identifiers and personally identifiable information:** Yes,
  narrowly handled. A ChatGPT account identifier derived from the access
  credential, a Claude organization UUID/capabilities, and the OpenRouter
  signed-in user ID and key creator ID (compared to confirm the same account),
  and the Gumloop organization ID (used only to build its credit paths) are
  request-local and not persisted. The Gumloop user ID is held with its session
  in memory-backed `chrome.storage.session` until the browser exits and is not
  written to persistent storage. A Claude organization name may be normalized and stored as the
  visible plan label. Email-shaped account labels from other providers are discarded, and current
  adapters do not query the Claude email endpoint. To keep several ChatGPT or
  Cursor accounts apart, the extension stores only a SHA-256 hash of each
  login's stable user ID (for ChatGPT, with the workspace ID); it reads Cursor's user ID from `/api/auth/me` and
  keeps that reply's email, and the ChatGPT session email, on this device as the account's default name. The name and picture in those replies are discarded and not stored. The email is not sent anywhere and is deleted with the account or with Delete all local data. For a ChatGPT or Cursor account the same record stores the timestamps of each time its saved sign-in ended in the last 30 days; the panel shows only the count. Those timestamps are not sent anywhere and are cleared with the account or with Delete all local data.
- **Financial and payment information:** Yes, limited to provider-reported
  usage-credit balances, extra-usage amounts or limits, and on-demand spend
  values/limits included in a usage response. These normalized counters and
  balances may be retained in local per-instance History. Payment cards, bank
  details, raw provider responses, and transaction histories are not accessed
  or retained.
- **Web history:** Yes, narrowly and conservatively classified. During Kimi
  collection, AI Limits may check for an already-open tab matching the exact
  Kimi origin. During Cursor collection, it may check for one already-open tab
  matching the exact Cursor origin. During Grok collection, it
  may check for one already-open tab matching the exact Grok origin. During
  Gumloop collection, it may check for already-open tabs matching the exact
  Gumloop origin. This
  reveals only whether that fixed provider-origin tab is currently open, is
  used locally for the requested provider operation, and is never retained,
  transmitted, or assembled into a list of visited pages. AI Limits does not
  query arbitrary page URLs, titles, or Chrome browsing history.
- **User activity:** No clicks, keystrokes, pointer movement, scrolling, or
  general browsing activity is monitored.
- **Health information, personal communications, and location:** No.
- **Sale or unrelated sharing:** No. Data is not sold and is not sent to the
  developer, advertisers, data brokers, or unrelated third parties.
- **Analytics, advertising, telemetry, or remote backend:** None.
- **Retention and controls:** Successful normalized quota, counter/spend, and
  balance observations are retained per instance in the local Chrome profile
  for up to 30 days; History graphs quota metrics and the balance of balance-first
  providers, while counter or spend observations and other balances remain
  stored but ungraphed. Retention is subject to a 1,024-observation
  per-instance safety cap. Within that cap, observations from the newest 48 hours stay at collection resolution;
  older retained History keeps the latest value in each UTC hour. Disconnect
  removes that instance's key/configuration/usage/History before best-effort
  permission cleanup; **Delete all local data** removes every instance even if
  a permission cannot be revoked. External permission removal instead retains
  instance data and saved keys but marks affected instances permission-required.
  Extension uninstall or browser-storage clearing removes the local records.
  Users can disable automatic refresh at any time. A rejected API key stops
  that instance's scheduled requests while stale normalized usage and History
  remain until replacement or deletion.
- **Use limitation:** Data is used only to provide the usage dashboard, refresh
  health, permission lifecycle, and user-requested settings. It is not used for
  advertising, credit decisions, or purposes unrelated to the single purpose.

The full policy is in [PRIVACY.md](../../PRIVACY.md).

## Reviewer prerequisites

- Chrome 116 or newer.
- The validated `ai-limits-0.7.0-chrome.zip` upload artifact.
- Reviewer-owned test accounts signed in to the desired browser-session
  provider sites in the same Chrome profile, plus temporary reviewer-created
  keys for each API-key provider under test. ElevenLabs should use
  **User → Read**. No credentials or provider accounts are embedded or supplied
  by the extension.
- Network access to the provider origins. Private endpoint behavior and account
  entitlements can affect which usage windows appear.
- After the repository is public and before Chrome Web Store submission, verify
  the homepage, privacy policy, and support URLs are reachable in a signed-out
  browser.

## Twenty-four-provider test flow

1. Install the submitted build, or extract the ZIP and load its root as an
   unpacked extension. Pin AI Limits if desired, select its toolbar action, and
   confirm First Run opens with twenty-four opt-in provider rows and no prefilled usage.
2. **ChatGPT:** sign in at `chatgpt.com`, click **Connect** on ChatGPT, approve
   only the ChatGPT origin, and confirm a plan plus available quota windows or
   credits appears. Use the card's **Refresh** action once.
3. **Claude:** sign in at `claude.ai`, click **Connect** on Claude, approve only
   the Claude origin, and confirm organization plan and available usage windows
   or extra-usage credits appears. Use the card's **Refresh** action once.
4. **Kimi:** sign in at `www.kimi.com`, click **Connect** on Kimi, approve the
   Kimi origin plus `scripting`, and confirm available usage and
   subscription data appears. If session recovery is required during an
   interactive refresh, an inactive Kimi tab may appear. Confirm recovery waits
   for the Kimi page to finish loading, stops waiting for a credential after
   30 seconds, and attempts best-effort cleanup;
   do not treat delayed cleanup during shutdown or browser API errors as a
   guarantee violation.
5. **Cursor:** sign in at `cursor.com`. You do **not** need to leave a Cursor
   tab open. Click **Connect** on Cursor and approve the Cursor origin plus
   `scripting`. Confirm monthly Cursor-model and Other-model limits plus weekly
   Grok Bot usage may appear, along with a detail view of included usage grouped
   into Cursor Models and Other Models (input, output, cost, and provider
   totals). If no `cursor.com` tab was already open, one inactive
   `https://cursor.com/dashboard/spending` tab may appear, be read, and close;
   confirm it is never activated and that no tab the reviewer opened is closed.
   Use the card's **Refresh** action once with a Cursor tab already open and
   confirm the existing tab is reused rather than a second tab being created.
   Then close all Cursor tabs and start a **scheduled** cycle (or wait for
   automatic refresh): base monthly/on-demand usage should remain available,
   and no Cursor tab should open. Previously
   collected Grok Bot values may remain visible as earlier page values until
   Grok Bot's weekly reset. Usage-detail values can expire on their own cycle.
   A previously read extra-credit balance is carried until a new page read
   replaces it. Without a tab these values may be missing or out of date. The
   card should explain why they were not refreshed.
   **Second account (optional `cookies`):** with a second reviewer-owned
   Cursor account, open **Add provider** and choose **Add account** next to
   Cursor. A step-by-step guide opens: read step 1, choose **Allow and continue**,
   approve `cookies`, and confirm the browser is signed
   out of cursor.com and a sign-in tab opens. Sign in to the second account
   there and confirm a second card appears with its own usage, while the first
   card keeps refreshing its usage. That healthy first card does not offer
   **Sign in to this account again**: the action appears only after that
   account's refresh finds the browser signed out or signed in to another
   account, while another account of the same service is connected. This
   healthy flow does not produce it. Choosing it keeps that card and its
   history. (For a Cursor card the browser is not
   signed in to, Grok Bot, extra-credit and usage-detail values refresh while
   a cursor.com tab is open. Without one they can be missing or out of date:
   earlier Grok Bot values stop at the weekly reset, and older usage detail
   expires.) Disconnect one card and confirm the other stays;
   disconnect both and confirm `cookies` is no longer granted. The same flow
   applies to ChatGPT.
6. **Grok:** sign in at `grok.com`. You do **not** have to pre-open a Grok
   tab. Click **Connect** on Grok, approve the Grok origin plus `scripting`,
   and confirm a SuperGrok-family or Free plan plus the reported usage pool
   appears. If no `grok.com` tab was already open, one inactive
   `https://grok.com/` tab may appear, be read, and close; confirm it is never
   activated and that no tab the reviewer opened is closed. Use the card's
   **Refresh** action once with a grok.com tab already open and confirm the
   existing tab is reused rather than a second tab being created. Then close
   all grok.com tabs and start a **scheduled** cycle (or wait for automatic
   refresh): no Grok tab should open. Reopen grok.com and confirm scheduled or
   manual refresh can update usage from that existing tab.
7. **Mistral:** sign in at `admin.mistral.ai`, click **Connect** on Mistral,
   approve only the Mistral origins, and confirm month-to-date spend and any
   available credits. Record whether the service accepts the request without an
   `X-CSRFTOKEN` header.
8. **Perplexity:** sign in at `www.perplexity.ai`, click **Connect** on
   Perplexity, approve only that origin, and confirm recurring, purchased, and
   promotional credit pools.
9. **ElevenLabs:** click **Connect ElevenLabs** while signed out if practical.
   Sign in, use **Open API keys page** in the still-open guide, create a key
   named **AI Limits** with **User → Read** and no generation/write scopes,
   paste it, then select **Validate & connect** and approve only
   `https://api.elevenlabs.io/*`. Confirm the plan, monthly credits, and
   available voice limits. Close all ElevenLabs tabs and refresh again; no tab
   should open. If possible, revoke the key at ElevenLabs and confirm AI Limits
   stops scheduled attempts, preserves stale data, and offers **Replace key**.
10. **New API:** click **Connect New API** twice, use two nonpersonal labels, and
   connect two reviewer-controlled keys for the same origin (a site URL or a
   `/v1/messages` URL is accepted). Confirm onboarding normalizes each URL,
   Chrome asks only for that exact origin, both independent cards appear, and
   each shows its own capped quota or unlimited-key absolute usage. Refresh and
   replace one without changing the other. Confirm no provider tab opens.
   Disconnect one and confirm the sibling plus shared grant remain; disconnect
   the final owner and confirm permission cleanup. Reconnect both, remove the
   origin permission externally, and confirm both become permission-required
   while nonsecret configuration, normalized usage, refresh state, and History
   remain. Account wallet, subscriptions, admin data, and other keys remain out
   of scope.
11. **LiteLLM:** connect a reviewer-controlled instance and virtual key. Confirm
   `/key/info` spend appears, with a budget quota only when `max_budget` is
   reported, and no user/team follow-up requests occur.
12. **ClawRouter:** connect a reviewer-controlled instance and policy key.
    Confirm monthly remaining budget appears for metered policies, otherwise
    this-month actual cost appears.
13. **sub2api:** connect a reviewer-controlled HTTPS instance and group key.
    Confirm the available key, subscription-window, balance, and optional
    rate-limit metrics reported by `/v1/usage?days=30&timezone=UTC`.
14. **LLM Proxy:** connect a reviewer-controlled instance and API key. Confirm
    the lowest remaining credential quota percent, or request/token counters
    when no remaining percent is reported.
15. **DeepSeek:** connect a temporary key, approve only
    `https://api.deepseek.com/*`, and confirm the reported account balance.
16. **Moonshot:** connect an international-platform key, approve only
    `https://api.moonshot.ai/*`, and confirm the available USD balance.
17. **DeepInfra:** connect a temporary key, approve only
    `https://api.deepinfra.com/*`, and confirm current-month spend against its
    spending limit, or the provider-reported balance when no limit is present.
18. **Fireworks:** connect a temporary key with exactly one accessible account,
    approve only `https://api.fireworks.ai/*`, and confirm rated spend over the
    last 30 days.
19. **OpenAI:** connect a temporary key, approve only
    `https://api.openai.com/*`, and confirm organization costs/completion usage
    or the legacy available-credit fallback. Note any required organization or
    project scope.
20. **GroqCloud:** connect a temporary key, approve only
    `https://api.groq.com/*`, and confirm Prometheus rates when the key has the
    required scope. A standard key returning 404 should show a scope-required
    state.
21. **OpenRouter:** connect a temporary key, approve only
    `https://openrouter.ai/*`, and confirm credit balance plus key budget when
    reported. While signed in to openrouter.ai with an active promotional
    grant, confirm Promotional credits appear; signed in to a different
    openrouter.ai account, confirm they are hidden.
22. **Droid:** connect a temporary Factory API key, approve only
    `https://api.factory.ai/*`, and confirm the 5-hour, weekly, and monthly
    Standard limits. When the account reports them, confirm Droid Core windows
    and extra-usage balance. No Factory tab should open.
23. **GLM:** connect a temporary Z.ai GLM Coding Plan API key, approve only
    `https://api.z.ai/*`, and confirm the 5-hour and weekly Coding Plan
    allowances, plus the MCP tool allowance when reported. No Z.ai tab should
    open.
24. **Warp:** connect a temporary Warp API key, approve only
    `https://app.warp.dev/*`, and confirm included credits with the reset time,
    plus the add-on credit balance when the account holds add-on credits. No
    Warp tab should open.
25. **Gumloop:** sign in at `www.gumloop.com`, click **Connect** on Gumloop,
    approve `https://www.gumloop.com/*`, `https://api.gumloop.com/*`, and
    `scripting`, and confirm monthly credits used against the allotment with
    the billing-period reset. With no gumloop.com tab open, an inactive
    Gumloop tab may appear briefly and close. Close every gumloop.com tab and
    confirm a later scheduled refresh still updates without opening a tab.
26. Use the header refresh and confirm connected providers retain their previous
   visible data while refreshing. Open a quota window's **History** action and
   confirm the dedicated screen appears, then confirm a successful refresh adds
   quota history while counter/spend samples remain ungraphed. For a
   balance-first provider such as OpenRouter, confirm **History** charts the
   balance. From a
   provider detail screen, Disconnect asks for confirmation before deleting
   credentials, configuration, usage, and history. In Settings, turn automatic
   refresh off and on, disconnect one provider after confirming the same
   deletion, then use **Delete all local data** and confirm the cards return to
   the permission-required state. For
   API-key providers, inspect extension storage after Disconnect and after
   Delete all to confirm the credential record no longer contains a key.
