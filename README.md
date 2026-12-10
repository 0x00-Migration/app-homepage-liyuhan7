# Homepage for Dopame OS

> **高可定制自托管仪表盘与桌面启动台** — 完整内置 Next.js `16.5.0` standalone 后端、零外置依赖、离线图标库、双语可视化配置中心、配置快照回滚，以及 **11 项总管可执行动作**与全量页面语义树支持。

| 运行形态 | 通信与持久化 | 功能覆盖 | 总管能力 |
| :--- | :--- | :--- | :--- |
| 随包 Next.js `16.5.0` standalone | `AF_UNIX`（`3000.sock`）<br>`$ACDE_APP_DATA/` 持久化 | 5 项核心功能 + 4 项桌面新功能 | 页面语义树全覆盖 + 11 个 `actions` |

## 原项目

- **地址**：<https://github.com/gethomepage/homepage>
- **版本**：`v2.9.1`（commit `ba7db55cb5ce0d5999d1a0d85b8b153dfd927d54`）
- **许可证**：`GPL-3.0`（见根目录 [LICENSE](LICENSE)）

## 改了什么

相对上游 `gethomepage/homepage v2.9.1`，全部源码改动均沉淀为独立补丁存放于 [patches/](patches/)：

| 补丁 / 模块 | 改了什么 | 为什么 |
| :--- | :--- | :--- |
| [0001-dopame-host-and-config-dir.patch](patches/0001-dopame-host-and-config-dir.patch) | 放行 `acde.local` 等本地 Host；配置/资源/`.env` 重定向至 `$ACDE_APP_DATA`；内置 `en`/`zh-Hans` 语言包与 Bun 导出追踪；关闭本地 `AF_UNIX` gzip；日历组件改为静态映射；代理层内置 `HTTP CONNECT` 与 IPv4 重试；纯 JS 替换 `cpu-features` | 适配 Dopame 同源沙箱、Linux Bun standalone 打包运行、多环境持久化及代理网络连通 |
| [0002-default-skeleton-configs.patch](patches/0002-default-skeleton-configs.patch) | 预置双页签开箱配置（`Dashboard` / `More Feeds & Refs`）、26 枚离线彩色 SVG 图标与本地壁纸 `public/images/backdrop.jpg`；顶栏组件增加 `whitespace-nowrap` | 首次启动无需手工编写 YAML 即可呈现完整服务、书签、实时指标与天气信息，避免中英文顶栏折行截断 |
| [0003-resources-disk-fallback.patch](patches/0003-resources-disk-fallback.patch) | 主机资源接口改用原生 `os.cpus()` / `os.uptime()` / `fs.statfsSync()` 并加缓存与回退；搜索联想升级 UA、4 秒超时与静默降级；搜索栏改为原生 `<ContainerForm>` 与键盘下拉交互 | 消除高频子进程采集开销、兼容 Linux `/` 与 Windows 盘符，并保证搜索联想在直连与代理下稳定响应 |
| [0004-dopame-bridge-and-config-editor.patch](patches/0004-dopame-bridge-and-config-editor.patch) | 新增配置、资源、快照回滚、安全打开/启动与图标提取后端接口；客户端动态接入 `acde:open` / `acde:apps` / `acde:actions` / `acde:launch`；新增 5 页签双语配置中心、应用启动器、`Ctrl+K` 快速启动与 11 个总管动作；壁纸模糊固定至 `#background` 并开启 SWR 去重 | 让用户在桌面内完成全部配置、备份回滚与本机应用拉起，补齐无障碍语义并打通总管读写闭环 |
| [acde.config.jsonc](acde.config.jsonc) 等平台配置 | 新增应用清单（`id: "homepage"`、`framework: "next"`、`size: [1280, 800]`、`capabilities` 与 11 个 `actions`）、`.acde-sdk/` 与 `bun.lock` | 声明 Dopame 应用运行规格、权限边界与总管工具 Schema |

<details>
<summary>展开文件级改动明细</summary>

