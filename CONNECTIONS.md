# How AI Limits connects

Details behind the short notes in the AI Limits panel: how each service is read, what is stored, and when a tab may open. For what data AI Limits keeps, see the [privacy policy](PRIVACY.md).

## General

### Connecting

Connect asks for permission for that provider only, then attempts an authenticated read. Nothing is pre-detected, and credentials are not stored with normalized usage.

### Automatic refresh

Checks connected providers about every 15 minutes. Scheduled refresh stays non-interactive and never takes over the browser. Manual Refresh in the header updates every provider right away.

### Used-up plans

A plan stays on the Overview, dimmed, while every one of its usage pools is at its limit and no extra credits or spend are left. A pool is blocked when any of its windows is at 100%. Its bars are replaced by when the plan resets, and the plan looks normal again when a limit resets. A plan whose last refresh failed is not dimmed, so its error stays visible. Hiding a plan is only something you do yourself in Arrange.

### What 100% means

A full bar does not mean the same thing on every pool. The icon beside a pool says which:

- A lock means the bar blocks the plan. Claude's session and weekly windows share one pool, so either one at 100% uses the plan up.
- A fork means the bar is one lane. Cursor's model allowances and its Grok Bot window are separate, so one lane at 100% blocks only that lane. The plan is used up only when every lane is.
- A wallet means the bar is overflow. ChatGPT's extra credits, Grok's extra usage, and Cursor's extra credits keep the plan usable after its included pools are full.
- A pool with no icon is a side allowance, and it is not counted. Grok's rate limits are reported alongside the plan but do not decide whether it is used up.

The card's freshness is the newest read. A pool read earlier shows its own age, such as "12 min ago" or "3 h ago", beside that pool.

### Language

English and Simplified Chinese only. Other browser languages fall back to English. The browser’s own menus and the extension name stay in the browser’s language.

### Disconnecting

Disconnecting deletes that connection's saved credentials, configuration, usage, and history right away. Removing the browser's site permission can be delayed, and is skipped while another connection to the same site still needs it. Delete all local data in Settings removes everything at once; there is no cloud copy.

### Adding another account (Cursor, ChatGPT)

A browser holds one sign-in per site, so AI Limits keeps one for each Cursor or ChatGPT account. The browser asks for permission to use that service's cookies only when you add a second account, not for the first. Once that permission is granted, AI Limits saves each account's sign-in cookies (its HttpOnly cookies, except bot protection) on this device when the account is added or first read, including when it is the only connection. Without the permission, no sign-in is saved. A saved copy stays when you drop back to one account. It is sent only to that service and deleted when you disconnect that card. Don't use Log out on the service's site: it would end the saved sign-in too.

Each account on its provider page says where the last good read came from: "In this browser" when it used the browser's own sign-in, or "Saved sign-in" when it used the copy kept on this device. An account with no recorded source shows neither. The tag stays off the Overview.

When the browser is signed in to a different account, or the saved sign-in is missing or has ended, Manage offers **Sign in to this account again** with that reason in one line. The same action as the old Reconnect: it keeps the card and its history, and signs this account in again. It is a labelled button, not the Refresh icon. Log out on the site ends the saved copy, so the next read needs that sign-in again.

When adding an account stops:

- Permission declined: nothing changed. Allow the permission and try again.
- Current sign-in not saved: nothing changed. Try again, or sign in to the service again first.
- Sign-in page did not open: use Open sign-in in the guide.
- Same account: sign in with a different account. With Google, choose Use another account.
- A tab is still signed in: reload that tab, then try again. Don't use Log out there.

## Services

### ChatGPT

Reads usage from your signed-in browser session, stores normalized usage locally, and refreshes about every 15 minutes. The panel names the account with the login email from that session, unless you set your own name. The email stays on this device as display text and is deleted when you disconnect the account or delete all local data.

### Claude

Reads usage from your signed-in browser session, stores normalized usage locally, and refreshes about every 15 minutes.

