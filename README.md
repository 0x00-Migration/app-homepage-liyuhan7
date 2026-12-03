# Homepage for Dopame OS

## 原项目
- **地址**：<https://github.com/gethomepage/homepage>
- **版本**：`v2.9.1`（commit `ba7db55cb5ce0d5999d1a0d85b8b153dfd927d54`）
- **许可证**：`GPL-3.0`（原文保留于根目录 [LICENSE](LICENSE)）

## 改了什么
相对干净上游 `v2.9.1` 的全部源码改动均归档在 [patches/](patches/)：

- **运行环境、持久化、代理与 Bun 兼容**（[0001-dopame-host-and-config-dir.patch](patches/0001-dopame-host-and-config-dir.patch)）：
  - `src/utils/auth.js`：允许来源默认放行 `acde.local`、`localhost`、`127.0.0.1`、`[::1]`，适配 Dopame 同源 `http://acde.local`。
  - `next.config.js` 与 `src/utils/config/config.js`：将 `./src/skeleton/**` 打入 Next.js standalone 产物；配置目录默认指向 `$ACDE_APP_DATA/config`，自定义资源目录指向 `$ACDE_APP_DATA/assets`，自动合并读取 `$ACDE_APP_DATA/config/.env` 变量，并在多路径缺失时回退内置骨架配置。
  - `src/widgets/calendar/component.jsx`：将动态模板路径改为静态映射表，避免 Next.js 16 生产构建误打包 `*.test.jsx`。
  - `src/utils/proxy/http.js`：补充 `HTTP CONNECT` 代理隧道支持（读取系统或 `.env` 中的 `HTTPS_PROXY`/`HTTP_PROXY`），并处理瞬时连接重置重试与超时降级。
  - `package.json` 与 `src/utils/noop-cpu-features/`：移除 `only-allow pnpm` 限制，并通过 `overrides` 将 `ssh2` 的可选 V8 NAN 原生插件 `cpu-features` 替换为纯 JS 空实现，兼容 Dopame / Bun 运行时。
- **开箱即用暗色毛玻璃默认配置与多页签布局**（[0002-default-skeleton-configs.patch](patches/0002-default-skeleton-configs.patch)，含本地资源 `public/images/backdrop.jpg`、`public/icons/*.svg`）：
  - 预置本地暗色壁纸、毛玻璃卡片（`cardBlur: md`）、全部本地 SVG 图标，不锁死 `theme`/`color` 以保留页脚明暗与 22 色切换开关；默认启用 `Dashboard`（实时指标服务卡片、生态文档卡片与书签）和 `Feeds & Calendar`（RSS 订阅与月视图日历）两页签，并为 `datetime.jsx` 防止日期换行截断。
- **磁盘挂载回退与搜索交互修复**（[0003-resources-disk-fallback.patch](patches/0003-resources-disk-fallback.patch)）：
  - `src/pages/api/widgets/resources.js`：请求 `disk: /` 未命中精确挂载点时回退至首个磁盘设备 `fsSize[0]`，不影响 Linux `/` 精确匹配。
  - `src/pages/api/search/searchSuggestion.js` 与 `src/components/widgets/search/search.jsx`：升级联想请求 UA、增加 4 秒超时与不可达静默降级、百度联想切至 HTTPS；重写搜索栏为原生表单，支持防抖联想、显式搜索按钮、键盘导航与多引擎切换。
- **Dopame 系统桥接、配置中心与总管闭环**（[0004-dopame-bridge-and-config-editor.patch](patches/0004-dopame-bridge-and-config-editor.patch)）：
  - 新增受 `withAllowedHost` 保护的接口：`/api/dopame/config`（读写/校验/重置 9 份配置与 `.env`）、`/api/dopame/assets`（上传/读取/删除自定义图标与壁纸，限 5 MB 与白名单扩展名，防路径穿越）及 `/api/dopame/open`（`acde:open` 在单应用模式不可用时的受控浏览器降级通路）。
  - 客户端 `DopameBridge` 动态加载 `acde:open` 与 `acde:actions`，接管外链点击与 `window.open`，注册 9 个总管 action，提供 `Edit Config` 四页签配置中心与 `Quick Launch`（`Ctrl+K`），并将页脚主题开关包裹为语义 `<button>`。
