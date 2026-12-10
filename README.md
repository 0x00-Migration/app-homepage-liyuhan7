# Homepage for Dopame OS

## 原项目
- 地址：<https://github.com/gethomepage/homepage>
- 版本：`v2.9.1`（`ba7db55cb5ce0d5999d1a0d85b8b153dfd927d54`）
- 许可证：`GPL-3.0`（见根目录 `LICENSE`）

## 改了什么
相对上游 `gethomepage/homepage v2.9.1` 的全部源码改动如下（对应 [`patches/`](./patches/)）：

- **Dopame 运行环境、持久化与双语语言包适配**（[`0001-dopame-host-and-config-dir.patch`](./patches/0001-dopame-host-and-config-dir.patch)）：
  - `src/utils/auth.js`：放行 `acde.local`、`localhost`、`127.0.0.1`、`[::1]`（兼容端口与 `HOMEPAGE_ALLOWED_HOSTS`），使页面在 Dopame 同源 `http://acde.local` 下可直接访问。
  - `next-i18next.config.js`、`next.config.js`：将 `i18n.locales` 扩展为 `["en", "zh-Hans"]`（默认 `en`）；关闭局域 AF_UNIX 上的 gzip 压缩（`compress: false`）以规避 Linux Bun + `acde-dom` 分块 gzip 响应偶发不完整 EOF；`outputFileTracingIncludes` 追加 `./src/skeleton/**`、`./public/locales/en/**`、`./public/locales/zh-Hans/**` 以及 `jose` / `@panva/hkdf` / `react-dom` 的 Bun 导出文件，确保 standalone 打包产物在 Linux Bun 运行时完整包含骨架、中英语言包与 Bun 模块入口。
  - `src/utils/config/config.js`：`CONF_DIR` 优先读取 `HOMEPAGE_CONFIG_DIR`，其次 `ACDE_APP_DATA/config`；导出 `ASSETS_DIR`（`ACDE_APP_DATA/assets`）、`ENV_FILE`（`ACDE_APP_DATA/config/.env`）、`getDotEnvVars` 与 `resetConfigToDefault`；`getCachedEnvironmentVars` 合并读取本地 `.env` 中的 `HOMEPAGE_VAR_*` / `HOMEPAGE_FILE_*` 并支持保存时刷新缓存；`checkAndCopyConfig` 多路径定位骨架文件并提供全套默认文件回退。
  - `src/widgets/calendar/component.jsx`：将日历集成的动态路径导入改为显式静态映射表，使 Next.js 16.5 生产构建（`next build --webpack`）不会将同目录 `*.test.jsx` 卷入产物。
  - `src/utils/proxy/http.js`：内置零依赖 `HTTP CONNECT` 隧道，支持读取系统或 `.env` 中的 `HTTPS_PROXY`/`HTTP_PROXY`（自动绕过本地地址与 `NO_PROXY`）；`httpProxy` 遇瞬时 `ECONNRESET` 时以 IPv4 重试一次并支持超时与静默错误选项，`cachedRequest` 仅缓存成功响应。
  - `package.json`、`src/utils/noop-cpu-features/*`：移除 `only-allow pnpm` 限制，引入本地 `@acde/api`（`file:./.acde-sdk`）与 `acde:*` 脚本；通过 `overrides` 将 `dockerode > docker-modem > ssh2` 的可选 V8 NAN 原生插件 `cpu-features` 替换为纯 JS 空实现，以满足 Dopame / Bun 运行时要求。
