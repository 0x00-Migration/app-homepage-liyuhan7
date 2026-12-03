# Homepage for Dopame OS

## 原项目
- 地址：<https://github.com/gethomepage/homepage>
- 版本：`v2.9.1`（`ba7db55cb5ce0d5999d1a0d85b8b153dfd927d54`）
- 许可证：`GPL-3.0`（见根目录 `LICENSE`）

## 改了什么
相对上游 `gethomepage/homepage v2.9.1` 的全部源码改动如下（对应 [`patches/`](./patches/)）：

- **Dopame 运行环境与持久化适配**（[`0001-dopame-host-and-config-dir.patch`](./patches/0001-dopame-host-and-config-dir.patch)）：
  - `src/utils/auth.js`：放行 `acde.local`、`localhost`、`127.0.0.1`、`[::1]`（兼容端口与 `HOMEPAGE_ALLOWED_HOSTS`），使页面在 Dopame 同源 `http://acde.local` 下可直接访问。
  - `next.config.js`：`outputFileTracingIncludes` 追加 `./src/skeleton/**`，让 standalone 打包产物包含默认骨架文件。
  - `src/utils/config/config.js`：`CONF_DIR` 优先读取 `HOMEPAGE_CONFIG_DIR`，其次 `ACDE_APP_DATA/config`；导出 `ASSETS_DIR`（`ACDE_APP_DATA/assets`）与 `ENV_FILE`（`ACDE_APP_DATA/config/.env`）；`getCachedEnvironmentVars` 合并读取本地 `.env` 中的 `HOMEPAGE_VAR_*` / `HOMEPAGE_FILE_*` 并支持保存时刷新缓存；`checkAndCopyConfig` 多路径定位骨架文件并提供全套默认文件回退。
  - `src/widgets/calendar/component.jsx`：将日历集成的动态路径导入改为显式静态映射表，使 Next.js 16.5 Turbopack 生产构建不会将同目录 `*.test.jsx` 卷入产物。
  - `src/utils/proxy/http.js`：`httpProxy` 遇到瞬时 `ECONNRESET`/`ETIMEDOUT` 时自动以 IPv4 重试一次，`cachedRequest` 仅缓存成功响应，避免天气等外部 API 因瞬时抖动被长期缓存为错误。
  - `package.json`、`src/utils/noop-cpu-features/*`：移除 `only-allow pnpm` 限制，加入 `@acde/api` 与 `acde:*` 脚本；通过 `overrides` 将 `dockerode > docker-modem > ssh2` 的可选 V8 NAN 原生插件 `cpu-features` 替换为纯 JS 空实现，以满足 Dopame / Bun 运行时要求。
- **开箱即用实时服务配置与多页签布局**（[`0002-default-skeleton-configs.patch`](./patches/0002-default-skeleton-configs.patch)，另含 `public/images/backdrop.jpg`）：
  - `src/skeleton/*.yaml` 与 `public/icons/*.svg`：预置暗色毛玻璃默认视觉（不锁死 `theme`/`color`，保留原版页脚明暗主题与 22 色调色板开关；启用 `cardBlur: md`、`blockStyle: refined`、本地暗色壁纸 `/images/backdrop.jpg`）与双页签布局（`Dashboard` / `Feeds & Calendar`）：
    - 顶部信息栏：主机资源（CPU、内存、磁盘、运行时长）、`openmeteo` 实时天气、时钟与多引擎搜索。
    - `Dashboard` 页签：3 张带 `customapi` 实时指标与 `siteMonitor` 的服务卡片（`npmmirror Registry`、`GitHub Status`、`Cloudflare Status`）、3 张生态与文档卡片及 2 组 6 条书签。
    - `Feeds & Calendar` 页签：2 张实时 RSS `feed` 卡片（`Next.js Blog`、`Node.js Blog`）与月视图 `calendar` 日历卡片。
  - `src/components/widgets/datetime/datetime.jsx`：为日期时间文本增加 `whitespace-nowrap`，避免在盒式顶栏中换行截断。
- **磁盘查询与搜索组件适配**（[`0003-resources-disk-fallback.patch`](./patches/0003-resources-disk-fallback.patch)）：
  - `src/pages/api/widgets/resources.js`：当磁盘监控请求 `/` 未命中精确挂载点时回退至首个磁盘设备 `fsSize[0]`，不影响 Linux `/` 精确匹配。
  - `src/pages/api/search/searchSuggestion.js`：将搜索联想请求升级为标准浏览器 UA，百度联想地址使用 `https://`，确保 Bing 与百度联想接口稳定返回结果。
  - `src/components/widgets/search/search.jsx`：改为原生 `<ContainerForm callback={handleSubmit}>` 结构，支持防抖联想下拉、显式搜索提交按钮、方向键/回车/点击建议提交以及搜索引擎下拉切换。