- **运行环境与持久化（`0001`）**
  - `src/utils/auth.js`：放行 `acde.local`、`localhost`、`127.0.0.1`、`[::1]`（兼容端口与 `HOMEPAGE_ALLOWED_HOSTS`）。
  - `next-i18next.config.js`、`next.config.js`：`i18n.locales` 设为 `["en", "zh-Hans"]`（默认 `en`）；关闭局域通道 gzip（`compress: false`）；`outputFileTracingIncludes` 追加 `./src/skeleton/**`、`./public/locales/{en,zh-Hans}/**` 及 `jose` / `@panva/hkdf` / `react-dom` 的 Bun 导出文件。
  - `src/utils/config/config.js`：`CONF_DIR` 优先 `HOMEPAGE_CONFIG_DIR`，其次 `ACDE_APP_DATA/config`；导出 `ASSETS_DIR`、`ENV_FILE`、`getDotEnvVars`、`resetConfigToDefault`；合并读取本地 `.env` 的 `HOMEPAGE_VAR_*` / `HOMEPAGE_FILE_*` 并在保存时刷新缓存；多路径定位骨架文件并提供默认回退。
  - `src/widgets/calendar/component.jsx`：将日历集成动态路径导入改为显式静态映射表，防止 `next build --webpack` 卷入 `*.test.jsx`。
  - `src/utils/proxy/http.js`：内置零依赖 `HTTP CONNECT` 隧道（支持 `HTTPS_PROXY`/`HTTP_PROXY`/`NO_PROXY`），遇瞬时 `ECONNRESET` 以 IPv4 重试一次，`cachedRequest` 仅缓存成功响应。
  - `package.json`、`src/utils/noop-cpu-features/*`：移除 `only-allow pnpm`，接入本地 `@acde/api`（`file:./.acde-sdk`），经 `overrides` 将 `cpu-features` 原生插件替换为纯 JS 空实现。
- **开箱骨架与顶栏排版（`0002`）**
  - `src/skeleton/*.yaml`、`public/icons/*.svg`、`public/images/backdrop.jpg`：默认英文且不锁死 `theme`/`color`（保留原版页脚明暗切换与 22 色调色板）、`blockStyle: refined`、`useEqualHeights: true`、默认关闭卡片级 `cardBlur`；顶栏预置 `resources`（`refresh: 5000`）、`openmeteo` 天气、时钟与搜索；`Dashboard` 含 `Live Services`（3 张带 `customapi` + `siteMonitor` 的卡片）、`Live Feeds & Schedule`（`Next.js Blog` RSS + 月视图 `Calendar`）、`Dopame & Dev Portal`（4 张卡片）及 `Community & Docs` / `Tools & Search` 书签；`More Feeds & Refs` 含扩展 RSS 与速查书签。
  - `src/components/widgets/{datetime/datetime.jsx,widget/primary_text.jsx,widget/secondary_text.jsx,widget/resource.jsx}`：补充 `whitespace-nowrap`。
- **主机资源与搜索组件（`0003`）**
  - `src/pages/api/widgets/resources.js`：原生 CPU 采样差值、运行时间、30 秒缓存磁盘查询（带 `si.fsSize()` 与首个挂载点回退）及带 TTL/并发去重的内存采集。
  - `src/pages/api/search/searchSuggestion.js`、`src/components/widgets/search/search.jsx`：标准浏览器 UA、4 秒超时、百度联想改用 `https://`，前端支持防抖下拉、显式提交按钮、键盘选择与引擎切换。
- **桌面桥接、配置中心与总管闭环（`0004`）**
  - `src/pages/api/dopame/config.js`：受 `withAllowedHost` 保护，读写与重置全部 9 份配置文件及 `.env`，返回带行/列号的 YAML 报错并刷新缓存。
  - `src/pages/api/dopame/assets/{index.js,[...path].js}`：受 `withAllowedHost` 保护，持久化自定义图标与壁纸至 `ACDE_APP_DATA/assets/{icons,images}`（限扩展名、5 MB 上限、防路径穿越、SVG 返回 `sandbox` CSP）。
  - `src/pages/api/dopame/snapshot.js`：受 `withAllowedHost` 保护，持久化整包快照至 `ACDE_APP_DATA/snapshots/`（保留最近 15 份），导入前全量校验 YAML 语法与结构并自动生成 `pre-restore` 保护快照，支持时间线回滚。
  - `src/pages/api/dopame/{open.js,launch.js,extract-icon.js}`：安全外链/桌面协议打开、仅放行已配置 `dopame-exec://` 的本机程序启动（`shell: false`）以及跨平台真实应用图标提取持久化。
  - `src/components/dopame/{i18n.js,widgetCatalog.js,configHelpers.js,DopameSelect.jsx,QuickManagePanel.jsx,SnapshotsPanel.jsx,DopameBridge.jsx}`、`src/pages/{_app.jsx,index.jsx}`、`src/components/toggles/theme.jsx`：客户端桥接、可视化配置中心、`Quick Launch`、总管 11 个 action 处理器、主题切换语义按钮及 `SWRConfig` 去重。

</details>

## 服务