- **开箱即用双页签首屏配置、离线图标库与顶栏排版适配**（[`0002-default-skeleton-configs.patch`](./patches/0002-default-skeleton-configs.patch)，另含 `public/images/backdrop.jpg`）：
  - `src/skeleton/*.yaml` 与 `public/icons/*.svg`（26 枚离线彩色 SVG 图标）：预置默认英文、不锁死 `theme`/`color`（保留原版页脚明暗切换与 22 色调色板）、`blockStyle: refined`、`useEqualHeights: true`、默认不叠加卡片级 `cardBlur` 以保证滚动/切换 60fps、本地壁纸 `/images/backdrop.jpg` 与双页签布局（`Dashboard` / `More Feeds & Refs`）：
    - 顶部信息栏：主机资源（CPU、内存、磁盘、运行时长，`refresh: 5000`）、`openmeteo` 实时天气、时钟与多引擎搜索。
    - `Dashboard` 首屏页签：3 张带 `customapi` 实时指标与 `siteMonitor` 的服务卡片（`npmmirror Registry`、`GitHub Status`、`Cloudflare Status`）、`Live Feeds & Schedule` 并排展示 `Next.js Blog` 实时 RSS 与月视图 `Calendar`、4 张 `Dopame & Dev Portal` 卡片及 `Community & Docs` / `Tools & Search` 两组书签。
    - `More Feeds & Refs` 页签：2 张扩展技术 RSS 订阅卡片（`Node.js Blog`、`Cloudflare Blog`）与 4 张 `Self-Hosted Reference` 速查书签。
  - `src/components/widgets/{datetime/datetime.jsx,widget/primary_text.jsx,widget/secondary_text.jsx,widget/resource.jsx}`：增加 `whitespace-nowrap`，避免中英文模式下顶栏天气、日期与运行时长换行挤压或截断。
- **高性能主机资源采集与搜索组件适配**（[`0003-resources-disk-fallback.patch`](./patches/0003-resources-disk-fallback.patch)）：
  - `src/pages/api/widgets/resources.js`：使用原生 `os.cpus()` 采样差值、`os.uptime()`、`fs.statfsSync()`（30s 缓存并带 `si.fsSize()` 与首个挂载点回退）及带 TTL/并发去重的内存采集，消除高频 WMI/子进程阻塞并兼容 Linux `/` 与 Windows 盘符查询。
  - `src/pages/api/search/searchSuggestion.js`：将搜索联想请求升级为标准浏览器 UA、设置 4 秒超时与不可达静默降级返回空列表，百度联想地址使用 `https://`，确保各引擎在直连或代理下均稳定可用。
  - `src/components/widgets/search/search.jsx`：改为原生 `<ContainerForm callback={handleSubmit}>` 结构，支持防抖联想下拉、显式搜索提交按钮、方向键/回车/点击建议提交以及搜索引擎下拉切换。
