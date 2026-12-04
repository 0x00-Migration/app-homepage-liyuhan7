import { useTranslation } from "next-i18next/pages";
import { useCallback, useMemo } from "react";

const DICTIONARY = {
  en: {
    // Bottom toolbar
    editConfig: "Edit Config",
    quickLaunch: "Quick Launch",
    switchLanguageLabel: "Switch language to Simplified Chinese",
    languageButtonText: "中文",

    // Modal header & tabs
    modalTitle: "Edit Homepage Configuration",
    close: "Close",
    done: "Done",
    cancel: "Cancel",
    reload: "Reload",
    saveConfig: "Save Config",
    saveVariables: "Save Variables",
    saving: "Saving...",
    tabQuickManage: "Quick Manage",
    tabConfigFiles: "Config Files (9)",
    tabVariables: "Variables (.env)",
    tabAssets: "Assets (Icons & Wallpapers)",

    // Quick Manage sub-tabs
    subServices: "Services ({{count}})",
    subBookmarks: "Bookmarks ({{count}})",
    subInfoWidgets: "Info Widgets ({{count}})",
    subApps: "Apps & Launcher",
    subAppearance: "Appearance",

    // Services form
    group: "Group",
    serviceName: "Service Name *",
    serviceNamePlaceholder: "e.g. Jellyfin",
    urlHref: "URL / App Target",
    urlHrefPlaceholder: "https://..., vscode://..., dopame-app://...",
    icon: "Icon",
    iconPlaceholder: "/icons/homepage.svg or jellyfin.svg",
    description: "Description",
    descriptionPlaceholder: "Short service summary",
    widgetModeCurated: "Curated Presets (30+)",
    widgetModeAll: "All Upstream Widgets ({{count}})",
    widgetCategory: "Widget Category",
    widgetPreset: "Widget Preset",
    widgetPresetNone: "None (Link + optional siteMonitor)",
    widgetSearch: "Search All Widgets",
    widgetSearchPlaceholder: "Filter by widget type (e.g. immich, proxmox, sonarr)...",
    widgetType: "Widget Type",
    widgetApiUrl: "Widget API / Feed URL",
    widgetApiKey: "API Key / Token (optional)",
    widgetUsername: "Username (optional)",
    widgetPassword: "Password (optional)",
    widgetFields: "Fields (comma-separated, optional)",
    widgetExtraYaml: "Extra Widget YAML (optional key: value lines)",
    dockerServer: "Docker Server",
    dockerContainer: "Container Name",
    enableSiteMonitor: "Enable live siteMonitor latency badge (http/https only)",
    addOrUpdateService: "Add / Update Service",
    remove: "Remove",

    // Bookmarks form
    bookmarkName: "Bookmark Name *",
    bookmarkNamePlaceholder: "e.g. GitHub",
    bookmarkHref: "URL / App Target *",
    bookmarkHrefPlaceholder: "https://github.com or vscode://",
    abbreviation: "Abbreviation (optional)",
    descOptional: "Description (optional)",
    descOptionalPlaceholder: "Short note",
    addBookmark: "Add Bookmark",

    // Info widgets (widgets.yaml)
    infoWidgetPreset: "Info Widget Preset",
    infoWidgetOptionsYaml: "Options (YAML mapping)",
    addInfoWidget: "Add Info Widget",
    noInfoWidgets: "No information bar widgets configured yet.",

    // Apps & Launcher
    dopameAppsHeading: "Installed Dopame OS Apps",
    dopameAppsEmpty: "No Dopame OS apps returned by runtime (standalone dev mode or none installed).",
    refreshApps: "Refresh Apps",
    addToHomepage: "Add to Dashboard",
    launchNow: "Launch",
    nativeAppHeading: "Add Local Desktop App / Protocol Shortcut",
    nativeAppModeProtocol: "App URI Protocol (e.g. vscode://, obsidian://)",
    nativeAppModeExec: "Local Executable / Command (dopame-exec://)",
    appDisplayName: "App Name *",
    appDisplayNamePlaceholder: "e.g. VS Code or Terminal",
    appGroup: "Target Group",
    appProtocolUrl: "Protocol URI *",
    appProtocolPlaceholder: "vscode://, cursor://, obsidian://, steam://, weixin://...",
    appCommand: "Executable Path or Command *",
    appCommandPlaceholder: "e.g. notepad.exe, code, /usr/bin/nautilus",
    appArgs: "Arguments (optional, space-separated)",
    appArgsPlaceholder: "e.g. --new-window",
    addAppShortcut: "Add App Shortcut",
    extractAppIcon: "Extract Icon",
    extractingIcon: "Extracting...",
    iconExtracted: "Extracted app icon ({{url}})",
    iconExtractFailed: "Could not extract app icon automatically ({{reason}}). Fallback icon kept; you can also upload one in Assets.",
    iconExtractNeedTarget: "Enter an executable path or protocol URI first.",
    appLauncherHint:
      "Leave icon as default to auto-extract the app's own icon on save. Supports Dopame OS apps, local executables/.lnk/.desktop, and desktop URI protocols.",

    // Appearance
    dashboardTitle: "Dashboard Title",
    interfaceLanguage: "Interface Language",
    langEn: "English (en)",
    langZhHans: "简体中文 (zh-Hans)",
    headerStyle: "Header Style",
    headerBoxedWidgets: "boxedWidgets (Frosted Boxes)",
    headerBoxed: "boxed (Unified Bar)",
    headerUnderlined: "underlined (Classic)",
    headerClean: "clean (Minimal)",
    cardBlur: "Card Blur",
    blurNone: "None",
    metricBlockStyle: "Metric Block Style",
    blockRefined: "refined (Tabular Compact)",
    blockDefault: "default (Classic)",
    wallpaperUrl: "Wallpaper Image URL",
    wallpaperPlaceholder: "/images/backdrop.jpg or /api/dopame/assets/images/...",
    appearanceTip:
      "Tip: Use the bottom-left palette & bottom-right theme switch for instant dark/light & 22-color changes.",
    applyAppearance: "Apply Appearance",

    // Config files tab
    configFile: "Configuration File",
    insertPreset: "+ Insert Preset...",
    importBtn: "Import",
    exportBtn: "Export",
    resetDefault: "Reset Default",
    yamlContent: "YAML Content",
    fileContent: "File Content ({{file}})",

    // Variables tab
    envHint:
      "Define HOMEPAGE_VAR_* secrets or HTTPS_PROXY below and reference them via {{HOMEPAGE_VAR_*}}. Stored locally in ACDE_APP_DATA/config/.env.",
    envLabel: "Environment Variables (.env)",

    // Assets tab
    assetCategory: "Category",
    uploadFile: "Upload File",
    uploading: "Uploading...",
    assetsHint:
      "Use uploaded URLs directly in services.yaml (icon: /api/dopame/assets/icons/...) or settings.yaml (background.image: /api/dopame/assets/images/...).",
    noAssetsYet: "No custom {{category}} uploaded yet.",
    setWallpaper: "Set Wallpaper",
    copyUrl: "Copy URL",
    deleteBtn: "Delete",

    // Status & Toast messages
    toastOpened: "Opened {{target}}",
    toastOpenedBrowser: "Opened {{target}} in default browser",
    toastLaunched: "Launched {{target}}",
    toastOpenFailed: "Could not open {{target}}: {{reason}}",
    toastLaunchFailed: "Could not launch {{target}}: {{reason}}",
    toastCopiedUrl: "Copied URL to clipboard",
    toastSwitchingLang: "Switching language...",
    statusSavedReload: "Saved {{file}}. Reloading dashboard...",
    statusSavedUpdated: "{{note}}. Dashboard updated.",
    statusSavedReloadNote: "{{note}}. Reloading dashboard...",
    statusResetReload: "Restored default {{file}}. Reloading dashboard...",
    statusImported: "Imported \"{{name}}\" into editor. Click Save to apply.",
    statusExported: "Exported {{file}}.",
    statusInsertedSnippet: "Inserted \"{{label}}\" snippet.",
    statusUploaded: "Uploaded {{url}}",
    statusDeletedAsset: "Deleted {{category}}/{{name}}",
    statusCopied: "Copied {{url}}",
    statusWallpaperApplied: "Applied wallpaper {{url}}. Reloading dashboard...",
    statusAddedApp: "Added app \"{{name}}\"",
    errLoadConfig: "Failed to load configuration files.",
    errLoadAssets: "Failed to load custom assets.",
    errSaveFile: "Failed to save {{file}}.",
    errResetFile: "Failed to reset {{file}}.",
    errReadImport: "Failed to read imported file.",
    errInvalidFilename: "Invalid filename.",
    errUploadAsset: "Failed to upload asset.",
    errDeleteAsset: "Failed to delete asset.",
    errRequiredServiceName: "Please enter a service name.",
    errRequiredBookmarkName: "Please enter a bookmark name.",
    errRequiredBookmarkHref: "Please enter a bookmark URL or app target.",
    errRequiredAppName: "Please enter an app name.",
    errRequiredProtocol: "Please enter a protocol URI (e.g. vscode:// or weixin://).",
    errRequiredCommand: "Please enter an executable path or command.",
  },
  "zh-Hans": {
    // Bottom toolbar
    editConfig: "配置中心",
    quickLaunch: "快速启动",
    switchLanguageLabel: "切换语言为英文",
    languageButtonText: "EN",

    // Modal header & tabs
    modalTitle: "Homepage 配置中心",
    close: "关闭",
    done: "完成",
    cancel: "取消",
    reload: "重新加载",
    saveConfig: "保存配置",
    saveVariables: "保存变量",
    saving: "保存中...",
    tabQuickManage: "快捷管理",
    tabConfigFiles: "配置文件 (9)",
    tabVariables: "环境变量 (.env)",
    tabAssets: "自定义资源",

    // Quick Manage sub-tabs
    subServices: "服务卡片 ({{count}})",
    subBookmarks: "书签分组 ({{count}})",
    subInfoWidgets: "顶栏组件 ({{count}})",
    subApps: "应用启动器",
    subAppearance: "外观与语言",

    // Services form
    group: "所属分组",
    serviceName: "服务名称 *",
    serviceNamePlaceholder: "例如：Jellyfin",
    urlHref: "目标地址 / 应用目标",
    urlHrefPlaceholder: "https://...、vscode://...、dopame-app://...",
    icon: "图标",
    iconPlaceholder: "/icons/homepage.svg 或 jellyfin.svg",
    description: "简介描述",
    descriptionPlaceholder: "简短的服务说明",
    widgetModeCurated: "精选预设 (30+)",
    widgetModeAll: "全量上游组件 ({{count}})",
    widgetCategory: "组件分类",
    widgetPreset: "组件预设",
    widgetPresetNone: "无（仅链接 / siteMonitor）",
    widgetSearch: "搜索全部组件",
    widgetSearchPlaceholder: "输入组件标识过滤（如 immich、proxmox、sonarr）...",
    widgetType: "组件类型",
    widgetApiUrl: "组件 API / 订阅地址",
    widgetApiKey: "API 密钥 / Token（可选）",
    widgetUsername: "用户名（可选）",
    widgetPassword: "密码（可选）",
    widgetFields: "展示字段（逗号分隔，可选）",
    widgetExtraYaml: "额外组件 YAML 配置（可选，每行 key: value）",
    dockerServer: "Docker 宿主机名",
    dockerContainer: "容器名称",
    enableSiteMonitor: "启用实时 siteMonitor 延迟徽标（仅 http/https）",
    addOrUpdateService: "添加 / 更新服务",
    remove: "删除",

    // Bookmarks form
    bookmarkName: "书签名称 *",
    bookmarkNamePlaceholder: "例如：GitHub",
    bookmarkHref: "目标链接 / 协议 *",
    bookmarkHrefPlaceholder: "https://github.com 或 vscode://",
    abbreviation: "简称徽章（可选）",
    descOptional: "备注说明（可选）",
    descOptionalPlaceholder: "简短备注",
    addBookmark: "添加书签",

    // Info widgets (widgets.yaml)
    infoWidgetPreset: "顶栏信息组件预设",
    infoWidgetOptionsYaml: "组件参数（YAML 映射）",
    addInfoWidget: "添加顶栏组件",
    noInfoWidgets: "暂未配置顶栏信息组件。",

    // Apps & Launcher
    dopameAppsHeading: "已安装的 Dopame OS 应用",
    dopameAppsEmpty: "当前运行环境未返回已安装 Dopame 应用（单应用独立模式或尚未安装其他应用）。",
    refreshApps: "刷新应用列表",
    addToHomepage: "添加到首页",
    launchNow: "立即打开",
    nativeAppHeading: "添加本机桌面软件 / 协议快捷方式",
    nativeAppModeProtocol: "桌面应用协议（如 vscode://、obsidian://）",
    nativeAppModeExec: "本机可执行程序 / 命令（dopame-exec://）",
    appDisplayName: "应用名称 *",
    appDisplayNamePlaceholder: "例如：VS Code 或 终端",
    appGroup: "目标分组",
    appProtocolUrl: "协议地址 *",
    appProtocolPlaceholder: "vscode://、cursor://、obsidian://、steam://、weixin://...",
    appCommand: "程序路径或命令 *",
    appCommandPlaceholder: "例如：notepad.exe、code、/usr/bin/nautilus",
    appArgs: "启动参数（可选，空格分隔）",
    appArgsPlaceholder: "例如：--new-window",
    addAppShortcut: "添加应用卡片",
    extractAppIcon: "提取应用图标",
    extractingIcon: "提取中...",
    iconExtracted: "已提取应用自身图标（{{url}}）",
    iconExtractFailed: "未能自动提取该应用图标（{{reason}}），已保留默认图标，也可在「自定义资源」上传。",
    iconExtractNeedTarget: "请先填写程序路径或协议地址。",
    appLauncherHint:
      "图标保持默认时保存将自动提取应用自身图标。支持 Dopame OS 应用、本机程序/.lnk/.desktop 及常用桌面协议。",

    // Appearance
    dashboardTitle: "仪表盘标题",
    interfaceLanguage: "界面语言",
    langEn: "English (en)",
    langZhHans: "简体中文 (zh-Hans)",
    headerStyle: "顶栏样式",
    headerBoxedWidgets: "boxedWidgets（独立毛玻璃卡片）",
    headerBoxed: "boxed（统一毛玻璃条）",
    headerUnderlined: "underlined（经典底线）",
    headerClean: "clean（极简透明）",
    cardBlur: "卡片毛玻璃强度",
    blurNone: "无模糊",
    metricBlockStyle: "指标块风格",
    blockRefined: "refined（等宽紧凑）",
    blockDefault: "default（经典样式）",
    wallpaperUrl: "背景壁纸地址",
    wallpaperPlaceholder: "/images/backdrop.jpg 或 /api/dopame/assets/images/...",
    appearanceTip: "提示：点击左下角调色板与右下角明暗开关可随时切换暗/亮模式与 22 套主题色。",
    applyAppearance: "应用外观设置",

    // Config files tab
    configFile: "配置文件",
    insertPreset: "+ 插入预设片段...",
    importBtn: "导入",
    exportBtn: "导出",
    resetDefault: "恢复默认",
    yamlContent: "YAML 内容",
    fileContent: "文件内容（{{file}}）",

    // Variables tab
    envHint:
      "在此配置 HOMEPAGE_VAR_* 密钥或 HTTPS_PROXY 代理，YAML 中通过 {{HOMEPAGE_VAR_*}} 引用，持久化于 ACDE_APP_DATA/config/.env。",
    envLabel: "环境变量 (.env)",

    // Assets tab
    assetCategory: "资源分类",
    uploadFile: "上传文件",
    uploading: "上传中...",
    assetsHint:
      "上传后的路径可直接用于 services.yaml（icon: /api/dopame/assets/icons/...）或 settings.yaml（background.image: /api/dopame/assets/images/...）。",
    noAssetsYet: "暂未上传自定义 {{category}} 资源。",
    setWallpaper: "设为壁纸",
    copyUrl: "复制路径",
    deleteBtn: "删除",

    // Status & Toast messages
    toastOpened: "已打开 {{target}}",
    toastOpenedBrowser: "已在默认浏览器打开 {{target}}",
    toastLaunched: "已启动 {{target}}",
    toastOpenFailed: "无法打开 {{target}}：{{reason}}",
    toastLaunchFailed: "无法启动 {{target}}：{{reason}}",
    toastCopiedUrl: "已复制链接到剪贴板",
    toastSwitchingLang: "正在切换界面语言...",
    statusSavedReload: "已保存 {{file}}，正在刷新仪表盘...",
    statusSavedUpdated: "{{note}}，仪表盘已更新。",
    statusSavedReloadNote: "{{note}}，正在刷新仪表盘...",
    statusResetReload: "已恢复默认 {{file}}，正在刷新仪表盘...",
    statusImported: "已导入「{{name}}」到编辑器，请点击保存生效。",
    statusExported: "已导出 {{file}}。",
    statusInsertedSnippet: "已插入「{{label}}」预设片段。",
    statusUploaded: "已上传 {{url}}",
    statusDeletedAsset: "已删除 {{category}}/{{name}}",
    statusCopied: "已复制 {{url}}",
    statusWallpaperApplied: "已应用壁纸 {{url}}，正在刷新仪表盘...",
    statusAddedApp: "已添加应用「{{name}}」",
    errLoadConfig: "读取配置文件失败。",
    errLoadAssets: "读取自定义资源失败。",
    errSaveFile: "保存 {{file}} 失败。",
    errResetFile: "重置 {{file}} 失败。",
    errReadImport: "读取导入文件失败。",
    errInvalidFilename: "文件名不合法。",
    errUploadAsset: "上传资源失败。",
    errDeleteAsset: "删除资源失败。",
    errRequiredServiceName: "请填写服务名称。",
    errRequiredBookmarkName: "请填写书签名称。",
    errRequiredBookmarkHref: "请填写书签链接或协议地址。",
    errRequiredAppName: "请填写应用名称。",
    errRequiredProtocol: "请填写协议地址（如 vscode://、weixin://）。",
    errRequiredCommand: "请填写程序路径或命令。",
  },
};

export function normalizeDopameLang(rawLang) {
  if (!rawLang || typeof rawLang !== "string") return "en";
  const lower = rawLang.trim().toLowerCase();
  if (lower === "zh-hans" || lower === "zh-cn" || lower === "zh") {
    return "zh-Hans";
  }
  return "en";
}

export function useDopameI18n() {
  const { i18n } = useTranslation();
  const lang = normalizeDopameLang(i18n?.resolvedLanguage || i18n?.language);

  const t = useCallback(
    (key, vars) => {
      const table = DICTIONARY[lang] || DICTIONARY.en;
      let template = table[key] ?? DICTIONARY.en[key] ?? key;
      if (vars && typeof vars === "object") {
        for (const [k, v] of Object.entries(vars)) {
          template = template.replaceAll(`{{${k}}}`, String(v ?? ""));
        }
      }
      return template;
    },
    [lang],
  );

  return useMemo(() => ({ lang, isZh: lang === "zh-Hans", t }), [lang, t]);
}
