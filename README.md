# Homepage for Dopame OS

## 原项目
- 地址：<https://github.com/gethomepage/homepage>
- 版本：`v2.9.1`（`ba7db55cb5ce0d5999d1a0d85b8b153dfd927d54`）
- 许可证：`GPL-3.0`（见根目录 `LICENSE`）

## 改了什么
相对上游 `gethomepage/homepage v2.9.1` 的全部源码改动如下（对应 [`patches/`](./patches/)）：

- **Dopame 运行环境、持久化与双语语言包适配**（[`0001-dopame-host-and-config-dir.patch`](./patches/0001-dopame-host-and-config-dir.patch)）：
  - `src/utils/auth.js`：放行 `acde.local`、`localhost`、`127.0.0.1`、`[::1]`（兼容端口与 `HOMEPAGE_ALLOWED_HOSTS`），使页面在 Dopame 同源 `http://acde.local` 下可直接访问。
  - `next-i18next.config.js`、`next.config.js`：将 `i18n.locales` 扩展为 `["en", "zh-Hans"]`（默认 `en`）；`outputFileTracingIncludes` 追加 `./src/skeleton/**`、`./public/locales/en/**` 与 `./public/locales/zh-Hans/**`，确保 standalone 打包产物包含默认骨架与中英双语语言包。
  - `src/utils/config/config.js`：`CONF_DIR` 优先读取 `HOMEPAGE_CONFIG_DIR`，其次 `ACDE_APP_DATA/config`；导出 `ASSETS_DIR`（`ACDE_APP_DATA/assets`）、`ENV_FILE`（`ACDE_APP_DATA/config/.env`）、`getDotEnvVars` 与 `resetConfigToDefault`；`getCachedEnvironmentVars` 合并读取本地 `.env` 中的 `HOMEPAGE_VAR_*` / `HOMEPAGE_FILE_*` 并支持保存时刷新缓存；`checkAndCopyConfig` 多路径定位骨架文件并提供全套默认文件回退。
  - `src/widgets/calendar/component.jsx`：将日历集成的动态路径导入改为显式静态映射表，使 Next.js 16.5 Turbopack 生产构建不会将同目录 `*.test.jsx` 卷入产物。
  - `src/utils/proxy/http.js`：内置零依赖 `HTTP CONNECT` 隧道，支持读取系统或 `.env` 中的 `HTTPS_PROXY`/`HTTP_PROXY`（自动绕过本地地址与 `NO_PROXY`）；`httpProxy` 遇瞬时 `ECONNRESET` 时以 IPv4 重试一次并支持超时与静默错误选项，`cachedRequest` 仅缓存成功响应。
  - `package.json`、`src/utils/noop-cpu-features/*`：移除 `only-allow pnpm` 限制，加入 `@acde/api` 与 `acde:*` 脚本；通过 `overrides` 将 `dockerode > docker-modem > ssh2` 的可选 V8 NAN 原生插件 `cpu-features` 替换为纯 JS 空实现，以满足 Dopame / Bun 运行时要求。
- **开箱即用实时服务配置、离线图标库与顶栏排版适配**（[`0002-default-skeleton-configs.patch`](./patches/0002-default-skeleton-configs.patch)，另含 `public/images/backdrop.jpg`）：
  - `src/skeleton/*.yaml` 与 `public/icons/*.svg`（26 枚离线彩色 SVG 图标）：预置默认英文、暗色毛玻璃视觉（不锁死 `theme`/`color`，保留原版页脚明暗主题与 22 色调色板开关；启用 `cardBlur: md`、`blockStyle: refined`、本地暗色壁纸 `/images/backdrop.jpg`）与双页签布局（`Dashboard` / `Feeds & Calendar`）：
    - 顶部信息栏：主机资源（CPU、内存、磁盘、运行时长）、`openmeteo` 实时天气、时钟与多引擎搜索。
    - `Dashboard` 页签：3 张带 `customapi` 实时指标与 `siteMonitor` 的服务卡片（`npmmirror Registry`、`GitHub Status`、`Cloudflare Status`）、3 张生态与文档卡片及 2 组 6 条书签。
    - `Feeds & Calendar` 页签：2 张实时 RSS `feed` 卡片（`Next.js Blog`、`Node.js Blog`）与月视图 `calendar` 日历卡片。
  - `src/components/widgets/{datetime/datetime.jsx,widget/primary_text.jsx,widget/secondary_text.jsx,widget/resource.jsx}`：增加 `whitespace-nowrap`，避免中英文模式下顶栏天气、日期与运行时长换行挤压或截断。