- **Dopame 系统能力桥接、双语可视化配置中心、应用启动器、渲染性能与总管闭环**（[`0004-dopame-bridge-and-config-editor.patch`](./patches/0004-dopame-bridge-and-config-editor.patch)）：
  - `src/pages/api/dopame/config.js`：受 `withAllowedHost` 保护的配置接口，支持读写与一键重置全部 9 份原版配置文件（`services.yaml`、`bookmarks.yaml`、`widgets.yaml`、`settings.yaml`、`docker.yaml`、`kubernetes.yaml`、`proxmox.yaml`、`custom.css`、`custom.js`）及本地 `.env` 变量文件，返回带行/列号的 YAML 语法校验错误，写入后同步失效环境变量与 SSR 缓存。
  - `src/pages/api/dopame/assets/{index.js,[...path].js}`：受 `withAllowedHost` 保护的自定义资源管理与读取接口，将自定义图标与壁纸持久化在 `ACDE_APP_DATA/assets/{icons,images}`（限制扩展名与 5 MB 上限、防路径穿越、SVG 返回 `sandbox` CSP 头）。
  - `src/pages/api/dopame/snapshot.js`：受 `withAllowedHost` 保护的配置整包快照与回滚接口，将快照持久化于 `ACDE_APP_DATA/snapshots/`（严格防路径穿越、保留最近 15 份）；支持导出全部 9 份配置文件与 `.env` 的 JSON 快照、创建/删除本地检查点、导入恢复前校验全部 YAML 语法并对 `services`/`bookmarks`/`widgets`/`settings` 校验结构（校验不通过即 `400` 且零写入）并自动生成 `pre-restore` 保护快照，以及本地时间线回滚（保留回滚点及之前快照、自动清理其后快照）。
  - `src/pages/api/dopame/open.js`、`launch.js`、`extract-icon.js`：受 `withAllowedHost` 保护的外链/桌面协议打开、本机程序启动（仅放行已写入配置的 `dopame-exec://` 并以 `shell: false` 执行）及跨平台应用图标自动提取接口（支持 Dopame OS 已装包、Linux `.desktop`/XDG 主题、Windows `.exe`/`.lnk`/协议注册表与 macOS `.app` 并持久化为本地资源）。
  - `src/components/dopame/{i18n.js,widgetCatalog.js,configHelpers.js,DopameSelect.jsx,QuickManagePanel.jsx,SnapshotsPanel.jsx,DopameBridge.jsx}`、`src/pages/_app.jsx`、`src/pages/index.jsx`：纯客户端动态加载 `acde:open`、`acde:apps`、`acde:actions` 与可选 `acde:launch`；提供中英切换、5 页签可视化配置中心（含 Portal 自适应下拉栏、必填表单校验与快照备份回滚面板）、应用启动器与 `Ctrl+K` Quick Launch；注册 11 个总管 action 处理器；将壁纸模糊移至静态固定层 `#background` 并提供通透浅色模式与 `SWRConfig` 请求去重（`revalidateOnFocus: false`、`dedupingInterval: 15000`、`keepPreviousData: true`）。
  - `src/components/toggles/theme.jsx`：为主题切换图标包裹语义 `<button>` 与 `aria-label`/`aria-pressed`。
- **Dopame 应用配置**：新增 [`acde.config.jsonc`](./acde.config.jsonc)（`id: "homepage"`、`framework: "next"`、`size: [1280, 800]`、`capabilities: { openFiles: true, open: true, launch: true }`、`optional: ["launch"]` 与 11 个 `actions`）、`acde.config.schema.json`、`.acde-sdk/`（`acdev 1.2.3`）与 `bun.lock`。

## 服务
- **随包带的**：Next.js standalone 后端（`.acde/backend/server.js`，Next.js `16.5.0`），由 `acdev` 托管，端口 `3000`；Linux / Dopame OS 经 `AF_UNIX`（`$ACDE_APP_SOCKETS/3000.sock`）通信，Windows 经私有管道（`ACDE_APP_CHANNEL=fd`）通信，不监听宿主机 TCP 端口。
- **现场安装的**：无。

## 核心功能怎么验
1. **按 `services.yaml` 显示服务分组和卡片**：运行 `acdev dev` 打开默认 `Dashboard` 页签 → 页面按 `services.yaml` 与 `settings.yaml` 布局完整渲染 `Live Services`（`npmmirror Registry`、`GitHub Status`、`Cloudflare Status` 实时指标）、`Live Feeds & Schedule`（`Next.js Blog` 实时 RSS 与月视图 `Calendar`）和 `Dopame & Dev Portal`（4 张门户卡片）；切至 `More Feeds & Refs` 页签可查看扩展订阅分组。

   ![按 services.yaml 显示服务分组和卡片](docs/screenshots/01-services-groups.png)

2. **书签（`bookmarks.yaml`）显示并能点开**：在 `Dashboard` 页签向下滚动至书签区 → 清晰显示 `Community & Docs` 与 `Tools & Search` 两组共 6 条书签（切至 `More Feeds & Refs` 可见 `Self-Hosted Reference` 4 条书签）；点击任意书签（如 `Homepage Docs`）→ 经 `acde:open` / `/api/dopame/open` 在默认浏览器打开目标地址，同时页面右下角弹出 `Opened gethomepage.dev in default browser` 反馈 Toast。

   ![书签显示并点击打开反馈](docs/screenshots/02-bookmarks-open.png)

