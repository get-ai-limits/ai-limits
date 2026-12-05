# Chrome 应用商店上架说明

本文档说明 AI Limits 0.7.0 版本。这是完整的 Chrome 应用商店提交包，包含可直接粘贴的上架文案以及审核参考材料。本文档并不表示任何服务提供商已批准本扩展。

## 商店配置

- 类别：Productivity
- 主要语言：English
- 成人内容：No
- 分发范围：Public, all regions
- 定价：Free
- 主页：https://get-ai-limits.com/
- 隐私政策：https://get-ai-limits.com/privacy/
- 支持：https://get-ai-limits.com/support/
- 远程托管代码：No

## 素材清单与上传顺序

所有素材均使用确定性、具有代表性的测试数据，从生产环境侧边栏界面生成。请按以下顺序上传文件：

1. `store-assets/chrome-web-store/screenshot-overview-1280x800.png` — 产品总览截图，1280×800。
2. `store-assets/chrome-web-store/screenshot-pacing-1280x800.png` — 配额、时间与消耗节奏截图，1280×800。
3. `store-assets/chrome-web-store/screenshot-history-1280x800.png` — 独立的本地配额历史界面，1280×800。
4. `store-assets/chrome-web-store/screenshot-privacy-1280x800.png` — **设置**与本地数据控件截图，1280×800。
5. `store-assets/chrome-web-store/small-promo-440x280.png` — 小型宣传图块，440×280；请上传到小型宣传图块位置，而不是截图轮播。

重新生成与校验说明见[`store-assets/README.md`](../README.md)。

## 单一用途

AI Limits 在 Chrome 侧边栏中为你提供一个统一视图，用来跟踪已连接 AI 服务的订阅用量（已用或剩余）、重置时间、消耗节奏和本地用量历史，覆盖二十五个受支持的服务。基于浏览器会话的服务使用你在浏览器配置中已经登录的账号；基于 API 密钥的服务通过引导流程连接你自己创建的密钥。

## 简短说明

在同一个 Chrome 侧边栏中跟踪已连接 AI 服务的用量、重置时间、消耗节奏和本地历史。

## 详细说明

<!-- 商店的这个字段是纯文本：粘贴此行以下、下一个标题之前的全部内容。 -->

别再猜 AI 套餐还剩多少。AI Limits 在一个 Chrome 侧边栏中显示你的 AI 订阅和 API 账户的用量限额：还剩多少、何时重置、当前节奏是否过快，让你不会在工作到一半时突然撞上限额。

为什么选择 AI Limits
• 所有套餐，一个面板：聊天订阅、编程助手、API 余额和自建网关并排显示，不用再挨个打开账户页面。
• 已用或剩余：所有用量条都可以在“已用”和“剩余”之间切换，并显示服务提供的套餐名称。
• 重置倒计时：在服务提供重置时间时，查看每个用量周期何时恢复，决定是等一等、放慢节奏，还是换个工具。
• 用量节奏：对于同时具备可靠重置时间、以及起始时间或周期时长其中之一的用量周期，AI Limits 会比较已用配额与已经过去的时间，提前提醒你是否会在重置前用完。
• 用量历史：打开任一用量周期，即可查看用量的上升与重置，最多在本地保留 30 天。预付费余额同样绘制成图，并标出充值。
• 按你的习惯排列：拖动调整服务顺序，或在不断开连接的情况下隐藏某个服务。隐藏的服务仍保持连接并继续刷新。
• 大多数服务在后台约每 15 分钟自动刷新一次，关闭侧边栏也不受影响。
• 支持简体中文和英文。侧边栏默认跟随 Chrome 语言，也可以在设置中固定。

支持 25 个服务
AI Limits 支持 25 个 AI 服务，涵盖聊天与编程订阅、按额度或余额计费的 API 平台，以及自建 API 网关。只连接你在用的服务；每项连接都需要主动启用，并且只获得你为它批准的 Chrome 访问权限。订阅类服务使用你已在 Chrome 中登录的账号；API 类服务通过引导流程使用你自行提供的密钥。

查看全部支持的服务，以及 AI Limits 为每个服务显示的内容：
https://get-ai-limits.com/zh-CN/providers/

隐私优先
• 数据保存在本地：你的用量历史只留在你自己的设备上，不会发送给开发者或任何其他人。请求只发送到你连接的服务及其使用的登录服务。
• AI Limits 仅使用你的登录状态或 API 密钥获取套餐、用量和余额数据，并只保存显示限额所需的内容，绝不读取你的提示词或对话。
• 没有广告，无需注册 AI Limits 账号，也没有任何分析或遥测。
• 免费，并以 MIT 许可证开源：https://get-ai-limits.com/source/

