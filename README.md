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
  - `src/utils/config/config.js`：`CONF_DIR` 优先读取 `HOMEPAGE_CONFIG_DIR`，其次 `ACDE_APP_DATA/config`；`checkAndCopyConfig` 多路径定位骨架文件并提供内置默认 YAML 回退，避免运行时工作目录切换到应用数据目录后找不到骨架文件。
  - `src/widgets/calendar/component.jsx`：将日历集成的动态路径导入改为显式静态映射表，使 Next.js 16.5 Turbopack 生产构建不会将同目录 `*.test.jsx` 卷入产物。
  - `package.json`、`src/utils/noop-cpu-features/*`：移除 `only-allow pnpm` 限制，加入 `@acde/api` 与 `acde:*` 脚本；通过 `overrides` 将 `dockerode > docker-modem > ssh2` 的可选 V8 NAN 原生插件 `cpu-features` 替换为纯 JS 空实现，以满足 Dopame / Bun 运行时要求。
- **开箱即用默认配置与离线视觉资源**（[`0002-default-skeleton-configs.patch`](./patches/0002-default-skeleton-configs.patch)，另含 `public/images/backdrop.jpg`）：
  - `src/skeleton/*.yaml` 与 `public/icons/*.svg`：预置暗色毛玻璃主题（`theme: dark`、`cardBlur: md`、本地暗色壁纸 `/images/backdrop.jpg`）、6 张带本地彩色 SVG 图标与 `siteMonitor` 的服务卡片、6 条书签、资源监控、时钟与 Bing 搜索默认配置。
- **磁盘查询与搜索组件适配**（[`0003-resources-disk-fallback.patch`](./patches/0003-resources-disk-fallback.patch)）：
  - `src/pages/api/widgets/resources.js`：当磁盘监控请求 `/` 未命中精确挂载点时回退至首个磁盘设备 `fsSize[0]`，不影响 Linux `/` 精确匹配。
  - `src/pages/api/search/searchSuggestion.js`：将搜索联想请求升级为标准浏览器 UA，百度联想地址使用 `https://`，确保 Bing 与百度联想接口稳定返回结果。
  - `src/components/widgets/search/search.jsx`：改为原生 `<ContainerForm callback={handleSubmit}>` 结构，支持防抖联想下拉、显式搜索提交按钮、方向键/回车/点击建议提交以及搜索引擎下拉切换。
- **Dopame 系统能力桥接、内置配置编辑与语义增强**（[`0004-dopame-bridge-and-config-editor.patch`](./patches/0004-dopame-bridge-and-config-editor.patch)）：
  - `src/pages/api/dopame/config.js`：新增受 `withAllowedHost` 保护的白名单配置接口，支持读写 4 份 YAML、语法与分组结构校验及写入后失效服务端 SSR 缓存。
  - `src/pages/api/dopame/open.js`：新增受 `withAllowedHost` 保护的外链打开接口（仅允许 `http/https`，`shell: false` 呼起系统默认浏览器），在单应用独立模式下 `acde:open` 不可用时作为降级通路。
  - `src/components/dopame/DopameBridge.jsx`、`src/pages/_app.jsx`：纯客户端动态加载 `acde:open` 与 `acde:actions`；拦截外部链接点击与 `window.open`（优先 `acde:open`，回退 `/api/dopame/open` 并给出 Toast 反馈）；注册 5 个总管 action 处理器；提供页内 `Edit Config` 配置编辑弹窗。
  - `src/components/toggles/theme.jsx`：为主题切换图标包裹语义 `<button>` 与 `aria-label`/`aria-pressed`。
- **Dopame 应用配置**：新增 [`acde.config.jsonc`](./acde.config.jsonc)（`id: "homepage"`、`framework: "next"`、`size: [1280, 800]`、`capabilities: { openFiles: true }` 与 5 个 `actions`）及 `bun.lock`。

## 服务
- **随包带的**：Next.js standalone 后端（`.acde/backend/server.js`，Next.js `16.5.0`），由 `acdev` 托管，端口 `3000`；Linux / Dopame OS 经 `AF_UNIX`（`$ACDE_APP_SOCKETS/3000.sock`）通信，Windows 经私有管道（`ACDE_APP_CHANNEL=fd`）通信，不监听宿主机 TCP 端口。
- **现场安装的**：无。

## 核心功能怎么验
1. **服务分组与卡片**：运行 `acdev dev` → 显示 `Dopame Ecosystem` 与 `Developer & Web` 两组共 6 张带本地图标的暗色毛玻璃卡片；点击分组标题可折叠/展开，点击卡片在默认浏览器打开目标页并弹出 Toast。
2. **书签分组与跳转**：查看 `Community & Docs` 与 `Tools & Search` 两组共 6 条书签，点击任意条目 → 在默认浏览器打开对应链接并弹出 Toast。
3. **搜索与实时联想**：在顶部搜索框（默认 `Bing`）输入 `dopame` → 弹出实时联想列表；按 `Enter`、点击联想项或点击提交按钮均打开搜索结果页；点击右侧引擎按钮可切换 `Bing` / `Baidu` / `DuckDuckGo` / `Google`。
4. **`siteMonitor` 延迟监控**：查看 6 张服务卡片右上角 → 均显示绿色毫秒级响应时间（`ms`）。
5. **主机资源与时钟**：查看顶栏左侧与中间 → 实时显示 CPU、内存、磁盘用量与当前日期时间。
6. **持久化与稳定性**：在 `Edit Config` 中新增一条书签并点击 `Save Config` → 刷新后出现；执行 `acdev stop` 退出后重新 `acdev dev` → 新增书签仍存在；`acdev console --level errors` 与 `acdev network --failed` 均为空。

## 新功能
- **应用内 YAML 配置编辑器（`Edit Config`）**：在窗口内查看、校验、修改并持久化 `services.yaml`、`bookmarks.yaml`、`widgets.yaml`、`settings.yaml`（存储于 `ACDE_APP_DATA/config`）。
  - 验证：点击左下角 `Edit Config` → 切换文件下拉框可浏览 4 份配置 → 输入非法 YAML 点击 `Save Config` 应在弹窗内联报错且不破坏原文件 → 输入合法修改并保存后自动刷新生效，重启不丢失。

## 总管
- **总管能操作**：全页面使用原生语义标签，经 `acdev inspect` 可识别：
  - 搜索栏：`combobox "Search…"`、`button "Submit search"`、`button "Search engine: Bing"`、`listbox "Select search engine"`、`listbox "Search suggestions"` 及对应 `option`。
  - 主体与页脚：各分组折叠 `button`（含 `heading [level=2]`）、服务卡片与书签 `link`、`button "Edit Config"`、主题切换 `button "Switch to light/dark theme"`。
  - 配置弹窗：`dialog "Edit Homepage Configuration" [modal]`、`combobox "Configuration File"`、`textbox "YAML Content"`、`button "Reload"` / `"Cancel"` / `"Save Config"` / `"Close Config Editor"`，反馈区域使用 `role="status"` / `role="alert"`。
- **总管能调用**：`acde.config.jsonc` 声明 5 个 action，均由 `acde:actions` 动态注册（注：`acdev 0.1.3` 校验和构建均放行但不写入 manifest，`acdev 1.2.3+` 完整写入并可调用）：
  - `list_services`（`readOnly: true`）：返回服务分组、卡片及实时 `siteMonitor` 状态与延迟。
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