3. **搜索小组件输入关键字出现联想建议（由后端代理）**：点击顶部搜索栏（默认 `Bing`，支持下拉切换 `Baidu` / `DuckDuckGo` / `Google`）并输入关键字（如 `homepage`）→ 由后端 `/api/search/searchSuggestion` 代理请求返回实时联想列表并展开下拉菜单（如需代理可在 `.env` 中配置 `HTTPS_PROXY`），方向键/回车或点击建议项即可提交搜索。

   ![搜索小组件后端代理联想建议](docs/screenshots/03-search-suggestions.png)

4. **服务卡片显示 `siteMonitor` 响应时间（不验 ping）**：打开首页等待数秒后观察 `Live Services` 与 `Dopame & Dev Portal` 卡片右上角 → 各配置了 `siteMonitor` 的卡片显示绿色毫秒响应时间徽标（如 `133 ms`、`1,980 ms`、`1,894 ms`），并实时展示 `customapi` 服务状态指标。

   ![服务卡片 siteMonitor 响应时间](docs/screenshots/04-sitemonitor-latency.png)

5. **`resources` 小组件显示本机 CPU、内存、磁盘**：观察顶部 `resources` 信息栏 → 实时显示本机 CPU 使用率、内存可用容量（`Free`）、磁盘可用空间（`Free`）与系统运行时长（`UP`），配合 `openmeteo` 实时天气与日期时间单行整齐排布，无折行或截断。

   ![resources 小组件显示本机 CPU、内存与磁盘](docs/screenshots/05-resources-widget.png)

## 新功能
1. **双语可视化配置中心（`Edit Config` / `配置中心`）**
   - **用途**：原版 Homepage 需手动编辑 YAML 与静态资源目录且无内置语言切换入口；配置中心整合 5 大页签——`Quick Manage`（5 分类 40 个精选服务组件预设 + 171 个全量上游组件搜索配置、`Bookmarks`、10 个顶栏 `Info Widgets` 管理 `widgets.yaml`、`Appearance` 外观与中英双语一键切换 `EN` ↔ `中文`）、`Config Files (9)`（9 份配置文件可视化编辑、预设插入、导入/导出、恢复默认与 YAML 行列号报错）、`Variables (.env)`、`Assets`（自定义图标/壁纸上传与一键设壁纸）与 `Snapshots`，并配有深浅色自适应 Portal 下拉栏与必填表单校验。
   - **验证**：点击底部 `Edit Config` 打开弹窗 → 在 `Quick Manage` 搜索任意上游组件或修改顶栏组件保存，在 `Config Files (9)` 写入非法 YAML 查看行列号提示，在 `Assets` 上传图片并一键设为壁纸，通过底部 `中文` / `EN` 按钮切换双语界面并重启 `acdev dev` 验证全部持久化。
2. **配置整包快照备份与一键回滚（`Snapshots & Backup` / `快照与回滚`）**
   - **用途**：原版 Homepage 缺少配置快照、整包迁移导出与防误改回滚机制；支持将全部 9 份配置文件与本地 `.env` 一键打包导出为 JSON 快照或保存为 `$ACDE_APP_DATA/snapshots/` 本地命名检查点（自动保留最近 15 份），导入恢复前校验全部 YAML 语法与 `services`/`bookmarks`/`widgets`/`settings` 结构（校验不通过即 `400` 且不写入任何文件）并自动创建 `pre-restore` 保护快照；本地快照一键回滚遵循时间线回档语义（保留回滚点及之前快照，自动清理其后产生的快照）。
   - **验证**：打开配置中心 `Snapshots` 页签（或 `Ctrl+K` 检索 `Snapshots` 直达）→ 依次保存 `S1`、`S2`、`S3` 检查点 → 修改 `settings.yaml` 或新增书签 → 点击 `Export Snapshot (JSON)` 导出整包快照 → 向 `/api/dopame/snapshot` 提交含非法 YAML 的快照验证返回 `400` 且现行配置未被破坏 → 回滚至 `S2` 并确认时间线保留 `S1`、`S2` 且自动删除 `S3` → 执行 `acdev stop` 重启 `acdev dev` 验证恢复的配置与历史列表持久生效。