问题反馈、错误报告或申请支持新服务：https://get-ai-limits.com/support/

AI Limits 是 TiantianFlow 独立开发的项目，与任何已连接的服务提供商及其母公司或关联公司均无关联，也未获得它们的认可或授权。

## 权限说明

### 必需权限

- `storage`：在 `chrome.storage.local` 中保存显示、语言、刷新和隐藏已用完套餐偏好、服务顺序与总览可见性、服务访问状态、标准化后的配额/计数/余额快照、最多 30 天的按类型分实例 History、经过清理的刷新状态，以及 ChatGPT、Cursor 和 OpenDesign 的不透明 SHA-256 账号键（来自用户 ID，ChatGPT 另含工作区 ID；OpenDesign 来自应用用户 ID 和工作区 ID），以及 ChatGPT 和 Cursor 每个已连接登录的邮箱（只作为侧边栏中的默认账号名称），以及该账号保存的登录在最近 30 天内每次失效的时间戳（侧边栏只显示次数；随账号断开或删除全部本地数据清除，且从不发送）。它还会在 `chrome.storage.session` 中保存临时的 Kimi、Cursor、Grok 和 Gumloop 标签页清理租约元数据，Kimi 刷新令牌（当前令牌及从页面读取的令牌）和最新的 Kimi 访问令牌，以及 Gumloop 的刷新令牌、最新的 ID 令牌、用户 ID 和 Firebase Web API 密钥；浏览器退出时会清除这些数据。除此之外，浏览器会话 cookie 和访问凭据不会被保存；例外是授予可选 `cookies` 权限后保存的 Cursor 和 ChatGPT 登录（该权限仅在添加第二个账号时请求；授予后，每个账号在添加或首次读取时都会保存，即使它是唯一的连接，见下方 `cookies`）。验证通过后，用户创建的服务商 API 密钥会保存在单独的 `chrome.storage.local` 凭据记录中，其 Chrome 存储访问级别仅限于受信任的扩展上下文。该记录不受操作系统钥匙串加密保护，因此从已解锁的 Chrome 配置文件、扩展 DevTools 或配置文件文件中仍可能被检查到。
- `alarms`：仅在启用自动刷新且至少有一个服务已连接时，安排大约每 15 分钟一次的刷新周期。
- `sidePanel`：在 Chrome 侧边栏中显示本扩展的唯一应用界面。
- `declarativeNetRequestWithHostAccess`：从本扩展发往 `https://app.warp.dev/graphql/v2?op=GetRequestLimitInfo` 的 POST 请求中移除 `Origin` 请求头，因为 Warp 服务器会拒绝带有扩展来源的请求。这条会话规则只匹配该 URL 和本扩展 Service Worker 发出的请求，并且只有在用户授予可选的 `https://app.warp.dev/*` 主机权限后才会生效。当某个 Cursor 或 ChatGPT 连接保存了登录时（见下方 `cookies`），另一类会话规则会把本扩展发往该网站的后台请求的 Cookie 请求头设为正在读取的连接所保存的登录，并丢弃网站返回的任何 cookie；该请求不携带浏览器自身的 cookie。每条规则只在这一次请求期间存在，只匹配本扩展 Service Worker 在任何标签页之外发往 `cursor.com` 或 `chatgpt.com` 的请求，绝不会影响浏览器自身的登录。为读取已保存 Cursor 账号的 Grok Bot、额外额度和用量明细，每个带标记的请求另有一条规则，只匹配某个已打开 cursor.com 标签页中 URL 带有本扩展捆绑读取所加一次性标记的请求（见 `scripting`），把它们的 Cookie 请求头设为该账号保存的登录，丢弃返回的 cookie，并在读取结束时移除。页面自身的请求绝不会被匹配。不会修改任何其他请求。

### 可选主机权限

这些来源会在用户点击 **连接** 后按服务逐个请求。安装时不需要其中任何一项。

