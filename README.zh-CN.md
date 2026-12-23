# AI Limits

[English](README.md) | 简体中文

[![Chrome 应用商店版本](https://img.shields.io/chrome-web-store/v/hcfdchpajckemcdflcjhigngpipdkdeo.svg?label=Chrome%20Web%20Store&logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/ai-limits/hcfdchpajckemcdflcjhigngpipdkdeo)
[![CI](https://github.com/get-ai-limits/ai-limits/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/get-ai-limits/ai-limits/actions/workflows/ci.yml?query=branch%3Amain)
[![GitHub 发布版](https://img.shields.io/github/v/release/get-ai-limits/ai-limits.svg?display_name=release&sort=semver)](https://github.com/get-ai-limits/ai-limits/releases/latest)
[![MIT 许可证](https://img.shields.io/github/license/get-ai-limits/ai-limits.svg)](LICENSE)

**[从 Chrome 应用商店安装](https://chromewebstore.google.com/detail/ai-limits/hcfdchpajckemcdflcjhigngpipdkdeo)**

Chrome 应用商店版本可能因审核或发布流程而滞后；应用商店徽章显示当前已发布的版本。
GitHub Releases 会保留对应的源代码和已验证上传包。

AI Limits 支持二十五个服务：ChatGPT、Claude、Kimi、Cursor、Grok、Mistral、Perplexity、ElevenLabs、New API、LiteLLM、ClawRouter、sub2api、LLM Proxy、DeepSeek、Moonshot、DeepInfra、Fireworks、OpenAI、GroqCloud、OpenRouter、Droid、GLM、Warp、MiniMax CN 和 Gumloop。
它是一款 Chrome 侧边栏扩展，可在一个紧凑的界面中查看这些服务的当前订阅用量
及本地配额历史图表。它会将不同服务商的用量统一为“已用”或“剩余”视图；当
服务商提供完整的重置周期信息时，还会将配额消耗与已过时间比较，显示用量节奏。
Cursor 还会在 Cursor 模型与其他模型的月度限额旁显示 Grok Bot 每周用量，并提供
按模型划分的包含用量明细。扩展初始不读取任何数据；只有当你主动连接某个服务
并批准该服务的可选访问权限后，才会读取其用量。侧边栏仅支持英文和简体中文；跟随
浏览器时，仅在浏览器为英文或简体中文时使用对应语言，其他浏览器语言会回退到英文。
也可在 Settings 中为侧边栏固定英文或简体中文。

AI Limits 是 TiantianFlow 开发的独立项目，与任何受支持的服务商、其母公司或
关联方不存在隶属、背书或授权关系。

> 下图外圈介绍文案和嵌入的侧边栏截图均为简体中文。

![AI Limits Chrome 侧边栏展示示例已用视图、订阅用量、重置时间、用量节奏和服务导航](store-assets/chrome-web-store/zh_CN/screenshot-overview-1280x800.png)

## 你可以做什么

- **同一服务的多个账号。** ChatGPT、Cursor，以及每一个使用 API 密钥的服务，都可以各有多条连接。每条连接有自己的卡片、历史和名称。Claude、Kimi、Grok、Mistral、Perplexity 和 Gumloop 仍然只连接一个账号。在**添加服务**里，自建 API 网关是单独的站点，而不是**添加账号**。
- **添加账号。** 打开**添加服务**，在你已经在用的固定站点服务旁选择**添加账号**。ChatGPT 和 Cursor 会在侧边栏里给出简短引导：AI Limits 请求可选的 `cookies` 权限，把当前登录保存到它的卡片，让浏览器在这台设备上退出该网站，并打开下一个账号的登录页面。使用 API 密钥的账号则各自通过与第一次相同的引导流程填写自己的密钥。
- **每个账号都会继续刷新。** ChatGPT 或 Cursor 账号保存之后，无论浏览器当前登录的是哪一个，每个账号都会继续刷新。AI Limits 不会替你把浏览器切换到另一个账号。Grok Bot、额外额度和用量明细在打开 `cursor.com` 标签页时刷新。没有标签页时，这些值可能缺失或过时：更早的 Grok Bot 数值会在每周重置后失效，旧的用量明细会过期。如果该账号刷新时发现浏览器已退出，或登录的是另一个账号，并且你还有同一服务的另一个账号，**管理**里会提供**重新登录此账号**。卡片和它的历史都会保留。请不要在该服务的网站上点击**退出登录**：那样也会让保存的登录失效。
- **总览。** 连接按服务分组。把一个账号固定在顶部；该服务的分组仍留在列表里。当套餐的每个额度池都已达到上限，且没有剩余的额外额度或消费额度时，它仍留在总览中并变暗。更早读到的额度池会显示自己的时间。
- **服务页面。** 打开一个服务即可看到它的各个账号，并可以用链接回到该页。账号上的**管理**放着这个账号的操作。设置更短，各账号的操作移到管理。**添加服务**可以按名称搜索。
- **已保存登录的健康计数。** 当保存的登录失效过，管理里显示最近 30 天内失效了多少次。侧边栏只显示次数。这些时间戳只留在这台设备上，随账号断开或**删除所有本地数据**清除，且从不发送。

## 工作原理

- 每个服务都需要单独启用。Chrome 只会请求该服务的精确主机访问权限。
- ChatGPT、Claude、Kimi、Cursor、Grok、Mistral 和 Perplexity 使用浏览器中已
  登录的会话。扩展以较低频率向这些服务自己的网站会话用量接口发送只读请求，
  不会抓取页面中渲染的内容。Cursor 的基础用量仍由后台请求刷新；刷新（包括定时刷新）还可能在
  一个已经打开的 `cursor.com` 页面中运行扩展自带的只读代码；只有 Connect 或手动
  Refresh 会在没有打开的标签页时短暂打开一个非活动用量页，以请求 Grok Bot、额外 Credits
  和按模型包含用量 JSON。
- Gumloop 同样使用已登录的浏览器会话。AI Limits 从已打开的 `gumloop.com` 页面的
  IndexedDB 中读取 Firebase 登录令牌，并用它从 `api.gumloop.com` 读取组织的剩余额度和
  每月额度，与 Gumloop 自己的额度用量页面相同。Connect 或手动 Refresh 在没有打开的
  标签页时可能短暂打开一个非活动的 `gumloop.com` 标签页；定时刷新绝不会打开标签页。
- ElevenLabs、DeepSeek、Moonshot、DeepInfra、Fireworks、OpenAI、GroqCloud、
  OpenRouter、Droid、GLM 和 Warp 使用用户创建的 API 密钥访问各自固定的服务商 API。GLM
  使用 Z.ai GLM Coding Plan 自己的 API 密钥读取该套餐用量；Warp 使用 Warp API
  密钥读取套餐包含的额度和附加额度。OpenAI
  读取的是平台组织/开发者账单（组织支出、补全用量或旧版额度），不是
  ChatGPT 的消费者登录会话。New API、
  LiteLLM、ClawRouter、sub2api 和 LLM Proxy 支持在用户选择的来源上配置多个
  相互独立的实例。扩展只会将每个密钥发送到所选服务商 API，执行
  [支持的服务](SUPPORTED_PROVIDERS.zh-CN.md)中说明的只读用量或余额请求。
  AI Limits 支持多个 New API 实例。每个实例分别保存自己的标准化基础网址、标签、Relay Key、当前用量、刷新状态和 History。
- 最新的标准化配额、计数或支出、余额、套餐、刷新状态和偏好设置会保存在当前
  浏览器配置文件的 Chrome 扩展本地存储中。
- 每次刷新成功并完成标准化后，扩展会按实例保存配额、计数或支出以及余额观测，
  最多保存 30 天，每个实例最多 1,024 条。最近 48 小时按采集粒度保留；更早的
  留存观测只保留每个 UTC 小时内最后一条。History 绘制配额指标以及以余额为主的
  服务商的余额；计数和其他余额仍会保存但不绘图。History 不保存服务商原始响应或凭据，也不会重建更早历史。
- 浏览器会话 Cookie 和访问凭据用于本次服务数据收集。Kimi 和 Gumloop 的刷新令牌和访问令牌
  保存在基于内存的 `chrome.storage.session` 中，直到浏览器退出（Kimi 见下文，Gumloop 见隐私政策）。
  验证成功的 API 密钥会单独保存在扩展本地存储中，因此手动和定时刷新无需重新打开设置页面。
  Cursor 和 ChatGPT 是另一项例外：一旦授予可选的 cookies 权限（仅在添加这两个服务的第二个账号时询问），
  AI Limits 会把每个这类账号的登录 cookie 保存在 `chrome.storage.local` 中，之后即使该账号成为唯一连接也仍然保留。
  保存的登录只发送给该服务，并在断开该账号时删除。具体保存哪些 cookie、何时保存，见隐私政策。
- 只要仍有至少一个已连接的服务，自动刷新就会默认开启，并大约每 15 分钟
  运行一次。你可以在“Settings”中关闭它。

Kimi 定时刷新绝不会打开标签页。交互式 Connect 或 Refresh 最多打开一个非活动
的临时 Kimi 标签页，最多等待 30 秒完成恢复，并且只关闭它自己创建的标签页。
恢复会等到 Kimi 页面加载完成，并让标签页继续打开一段时间，以便 Kimi 替换过期
的会话令牌。扩展读取已打开 Kimi 页面中名称完全匹配的 `access_token` 项，
不会读取 Kimi Cookie；浏览器关闭或 API 错误可能延迟或阻止尽力清理。
每次读取 Kimi 页面时，扩展还会把该页面的 `refresh_token` 保存在基于内存的
`chrome.storage.session` 中，浏览器退出时会清除它。在浏览器重启之前，
定时刷新会用它直接向 Kimi 续期短效访问令牌，无需打开标签页。

Cursor Connect 或手动 Refresh 会优先使用一个已经打开的 `cursor.com` 标签页。
如果当前没有打开的标签页，它们可能会短暂打开一个非活动的
`https://cursor.com/dashboard/spending` 标签页，最多等待 10 秒，读取后只关闭
自己创建的标签页。这条自有标签页路径与 Kimi 共用同一套辅助逻辑。AI Limits
不会激活标签页，也不会关闭用户自己打开的标签页。它不会直接检查页面渲染内容、
浏览器存储或 Cookie 值；Chrome 仍会把已登录的 Cursor Cookie 附加到这些固定
的同源请求。定时刷新可能以同样方式读取已经打开的 `cursor.com` 标签页，但绝不会
新建标签页。卡片会
显示 Cursor 模型与其他模型的月度限额，以及 Grok Bot 每周用量。明细视图按
Cursor Models 和 Other Models 分组列出各模型的包含用量，并显示输入、输出、
费用以及服务商合计。该明细界面是通用的，其他服务以后也可以接入；目前只有
Cursor 会填充它。没有打开的 `cursor.com` 标签页时，这些值可能缺失或过时。更早的
Grok Bot 数值可能会保留到它的每周重置；用量明细会按自己的周期过期；此前读到的额外
Credits 余额会保留到下一次页面读取替换它。它们都不会被记成新的观测。

ElevenLabs 设置流程会在普通标签页中打开其官方 API 密钥页面。如果你需要先
登录，指南会保持打开，并允许再次打开该页面。指南要求创建仅含 **User → Read**
且不含生成或写入权限的密钥，然后在保存前验证只读订阅请求。ElevenLabs 并未
正式公布该接口与权限选项的精确对应关系，因此以连接检查结果为准；AI Limits
不会静默扩大权限。连接成功后，ElevenLabs 的手动和定时刷新都会在后台运行，
不会打开标签页。密钥的本地存储边界和限制请参阅
[隐私说明（英文）](PRIVACY.md)。

刷新和“History”历史图表的行为请参阅[常见问题](FAQ.zh-CN.md)，各服务连接方式和
限制请参阅[支持的服务](SUPPORTED_PROVIDERS.zh-CN.md)，完整的数据
生命周期请参阅[隐私说明（英文）](PRIVACY.md)，安全报告方式和限制请参阅
[安全说明（英文）](SECURITY.md)。

## 权限

AI Limits 使用 `storage`、`alarms` 和 `sidePanel`，分别用于本地状态、定时
刷新和用户界面。它还需要 `declarativeNetRequestWithHostAccess`：该权限安装时
不显示警告，且只作用于你授权的来源，仅用于从 Warp 的那一个用量请求中移除
扩展的 `Origin` 请求头，因为 Warp 服务器会拒绝带有该请求头的请求。服务来源权限均为可选权限，只有当你点击 **Connect** 或验证
API 密钥连接时才会逐个请求。New API、LiteLLM、ClawRouter、sub2api 和
LLM Proxy 因来源可配置而声明动态可选主机能力，但 Chrome 实际只会请求设置中
输入的那个实例来源。同一来源的多个实例只共享这一浏览器全局授权；凭据、标签、
用量和 History 始终相互独立。可选的
`scripting` 权限用于 Kimi 交互式恢复、
Cursor 的页面增强、Grok 在 grok.com
页面中读取会话和用量，以及 Gumloop 在页面中读取登录信息。固定 API 密钥服务只会
获得各自 API 来源的可选访问权限；公开设置页面按普通网页打开，不会获得扩展
主机访问权限。扩展不会请求范围更广的 `tabs` 权限。

完整的权限说明和审核步骤请参阅
[Chrome 应用商店文案草稿（英文）](STORE_LISTING.md)。

## 本地开发

请使用 Node 24，以及 `package.json` 中固定版本、由 Corepack 管理的 pnpm。
在仓库根目录运行：

```bash
corepack enable
pnpm install --frozen-lockfile
pnpm dev
```

运行完整测试、类型检查、构建和构建目录验证：

```bash
pnpm verify
```

## 加载未打包扩展

运行 `pnpm verify` 后，打开 `chrome://extensions`，启用
**Developer mode（开发者模式）**，再选择 **Load unpacked（加载已解压的扩展程序）**。
从仓库根目录选择：

```text
dist/chrome-mv3
```

`pnpm build` 会将 WXT 生成的 `.output` 目录暂存到这个可见目录，因此它会在
macOS 文件选择器中正常显示。点击扩展工具栏图标即可打开侧边栏。

## 构建上传用 ZIP

使用以下命令创建并验证 Chrome 应用商店上传文件：

```bash
pnpm verify:zip
```

该命令会重新构建扩展，创建 `.output/ai-limits-0.7.2-chrome.zip`，打开压缩包，
并验证清单、入口文件、权限和禁止包含的文件规则。

## 构建 Edge 和 Firefox 版本

同一份源码可以构建 Microsoft Edge 和 Firefox 商店包：

```bash
pnpm verify:zip       # 先构建 Chrome 版本，供下面的比对使用
pnpm verify:targets
```

该命令会生成 `.output/ai-limits-<version>-edge.zip`、
`.output/ai-limits-<version>-firefox.zip` 和
`.output/ai-limits-<version>-sources.zip`，并检查 Edge 清单与 Chrome 一致、
Firefox 清单声明了附加组件 ID 和数据收集设置，以及源码包只包含已提交的文件。
在 Firefox 中，点击工具栏按钮会以侧边栏形式打开面板。

如需从源码包复现 Firefox 构建（供附加组件审核），请使用 Node 24 并运行
`pnpm install --frozen-lockfile && pnpm zip:firefox`，输出位于 `.output/firefox-mv3`。

## 服务兼容性

使用浏览器会话的服务依赖未公开且不受支持的会话和用量接口。API 密钥服务使用
有文档或已逆向的 HTTP 接口，但响应格式、授权范围、安全验证或可用性仍可能随时
变更。AI Limits 会将格式异常或不可用的响应转换为有界的健康状态，但无法保证
持续兼容。

## 参与贡献

提交修改前请阅读[贡献指南（英文）](CONTRIBUTING.md)。本项目使用
[GitHub Issues](https://github.com/get-ai-limits/ai-limits/issues) 提供公开支持和
错误报告。请勿在 Issue 中包含 Cookie、访问凭据、私人用量数据或其他机密信息。

## 社区

感谢 [LINUX DO](https://linux.do/) 为中文开发者提供交流与反馈的平台。本致谢不代表双方
存在隶属、合作或官方背书关系。

## 许可证

[MIT](LICENSE) © 2026 TiantianFlow