3. **Dopame OS 与本机日常应用启动器（`Apps & Launcher` / `应用启动器`）**
   - **用途**：将 Homepage 从纯 Web 导航扩展为 Dopame OS 桌面启动台，支持一键列出并固定已安装 Dopame 应用（`dopame-app://<appId>`，经 `acde:open` 打开）、配置本机程序（`dopame-exec://...`，优先 `acde:launch`，回退白名单校验的 `/api/dopame/launch`）与安全桌面协议（`vscode://`、`obsidian://`、`weixin://` 等），并自动提取应用真实图标持久化到本地资源库。
   - **验证**：在配置中心 `Apps & Launcher` 查看 `acde:apps.list()` 或新增协议/本机应用并点击「提取应用图标」保存；直接请求未保存在配置的 `dopame-exec://` 返回 `403`，`file:`/`javascript:` 返回 `400`，已保存目标返回 `200`。
4. **全局快速启动与命令检索面板（`Quick Launch`，`Ctrl+K`）**
   - **用途**：随时一键模糊检索并直达任意服务卡片、书签、应用启动器条目，同时内置直达配置中心、快照与回滚面板及语言切换命令，全键盘导航（`↑`/`↓`/`Enter`/`Esc`）并带弹窗冲突保护（编辑弹窗开启时不误触发）。
   - **验证**：点击底部 `Quick Launch` 按钮或按 `Ctrl+K` 呼出面板 → 输入关键词（如 `GitHub`、`Config` 或 `Snapshots`）过滤结果 → 方向键选中并回车执行，按 `Escape` 关闭。

## 总管
- **总管能操作**：全页面使用原生语义标签，经 `acdev inspect` 可识别：
  - 搜索栏：`combobox "Search…"`、`button "Submit search"`、`button "Search engine: Bing"`、`listbox "Select search engine"`、`listbox "Search suggestions"` 及对应 `option`。
  - 页签、主体与页脚：`tab "Dashboard"` / `"More Feeds & Refs"`、各分组折叠 `button`（含 `heading [level=2]`）、服务卡片与书签 `link`、左下角调色板 `button "Change color"`、底部 `button "Edit Config"` / `"Quick Launch"` / 语言切换按钮、右下角刷新与主题切换按钮。
  - 配置中心弹窗：`dialog [modal]`、5 页签 `tab`（含 `tab "Snapshots"` / `"快照与回滚"`）、自定义 `combobox`/`listbox` 下拉、快照操作控件（`button "Export Snapshot (JSON)"` / `"导出配置快照"`、`button "Import & Restore"` / `"导入快照恢复"`、`textbox` 备注输入、`button "Create Checkpoint"` / `"保存当前快照"`、历史快照 `button "Restore"` / `"回滚"`、`button "Delete"` / `"删除"` 及页内确认按钮）与 `role="status"` / `role="alert"` 反馈区（随语言自动切换中英文标签）。
- **总管能调用**：`acde.config.jsonc` 声明 11 个读写与启动闭环 action，全面对齐官方 `acdev 1.2.3` 并由 `acde:actions` 动态注册；每个动作对应的核心任务、测试数据与预期结果如下：