- `https://chatgpt.com/*`：读取已登录用户的 ChatGPT 会话和用量响应。
- `https://claude.ai/*`：读取已登录用户的 Claude 组织用量响应。
- `https://www.kimi.com/*`：读取 Kimi 用量/订阅响应，并支持有边界的交互式会话访问与恢复流程。续期 Kimi 访问令牌时，会只携带刷新令牌、不带 cookie 调用 Kimi 登录服务 `auth.kimi.com`；不会申请额外的主机权限。如果 Kimi 不再接受此请求，刷新会回退到下方 `scripting` 中所述的页面和标签页路径。
- `https://cursor.com/*`：读取已登录用户的 Cursor 基础用量，并读取 `/api/auth/me`，对已登录用户 ID 做哈希以区分多个 Cursor 账号，并把该响应中的邮箱保存在本机，作为账号的默认名称；该响应中的姓名和头像会被丢弃。还可以在一个已经打开的精确来源页面中运行捆绑的只读代码，以请求 Grok Bot、额度授予和汇总包含用量 JSON。仅在 **连接** 或手动 **刷新** 期间，如果当前没有打开的标签页，可能会短暂打开一个非活动用量页。
- `https://grok.com/*`：从已经打开的 grok.com 页面读取已登录用户的 Grok 会话、用量池、速率限制和订阅响应。仅在 **连接** 或手动 **刷新** 期间，如果当前没有打开的标签页，可能会短暂打开一个非活动 grok.com 标签页。这是 grok.com 上的消费者版 Grok，不是 Cursor 的 Grok Bot。
- `https://www.gumloop.com/*` 和 `https://api.gumloop.com/*`：从已经打开的 gumloop.com 页面读取 Firebase 登录条目（见下方 `scripting`），然后使用该 ID 令牌、不带 Cookie 地从 `api.gumloop.com` 读取组织的剩余额度和每月额度，与 Gumloop 自己的额度用量页面发送的请求相同。如果后台请求失败或被 Gumloop 拒绝，则在已打开的 gumloop.com 页面内发起相同的读取。续期一小时有效的 ID 令牌时，会调用 Gumloop 登录所使用的 Google Firebase 令牌服务 `securetoken.googleapis.com`，只发送刷新令牌和 Gumloop 公开的 Web API 密钥，不带 Cookie，也不会请求额外的主机权限。
- `https://admin.mistral.ai/*` 和 `https://console.mistral.ai/*`：从已登录的 Mistral 会话读取本月用量和额度。
- `https://www.perplexity.ai/*`：从已登录的 Perplexity 会话读取额度池。
- `https://amr-api.open-design.ai/*`：通过两个只读后台 GET 请求读取已登录用户的当前工作区及共享 Coding Plan 计费快照。保留标准化套餐等级、7 天配额用量、剩余 Credits 和报告的重置字段；如果 API 提供 5 小时行，则仅提供额度，不承诺重置或用量节奏。还保留由应用用户 ID 和工作区 ID 派生的 SHA-256 账号键。不持久保存原始身份字段或响应，也不保存登录状态。不读取 Top Model Credits 或已购买钱包。
- `https://api.elevenlabs.io/*`：仅在只读订阅请求中，将用户创建的 API 密钥作为 `xi-api-key` 请求头发送，然后标准化每月额度和受支持的语音限制。扩展不会请求 `https://elevenlabs.io/*`；设置页面按普通网页打开，不会获得扩展主机访问权限。
- `https://api.deepseek.com/*`、`https://api.moonshot.ai/*`、`https://api.deepinfra.com/*`、`https://api.fireworks.ai/*`、`https://api.openai.com/*`、`https://api.groq.com/*`、`https://openrouter.ai/*`、`https://api.factory.ai/*`、`https://api.z.ai/*` 和 `https://app.warp.dev/*`：只会将所选服务已保存的密钥发送到该服务固定的只读余额、用量、指标或账单接口。对于 OpenRouter，扩展还会在不附带密钥的情况下读取已登录的 Credits 页面，并且只在已登录账号与密钥所属账号一致时显示促销赠送额度。
- `https://*/*`：用于 New API、LiteLLM、ClawRouter、sub2api 和 LLM Proxy 实例的可选动态主机能力。扩展在运行时绝不会请求此通配符；在网址标准化后，Chrome 只会被请求该实例的精确 HTTPS 来源。
- `http://localhost/*` 和 `http://127.0.0.1/*`：用于本地 New API 开发的可选动态能力。运行时权限仍仅限于用户输入的精确 localhost 来源和端口。公共 HTTP 来源会被拒绝。

### 可选 API 权限