- **Dopame 系统能力桥接、完整配置/变量/资源管理与快捷启动**（[`0004-dopame-bridge-and-config-editor.patch`](./patches/0004-dopame-bridge-and-config-editor.patch)）：
  - `src/pages/api/dopame/config.js`：新增受 `withAllowedHost` 保护的配置接口，支持读写全部 9 份原版配置文件（`services.yaml`、`bookmarks.yaml`、`widgets.yaml`、`settings.yaml`、`docker.yaml`、`kubernetes.yaml`、`proxmox.yaml`、`custom.css`、`custom.js`）及本地 `.env` 变量文件，写入前做 YAML/分组/`.env` 校验，写入后同步失效环境变量与 SSR 缓存。
  - `src/pages/api/dopame/assets/index.js`、`src/pages/api/dopame/assets/[...path].js`：新增受 `withAllowedHost` 保护的自定义资源管理与读取接口，将自定义图标与壁纸持久化在 `ACDE_APP_DATA/assets/{icons,images}`（限制扩展名与 5 MB 上限、防路径穿越、SVG 返回 `sandbox` CSP 头），供 `services.yaml` 与 `settings.yaml` 直接引用 `/api/dopame/assets/...`。
  - `src/pages/api/dopame/open.js`：新增受 `withAllowedHost` 保护的外链打开接口（仅允许 `http/https`，`shell: false` 呼起系统默认浏览器），在单应用独立模式下 `acde:open` 不可用时作为降级通路。
  - `src/components/dopame/DopameBridge.jsx`、`src/pages/_app.jsx`、`src/pages/index.jsx`：纯客户端动态加载 `acde:open` 与 `acde:actions`；拦截外部链接点击与 `window.open`（优先 `acde:open`，回退 `/api/dopame/open` 并给出 Toast 反馈）；注册 5 个总管 action 处理器；提供 3 页签 `Edit Config` 弹窗（9 份配置文件 / `.env` 变量 / 自定义图标与壁纸）与 `Quick Launch`（`Ctrl+K` 快捷键与弹窗按键冲突保护）。
  - `src/components/toggles/theme.jsx`：为主题切换图标包裹语义 `<button>` 与 `aria-label`/`aria-pressed`。
- **Dopame 应用配置**：新增 [`acde.config.jsonc`](./acde.config.jsonc)（`id: "homepage"`、`framework: "next"`、`size: [1280, 800]`、`capabilities: { openFiles: true }` 与 5 个 `actions`）及 `bun.lock`。

## 服务
- **随包带的**：Next.js standalone 后端（`.acde/backend/server.js`，Next.js `16.5.0`），由 `acdev` 托管，端口 `3000`；Linux / Dopame OS 经 `AF_UNIX`（`$ACDE_APP_SOCKETS/3000.sock`）通信，Windows 经私有管道（`ACDE_APP_CHANNEL=fd`）通信，不监听宿主机 TCP 端口。
- **现场安装的**：无。

## 核心功能怎么验
1. **实时服务集成卡片（`customapi` + `siteMonitor`）**：运行 `acdev dev` → `Dashboard` 页签显示 `Live Services` 组 3 张实时指标卡片（`npmmirror Registry` 实时包数与当日下载量、`GitHub Status` 与 `Cloudflare Status` 实时状态/服务数/事件数）及 `Dopame & Docs` 组 3 张卡片，右上角均显示绿色 `ms` 延迟，点击卡片在默认浏览器打开并弹出 Toast。
2. **多页签、RSS 订阅与月视图日历**：点击顶栏 `Feeds & Calendar` 页签 → 显示 `Next.js Blog` 与 `Node.js Blog` 最新 5 条 RSS 文章（点击文章可打开外链）及下方交互式月视图 `Calendar`。
3. **书签分组与跳转**：在 `Dashboard` 页签查看 `Community & Docs` 与 `Tools & Search` 两组共 6 条书签，点击任意条目 → 在默认浏览器打开对应链接并弹出 Toast。
4. **搜索、联想与 QuickLaunch**：在顶部搜索框（默认 `Bing`）输入关键字 → 弹出实时联想并支持 `Bing`/`Baidu`/`DuckDuckGo`/`Google` 切换；点击底部 `Quick Launch` 或按 `Ctrl+K`（或在空白处直接打字）→ 呼出全局命令面板，输入 `npm` 同时匹配书签、服务（含描述）与搜索建议，按 `Escape` 关闭。
5. **主机资源、实时天气、时钟与原版主题切换**：查看顶栏 → 实时显示 CPU、内存、磁盘、运行时长、`Shanghai` 实时天气与当前日期时间；点击左下角调色板可在 22 套主题色间切换，点击右下角开关可在暗色/亮色间切换并刷新。
6. **持久化与稳定性**：在 `Edit Config` 中修改配置、`.env` 变量或上传自定义资源并保存（编辑期间按键不误触 QuickLaunch）→ 刷新生效，执行 `acdev stop` 重启后仍保留；`acdev console --level errors` 与 `acdev network --failed` 均为空。