- **随包带的**：
  - **进程与版本**：Next.js `16.5.0` standalone 后端（`.acde/backend/server.js`），由 `acdev` 在 Bun 运行时托管。
  - **通信方式**：端口 `3000`；Linux / Dopame OS 经 `AF_UNIX` 套接字（`$ACDE_APP_SOCKETS/3000.sock`）通信，Windows 经 `acdev` 私有管道（`ACDE_APP_CHANNEL=fd`）通信，不监听宿主机 TCP 端口。
  - **数据持久化**：首次启动自动从骨架复制到 `$ACDE_APP_DATA/config/`（9 份配置文件与 `.env`）；自定义图标/壁纸存于 `$ACDE_APP_DATA/assets/`；配置快照存于 `$ACDE_APP_DATA/snapshots/`；已有用户数据重启后保留、不会被覆盖。
- **现场安装的**：无（零外部数据库或第三方服务依赖）。
- **构建与自检命令**：
  ```sh
  bun install --frozen-lockfile
  acdev check --platform linux
  acdev build
  ```

## 核心功能怎么验

1. **按 `services.yaml` 显示服务分组和卡片**
   - **操作**：启动应用，浏览默认 `Dashboard` 页签，并切换至 `More Feeds & Refs` 页签。
   - **预期**：完整渲染 `Live Services`（`npmmirror Registry`、`GitHub Status`、`Cloudflare Status` 实时指标）、`Live Feeds & Schedule`（`Next.js Blog` RSS 与月视图 `Calendar`）及 `Dopame & Dev Portal`（4 张门户卡片）；次页签显示扩展订阅与速查分组。

   ![按 services.yaml 显示服务分组和卡片](docs/screenshots/01-services-groups.png)

2. **书签（`bookmarks.yaml`）显示并能点开**
   - **操作**：在 `Dashboard` 页签向下滚动至书签区，点击任意书签（如 `Homepage Docs`）。
   - **预期**：清晰显示 `Community & Docs` 与 `Tools & Search` 共 6 条书签（次页签另有 `Self-Hosted Reference` 4 条）；点击后经 `acde:open` / `/api/dopame/open` 在默认浏览器打开，右下角弹出 `Opened gethomepage.dev in default browser` 提示。

   ![书签显示并点击打开反馈](docs/screenshots/02-bookmarks-open.png)

3. **搜索小组件输入关键字出现联想建议（由后端代理）**
   - **操作**：点击顶部搜索栏（默认 `Bing`，可下拉切换 `Baidu` / `DuckDuckGo` / `Google`），输入关键字 `homepage`（需代理时可在 `.env` 配置 `HTTPS_PROXY`）。
   - **预期**：经后端 `/api/search/searchSuggestion` 代理返回实时联想下拉列表，支持方向键/回车或点击建议项提交搜索。

   ![搜索小组件后端代理联想建议](docs/screenshots/03-search-suggestions.png)

4. **服务卡片显示 `siteMonitor` 响应时间（不验 ping）**
   - **操作**：打开首页等待数秒，观察 `Live Services` 与 `Dopame & Dev Portal` 卡片右上角。
   - **预期**：配置了 `siteMonitor` 的卡片显示绿色毫秒延迟徽标（如 `133 ms`、`1,980 ms`），同时展示 `customapi` 实时状态指标。

   ![服务卡片 siteMonitor 响应时间](docs/screenshots/04-sitemonitor-latency.png)

5. **`resources` 小组件显示本机 CPU、内存、磁盘**
   - **操作**：观察顶部 `resources` 信息栏。
   - **预期**：实时展示本机 CPU 使用率、内存可用容量（`Free`）、磁盘可用空间（`Free`）与系统运行时长（`UP`），与 `openmeteo` 天气、日期时间单行整齐排布，无折行或截断。

   ![resources 小组件显示本机 CPU、内存与磁盘](docs/screenshots/05-resources-widget.png)

## 新功能

### 1. 双语可视化配置中心（`Edit Config` / `配置中心`）
- **用途**：原版 Homepage 需手工编辑 YAML 与静态资源目录且缺少内置语言切换入口；本应用整合 5 页签配置中心——`Quick Manage`（40 个精选预设 + 171 个上游组件搜索、`Bookmarks`、10 个顶栏 `Info Widgets` 与外观/中英双语一键切换）、`Config Files (9)`（全部 9 份配置编辑、预设插入、导入导出、恢复默认与 YAML 行列号报错）、`Variables (.env)`、`Assets`（自定义图标/壁纸上传与一键设壁纸）和 `Snapshots`。
- **验证步骤**：点击底部 `Edit Config` → 在 `Quick Manage` 搜索组件或调整顶栏并保存 → 在 `Config Files (9)` 输入非法 YAML 确认行列号错误提示 → 在 `Assets` 上传图片并一键设为壁纸 → 切换 `中文` / `EN` 并重启应用，确认语言与全部修改持久保留。