- **应用清单**：[acde.config.jsonc](acde.config.jsonc) 配置 `id: "homepage"`、`framework: "next"`、`size: [1280, 800]`、`capabilities: { openFiles: true }` 与 9 项 `actions`。

## 服务
- **随包带的**：
  - **Next.js standalone 后端**（`.acde/backend/server.js`，Next.js `16.5.0`），监听端口 `3000`。在 Linux / Dopame OS 下由 `acde-listen.js` 自动映射为 **`$ACDE_APP_SOCKETS/3000.sock`**（AF_UNIX 套接字；Windows 开发走 `ACDE_APP_CHANNEL=fd` 私有管道），不开放宿主机 TCP 端口。
  - **数据持久化**：所有用户配置、变量与上传资源存于 `$ACDE_APP_DATA/config/`（9 份 YAML/CSS/JS 与 `.env`）及 `$ACDE_APP_DATA/assets/{icons,images}/`，关闭重启不丢失。
- **现场安装的**：无。无需数据库、Docker 或其他外部守护进程（Docker/Kubernetes/Proxmox 发现为上游可选扩展，不配不影响独立运行）。
- **构建命令**：
  ```sh
  bun install --frozen-lockfile
  acdev check --platform linux
  acdev build
  ```

## 核心功能怎么验
1. **服务分组与卡片展示**：启动应用 → `Dashboard` 页签显示 `Live Services`（`npmmirror Registry`、`GitHub Status`、`Cloudflare Status` 含实时 `customapi` 指标）与 `Dopame & Docs`（`0x00 Community`、`Dopame Docs`、`Homepage Docs`）；切换至 `Feeds & Calendar` 页签 → 显示 `Next.js Blog`、`Node.js Blog` RSS 列表与月视图日历。点击服务卡片 → 通过默认浏览器打开外链并显示 Toast 提示。
2. **书签显示与点击**：在 `Dashboard` 页签查看 `Community & Docs` 与 `Tools & Search` 两组 6 条书签，点击任意书签 → 在默认浏览器打开对应网址并显示 Toast 提示。
3. **搜索与实时联想**：在顶部搜索框（默认 `Bing`）输入关键字 → 实时弹出联想建议，支持回车提交、点击建议或点击引擎图标切换 `Bing`/`Baidu`/`DuckDuckGo`/`Google`（受限网络可在 `.env` 配置 `HTTPS_PROXY`）。
4. **站点监控 `siteMonitor` 延迟**：观察 `Dashboard` 服务卡片右上角 → 显示毫秒级 `ms` 响应延迟（使用 HTTP 探测，不依赖 ICMP ping；离线或无外网时仅影响外部探测结果，不影响本地页面与资源监控）。
5. **主机资源组件**：查看顶栏左侧 → 实时显示本机 CPU 占用率、可用内存、可用磁盘空间与运行时长，一并显示 `Shanghai` 天气与实时时钟；页脚左下角可切换 22 套配色、右下角可切换明暗主题。
6. **重启持久化**：通过 `Edit Config` 修改书签、服务或主题并保存，完全退出后重启应用 → 改动完整保留。