## 新功能
- **应用内配置、变量与资源中心（`Edit Config`）**：在窗口内管理全部 9 份原版配置文件（含 `docker.yaml`、`kubernetes.yaml`、`proxmox.yaml`、`custom.css`、`custom.js`）、本地 `.env` 变量（`{{HOMEPAGE_VAR_*}}` 实时替换）以及持久化自定义图标与壁纸（`/api/dopame/assets/{icons,images}/...`）。
  - 验证：点击底部 `Edit Config` → 在 `Config Files (9)` 切换并保存任意配置（非法 YAML 内联报错）；在 `Variables (.env)` 添加 `HOMEPAGE_VAR_*` 并在 YAML 中以 `{{HOMEPAGE_VAR_*}}` 引用，保存后生效；在 `Assets (Icons & Wallpapers)` 上传图标/壁纸后可预览、复制 `/api/dopame/assets/...` 路径或删除。

## 总管
- **总管能操作**：全页面使用原生语义标签，经 `acdev inspect` 可识别：
  - 搜索栏：`combobox "Search…"`、`button "Submit search"`、`button "Search engine: Bing"`、`listbox "Select search engine"`、`listbox "Search suggestions"` 及对应 `option`。
  - 页签、主体与页脚：`tab "Dashboard"` / `"Feeds & Calendar"`、各分组折叠 `button`（含 `heading [level=2]`）、服务卡片与书签 `link`、左下角调色板 `button "Change color"`、底部 `button "Edit Config"` / `"Quick Launch"`、右下角刷新与主题切换 `button "Switch to light/dark theme"`。
  - 配置弹窗：`dialog "Edit Homepage Configuration" [modal]`、`tab "Config Files (9)"` / `"Variables (.env)"` / `"Assets (Icons & Wallpapers)"`、`combobox "Configuration File"`、`textbox "YAML Content"` / `"Environment Variables"`、`combobox "Asset Category"`、`button "Reload"` / `"Cancel"` / `"Save Config"` / `"Save Variables"` / `"Close Config Editor"`，反馈区域使用 `role="status"` / `role="alert"`。
- **总管能调用**：`acde.config.jsonc` 声明 5 个 action，均由 `acde:actions` 动态注册（注：`acdev 0.1.3` 校验和构建均放行但不写入 manifest，`acdev 1.2.3+` 完整写入并可调用）：
  - `list_services`（`readOnly: true`）：返回服务分组、卡片、`widgetType` 及实时 `siteMonitor` 状态与延迟。
  - `list_bookmarks`（`readOnly: true`）：返回 `bookmarks.yaml` 全部书签分组与条目。
  - `search_suggestions`（`readOnly: true`）：查询搜索联想建议（默认 `Bing`）。
  - `get_system_resources`（`readOnly: true`）：读取主机 CPU、内存与磁盘用量。
  - `add_bookmark`（`destructive: false`）：向 `ACDE_APP_DATA/config/bookmarks.yaml` 追加书签并持久化。

```powershell
'{"includeStatus":true}' | acdev action homepage list_services -
'{}' | acdev action homepage list_bookmarks -
'{"query":"homepage","providerName":"Bing"}' | acdev action homepage search_suggestions -
'{"diskTarget":"/"}' | acdev action homepage get_system_resources -
'{"group":"Tools & Search","name":"Example","href":"https://example.org","abbr":"EX"}' | acdev action homepage add_bookmark -
```

## AI 工具
- **Antigravity**（Gemini 模型代理）