- `cookies`：仅在用户添加第二个 Cursor 或 ChatGPT 账号时请求（首次连接绝不会请求），且只用于 `cursor.com` 和 `chatgpt.com`。浏览器在每个网站只能登录一个账号，因此 AI Limits 会复制该网站的登录 cookie（Cursor 的 `WorkosCursorSessionToken`；ChatGPT 的 `__Secure-next-auth.session-token`，包括带编号的分块，以及其 `_account` 工作区 cookie，以及该网站设置的其他 HttpOnly cookie，防机器人 cookie 除外，因为网站可能用第二个登录 cookie 恢复第一个），为其所属的连接保存，然后移除这些 cookie，让用户登录下一个账号，并打开登录页面。此后 15 分钟内，它只关注该网站的登录 cookie，以便登录完成后读取新连接。一旦授予该权限，任何连接在用浏览器自身的登录读取、且尚无保存副本时（例如该新连接，或该服务仅有的一个连接），它的登录也会以同样方式保存，但不会让浏览器退出登录，连接数量不限。未授予该权限时不会保存登录。减回一个连接后，剩下账号的保存副本仍然保留。保存的登录存放在仅限受信任扩展上下文访问的 `chrome.storage.local` 记录中，只按 `declarativeNetRequestWithHostAccess` 中所述发送到其来源网站；断开对应连接、删除全部本地数据或移除此权限时会被删除；当不再有 Cursor 或 ChatGPT 连接时，扩展会交还此权限。它还会读取该网站的防机器人 cookie（Cloudflare 的 `__cf_bm`、`cf_clearance`、`_cfuvid`、`__cflb`；ChatGPT 的 `oai-did`），与保存的登录一起发送；这些 cookie 不会被保存。对于保存的 Cursor 账号，Grok Bot、额外额度和用量明细通过已打开的 cursor.com 标签页读取（见 `scripting`）；没有打开的标签页时保留上次结果。
- `scripting`：在获得 Kimi、Cursor、Grok 或 Gumloop 访问权限时请求。对于 Kimi，它只从一个已经打开或由恢复流程创建的匹配 Kimi 页面中，读取精确的 `access_token` 和 `refresh_token` 浏览器存储条目。如果凭据缺失或被拒绝，交互式恢复可能会创建一个不活动的 Kimi 首页标签页。恢复流程会等到 Kimi 客户端应用完成挂载，在 30 秒后停止等待，并仅对其自己创建的标签页尝试尽力清理；关闭过程或浏览器 API 错误可能延迟或阻止清理。对于 Cursor，刷新可以在一个已经打开的 `cursor.com` 页面中运行捆绑的精确来源函数。如果当前没有打开的标签页，只有 **连接** 或手动 **刷新** 可能会创建一个不活动的 `https://cursor.com/dashboard/spending` 标签页，最多等待 10 秒，并且只关闭它自己创建的标签页。它绝不会激活标签页，也绝不会关闭用户自己打开的标签页。该函数仅向 Grok Bot、额度授予和汇总用量仪表板端点发送固定正文为 `{}` 的 POST 请求，只返回它们的 JSON，并且不会直接检查渲染内容、浏览器存储或 cookie 值。Chrome 会把已登录的 Cursor cookie 附加到这些同源请求。定时刷新可能向已经打开的 cursor.com 标签页注入代码，但绝不会新建标签页。在为第二个 Cursor 账号执行添加账号时，另一个捆绑函数会询问最多三个已打开的 cursor.com 标签页是否仍处于登录状态：它请求 `/api/auth/me`，只返回响应中是否有已登录的账号。对于浏览器未登录的已保存 Cursor 账号，第三个捆绑函数会在一个已经打开的 cursor.com 标签页中运行（绝不新开标签页）：它请求 `/api/auth/me` 和同样三个仪表板端点，并在每个 URL 中加上一次性标记，`declarativeNetRequestWithHostAccess` 规则只给这些请求设置该账号保存的登录。它返回身份的 `sub`（仅哈希后用于核对账号，从不保存）和三个 JSON 响应。对于 Grok，**连接** 或手动 **刷新** 可以在一个已经打开的 `grok.com` 页面中运行捆绑的精确来源函数。如果当前没有打开的标签页，该交互路径可能会创建一个不活动的 `https://grok.com/` 标签页，最多等待 10 秒，并且只关闭它自己创建的标签页。它绝不会激活标签页，也绝不会关闭用户自己打开的标签页。该函数发送已登录的会话、用量池、订阅和聊天模式速率限制请求，只返回这些响应，并且不会直接检查渲染内容、浏览器存储或 cookie 值。Chrome 会把已登录的 Grok cookie 附加到这些同源请求。定时刷新可能向已经打开的 grok.com 标签页注入代码，但绝不会新建标签页。对于 Gumloop，刷新会在一个已经打开的 `gumloop.com` 页面中运行捆绑的精确来源函数，只从页面的 `firebaseLocalStorageDb` IndexedDB 数据库读取 Firebase 登录条目（ID 令牌及其过期时间、刷新令牌、Web API 密钥、用户 ID）；仅当后台请求失败或被 Gumloop 拒绝时，才运行第二个函数，从页面发送相同的三个只读 GET 请求，并只返回状态码和 JSON。如果没有打开的 gumloop.com 页面且没有保存的会话，只有连接或手动刷新可能创建一个非活动的 `https://www.gumloop.com/settings/profile/general` 标签页，最多等待 15 秒，并且只关闭它自己创建的标签页。定时刷新可能读取已经打开的 gumloop.com 标签页，绝不会打开新的标签页。