- **磁盘查询与搜索组件适配**（[`0003-resources-disk-fallback.patch`](./patches/0003-resources-disk-fallback.patch)）：
  - `src/pages/api/widgets/resources.js`：当磁盘监控请求 `/` 未命中精确挂载点时回退至首个磁盘设备 `fsSize[0]`，不影响 Linux `/` 精确匹配。
  - `src/pages/api/search/searchSuggestion.js`：将搜索联想请求升级为标准浏览器 UA、设置 4 秒超时与不可达静默降级返回空列表，百度联想地址使用 `https://`，确保各引擎在直连或代理下均稳定可用。
  - `src/components/widgets/search/search.jsx`：改为原生 `<ContainerForm callback={handleSubmit}>` 结构，支持防抖联想下拉、显式搜索提交按钮、方向键/回车/点击建议提交以及搜索引擎下拉切换。
- **Dopame 系统能力桥接、双语可视化配置中心、应用启动器与总管闭环**（[`0004-dopame-bridge-and-config-editor.patch`](./patches/0004-dopame-bridge-and-config-editor.patch)）：
  - `src/pages/api/dopame/config.js`：受 `withAllowedHost` 保护的配置接口，支持读写与一键重置全部 9 份原版配置文件（`services.yaml`、`bookmarks.yaml`、`widgets.yaml`、`settings.yaml`、`docker.yaml`、`kubernetes.yaml`、`proxmox.yaml`、`custom.css`、`custom.js`）及本地 `.env` 变量文件，返回带行/列号的 YAML 语法校验错误，写入后同步失效环境变量与 SSR 缓存。
  - `src/pages/api/dopame/assets/{index.js,[...path].js}`：受 `withAllowedHost` 保护的自定义资源管理与读取接口，将自定义图标与壁纸持久化在 `ACDE_APP_DATA/assets/{icons,images}`（限制扩展名与 5 MB 上限、防路径穿越、SVG 返回 `sandbox` CSP 头）。
  - `src/pages/api/dopame/open.js`：受 `withAllowedHost` 保护的外链与桌面应用协议打开接口，放行 `http:`/`https:` 及明确安全的桌面协议白名单（`vscode:`、`cursor:`、`obsidian:`、`notion:`、`steam:`、`weixin:`、`wechat:`、`feishu:`、`lark:`、`dingtalk:`、`slack:`、`discord:`、`tg:`、`mailto:`），严格拒绝 `file:`/`javascript:`/`data:` 等危险协议。
  - `src/pages/api/dopame/launch.js`：受 `withAllowedHost` 保护的本机应用启动接口，仅接受 `dopame-exec://` 目标且强制校验目标已保存在 `services.yaml` 或 `bookmarks.yaml` 中（未保存目标返回 403），以 `shell: false` 启动本机程序。
  - `src/components/dopame/{i18n.js,widgetCatalog.js,configHelpers.js,QuickManagePanel.jsx,DopameBridge.jsx}`、`src/pages/_app.jsx`、`src/pages/index.jsx`：纯客户端动态加载 `acde:open`、`acde:apps`、`acde:actions` 与可选 `acde:launch`；支持一键中英切换（`EN` ↔ `中文`）；提供 4 页签配置中心（5 分类 40 个精选服务组件预设 + 171 个全量上游组件检索 + 10 个顶栏 `widgets.yaml` 信息组件 + Dopame/本机应用启动器 + 外观与语言设置）；注册 11 个总管 action 处理器；提供 `Quick Launch`（`Ctrl+K` 快捷键与弹窗冲突保护）。
  - `src/components/toggles/theme.jsx`：为主题切换图标包裹语义 `<button>` 与 `aria-label`/`aria-pressed`。