## 新功能
- **可视化配置管理中心（`Edit Config` → `Quick Manage` & `Config Files (9)`）**：用途：无需手动找磁盘目录，直接在应用内可视化增删服务（内置 Custom API、RSS Feed、Docker、Jellyfin、Gitea、Prometheus、Grafana、Calendar 模板）、增删书签、调整外观，或编辑/导入/导出/一键重置全部 9 份原版配置文件（含带行/列号的 YAML 校验）。→ 验证步骤：点击底部 `Edit Config`，在 `Quick Manage` 新增并删除一条书签；切至 `Config Files (9)` 输入非法 YAML 确认弹出带行号的红色内联报错，点击 `Reset Default` 可恢复默认。
- **本地环境变量与代理面板（`Edit Config` → `Variables (.env)`）**：用途：在应用内维护 `$ACDE_APP_DATA/config/.env` 中的 `{{HOMEPAGE_VAR_*}}` 模板变量与 `HTTPS_PROXY`/`HTTP_PROXY`，保存后立即刷新后端缓存。→ 验证步骤：打开 `Variables (.env)` 添加变量并保存，确认写入持久化并在模板替换或代理请求中生效。
- **自定义图标与壁纸资产库（`Edit Config` → `Assets`）**：用途：上传本地图片/SVG 至 `$ACDE_APP_DATA/assets/` 并提供 `/api/dopame/assets/...` 内部路径，支持一键设为桌面壁纸或供服务卡片引用。→ 验证步骤：打开 `Assets` 上传图片，点击预览/一键设为壁纸并重启应用，确认壁纸持续生效。
- **全局命令面板（`Quick Launch` / `Ctrl+K`）**：用途：一键检索所有服务、描述、书签与搜索建议并快速跳转（编辑配置时自动屏蔽按键避免冲突）。→ 验证步骤：点击底部 `Quick Launch` 或按 `Ctrl+K`，输入 `npm` 匹配对应服务与书签，按 `Escape` 关闭。

## 总管
- **总管能操作**：全页面交互元素均采用原生语义标签与可读名称，可通过 `acdev inspect` 直接定位操作：
  - 搜索区：`combobox "Search…"`、`button "Submit search"`、`button "Search engine: Bing"`、`listbox "Select search engine"`、`listbox "Search suggestions"`。
  - 主界面与页脚：`tab "Dashboard"` / `"Feeds & Calendar"`、分组折叠 `button`、服务与书签 `link`、`button "Change color"`、`button "Edit Config"`、`button "Quick Launch"`、`button "Switch to light/dark theme"`，所有状态反馈使用 `role="status"` / `role="alert"`。
  - 配置中心弹窗：`dialog "Edit Homepage Configuration" [modal]`、4 个页签 `tab`、全部表单项及 `Add / Update Service`、`Add Bookmark`、`Apply Appearance`、`Import`、`Export`、`Reset Default`、`Save Config`、`Close Config Editor` 按钮。
- **总管能调用**：在 [acde.config.jsonc](acde.config.jsonc) 声明并由 `DopameBridge` 通过 `acde:actions` 动态注册 9 个读写闭环工具（注：`acdev 0.1.3` 可正常通过 check/build 但会省略 manifest 中的 `actions`，官方正式评测版本 `acdev 1.2.3` 会完整写入并支持调用）：
  - `list_services`：读取服务分组、卡片及实时 `siteMonitor` 状态与延迟（`readOnly: true`）。
  - `list_bookmarks`：读取全部书签分组与条目（`readOnly: true`）。
  - `search_suggestions`：查询搜索联想建议（`readOnly: true`）。
  - `get_system_resources`：读取主机 CPU、内存与磁盘用量（`readOnly: true`）。
  - `add_bookmark` / `remove_bookmark`：向 `bookmarks.yaml` 追加或删除书签并持久化。
  - `upsert_service` / `remove_service`：向 `services.yaml` 新增/更新或删除服务卡片并持久化。
  - `update_settings`：更新 `settings.yaml` 的标题、顶栏、毛玻璃、主题与壁纸设置。
  - 调试示例：
    ```sh
    echo '{"includeStatus":true}' | acdev action homepage list_services -
    echo '{"query":"homepage","providerName":"Bing"}' | acdev action homepage search_suggestions -
    echo '{"diskTarget":"/"}' | acdev action homepage get_system_resources -
    echo '{"group":"Tools & Search","name":"Example","href":"https://example.org","abbr":"EX"}' | acdev action homepage add_bookmark -
    echo '{"group":"Tools & Search","name":"Example"}' | acdev action homepage remove_bookmark -
    ```

## AI 工具
- **Antigravity**（Gemini 模型代理）：上游适配、补丁制作、配置中心与总管闭环实现、实机验收及文档整理。