清单不会请求范围更广的 `tabs` 权限。定时刷新不会创建或激活服务标签页。Grok 定时刷新可能向已经打开的 grok.com 标签页注入代码；Kimi 定时刷新可能从已经打开的 Kimi 标签页读取 `access_token`/`refresh_token`；Cursor 定时刷新可能向已经打开的 cursor.com 标签页注入代码。Gumloop 定时刷新可能从已经打开的 gumloop.com 标签页读取登录条目。

## 数据披露答案

- **身份验证信息：** 是。这包括用户创建、并在验证成功后由 AI Limits 保存在本地的服务商 API 密钥。其他服务的浏览器会话 JSON、cookie 和访问凭据，以及 Chrome 为 OpenRouter 促销额度页面读取附带的 openrouter.ai 会话 cookie，仅在所选采集序列期间使用，不会被持久化。Kimi 是例外：Kimi 刷新令牌（当前令牌及从页面读取的令牌）和最新的 Kimi 访问令牌会保存在基于内存的 `chrome.storage.session` 中，在多次定时刷新之间保留，直到浏览器退出、Kimi 拒绝该刷新令牌、Kimi 页面显示已退出登录，或用户移除 Kimi 访问权限或删除所有本地数据。刷新令牌只会发送到 Kimi 登录服务 `auth.kimi.com`。一旦授予可选的 `cookies` 权限（仅在用户添加第二个 Cursor 或 ChatGPT 账号时请求），每个此类连接的登录 cookie 都会保存，包括该服务只剩一个连接时，存放在受信任上下文的 `chrome.storage.local` 记录中（见上方 `cookies`），只发送到同一网站，并随其连接一起删除。API 密钥保存在单独的受信任上下文凭据记录中，只发送到所选服务的 API，绝不会发送给开发者。Gumloop 的处理方式相同：其刷新令牌、最新的 ID 令牌、用户 ID 和 Firebase Web API 密钥保存在基于内存的 `chrome.storage.session` 中，直到浏览器退出、令牌服务拒绝刷新令牌、gumloop.com 页面显示已退出登录，或用户移除 Gumloop 访问权限或删除全部本地数据。Gumloop 刷新令牌只发送到 Google 的 Firebase 令牌服务 `securetoken.googleapis.com`，ID 令牌只发送到 `api.gumloop.com`。Gumloop 组织 ID 只在请求期间使用，不会持久保存。
- **网站内容：** 是。AI Limits 会处理私有的服务会话、用量、订阅和组织响应 JSON，以及 Kimi 精确的 `access_token` 和 `refresh_token` 浏览器存储条目、Cursor 的页面上下文仪表板 JSON 响应（Grok Bot、额度授予和汇总包含用量），以及 Grok 页面来源的会话、用量池、订阅和速率限制响应，还有 OpenRouter 已登录 Credits 页面服务端组件载荷中的促销额度池。它不会读取已渲染的页面文本、提示词、对话或生成的回复。 它还会处理 Gumloop 的 Firebase 登录条目，以及 Gumloop 的项目、额度和订阅 JSON。
- **账户标识符和个人身份信息：** 是，但处理范围很窄。从访问凭据派生的 ChatGPT 账户标识，Claude 的组织 UUID/能力信息，OpenRouter 已登录用户 ID 和密钥创建者 ID（用于确认是同一账号），以及用于构建额度请求路径的 Gumloop 组织 ID，仅在请求期间使用，不会被持久化。Gumloop 用户 ID 与其会话一起保存在基于内存的 `chrome.storage.session` 中，浏览器退出时清除，不会写入持久化存储。Claude 的组织名称可能会被标准化并存储为可见的套餐标签。其他服务上类似电子邮件形态的账户标签会被丢弃，当前适配器不会查询 Claude 的电子邮件端点。为区分多个 ChatGPT 或 Cursor 账号，扩展只保存每个登录账号稳定用户 ID（ChatGPT 还包括工作区 ID）的 SHA-256 哈希；它从 Cursor 的 `/api/auth/me` 读取用户 ID，并把该响应中的邮箱以及 ChatGPT 会话中的邮箱保存在本机，只作为账号的默认名称。这些响应中的姓名和头像会被丢弃，不会保存。该邮箱不会被发送到任何地方，并随账号断开或删除全部本地数据一起删除。对于 ChatGPT 或 Cursor 账号，同一记录还保存其保存的登录在最近 30 天内每次失效的时间戳；侧边栏只显示次数。这些时间戳不会被发送到任何地方，并随账号断开或删除全部本地数据一起清除。
- **财务和支付信息：** 是，仅限于用量响应中包含的、由服务商报告的用量额度余额、额外用量金额或限额，以及按需支出数值/限额。这些标准化计数和余额可能会保留在本地的分实例 History 中。不会访问或保留支付卡、银行信息、原始服务响应或交易历史。
- **网络历史：** 是，分类范围很窄且偏保守。在 Kimi 采集期间，AI Limits 可能会检查是否已有匹配 Kimi 精确来源的已打开标签页。在 Cursor 采集期间，它可能会检查是否已有一个匹配 Cursor 精确来源的已打开标签页。在 Grok 采集期间，它可能会检查是否已有一个匹配 Grok 精确来源的已打开标签页。在 Gumloop 采集期间，它可能会检查是否已有匹配 Gumloop 精确来源的已打开标签页。这只会揭示该固定服务来源的标签页当前是否打开，仅在本地用于所请求的服务操作，绝不会被保留、传输或汇编成已访问页面列表。AI Limits 不会查询任意页面网址、标题或 Chrome 浏览历史。
- **用户活动：** 不会监控点击、按键、指针移动、滚动或一般浏览活动。
- **健康信息、私人通信和位置：** 否。
- **出售或无关共享：** 否。数据不会被出售，也不会发送给开发者、广告商、数据经纪人或无关第三方。
- **分析、广告、遥测或远程后端：** 无。
- **保留与控制：** 成功的标准化配额、计数/支出以及余额观测会按实例保留在本地 Chrome 配置文件中，最多 30 天；History 绘制配额指标以及以余额为主的服务商的余额，计数或支出观测以及其他余额仍会保存但不会绘图。保留同样受每个实例 1,024 条观测的安全上限约束。在该上限内，最近 48 小时的观测保持采集分辨率；更早的保留 History 只保留每个 UTC 小时内的最新值。断开连接会在尽力清理权限之前移除该实例的密钥/配置/用量/History；**删除全部本地数据** 会移除每一个实例，即使某项权限无法撤销。从外部移除权限则保留实例数据和已保存密钥，但将受影响实例标记为需要权限。卸载扩展或清除浏览器存储会删除这些本地记录。用户可以随时关闭自动刷新。被拒绝的 API 密钥会停止该实例的定时请求，过期的标准化用量和 History 会保留到替换或删除为止。
- **用途限制：** 数据仅用于提供用量仪表板、刷新健康状态、权限生命周期和用户请求的设置。不会用于广告、信贷决策或与单一用途无关的目的。