### 2. 配置整包快照备份与一键回滚（`Snapshots & Backup` / `快照与回滚`）
- **用途**：原版缺少配置快照、整包迁移与防误改回滚机制；支持将全部 9 份配置与 `.env` 导出为 JSON 快照或保存为 `$ACDE_APP_DATA/snapshots/` 本地命名检查点（保留最近 15 份），导入恢复前全量校验 YAML 语法与核心结构（不通过返回 `400` 且零写入）并自动生成 `pre-restore` 保护快照，回滚按时间线清理回滚点之后的快照。
- **验证步骤**：打开配置中心 `Snapshots` 页签（或 `Ctrl+K` 搜索 `Snapshots`）→ 依次保存 `S1`、`S2`、`S3` → 修改配置并导出 JSON 快照 → 向 `/api/dopame/snapshot` 提交非法 YAML 确认返回 `400` 且现行配置无损 → 回滚至 `S2` 确认保留 `S1`/`S2` 并自动清理 `S3` → 重启应用验证配置与历史列表持久生效。

### 3. Dopame OS 与本机日常应用启动器（`Apps & Launcher` / `应用启动器`）
- **用途**：将仪表盘扩展为桌面启动台，一键列出并固定已安装 Dopame 应用（`dopame-app://<appId>`）、配置本机程序（`dopame-exec://...`，优先 `acde:launch`，回退白名单校验的 `/api/dopame/launch`）与安全桌面协议（`vscode://`、`obsidian://`、`weixin://` 等），并支持自动提取真实应用图标持久化到本地资源库。
- **验证步骤**：打开配置中心 `Apps & Launcher` 查看已装应用列表或新增目标并点击「提取应用图标」保存；测试未写入配置的 `dopame-exec://` 返回 `403`、`file:`/`javascript:` 返回 `400`、已保存目标返回 `200` 并成功拉起。

### 4. 全局快速启动与命令检索面板（`Quick Launch`，`Ctrl+K`）
- **用途**：一键模糊检索并直达任意服务卡片、书签、应用启动器条目，内置打开配置中心、直达快照回滚与切换语言命令，全键盘操作并避免在编辑弹窗打开时误触发。
- **验证步骤**：点击底部 `Quick Launch` 或按 `Ctrl+K` → 输入 `GitHub`、`Config` 或 `Snapshots` 过滤 → 使用 `↑`/`↓` 与 `Enter` 执行，按 `Escape` 关闭。

## 总管

### 总管能操作

全页面采用原生语义控件并随中英文自动切换标签，经 `acdev inspect` 与 Dopame 总管均可按控件角色和名称直接操作：

| 页面区域 | 控件角色与无障碍名称 | 交互与状态反馈 |
| :--- | :--- | :--- |
| 顶部搜索栏 | `combobox "Search…"`、`button "Submit search"`、`button "Search engine: Bing"`、`listbox "Select search engine"`、`listbox "Search suggestions"` 及对应 `option` | 支持下拉切换引擎、键盘选择建议与提交搜索 |
| 页签与主体 | `tab "Dashboard"` / `"More Feeds & Refs"`、分组折叠 `button`（含 `heading [level=2]`）、服务卡片与书签 `link` | 页签切换与外链打开均有可见 Toast 反馈 |
| 底部操作栏 | `button "Change color"`、`button "Edit Config"`、`button "Quick Launch"`、语言切换 `button`、刷新与主题切换 `button`（带 `aria-pressed`） | 一键打开配置、命令面板、切换双语与明暗主题 |
| 配置中心与快照 | `dialog [modal]`、5 个 `tab`（含 `"Snapshots"` / `"快照与回滚"`）、自定义 `combobox`/`listbox`、`button "Export Snapshot (JSON)"` / `"Import & Restore"` / `"Create Checkpoint"` / `"Restore"` / `"Delete"` | 表单校验、保存、导入与回滚结果通过 `role="status"` / `role="alert"` 实时呈现 |

### 总管能调用

在 [acde.config.jsonc](acde.config.jsonc) 声明 11 个读写与启动闭环动作，由客户端通过 `acde:actions` 动态注册；各动作对应任务、测试参数与预期结果如下：