| 动作名称 | 风险标注 | 对应核心任务 / 扩展场景 | 测试数据（JSON 参数） | 预期结果 |
| :--- | :--- | :--- | :--- | :--- |
| `list_services` | `readOnly: true` | 核心 1（服务分组与卡片）+ 核心 4（`siteMonitor` 响应时间） | `{"includeStatus":true}` | 返回 `ok: true` 及 `output.groups`（含各服务分组卡片、`widgetType` 与实时 `siteMonitor` 状态/毫秒延迟） |
| `list_bookmarks` | `readOnly: true` | 核心 2（书签分组与条目读取） | `{}` | 返回 `ok: true` 及 `output.groups`（含 `Community & Docs`、`Tools & Search` 等分组与书签名称/URL） |
| `search_suggestions` | `readOnly: true` | 核心 3（后端代理搜索联想） | `{"query":"homepage","providerName":"Bing"}` | 返回 `ok: true`、`output.providerName: "Bing"` 及非空 `output.suggestions` 联想词数组 |
| `get_system_resources` | `readOnly: true` | 核心 5（本机 CPU、内存、磁盘监控） | `{"diskTarget":"/"}` | 返回 `ok: true` 及本机 `output.cpu`、`output.memory` 与 `output.disk`（挂载点 `/` 容量与可用空间） |
| `add_bookmark` | `destructive: false` | 核心 2 扩展（新增书签并持久化） | `{"group":"Tools & Search","name":"Example","href":"https://example.org","abbr":"EX"}` | 返回 `ok: true`、`output.persisted: true`，写入 `$ACDE_APP_DATA/config/bookmarks.yaml` 且重启后保留 |
| `remove_bookmark` | `destructive: true` | 核心 2 扩展（删除书签，触发系统审批） | `{"group":"Tools & Search","name":"Example"}` | 系统确认框批准后返回 `ok: true`，从 `bookmarks.yaml` 移除对应书签并同步刷新页面 |
| `upsert_service` | `destructive: false` | 核心 1 / 核心 4 扩展（新增或更新服务卡片） | `{"group":"Dopame & Dev Portal","name":"My API","href":"https://npmmirror.com","siteMonitor":"https://npmmirror.com"}` | 返回 `ok: true` 并持久化写入 `$ACDE_APP_DATA/config/services.yaml`，页面渲染新卡片及 `siteMonitor` 探测徽标 |
| `remove_service` | `destructive: true` | 核心 1 扩展（删除服务卡片，触发系统审批） | `{"group":"Dopame & Dev Portal","name":"My API"}` | 系统确认框批准后返回 `ok: true`，从 `services.yaml` 移除对应卡片并同步刷新页面 |
| `update_settings` | `destructive: false` | 新功能 1（外观与中英双语设置持久化） | `{"language":"zh-Hans"}` | 返回 `ok: true` 并更新 `$ACDE_APP_DATA/config/settings.yaml`，界面即时切换简体中文且重启后保持 |
| `list_installed_apps` | `readOnly: true` | 新功能 3（列出已安装 Dopame 应用） | `{}` | 返回 `ok: true` 及经 `acde:apps.list()` 获取的已安装应用列表（含 `id`、`label`） |
| `launch_app` | `destructive: false` | 核心 2 / 新功能 3（拉起 Dopame 应用或安全桌面目标） | `{"target":"dopame-app://files"}` | 返回 `ok: true`，经 `acde:open` 拉起目标应用（未配置 `dopame-exec://` 或非法协议返回错误拒绝） |

```powershell
'{"includeStatus":true}' | acdev action homepage list_services -
'{}' | acdev action homepage list_bookmarks -
'{"query":"homepage","providerName":"Bing"}' | acdev action homepage search_suggestions -
'{"diskTarget":"/"}' | acdev action homepage get_system_resources -
'{"group":"Tools & Search","name":"Example","href":"https://example.org","abbr":"EX"}' | acdev action homepage add_bookmark -
'{"group":"Tools & Search","name":"Example"}' | acdev action homepage remove_bookmark -
'{"group":"Dopame & Dev Portal","name":"My API","href":"https://npmmirror.com","siteMonitor":"https://npmmirror.com"}' | acdev action homepage upsert_service -
'{"group":"Dopame & Dev Portal","name":"My API"}' | acdev action homepage remove_service -
'{"language":"zh-Hans"}' | acdev action homepage update_settings -
'{}' | acdev action homepage list_installed_apps -
'{"target":"dopame-app://files"}' | acdev action homepage launch_app -
```

## AI 工具
- **Antigravity**（Gemini 模型代理）
