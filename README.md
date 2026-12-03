# Homepage for Dopame OS

将开源应用仪表盘 [gethomepage/homepage](https://github.com/gethomepage/homepage) 迁移至 **Dopame OS** 的完整独立应用包（Next.js standalone 框架模式），开箱即用，支持应用内 YAML 可视化配置编辑、持久化存储、语义化无障碍操作与总管 Agent 工具调用。

---

## 原项目信息

- **上游仓库**：<https://github.com/gethomepage/homepage>
- **上游版本 / Tag**：`v2.9.1`（commit `ba7db55cb5ce0d5999d1a0d85b8b153dfd927d54`）
- **开源协议**：`GPL-3.0`（保留根目录原始 `LICENSE`）
- **应用 ID / 类型**：`homepage`（`type: "app"`，`framework: "next"`，默认窗口 `1280×800`）
- **外部依赖服务**：**无外部服务依赖**。运行在 Dopame OS 内置 Next.js standalone 后端中，无需 Docker、数据库或外部守护进程；卡片健康监测（`siteMonitor`）与搜索联想（Bing OpenSearch）使用标准外网 HTTPS 请求，若在离线环境下页面与系统资源监控仍可正常运行。

---

## 迁移改动清单与补丁说明

全部相对上游 `v2.9.1` 的源码改动均已整理为标准 unified diff 存放在 [`patches/`](./patches/) 目录中：

| 补丁文件 | 涉及文件 | 改动目的 |
| --- | --- | --- |
| [`0001-dopame-host-and-config-dir.patch`](./patches/0001-dopame-host-and-config-dir.patch) | `src/utils/auth.js`<br>`next.config.js`<br>`src/utils/config/config.js`<br>`src/widgets/calendar/component.jsx`<br>`package.json`<br>`src/utils/noop-cpu-features/*` | 1. `isAllowedHost` 默认放行 `acde.local`、`localhost`、`127.0.0.1`、`[::1]`（兼容端口与 `HOMEPAGE_ALLOWED_HOSTS`）。<br>2. `next.config.js` 在 `outputFileTracingIncludes["/**"]` 追加 `./src/skeleton/**`，确保 standalone 产物包含骨架目录。<br>3. `CONF_DIR` 优先读取 `HOMEPAGE_CONFIG_DIR`，其次 `ACDE_APP_DATA/config`，使配置持久化在 Dopame 应用数据目录；`checkAndCopyConfig` 多路径探测骨架文件并提供内置默认 YAML 回退，避免干净环境 `process.cwd()` 变化触发 `ENOENT`。<br>4. 将 `calendar/component.jsx` 的 `webpackExclude` 动态模板导入改为静态映射表，解决 Next.js 16.5 Turbopack 将 `*.test.jsx` 误打包进生产产物的问题。<br>5. 移除 `only-allow pnpm` 钩子，添加 `@acde/api` 与 `acde:*` 脚本；通过 `overrides` 将 `dockerode > docker-modem > ssh2` 的可选 V8 NAN 原生插件 `cpu-features` 替换为纯 JS 空实现（`ssh2` 本身对其 `try/catch` 可选降级），以通过 `acdev check --platform linux` 的 Bun 原生插件检查。 |
| [`0002-default-skeleton-configs.patch`](./patches/0002-default-skeleton-configs.patch) | `src/skeleton/services.yaml`<br>`src/skeleton/bookmarks.yaml`<br>`src/skeleton/widgets.yaml`<br>`src/skeleton/settings.yaml` | 提供开箱即用的默认骨架配置：2 组带 `siteMonitor` 的服务（`Dopame Ecosystem`、`Developer Services`）、2 组可点击书签（`Community & Docs`、`Tools & Search`）、系统资源监控（CPU/内存/磁盘 `/`）与开启 `showSearchSuggestions: true` 且 `bing` 置顶的搜索组件，保持默认延迟样式以显示 `ms` 数值。 |
| [`0003-resources-disk-fallback.patch`](./patches/0003-resources-disk-fallback.patch) | `src/pages/api/widgets/resources.js`<br>`src/pages/api/search/searchSuggestion.js`<br>`src/components/widgets/search/search.jsx` | 1. 当磁盘监控请求 `target="/"` 且未命中精确挂载点时（如 Windows 开发机盘符 `C:`），回退至 `fsSize[0]`，不影响 Linux `/` 精确匹配。<br>2. 升级 `/api/search/searchSuggestion` 的 User-Agent 为标准浏览器 UA，修复 Bing `osjson.aspx` 对裸 `Mozilla/5.0` 返回 `204 No Content` 的问题；将百度联想地址升级为 `https://` 避免重定向协议报错。 |
| [`0004-dopame-bridge-and-config-editor.patch`](./patches/0004-dopame-bridge-and-config-editor.patch) | `src/pages/api/dopame/config.js`<br>`src/components/dopame/DopameBridge.jsx`<br>`src/pages/_app.jsx`<br>`src/components/toggles/theme.jsx` | 1. 新增受 `withAllowedHost` 保护的白名单配置接口 `/api/dopame/config`（支持 `services.yaml`、`bookmarks.yaml`、`widgets.yaml`、`settings.yaml` 的读取、YAML 语法与分组结构校验、持久化写入及 SSR 缓存失效）。<br>2. 新增纯客户端组件 `DopameBridge`（经 `next/dynamic(..., { ssr: false })` 挂载，运行时动态加载 `acde:open` 与 `acde:actions`）：拦截外部 `http/https` 链接与 `window.open` 转交 `acde:open` 打开；注册全部 5 个总管 action 处理器；提供页内无障碍 YAML 配置编辑器弹窗。<br>3. 为页脚主题切换图标包裹原生语义 `<button>` 与 `aria-label`/`aria-pressed`，使总管与键盘用户可直接识别操作。 |

另外，[`acde.config.jsonc`](./acde.config.jsonc) 配置了 `"type": "app"`、`"id": "homepage"`、`"label": "Homepage"`、`"framework": "next"`、`"size": [1280, 800]`、`"icon": "public/apple-touch-icon.png"`、`"capabilities": { "openFiles": true }` 及 5 个声明式 `actions`（省略 `entry`，由 `acdev` 自动映射至 `/app/homepage/`）。

---

## 5 条核心功能验收清单

已在本地使用 `acdev 1.2.3` + Node.js `v24.14.0` 运行 `acdev dev --headless` 完成**两轮完整验收**与**完全重启持久化测试**（全程 `acdev console --level errors` 为 0 错误、`acdev network --failed` 为 0 失败请求）：

1. **服务分组与卡片展示**
   - **验证步骤**：启动应用后运行 `acdev inspect` 与 `acdev network`。
   - **预期与实测结果**：页面正常展示 `Dopame Ecosystem`（`0x00 Community`、`Dopame Docs`）与 `Developer Services`（`Bing`、`GitHub`）两个服务分组及全部卡片描述与链接，`/api/services` 返回 HTTP 200。
2. **书签分组展示与外链点击**
   - **验证步骤**：查看页面下方书签区域，并通过 `DopameBridge` 校验外部链接拦截。
   - **预期与实测结果**：展示 `Community & Docs`（`00 0x00 Community`、`DD Dopame Docs`）与 `Tools & Search`（`GH GitHub`、`BG Bing`），外链点击由 `acde:open` (`{ kind: 'open-link', url }`) 交由 Dopame OS 默认浏览器打开，`/api/bookmarks` 返回 HTTP 200。
3. **搜索框输入与实时联想建议**
   - **验证步骤**：在搜索框（`combobox "Search…"`，默认引擎 `Bing`）输入 `"github"` 与 `"homepage"`，检查下拉选项与网络请求。
   - **预期与实测结果**：触发 `GET /api/search/searchSuggestion?query=...&providerName=Bing` 返回 HTTP 200（322 B / 391 B），下拉列表成功渲染 4 条实时联想选项（如 `github官网`、`github`、`github加速`、`github下载加速`）。
4. **服务卡片 `siteMonitor` 实时状态与毫秒延迟**
   - **验证步骤**：检查卡片右上角状态标签与 `/api/siteMonitor` 请求。
   - **预期与实测结果**：`/api/siteMonitor` 返回 HTTP 200 与 `latency` 数值，卡片直接显示毫秒级延迟（实测 `0x00 Community` `271 ms`、`Dopame Docs` `276 ms`、`Bing` `485 ms`）。
5. **系统资源监控组件（CPU / 内存 / 磁盘）**
   - **验证步骤**：检查顶部信息栏与 `/api/widgets/resources` 请求。
   - **预期与实测结果**：`/api/widgets/resources?type=cpu`、`memory`、`disk&target=/` 均返回 HTTP 200，页面实时刷新显示 CPU 占用率、可用内存与可用磁盘空间（如 `33% CPU`、`7 GiB Free`、`127 GB Free`）。

### 持久化与稳定性验证（数据不丢 & 跑得稳）

- 通过应用内 `Edit Config` 按钮打开 YAML 配置编辑器，向 `bookmarks.yaml` 添加新书签 `Test Persist`（`https://example.com/`）并点击 `Save Config`，同时点击主题按钮切换主题；
- 执行 `acdev stop` 完全退出应用后重新启动 `acdev dev --headless`；
- 重启后通过 `acdev inspect`、`acdev eval` 与 `acdev action homepage list_bookmarks` 均确认 `TP Test Persist example.com` 书签与切换后的主题设置完整保留，且两轮流程均 0 控制台错误、0 网络失败请求。

---

## 新增实用功能

### 应用内 YAML 配置编辑器（In-App Config Editor）

上游 Homepage 在容器中通常需要外部挂载宿主机目录并手动编辑 YAML 文件。针对 Dopame OS 桌面应用体验，我们在页面左下角新增了不遮挡主界面的原生 `<button aria-label="Edit Config">Edit Config</button>` 及页内模态框（完全不使用 `confirm()` / `prompt()`）：

- 支持在线切换、查看、编辑和重载 4 个核心配置文件：`services.yaml`、`bookmarks.yaml`、`widgets.yaml`、`settings.yaml`；
- 显示当前实际持久化路径（`ACDE_APP_DATA/config`）；
- 保存时由 `/api/dopame/config` 进行白名单校验、YAML 语法校验及分组结构校验，校验失败时在模态框内联提示错误，校验通过后写入持久化目录、自动清理服务端 SSR 缓存并刷新仪表盘立即生效。

---

## 总管可操作 & 总管可调用

### 总管可操作（语义无障碍树）

经 `acdev inspect` 验证，页面所有关键交互控件均暴露清晰语义角色与可读名称：
- 搜索输入框：`combobox "Search…"` 与引擎选择按钮 `button "Search engine: Bing"`；
- 服务与书签分组折叠按钮、所有服务卡片与书签链接；
- 主题切换按钮 `button "Switch to light theme"` / `button "Switch to dark theme"`（含 `aria-pressed`）与配色按钮 `button "Change color"`；
- 配置编辑器入口 `button "Edit Config"` 及模态框内的 `dialog "Edit Homepage Configuration"`、`combobox "Configuration File"`、`textbox "YAML Content"`、`button "Reload"`、`button "Cancel"`、`button "Save Config"`、`button "Close Config Editor"`。

### 总管可调用（`acde:actions` 声明与实测）

在 `acde.config.jsonc` 的 `actions` 中声明了 5 个覆盖核心能力的工具，并由 `DopameBridge.jsx` 动态注册处理器。以下 5 条命令均已在本地 `acdev dev --headless` 下实测返回 `{"ok": true, ...}`（退出码 0）：

```powershell
# 1. 读取已配置服务及实时 siteMonitor 状态
'{"includeStatus":true}' | acdev action homepage list_services -

# 2. 列出 bookmarks.yaml 全部书签
'{}' | acdev action homepage list_bookmarks -

# 3. 查询搜索联想建议（默认 providerName 为 Bing）
'{"query":"homepage","providerName":"Bing"}' | acdev action homepage search_suggestions -

# 4. 读取主机 CPU、内存与磁盘使用率
'{"diskTarget":"/"}' | acdev action homepage get_system_resources -

# 5. 新增书签并持久化写入 ACDE_APP_DATA/config/bookmarks.yaml
'{"group":"Tools & Search","name":"Example","href":"https://example.org","abbr":"EX"}' | acdev action homepage add_bookmark -
```

---

## 本地构建与开发命令

```bash
bun install --frozen-lockfile
acdev check --platform linux
acdev build
acdev dev --headless
```

> 宿主机仅安装 Node.js（未安装 Bun）时，可使用 `npm install` 配合 `acdev dev` 进行本地调试；CI 与 Dopame OS 标准打包均遵循上述 Bun 工作流。

---

## 已知限制与环境差异说明

1. **CI `acdev 0.1.3` + Bun 与本地 `acdev 1.2.3` 实测对照**：
   - 本仓库保留模板 `.github/workflows/check.yml`（`ubuntu-24.04`、`bun 1.4.5`、`ACDEV_VERSION: 0.1.3`）及模板 `acde.config.schema.json`，并已使用一次性 `ubuntu:24.04` Linux Docker 容器 1:1 复现生成 `bun.lock` 且全程实测通过：`bun install --frozen-lockfile`（720 packages）、`acdev check --platform linux`（exit 0）、`acdev build`（exit 0，`28.5 s`），产物 `.acde/backend/src/skeleton/` 完整包含全部 7 个 `.yaml` 骨架文件。
   - **关于 `acde.config.jsonc` 的 `actions` 字段**：`acdev 0.1.3` 校验（`acdev check`）完全放行 `actions` 与 `icon: "public/apple-touch-icon.png"` 且 0 报错；但由于 `0.1.3` 尚早于 `actions` 规范，`acdev 0.1.3 build` 输出的 `.acde/package.json` 会忽略未识别的 `actions` 字段，而 `acdev 1.2.3 build` 会完整写入 `actions` 并在本地端到端实测中支持全部 5 个 `acdev action homepage <name>` 调用。同一份 `acde.config.jsonc` 可同时兼容 CI `0.1.3` 与新版 Dopame OS 运行时。
2. **SDK 路径提示（非阻塞 warning）**：
   - `package.json` 保留模板的 `"@acde/api": "https://pkgs.dopame.ai/acdev/0.1.3/acde-api-0.1.3.tar.gz"`，在 `acdev 0.1.3` 与 `acdev 1.2.3` 下 `acdev check` 会输出一条非阻塞 warning（提示可运行 `acdev sdk update`），不影响 `acdev check --platform linux`（退出码 0）与 `acdev build`（退出码 0）。
3. **外网可达性与代理**：
   - 在中国大陆直连网络环境下，Node.js 的 `httpProxy` 默认不走本地系统代理，`github.com` 偶发连接超时（`siteMonitor` 显示 500 或等待超时），`0x00.community`、`docs.dopame.ai`、`www.bing.com` 与 Bing 联想接口均直连稳定返回 HTTP 200；在 Dopame OS（Bun 运行时原生遵循代理环境变量）或国际网络环境下 `github.com` 亦可稳定返回 200。
4. **Docker / Kubernetes / Proxmox 发现**：
   - 上游内置的容器自动发现功能需要对应宿主机 socket 或集群配置，Dopame OS 独立应用模式下默认不依赖这些外部服务，仅使用持久化 YAML 配置即可完整运行。

---

## 使用的 AI 工具

- 本次迁移、适配补丁编写、端到端自动化验收与文档整理使用 **Antigravity**（Gemini 模型代理）协同完成。