完整政策见[隐私说明（英文）](../../PRIVACY.md)。

## 审核前提条件

- Chrome 116 或更高版本。
- 经过校验的 `ai-limits-0.7.0-chrome.zip` 上传产物。
- 审核人员自有的测试账号，并已在同一 Chrome 配置文件中登录所需的浏览器会话服务站点；还需为待测 API 密钥服务创建临时密钥。ElevenLabs 应使用 **User → Read**。扩展不内置、也不提供任何凭据或服务账号。
- 能够访问各服务来源的网络。私有端点行为和账号权益可能影响哪些用量窗口会显示。
- 仓库公开之后、提交 Chrome 应用商店之前，请在未登录的浏览器中确认主页、隐私政策和支持网址均可访问。

## 二十五个服务的测试流程

1. 安装提交的构建，或解压 ZIP 并将其根目录作为未打包扩展加载。如需要可固定 AI Limits，选择其工具栏操作，并确认首次运行界面列出二十五个可选服务行，且没有预填用量。
2. **ChatGPT：** 在 `chatgpt.com` 登录，在 ChatGPT 上点击 **连接**，只批准 ChatGPT 来源，并确认出现套餐以及可用的配额窗口或额度。使用该卡片的 **刷新** 操作一次。
3. **Claude：** 在 `claude.ai` 登录，在 Claude 上点击 **连接**，只批准 Claude 来源，并确认出现组织套餐以及可用的用量窗口或额外用量额度。使用该卡片的 **刷新** 操作一次。
4. **Kimi：** 在 `www.kimi.com` 登录，在 Kimi 上点击 **连接**，批准 Kimi 来源以及 `scripting`，并确认出现可用用量和订阅数据。如果在交互式刷新期间需要会话恢复，可能会出现一个不活动的 Kimi 标签页。确认恢复流程会等到 Kimi 页面加载完成，在 30 秒后停止等待凭据并尝试尽力清理；不要把关闭过程或浏览器 API 错误期间的延迟清理当作保证被违反。
5. **Cursor：** 在 `cursor.com` 登录。**不必**预先打开一个 Cursor 标签页。在 Cursor 上点击 **连接**，并批准 Cursor 来源以及 `scripting`。确认可能会出现 Cursor 模型与其他模型的月度限额、Grok Bot 每周用量，以及按 Cursor Models 和 Other Models 分组的包含用量明细（输入、输出、费用和服务商合计）。如果当时没有已经打开的 `cursor.com` 标签页，可能会出现一个不活动的 `https://cursor.com/dashboard/spending` 标签页，读取后关闭；确认它不会被激活，并且审核人员自己打开的标签页不会被关闭。在已经打开一个 Cursor 标签页的情况下再使用该卡片的 **刷新** 操作一次，确认会复用现有标签页而不会再创建第二个。然后关闭所有 Cursor 标签页并启动一次**定时**周期（或等待自动刷新）：基础的每月/按需用量应仍然可用，并且不应打开 Cursor 标签页。此前采集到的 Grok Bot、额外额度和明细可能作为更早的页面数值继续显示，直到 Grok Bot 的每周重置，并且卡片应说明为何未能刷新。**第二个账号（可选 `cookies`）：** 使用审核人员拥有的第二个 Cursor 账号，打开**添加服务**，在 Cursor 旁选择**添加账号**。会打开分步引导：阅读第 1 步，选择**允许并继续**，批准 `cookies`，确认浏览器已退出 cursor.com 并打开登录标签页。在该页登录第二个账号，确认出现第二张卡片并显示其自己的用量，同时第一张卡片继续刷新。断开其中一张卡片，确认另一张仍在；两张都断开后，确认 `cookies` 不再被授予。ChatGPT 的流程相同。
6. **Grok：** 在 `grok.com` 登录。**不必**预先打开一个 Grok 标签页。在 Grok 上点击 **连接**，批准 Grok 来源以及 `scripting`，并确认出现 SuperGrok 系列或 Free 套餐以及所报告的用量池。如果当时没有已经打开的 `grok.com` 标签页，可能会出现一个不活动的 `https://grok.com/` 标签页，读取后关闭；确认它不会被激活，并且审核人员自己打开的标签页不会被关闭。在已经打开一个 grok.com 标签页的情况下再使用该卡片的 **刷新** 操作一次，确认会复用现有标签页而不会再创建第二个。然后关闭所有 grok.com 标签页并启动一次**定时**周期（或等待自动刷新）：不应打开 Grok 标签页。重新打开 grok.com 后，确认定时或手动刷新可以从该现有标签页更新用量。
7. **Mistral：** 在 `admin.mistral.ai` 登录，连接 Mistral，仅批准 Mistral 来源，并确认显示本月至今支出和可用额度。记录服务是否接受缺少 `X-CSRFTOKEN` 请求头的请求。
8. **Perplexity：** 在 `www.perplexity.ai` 登录，连接 Perplexity，仅批准该来源，并确认显示周期性、已购买和促销额度池。
9. **ElevenLabs：** 如条件允许，请在未登录时点击 **连接 ElevenLabs**。登录后，使用仍打开的指南中的 **打开 API 密钥页面**，创建一个名为 **AI Limits**、权限为 **User → Read** 且不含生成/写入范围的密钥，粘贴密钥，然后选择 **验证并连接**，并只批准 `https://api.elevenlabs.io/*`。确认套餐、每月额度和可用语音限制。关闭所有 ElevenLabs 标签页并再次刷新；不应打开任何标签页。如有可能，在 ElevenLabs 撤销该密钥，并确认 AI Limits 停止定时尝试、保留过期数据，并提供 **更换密钥**。
10. **New API：** 点击 **连接 New API** 两次，使用两个非个人标签，并为同一来源连接两个由审核人员控制的密钥（接受站点网址或 `/v1/messages` 网址）。确认引导流程会标准化每个网址，Chrome 只请求该精确来源，两张相互独立的卡片都会出现，并且各自显示自己的有上限配额或无上限密钥的绝对用量。刷新并更换其中一个，确认另一个不变。确认不会打开服务标签页。断开其中一个，确认兄弟实例和共享授权仍然保留；断开最后一个所有者，确认权限被清理。重新连接两者，从外部移除该来源权限，并确认两者都变为需要权限，同时非机密配置、标准化用量、刷新状态和 History 仍然保留。账户钱包、订阅、管理数据和其他密钥仍不在范围内。
11. **LiteLLM：** 连接审核人员控制的实例和虚拟密钥。确认显示 `/key/info` 支出，并且只在报告 `max_budget` 时显示预算配额；不得请求用户或团队后续接口。
12. **ClawRouter：** 连接审核人员控制的实例和策略密钥。确认按策略计量时显示每月剩余预算，否则显示本月实际费用。
13. **sub2api：** 连接审核人员控制的 HTTPS 实例和分组密钥。确认显示 `/v1/usage?days=30&timezone=UTC` 报告的可用密钥、订阅周期、余额和可选速率限制指标。
14. **LLM Proxy：** 连接审核人员控制的实例和 API 密钥。确认显示最低剩余凭据配额百分比；未报告剩余百分比时显示请求/令牌计数。
15. **DeepSeek：** 连接临时密钥，只批准 `https://api.deepseek.com/*`，并确认显示服务商报告的账户余额。
16. **Moonshot：** 连接国际平台密钥，只批准 `https://api.moonshot.ai/*`，并确认显示可用美元余额。
17. **DeepInfra：** 连接临时密钥，只批准 `https://api.deepinfra.com/*`，并确认显示当月支出相对消费上限的配额；没有上限时显示服务商报告的余额。
18. **Fireworks：** 连接恰好可访问一个账户的临时密钥，只批准 `https://api.fireworks.ai/*`，并确认显示最近 30 天已计价支出。
19. **OpenAI：** 连接临时密钥，只批准 `https://api.openai.com/*`，并确认显示组织支出/补全用量或旧版可用额度回退。记录所需组织或项目范围。
20. **GroqCloud：** 连接临时密钥，只批准 `https://api.groq.com/*`。具备所需范围时确认显示 Prometheus 速率；标准密钥返回 404 时应显示需要更高范围。
21. **OpenRouter：** 连接临时密钥，只批准 `https://openrouter.ai/*`，并确认显示额度余额，以及服务报告时的密钥预算。在已登录 openrouter.ai 且有有效促销额度时，确认显示促销赠送额度；登录另一个 openrouter.ai 账号时，确认其被隐藏。
22. **Droid：** 连接临时 Factory API 密钥，只批准 `https://api.factory.ai/*`，并确认显示 5 小时、每周和每月 Standard 限制。账户报告时确认 Droid Core 窗口和额外用量余额。不应打开 Factory 标签页。
23. **GLM：** 连接临时 Z.ai GLM Coding Plan API 密钥，只批准 `https://api.z.ai/*`，并确认显示 Coding Plan 的 5 小时和每周额度，以及服务报告时的 MCP 工具额度。不应打开 Z.ai 标签页。
24. **Warp：** 连接临时 Warp API 密钥，只批准 `https://app.warp.dev/*`，并确认显示套餐包含的额度及重置时间，以及账户持有附加额度时的附加额度余额。不应打开 Warp 标签页。
25. **Gumloop：** 在 `www.gumloop.com` 登录，在 Gumloop 上点击 **连接**，批准 `https://www.gumloop.com/*`、`https://api.gumloop.com/*` 和 `scripting`，并确认显示每月额度的已用量及计费周期重置时间。在没有打开 gumloop.com 标签页时，可能会短暂出现并关闭一个非活动的 Gumloop 标签页。关闭所有 gumloop.com 标签页，并确认之后的定时刷新仍会更新且不会打开标签页。
26. **OpenDesign：** 在 `https://open-design.ai/cloud` 登录，在 OpenDesign 上点击 **连接**，只批准 `https://amr-api.open-design.ai/*`。确认 7 天 Coding Plan 配额是主要指标，并显示剩余 Credits 和报告的重置窗口。测试 Go 账号时，如果 API 提供 5 小时行，确认它仅显示额度，不承诺重置或用量节奏。确认 History 仅含观测值，不提供推算的重置或用量节奏。不会打开 OpenDesign 标签页，也不会提供保存的登录状态、Top Model Credits 或已购买钱包余额。
27. 使用顶部刷新，并确认已连接的服务在刷新期间保留之前的可见数据。打开某个配额窗口的 **历史** 操作，确认出现独立界面，然后确认一次成功刷新会新增配额历史，而计数/支出样本仍不会被绘图。对于 OpenRouter 等以余额为主的服务，确认**历史**会绘制余额。在服务详情页，断开连接会先要求确认，然后再删除凭据、配置、用量和历史。在**设置**中关闭再打开自动刷新，断开一个服务时同样需要确认该删除，然后使用 **删除全部本地数据**，并确认卡片回到需要权限的状态。对于 API 密钥服务，在断开连接之后以及删除全部之后检查扩展存储，确认其凭据记录中不再包含密钥。