### Kimi

With permission, AI Limits may read the page's localStorage.access_token and refresh_token on kimi.com. It does not read Kimi cookies. The Kimi tokens are held only in memory-backed session storage until the browser exits, and the refresh token is sent only to Kimi's sign-in service (auth.kimi.com) to renew access. It stores normalized usage locally.

Connect and manual Refresh may briefly open one inactive Kimi tab when recovery is needed. Scheduled or automatic refresh never opens a tab.

### Cursor

Reads base usage from your signed-in Cursor session and refreshes it about every 15 minutes. The panel names the account with the login email from that sign-in, unless you set your own name. The email stays on this device as display text and is deleted when you disconnect the account or delete all local data. To request Grok Bot and extra-credit JSON, AI Limits may run bundled read-only code in one already-open cursor.com page, including during scheduled refresh. Only Connect or manual Refresh may briefly open one inactive spending tab when none is open. It does not inspect page content, browser storage, or cookie values directly; the browser attaches signed-in Cursor cookies to those fixed same-origin requests. For a card the browser isn't signed in to, those requests carry that card's saved sign-in instead, through an already-open cursor.com tab only.

Connect and manual Refresh prefer an already-open Cursor tab. Scheduled refresh never opens one.

### Grok

Reads usage from an already-open grok.com page. On Connect or manual Refresh, AI Limits may run bundled read-only code there, or briefly open one inactive grok.com tab if none is open. It does not inspect page content, browser storage, or cookie values directly; the browser attaches signed-in Grok cookies to those same-origin requests. Scheduled refresh may inject into an already-open grok.com tab and never opens a new one.

### Gumloop

With permission, AI Limits may run bundled read-only code in a gumloop.com page to read Gumloop's sign-in tokens from that page's storage. It does not read Gumloop cookies. The tokens are held only in memory-backed session storage until the browser exits; the refresh token is sent only to Google's sign-in service that Gumloop uses (securetoken.googleapis.com) to renew access, and the access token only to api.gumloop.com. It refreshes about every 15 minutes and stores normalized usage locally.

Connect and manual Refresh prefer an already-open gumloop.com tab. If none is open, they may briefly open one inactive gumloop.com tab. Scheduled refresh may read an already-open gumloop.com tab and never opens one.

### Mistral

Reads usage from your signed-in browser session, stores normalized usage locally, and refreshes about every 15 minutes.

### Perplexity

Reads usage from your signed-in browser session, stores normalized usage locally, and refreshes about every 15 minutes.

### OpenDesign

Sign in at `https://open-design.ai/cloud`, then click **Connect** on OpenDesign and approve the optional `https://amr-api.open-design.ai/*` host permission. AI Limits sends two read-only background GET requests for the current workspace and its shared billing snapshot, using the signed-in browser session. It does not open an OpenDesign tab or save a sign-in, and supports one live connection.

The Coding Plan shows the 7-day headline window's quota usage, remaining credits, and reported reset window. If the API supplies a 5-hour row, it shows amounts only, without a reset or pace claim. A verified active 7-day interval can provide elapsed pace on the card. This release does not read Top Model Credits or the purchased wallet. History contains successful observed points only, with no projected resets or pace. Normalized usage and History stay in the local browser profile and refresh about every 15 minutes.

### ElevenLabs

Uses an API key you provide, stores it locally in AI Limits, and refreshes about every 15 minutes.

When you create the key, select User → Read. Leave generation and write permissions off. ElevenLabs does not publish the exact endpoint-to-scope mapping, so validation confirms access.

### DeepSeek

Uses an API key you provide, stores it locally in AI Limits, and refreshes about every 15 minutes.

### Moonshot

Uses an API key you provide, stores it locally in AI Limits, and refreshes about every 15 minutes.

### DeepInfra

Uses an API key you provide, stores it locally in AI Limits, and refreshes about every 15 minutes.