- **Dopame 应用配置**：新增 [`acde.config.jsonc`](./acde.config.jsonc)（`id: "homepage"`、`framework: "next"`、`size: [1280, 800]`、`capabilities: { openFiles: true, open: true, launch: true }`、`optional: ["launch"]` 与 11 个 `actions`）及 `bun.lock`。

## 服务
- **随包带的**：Next.js standalone 后端（`.acde/backend/server.js`，Next.js `16.5.0`），由 `acdev` 托管，端口 `3000`；Linux / Dopame OS 经 `AF_UNIX`（`$ACDE_APP_SOCKETS/3000.sock`）通信，Windows 经私有管道（`ACDE_APP_CHANNEL=fd`）通信，不监听宿主机 TCP 端口。
- **现场安装的**：无。

## 核心功能怎么验
1. **实时服务集成卡片（`customapi` + `siteMonitor`）**：运行 `acdev dev` → `Dashboard` 页签显示 `Live Services` 组 3 张实时指标卡片（`npmmirror Registry`、`GitHub Status`、`Cloudflare Status`）及 `Dopame & Docs` 组 3 张卡片，右上角显示绿色 `ms` 延迟，点击卡片在默认浏览器打开并弹出 Toast。
2. **多页签、RSS 订阅与月视图日历**：点击顶栏 `Feeds & Calendar` 页签 → 显示 `Next.js Blog` 与 `Node.js Blog` 最新 5 条 RSS 文章及下方交互式月视图 `Calendar`。
3. **中英双语一键切换与持久化**：默认英文启动 → 点击底部 `中文` 按钮 → 原版顶栏/搜索/延迟与扩展配置中心全部切为简体中文；执行 `acdev stop` 重启 `acdev dev` → 仍保持简体中文；点击 `EN` 切回英文。
4. **搜索、联想与 QuickLaunch**：顶部搜索框支持 `Bing`/`Baidu`/`DuckDuckGo`/`Google` 切换与实时联想（如需代理可在 `.env` 中配置 `HTTPS_PROXY`）；点击 `Quick Launch` 或按 `Ctrl+K` 呼出全局命令面板，按 `Escape` 关闭。
5. **主机资源、实时天气、时钟与主题切换**：顶栏实时显示 CPU、内存、磁盘、运行时长、`Shanghai` 实时天气与日期时间；左下角调色板切换 22 套主题色，右下角切换暗/亮模式。
6. **持久化与稳定性**：通过 `Quick Manage` 添加服务组件、顶栏信息组件或本机应用并重启 → 均保留生效；`acdev console --level errors` 与 `acdev network --failed` 均为空。

## 新功能
- **中英双语一键切换（`EN` ↔ `中文`）**：底部工具栏与 `Quick Manage → Appearance` 支持切换 `en` / `zh-Hans`，写入 `settings.yaml` 持久生效。
- **双语可视化配置中心（`Edit Config` / `配置中心`）**：
  - **`Quick Manage`**：涵盖 `Services`（5 分类 40 个精选服务组件预设 + 171 个全量上游组件搜索配置）、`Bookmarks`、`Info Widgets`（10 个顶栏信息组件管理 `widgets.yaml`）、`Apps & Launcher` 与 `Appearance`（含语言选择）。
  - **`Config Files (9)` / `Variables (.env)` / `Assets`**：管理全部 9 份原版文件与 `.env`，支持预设片段插入、导入/导出、恢复默认、YAML 行列号报错及自定义图标/壁纸上传与一键设为壁纸。