| 动作（权限） | 对应核心任务 | 测试参数 | 预期结果 |
| :--- | :--- | :--- | :--- |
| `list_services`<br>只读 | 核心 1 / 4：服务分组与延迟 | `includeStatus: true` | 返回 `ok: true` 及服务分组、卡片、`widgetType` 与实时 `siteMonitor` 毫秒数 |
| `list_bookmarks`<br>只读 | 核心 2：书签分组读取 | `{}` | 返回 `ok: true` 及 `bookmarks.yaml` 全部书签分组与链接 |
| `search_suggestions`<br>只读 | 核心 3：代理搜索联想 | `query: "homepage"`<br>`providerName: "Bing"` | 返回 `ok: true` 及 Bing 实时联想词数组 |
| `get_system_resources`<br>只读 | 核心 5：主机资源采集 | `diskTarget: "/"` | 返回 `ok: true` 及本机 CPU、内存与 `/` 磁盘容量和可用空间 |
| `add_bookmark`<br>写入 | 核心 2 扩展：新增书签 | `group: "Tools & Search"`<br>`name: "Example"`, `href` | 返回 `ok: true, persisted: true`，写入 `bookmarks.yaml` 且重启保留 |
| `remove_bookmark`<br>需审批 | 核心 2 扩展：删除书签 | `group: "Tools & Search"`<br>`name: "Example"` | 经系统审批后返回 `ok: true`，从 `bookmarks.yaml` 移除并刷新页面 |
| `upsert_service`<br>写入 | 核心 1 / 4 扩展：增改服务 | `group`, `name: "My API"`<br>`href`, `siteMonitor` | 返回 `ok: true`，写入 `services.yaml` 并渲染卡片与延迟徽标 |
| `remove_service`<br>需审批 | 核心 1 扩展：删除服务 | `group: "Dopame & Dev Portal"`<br>`name: "My API"` | 经系统审批后返回 `ok: true`，从 `services.yaml` 移除并刷新页面 |
| `update_settings`<br>写入 | 新功能 1：外观与双语 | `language: "zh-Hans"` | 返回 `ok: true`，更新 `settings.yaml`，切换中文界面且重启保留 |
| `list_installed_apps`<br>只读 | 新功能 3：已装应用 | `{}` | 返回 `ok: true` 及经 `acde:apps.list()` 获取的已安装应用列表 |
| `launch_app`<br>写入 | 新功能 3：拉起应用 | `target: "dopame-app://files"` | 返回 `ok: true` 并经 `acde:open` 打开目标；未授权目标返回错误拒绝 |

**自然语言控制示例**（可直接向 Dopame 总管发送以下指令验收）：

| 对总管说（自然语言指令） | 预期调用动作 | 预期结果 |
| :--- | :--- | :--- |
| “看看 Homepage 里有哪些服务，并查一下实时响应时间” | `list_services` | 返回服务分组、卡片及 `siteMonitor` 实时毫秒延迟 |
| “查一下当前主机的 CPU、内存和磁盘使用情况” | `get_system_resources` | 返回本机 CPU、内存与 `/` 磁盘容量及可用空间 |
| “帮我在 Homepage 的 Tools & Search 里加一个书签 Example，网址 https://example.org” | `add_bookmark` | 写入 `bookmarks.yaml` 持久化，页面刷新后仍保留 |
| “把 Homepage 里的 Example 书签删掉” | `remove_bookmark`（需审批） | 触发系统审批确认框，允许后从 `bookmarks.yaml` 删除 |
| “用 Bing 查一下 homepage 的搜索联想建议” | `search_suggestions` | 经后端代理返回实时联想词数组 |
| “把 Homepage 界面语言切到简体中文” | `update_settings` | 更新 `settings.yaml` 并切换为中文，重启保留 |

**CLI 本地联调命令**：

```sh
echo '{"includeStatus":true}' | acdev action homepage list_services -
echo '{}' | acdev action homepage list_bookmarks -
echo '{"query":"homepage","providerName":"Bing"}' | acdev action homepage search_suggestions -
echo '{"diskTarget":"/"}' | acdev action homepage get_system_resources -
echo '{"group":"Tools & Search","name":"Example","href":"https://example.org","abbr":"EX"}' | acdev action homepage add_bookmark -
echo '{"group":"Tools & Search","name":"Example"}' | acdev action homepage remove_bookmark -
echo '{"group":"Dopame & Dev Portal","name":"My API","href":"https://npmmirror.com","siteMonitor":"https://npmmirror.com"}' | acdev action homepage upsert_service -
echo '{"group":"Dopame & Dev Portal","name":"My API"}' | acdev action homepage remove_service -
echo '{"language":"zh-Hans"}' | acdev action homepage update_settings -
echo '{}' | acdev action homepage list_installed_apps -
echo '{"target":"dopame-app://files"}' | acdev action homepage launch_app -
```

## AI 工具

- **Antigravity**（Gemini 模型代理）：迁移适配、功能开发、真机验收与文档整理。