### Fireworks

Uses an API key you provide, stores it locally in AI Limits, and refreshes about every 15 minutes.

### OpenAI

Uses an API key you provide, stores it locally in AI Limits, and refreshes about every 15 minutes.

### GroqCloud

Uses an API key you provide, stores it locally in AI Limits, and refreshes about every 15 minutes.

### OpenRouter

Uses an API key you provide, stores it locally in AI Limits, and refreshes about every 15 minutes. If you are signed in to openrouter.ai, it also reads promotional credits from your Credits page.

### Droid

Uses a Factory API key you create for Droid, stores it locally in AI Limits, and refreshes about every 15 minutes.

### GLM

Uses your GLM Coding Plan API key from Z.ai, stores it locally in AI Limits, sends it only to api.z.ai, and refreshes about every 15 minutes. Z.ai's terms ask that keys stay out of client-side code and limit the plan to supported tools, so connecting may put your Z.ai account at risk.

### Warp

Uses a Warp API key you create, stores it locally in AI Limits, sends it only to app.warp.dev, and refreshes about every 15 minutes. Warp keys cannot be limited to read-only access and can start agent runs billed to you, so create a dedicated key with an expiry.

### New API

Supports multiple independent connections. Each stores its own New API instance URL, relay key, label, usage, and History locally; same-origin connections share only the browser's host permission.

It shows the key's granted, used, and remaining quota. Unlimited keys show absolute usage without an invented percentage.

Paste the homepage, dashboard URL, or an API URL such as /v1/messages. AI Limits removes known console and API suffixes, then validates the instance through /api/status. HTTPS is required, except localhost for development.

AI Limits calls only the read-only /api/usage/token/ endpoint and stores the key locally. The request is read-only, but the relay key itself may still call models; apply key limits in New API if needed.

This mode does not read account wallet, subscriptions, admin data, or other relay keys. Each configured instance is read independently.

### LiteLLM

Supports multiple independent connections. Each stores its own LiteLLM base URL, virtual key, label, usage, and History locally; same-origin connections share only the browser's host permission.

### ClawRouter

Supports multiple independent connections. Each stores its own ClawRouter base URL, policy key, label, usage, and History locally; same-origin connections share only the browser's host permission.

### sub2api

Supports multiple independent connections. Each stores its own sub2api base URL, group key, label, usage, and History locally; same-origin connections share only the browser's host permission.

### LLM Proxy

Supports multiple independent connections. Each stores its own LLM Proxy base URL, API key, label, usage, and History locally; same-origin connections share only the browser's host permission.

## Self-hosted connections

Each LiteLLM, ClawRouter, sub2api, LLM Proxy connection keeps its own instance URL, API key, label, usage, and History. Same-origin connections share only the browser's host permission.

Paste the base URL of the instance. AI Limits validates and normalizes it before requesting only that instance's read-only usage endpoint. HTTPS is required, except localhost for development.

Each key is stored locally and sent only to its own instance, for that read-only usage request.

AI Limits does not inspect provider pages or send this key to any other origin. Each configured instance is read independently.

## History charts

### Usage history

Only successful, normalized quota observations are plotted. A solid line is a reading and the shaded area is quota used; a dashed stretch has no reading in between. Narrow windows draw one bar each, and the narrowest draw one bar per day. The newest 48 hours stay at collection resolution; older retained history is compacted hourly, keeping the last reading of each window, for up to 30 days on this device. Counter observations are stored but are not graphed; balance-first providers chart their balance separately.

Counters and balances are stored as point-in-time observations.

### Balance history

Only successful balance readings are plotted, in the provider's currency on a zero-based scale. A rise between readings of at least 1% and at least 0.50 in the provider's currency is marked as a top-up. After a currency change, only readings in the new currency are shown. The newest 48 hours stay at collection resolution; older retained history is compacted hourly for up to 30 days on this device. Balance readings store no credentials or account identifiers.