- **Dopame OS 与本机日常应用启动器**：支持 `dopame-app://<appId>`（调用 `acde:open`）、`dopame-exec://...`（优先 `acde:launch`，回退受配置白名单校验的 `/api/dopame/launch`）与安全桌面协议（`vscode://`、`obsidian://` 等）。
  - 验证：在 `Apps & Launcher` 查看 `acde:apps.list()` 或添加本机应用卡片；直接请求未保存在配置的 `dopame-exec://` 返回 `403`，`file:`/`javascript:` 返回 `400`，已保存目标返回 `200`。

## 总管
- **总管能操作**：全页面使用原生语义标签，经 `acdev inspect` 可识别：
  - 搜索栏：`combobox "Search…"`、`button "Submit search"`、`button "Search engine: Bing"`、`listbox "Select search engine"`、`listbox "Search suggestions"` 及对应 `option`。
  - 页签、主体与页脚：`tab "Dashboard"` / `"Feeds & Calendar"`、各分组折叠 `button`（含 `heading [level=2]`）、服务卡片与书签 `link`、左下角调色板 `button "Change color"`、底部 `button "Edit Config"` / `"Quick Launch"` / 语言切换按钮、右下角刷新与主题切换按钮。
  - 配置中心弹窗：`dialog [modal]`、4 页签 `tab`、表单控件、按钮与 `role="status"` / `role="alert"` 反馈区（随语言自动切换中英文标签）。
- **总管能调用**：`acde.config.jsonc` 声明 11 个读写与启动闭环 action，均由 `acde:actions` 动态注册（注：`acdev 0.1.3` 校验和构建均放行但不写入 manifest，`acdev 1.2.3+` 完整写入并可调用）：
  - `list_services`（`readOnly: true`）：返回服务分组、卡片、`widgetType` 及实时 `siteMonitor` 状态与延迟。
  - `list_bookmarks`（`readOnly: true`）：返回 `bookmarks.yaml` 全部书签分组与条目。
  - `search_suggestions`（`readOnly: true`）：查询搜索联想建议（默认 `Bing`）。
  - `get_system_resources`（`readOnly: true`）：读取主机 CPU、内存与磁盘用量。
  - `add_bookmark` / `remove_bookmark`：向 `bookmarks.yaml` 新增或删除书签并持久化。
  - `upsert_service` / `remove_service`：向 `services.yaml` 新增/更新（含任意 Widget 或应用启动目标）或删除服务卡片并持久化。
  - `update_settings`（`destructive: false`）：更新 `settings.yaml` 中的外观与语言配置（含 `language: "en" | "zh-Hans"`、`title`、`headerStyle`、`cardBlur`、`blockStyle`、`theme`、`color`、`backgroundImage`、`hideVersion`）。
  - `list_installed_apps`（`readOnly: true`）：通过 `acde:apps.list()` 列出当前已安装的 Dopame OS 应用。
  - `launch_app`（`destructive: false`）：启动已安装 Dopame 应用（`dopame-app://` 或裸 ID）、已配置的本机程序（`dopame-exec://`）或安全桌面协议 URI。

```powershell
'{"includeStatus":true}' | acdev action homepage list_services -
'{}' | acdev action homepage list_bookmarks -
'{"query":"homepage","providerName":"Bing"}' | acdev action homepage search_suggestions -
'{"diskTarget":"/"}' | acdev action homepage get_system_resources -
'{"group":"Tools & Search","name":"Example","href":"https://example.org","abbr":"EX"}' | acdev action homepage add_bookmark -
'{"group":"Tools & Search","name":"Example"}' | acdev action homepage remove_bookmark -
'{"group":"Dopame & Docs","name":"My API","href":"https://npmmirror.com","siteMonitor":"https://npmmirror.com"}' | acdev action homepage upsert_service -
'{"group":"Dopame & Docs","name":"My API"}' | acdev action homepage remove_service -
'{"language":"zh-Hans"}' | acdev action homepage update_settings -
'{}' | acdev action homepage list_installed_apps -
'{"target":"dopame-app://files"}' | acdev action homepage launch_app -
```

## AI 工具
- **Antigravity**（Gemini 模型代理）
