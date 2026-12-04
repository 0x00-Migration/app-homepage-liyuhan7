import * as yaml from "js-yaml";
import { useEffect, useMemo, useState } from "react";

import {
  LOCAL_ICON_OPTIONS,
  addBookmarkToYaml,
  addInfoWidgetToYaml,
  encodeDopameExecUri,
  parseAppearanceSettings,
  parseBookmarksList,
  parseInfoWidgetsList,
  parseServicesList,
  removeBookmarkFromYaml,
  removeInfoWidgetFromYaml,
  removeServiceFromYaml,
  updateSettingsInYaml,
  upsertServiceInYaml,
  validateHttpUrl,
} from "./configHelpers";
import DopameSelect from "./DopameSelect";
import { useDopameI18n } from "./i18n";
import {
  ALL_UPSTREAM_SERVICE_WIDGETS,
  CURATED_SERVICE_WIDGETS,
  INFO_WIDGET_PRESETS,
  WIDGET_CATEGORIES,
  buildGenericServiceWidget,
} from "./widgetCatalog";

const DOPAME_LEGACY_XDG_MAP = {
  files: "system-file-manager",
  browser: "web-browser",
  editor: "accessories-text-editor",
  term: "utilities-terminal",
  store: "system-software-install",
  settings: "preferences-desktop",
  office: "x-office-document",
  calendar: "x-office-calendar",
  app: "application-x-executable",
  music: "applications-multimedia",
  video: "camera-video",
  photo: "camera-photo",
  code: "applications-development",
};

const DOPAME_FALLBACK_SVG_MAP = {
  term: "/icons/terminal.svg",
  code: "/icons/terminal.svg",
  editor: "/icons/terminal.svg",
  calendar: "/icons/calendar.svg",
  dash: "/icons/grafana.svg",
  chart: "/icons/grafana.svg",
  files: "/icons/nextcloud.svg",
  office: "/icons/nextcloud.svg",
  video: "/icons/jellyfin.svg",
  music: "/icons/jellyfin.svg",
  photo: "/icons/immich.svg",
  browser: "/icons/homepage.svg",
};

function runtimeDynamicImport(specifier) {
  return Function("s", "return import(s)")(specifier);
}

function isDirectImageIconRef(value) {
  if (typeof value !== "string") return false;
  const v = value.trim();
  return (
    v.startsWith("data:image/") ||
    v.startsWith("http://") ||
    v.startsWith("https://") ||
    v.startsWith("/") ||
    v.startsWith("acde://") ||
    v.startsWith("blob:")
  );
}

function stripOuterQuotes(value) {
  const s = String(value || "").trim();
  if ((s.startsWith('"') && s.endsWith('"') && s.length >= 2) || (s.startsWith("'") && s.endsWith("'") && s.length >= 2)) {
    return s.slice(1, -1).trim();
  }
  return s;
}

function mimeToExt(mimeType, fallbackUrl) {
  const mime = String(mimeType || "").toLowerCase();
  if (mime.includes("svg")) return ".svg";
  if (mime.includes("png")) return ".png";
  if (mime.includes("webp")) return ".webp";
  if (mime.includes("jpeg") || mime.includes("jpg")) return ".jpg";
  if (mime.includes("icon") || mime.includes("ico")) return ".ico";
  const match = String(fallbackUrl || "").match(/\.(svg|png|webp|jpg|jpeg|ico)(?:[?#]|$)/i);
  return match ? `.${match[1].toLowerCase()}` : ".png";
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Failed to read icon blob"));
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      resolve(result.includes(",") ? result.slice(result.indexOf(",") + 1) : result);
    };
    reader.readAsDataURL(blob);
  });
}

async function cacheRemoteIconToAssets(iconUrl, stem) {
  if (!isDirectImageIconRef(iconUrl)) return null;
  const safeStem =
    String(stem || "app")
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "app";

  let dataBase64 = "";
  let ext = ".png";

  if (iconUrl.startsWith("data:image/")) {
    const header = iconUrl.slice(0, iconUrl.indexOf(","));
    ext = mimeToExt(header, "");
    dataBase64 = iconUrl.slice(iconUrl.indexOf(",") + 1);
  } else {
    const res = await fetch(iconUrl);
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob || blob.size === 0 || blob.size > 4 * 1024 * 1024) return null;
    ext = mimeToExt(blob.type, iconUrl);
    dataBase64 = await blobToBase64(blob);
  }

  if (!dataBase64) return null;
  const filename = `dopame-${safeStem}${ext}`;
  const uploadRes = await fetch("/api/dopame/assets", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ category: "icons", name: filename, dataBase64 }),
  });
  const uploadData = await uploadRes.json().catch(() => ({}));
  if (!uploadRes.ok || !uploadData?.asset?.url) {
    return null;
  }
  return uploadData.asset.url;
}

export default function QuickManagePanel({
  files,
  assets,
  installedApps,
  appsLoading,
  onRefreshApps,
  onLaunchTarget,
  onAssetsChanged,
  onNotice,
  busy,
  onSaveYaml,
  onError,
}) {
  const { lang, t } = useDopameI18n();
  const [section, setSection] = useState("services");

  const servicesInfo = useMemo(() => parseServicesList(files["services.yaml"] || ""), [files]);
  const bookmarksInfo = useMemo(() => parseBookmarksList(files["bookmarks.yaml"] || ""), [files]);
  const infoWidgets = useMemo(() => parseInfoWidgetsList(files["widgets.yaml"] || ""), [files]);
  const initialAppearance = useMemo(() => parseAppearanceSettings(files["settings.yaml"] || ""), [files]);

  // Service form state
  const [svcGroup, setSvcGroup] = useState("Dopame & Docs");
  const [svcName, setSvcName] = useState("");
  const [svcHref, setSvcHref] = useState("");
  const [svcDesc, setSvcDesc] = useState("");
  const [svcIcon, setSvcIcon] = useState("/icons/homepage.svg");
  const [svcMonitor, setSvcMonitor] = useState(true);
  const [widgetMode, setWidgetMode] = useState("curated"); // "curated" | "all"
  const [widgetCategory, setWidgetCategory] = useState("general");
  const [svcPreset, setSvcPreset] = useState("none");
  const [svcWidgetUrl, setSvcWidgetUrl] = useState("");
  const [svcDockerServer, setSvcDockerServer] = useState("my-docker");
  const [svcDockerContainer, setSvcDockerContainer] = useState("");
  const [allWidgetFilter, setAllWidgetFilter] = useState("");
  const [genericWidgetType, setGenericWidgetType] = useState("immich");
  const [genericUrl, setGenericUrl] = useState("");
  const [genericKey, setGenericKey] = useState("");
  const [genericUsername, setGenericUsername] = useState("");
  const [genericPassword, setGenericPassword] = useState("");
  const [genericFields, setGenericFields] = useState("");
  const [genericExtraYaml, setGenericExtraYaml] = useState("");

  // Bookmark form state
  const [bmGroup, setBmGroup] = useState("Community & Docs");
  const [bmName, setBmName] = useState("");
  const [bmHref, setBmHref] = useState("");
  const [bmAbbr, setBmAbbr] = useState("");
  const [bmDesc, setBmDesc] = useState("");

  // Info widget form state
  const [infoPresetType, setInfoPresetType] = useState("greeting");
  const [infoOptionsYaml, setInfoOptionsYaml] = useState(
    yaml.dump(INFO_WIDGET_PRESETS.find((p) => p.type === "greeting")?.defaultOptions || {}, { lineWidth: 120 }),
  );

  // Apps & Launcher form state
  const [appMode, setAppMode] = useState("protocol"); // "protocol" | "exec"
  const [appGroup, setAppGroup] = useState("Dopame & Docs");
  const [appName, setAppName] = useState("");
  const [appIcon, setAppIcon] = useState("/icons/app-launcher.svg");
  const [appProtocolUrl, setAppProtocolUrl] = useState("");
  const [appExecCmd, setAppExecCmd] = useState("");
  const [appExecArgs, setAppExecArgs] = useState("");
  const [extractingIcon, setExtractingIcon] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});

  const clearFieldError = (field) => {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  // Appearance form state
  const [appTitle, setAppTitle] = useState(initialAppearance.title);
  const [appLanguage, setAppLanguage] = useState(initialAppearance.language);
  const [appHeaderStyle, setAppHeaderStyle] = useState(initialAppearance.headerStyle);
  const [appCardBlur, setAppCardBlur] = useState(initialAppearance.cardBlur);
  const [appBlockStyle, setAppBlockStyle] = useState(initialAppearance.blockStyle);
  const [appWallpaper, setAppWallpaper] = useState(initialAppearance.backgroundImage);

  useEffect(() => {
    setAppTitle(initialAppearance.title);
    setAppLanguage(initialAppearance.language);
    setAppHeaderStyle(initialAppearance.headerStyle);
    setAppCardBlur(initialAppearance.cardBlur);
    setAppBlockStyle(initialAppearance.blockStyle);
    setAppWallpaper(initialAppearance.backgroundImage);
  }, [initialAppearance]);

  const iconChoices = useMemo(
    () => [...(assets?.icons || []).map((a) => a.url), ...LOCAL_ICON_OPTIONS],
    [assets?.icons],
  );
  const wallpaperChoices = useMemo(
    () => ["/images/backdrop.jpg", ...(assets?.images || []).map((a) => a.url)],
    [assets?.images],
  );

  const curatedInCategory = useMemo(
    () => CURATED_SERVICE_WIDGETS.filter((item) => item.category === widgetCategory),
    [widgetCategory],
  );

  const filteredUpstreamWidgets = useMemo(() => {
    const q = allWidgetFilter.trim().toLowerCase();
    if (!q) return ALL_UPSTREAM_SERVICE_WIDGETS;
    return ALL_UPSTREAM_SERVICE_WIDGETS.filter((name) => name.toLowerCase().includes(q));
  }, [allWidgetFilter]);

  const handleCategoryChange = (nextCat) => {
    setWidgetCategory(nextCat);
    setSvcPreset("none");
    setSvcWidgetUrl("");
  };

  const handlePresetChange = (nextPresetId) => {
    setSvcPreset(nextPresetId);
    const preset = CURATED_SERVICE_WIDGETS.find((p) => p.id === nextPresetId);
    if (preset) {
      setSvcWidgetUrl(preset.defaultUrl || "");
      if (preset.icon) setSvcIcon(preset.icon);
    } else {
      setSvcWidgetUrl("");
    }
  };

  const handleInfoPresetChange = (nextType) => {
    setInfoPresetType(nextType);
    const preset = INFO_WIDGET_PRESETS.find((p) => p.type === nextType);
    setInfoOptionsYaml(yaml.dump(preset?.defaultOptions || {}, { lineWidth: 120 }));
  };

  const handleAddService = async (event) => {
    event.preventDefault();
    if (!svcName.trim()) {
      const msg = t("errRequiredServiceName");
      setFieldErrors({ svcName: msg });
      onError(msg);
      document.getElementById("qm-svc-name")?.focus();
      return;
    }
    setFieldErrors({});
    let widget;

    if (widgetMode === "all") {
      const built = buildGenericServiceWidget({
        type: genericWidgetType,
        url: genericUrl || svcHref,
        key: genericKey,
        username: genericUsername,
        password: genericPassword,
        fields: genericFields,
        extraYaml: genericExtraYaml,
      });
      if (built.error) {
        onError(built.error);
        return;
      }
      widget = built.widget;
    } else if (svcPreset !== "none") {
      const preset = CURATED_SERVICE_WIDGETS.find((p) => p.id === svcPreset);
      if (preset?.buildWidget) {
        widget = preset.buildWidget(svcWidgetUrl || svcHref, {
          server: svcDockerServer,
          container: svcDockerContainer,
        });
      }
    }

    const validMonitorUrl = svcMonitor && validateHttpUrl(svcHref) ? svcHref.trim() : "";

    const res = upsertServiceInYaml(files["services.yaml"] || "", {
      group: svcGroup,
      name: svcName,
      href: svcHref,
      description: svcDesc,
      icon: svcIcon,
      siteMonitor: validMonitorUrl,
      ...(widgetMode === "curated" && svcPreset === "docker"
        ? { server: svcDockerServer, container: svcDockerContainer }
        : {}),
      ...(widget ? { widget } : {}),
    });

    if (res.error) {
      onError(res.error);
      return;
    }
    const ok = await onSaveYaml("services.yaml", res.yaml, `Saved service "${svcName.trim()}"`);
    if (ok) {
      setSvcName("");
      setSvcHref("");
      setSvcDesc("");
      setSvcPreset("none");
      setSvcWidgetUrl("");
      setGenericUrl("");
      setGenericKey("");
      setGenericUsername("");
      setGenericPassword("");
      setGenericFields("");
      setGenericExtraYaml("");
    }
  };

  const handleDeleteService = async (group, name) => {
    const res = removeServiceFromYaml(files["services.yaml"] || "", { group, name });
    if (res.error) {
      onError(res.error);
      return;
    }
    await onSaveYaml("services.yaml", res.yaml, `Removed service "${name}"`);
  };

  const handleAddBookmark = async (event) => {
    event.preventDefault();
    const errors = {};
    if (!bmName.trim()) errors.bmName = t("errRequiredBookmarkName");
    if (!bmHref.trim()) errors.bmHref = t("errRequiredBookmarkHref");
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      onError(Object.values(errors).join(" "));
      document.getElementById(errors.bmName ? "qm-bm-name" : "qm-bm-href")?.focus();
      return;
    }
    setFieldErrors({});
    const res = addBookmarkToYaml(files["bookmarks.yaml"] || "", {
      group: bmGroup,
      name: bmName,
      href: bmHref,
      abbr: bmAbbr,
      description: bmDesc,
    });
    if (res.error) {
      onError(res.error);
      return;
    }
    const ok = await onSaveYaml("bookmarks.yaml", res.yaml, `Added bookmark "${bmName.trim()}"`);
    if (ok) {
      setBmName("");
      setBmHref("");
      setBmAbbr("");
      setBmDesc("");
    }
  };

  const handleDeleteBookmark = async (group, name) => {
    const res = removeBookmarkFromYaml(files["bookmarks.yaml"] || "", { group, name });
    if (res.error) {
      onError(res.error);
      return;
    }
    await onSaveYaml("bookmarks.yaml", res.yaml, `Removed bookmark "${name}"`);
  };

  const handleAddInfoWidget = async (event) => {
    event.preventDefault();
    let parsedOptions = {};
    if (infoOptionsYaml.trim()) {
      try {
        parsedOptions = yaml.load(infoOptionsYaml);
      } catch (err) {
        onError(`Invalid YAML options: ${err?.reason || err?.message || "parse error"}`);
        return;
      }
    }
    const res = addInfoWidgetToYaml(files["widgets.yaml"] || "", {
      type: infoPresetType,
      options: parsedOptions ?? {},
    });
    if (res.error) {
      onError(res.error);
      return;
    }
    await onSaveYaml("widgets.yaml", res.yaml, `Added info widget "${infoPresetType}"`);
  };

  const handleRemoveInfoWidget = async (index) => {
    const res = removeInfoWidgetFromYaml(files["widgets.yaml"] || "", index);
    if (res.error) {
      onError(res.error);
      return;
    }
    await onSaveYaml("widgets.yaml", res.yaml, `Removed info widget "${res.removedType}"`);
  };

  const extractIconViaApi = async (target, name, iconName) => {
    const res = await fetch("/api/dopame/extract-icon", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        target,
        ...(name ? { name } : {}),
        ...(iconName ? { iconName } : {}),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.ok || !data?.iconUrl) {
      return { ok: false, error: data?.error || `HTTP ${res.status}` };
    }
    if (typeof onAssetsChanged === "function") {
      onAssetsChanged();
    }
    return { ok: true, iconUrl: data.iconUrl, source: data.source || null };
  };

  const resolveDopameAppIcon = async (app) => {
    const appId = String(app?.id || "").trim();
    const label = String(app?.label || appId).trim();
    const rawIcon = typeof app?.icon === "string" ? app.icon.trim() : "";

    // 1. Direct URL / data URI / package icon exposed by Dopame OS runtime
    if (isDirectImageIconRef(rawIcon)) {
      if (rawIcon.startsWith("/api/dopame/assets/") || rawIcon.startsWith("/icons/")) {
        return rawIcon;
      }
      try {
        const cached = await cacheRemoteIconToAssets(rawIcon, appId);
        if (cached) {
          if (typeof onAssetsChanged === "function") onAssetsChanged();
          return cached;
        }
      } catch {
        // fall through to runtime/backend resolution
      }
      if (rawIcon.startsWith("http://") || rawIcon.startsWith("https://") || rawIcon.startsWith("/")) {
        return rawIcon;
      }
    }

    // 2. Dopame OS runtime acde:icons theme lookup (if available in session)
    if (rawIcon) {
      try {
        const iconsMod = await runtimeDynamicImport("acde:icons");
        const iconsApi = iconsMod?.icons ?? iconsMod?.default ?? iconsMod;
        if (iconsApi && typeof iconsApi.lookup === "function") {
          const candidates = [rawIcon, DOPAME_LEGACY_XDG_MAP[rawIcon]].filter(Boolean);
          const resolvedUrl = await iconsApi.lookup(candidates, 64);
          if (resolvedUrl && isDirectImageIconRef(resolvedUrl)) {
            const cached = await cacheRemoteIconToAssets(resolvedUrl, appId).catch(() => null);
            if (cached) {
              if (typeof onAssetsChanged === "function") onAssetsChanged();
              return cached;
            }
            if (resolvedUrl.startsWith("http://") || resolvedUrl.startsWith("https://") || resolvedUrl.startsWith("/")) {
              return resolvedUrl;
            }
          }
        }
      } catch {
        // acde:icons unavailable in app sandbox; fall back to backend lookup
      }
    }

    // 3. Backend Dopame OS package directory / Linux XDG theme lookup
    try {
      const apiRes = await extractIconViaApi(`dopame-app://${appId}`, label, rawIcon);
      if (apiRes.ok && apiRes.iconUrl) {
        return apiRes.iconUrl;
      }
    } catch {
      // fall back to built-in SVG
    }

    // 4. Local semantic offline SVG fallback
    return DOPAME_FALLBACK_SVG_MAP[rawIcon] || "/icons/app-launcher.svg";
  };

  const handleAddDopameApp = async (app) => {
    const appId = String(app?.id || "").trim();
    const label = String(app?.label || appId).trim();
    if (!appId) return;
    setExtractingIcon(true);
    let resolvedIcon = "/icons/app-launcher.svg";
    try {
      resolvedIcon = await resolveDopameAppIcon(app);
    } finally {
      setExtractingIcon(false);
    }
    const res = upsertServiceInYaml(files["services.yaml"] || "", {
      group: appGroup || "Dopame & Docs",
      name: label,
      href: `dopame-app://${appId}`,
      description: `Dopame OS app (${appId})`,
      icon: resolvedIcon,
    });
    if (res.error) {
      onError(res.error);
      return;
    }
    await onSaveYaml("services.yaml", res.yaml, t("statusAddedApp", { name: label }));
  };

  const handleExtractNativeIcon = async () => {
    const cleanTarget = appMode === "exec" ? stripOuterQuotes(appExecCmd) : String(appProtocolUrl || "").trim();
    if (!cleanTarget) {
      const msg = t("iconExtractNeedTarget");
      const key = appMode === "exec" ? "appExecCmd" : "appProtocolUrl";
      setFieldErrors((prev) => ({ ...prev, [key]: msg }));
      onError(msg);
      document.getElementById(appMode === "exec" ? "qm-app-cmd" : "qm-app-proto")?.focus();
      return;
    }
    setExtractingIcon(true);
    try {
      const result = await extractIconViaApi(cleanTarget, appName.trim());
      if (result.ok && result.iconUrl) {
        setAppIcon(result.iconUrl);
        if (typeof onNotice === "function") {
          onNotice(t("iconExtracted", { url: result.iconUrl }));
        }
      } else {
        onError(t("iconExtractFailed", { reason: result.error || "not found" }));
      }
    } catch (err) {
      onError(t("iconExtractFailed", { reason: err?.message || "request failed" }));
    } finally {
      setExtractingIcon(false);
    }
  };

  const handleAddNativeApp = async (event) => {
    event.preventDefault();
    const cleanName = appName.trim();
    const cleanCmd = stripOuterQuotes(appExecCmd);
    const cleanProto = String(appProtocolUrl || "").trim();
    const errors = {};
    if (!cleanName) {
      errors.appName = t("errRequiredAppName");
    }
    if (appMode === "exec") {
      if (!cleanCmd) errors.appExecCmd = t("errRequiredCommand");
    } else if (!cleanProto) {
      errors.appProtocolUrl = t("errRequiredProtocol");
    }
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      onError(Object.values(errors).join(" "));
      const firstId = errors.appName
        ? "qm-app-name"
        : appMode === "exec"
          ? "qm-app-cmd"
          : "qm-app-proto";
      document.getElementById(firstId)?.focus();
      return;
    }
    setFieldErrors({});
    const targetHref = appMode === "exec" ? encodeDopameExecUri(cleanCmd, appExecArgs) : cleanProto;
    if (!targetHref) {
      const msg = appMode === "exec" ? t("errRequiredCommand") : t("errRequiredProtocol");
      onError(msg);
      return;
    }
    let resolvedIcon = appIcon.trim() || "/icons/app-launcher.svg";
    if (resolvedIcon === "/icons/app-launcher.svg") {
      setExtractingIcon(true);
      try {
        const extracted = await extractIconViaApi(appMode === "exec" ? cleanCmd : targetHref, cleanName);
        if (extracted.ok && extracted.iconUrl) {
          resolvedIcon = extracted.iconUrl;
          setAppIcon(extracted.iconUrl);
        }
      } catch {
        // gracefully keep default icon
      } finally {
        setExtractingIcon(false);
      }
    }
    const res = upsertServiceInYaml(files["services.yaml"] || "", {
      group: appGroup || "Dopame & Docs",
      name: cleanName,
      href: targetHref,
      description: appMode === "exec" ? `Local app: ${cleanCmd}` : `Desktop shortcut (${targetHref})`,
      icon: resolvedIcon,
    });
    if (res.error) {
      onError(res.error);
      return;
    }
    const ok = await onSaveYaml("services.yaml", res.yaml, t("statusAddedApp", { name: cleanName }));
    if (ok) {
      setAppName("");
      setAppProtocolUrl("");
      setAppExecCmd("");
      setAppExecArgs("");
      setAppIcon("/icons/app-launcher.svg");
      setFieldErrors({});
    }
  };

  const handleSaveAppearance = async (event) => {
    event.preventDefault();
    const res = updateSettingsInYaml(files["settings.yaml"] || "", {
      title: appTitle,
      language: appLanguage,
      headerStyle: appHeaderStyle,
      cardBlur: appCardBlur,
      blockStyle: appBlockStyle,
      backgroundImage: appWallpaper,
    });
    if (res.error) {
      onError(res.error);
      return;
    }
    await onSaveYaml("settings.yaml", res.yaml, "Updated appearance settings");
  };

  const inputClass =
    "w-full rounded-md border border-theme-300 dark:border-white/15 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-theme-900 dark:text-theme-100 focus:outline-none focus:ring-2 focus:ring-sky-400/60";
  const errorInputClass =
    "w-full rounded-md border border-rose-500 dark:border-rose-400 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-theme-900 dark:text-theme-100 focus:outline-none focus:ring-2 focus:ring-rose-400/60";
  const fieldClass = (key) => (fieldErrors[key] ? errorInputClass : inputClass);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-1.5">
        {[
          { id: "services", label: t("subServices", { count: servicesInfo.items.length }) },
          { id: "bookmarks", label: t("subBookmarks", { count: bookmarksInfo.items.length }) },
          { id: "widgets", label: t("subInfoWidgets", { count: infoWidgets.length }) },
          { id: "apps", label: t("subApps") },
          { id: "appearance", label: t("subAppearance") },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setSection(item.id);
              setFieldErrors({});
            }}
            className={`rounded-full px-3 py-1 text-xs font-medium border transition-colors cursor-pointer ${
              section === item.id
                ? "border-sky-400/60 bg-sky-500/15 text-sky-600 dark:text-sky-300"
                : "border-theme-300 dark:border-white/15 text-theme-600 dark:text-theme-400 hover:bg-theme-100 dark:hover:bg-white/10"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {section === "services" && (
        <div className="flex flex-col gap-3">
          <form
            noValidate
            onSubmit={handleAddService}
            className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 rounded-lg border border-theme-200 dark:border-white/10 bg-theme-50/70 dark:bg-white/5 p-3"
          >
            <div>
              <label htmlFor="qm-svc-group" className="block text-[11px] font-medium mb-1">
                {t("group")}
              </label>
              <input
                id="qm-svc-group"
                list="qm-service-groups"
                value={svcGroup}
                onChange={(e) => setSvcGroup(e.target.value)}
                disabled={busy}
                className={inputClass}
              />
              <datalist id="qm-service-groups">
                {servicesInfo.groups.map((g) => (
                  <option key={g} value={g} />
                ))}
              </datalist>
            </div>

            <div>
              <label htmlFor="qm-svc-name" className="block text-[11px] font-medium mb-1">
                {t("serviceName")}
              </label>
              <input
                id="qm-svc-name"
                placeholder={t("serviceNamePlaceholder")}
                value={svcName}
                onChange={(e) => {
                  setSvcName(e.target.value);
                  clearFieldError("svcName");
                }}
                disabled={busy}
                required
                aria-invalid={Boolean(fieldErrors.svcName)}
                className={fieldClass("svcName")}
              />
              {fieldErrors.svcName && (
                <p className="mt-1 text-[11px] text-rose-600 dark:text-rose-400">{fieldErrors.svcName}</p>
              )}
            </div>

            <div>
              <label htmlFor="qm-svc-href" className="block text-[11px] font-medium mb-1">
                {t("urlHref")}
              </label>
              <input
                id="qm-svc-href"
                placeholder={t("urlHrefPlaceholder")}
                value={svcHref}
                onChange={(e) => setSvcHref(e.target.value)}
                disabled={busy}
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="qm-svc-icon" className="block text-[11px] font-medium mb-1">
                {t("icon")}
              </label>
              <input
                id="qm-svc-icon"
                list="qm-icon-choices"
                placeholder={t("iconPlaceholder")}
                value={svcIcon}
                onChange={(e) => setSvcIcon(e.target.value)}
                disabled={busy}
                className={inputClass}
              />
              <datalist id="qm-icon-choices">
                {iconChoices.map((icon) => (
                  <option key={icon} value={icon} />
                ))}
              </datalist>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="qm-svc-desc" className="block text-[11px] font-medium mb-1">
                {t("description")}
              </label>
              <input
                id="qm-svc-desc"
                placeholder={t("descriptionPlaceholder")}
                value={svcDesc}
                onChange={(e) => setSvcDesc(e.target.value)}
                disabled={busy}
                className={inputClass}
              />
            </div>

            <div className="sm:col-span-2 flex items-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => setWidgetMode("curated")}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium border cursor-pointer ${
                  widgetMode === "curated"
                    ? "border-sky-400/60 bg-sky-500/15 text-sky-600 dark:text-sky-300"
                    : "border-theme-300 dark:border-white/15 text-theme-600 dark:text-theme-400"
                }`}
              >
                {t("widgetModeCurated")}
              </button>
              <button
                type="button"
                onClick={() => setWidgetMode("all")}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium border cursor-pointer ${
                  widgetMode === "all"
                    ? "border-sky-400/60 bg-sky-500/15 text-sky-600 dark:text-sky-300"
                    : "border-theme-300 dark:border-white/15 text-theme-600 dark:text-theme-400"
                }`}
              >
                {t("widgetModeAll", { count: ALL_UPSTREAM_SERVICE_WIDGETS.length })}
              </button>
            </div>

            {widgetMode === "curated" ? (
              <>
                <div>
                  <label htmlFor="qm-svc-cat" className="block text-[11px] font-medium mb-1">
                    {t("widgetCategory")}
                  </label>
                  <DopameSelect
                    id="qm-svc-cat"
                    aria-label={t("widgetCategory")}
                    value={widgetCategory}
                    onChange={(e) => handleCategoryChange(e.target.value)}
                    disabled={busy}
                    options={WIDGET_CATEGORIES.map((c) => ({ value: c.id, label: c.label[lang] || c.label.en }))}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label htmlFor="qm-svc-preset" className="block text-[11px] font-medium mb-1">
                    {t("widgetPreset")}
                  </label>
                  <DopameSelect
                    id="qm-svc-preset"
                    aria-label={t("widgetPreset")}
                    value={svcPreset}
                    onChange={(e) => handlePresetChange(e.target.value)}
                    disabled={busy}
                    options={[
                      { value: "none", label: t("widgetPresetNone") },
                      ...curatedInCategory.map((p) => ({ value: p.id, label: p.label[lang] || p.label.en })),
                    ]}
                    className={inputClass}
                  />
                </div>

                {svcPreset !== "none" && svcPreset !== "calendar" && svcPreset !== "docker" && svcPreset !== "stocks" && (
                  <div className="sm:col-span-2">
                    <label htmlFor="qm-svc-wurl" className="block text-[11px] font-medium mb-1">
                      {t("widgetApiUrl")}
                    </label>
                    <input
                      id="qm-svc-wurl"
                      placeholder="https://..."
                      value={svcWidgetUrl}
                      onChange={(e) => setSvcWidgetUrl(e.target.value)}
                      disabled={busy}
                      className={inputClass}
                    />
                  </div>
                )}

                {svcPreset === "docker" && (
                  <div className="sm:col-span-2 grid grid-cols-2 gap-2">
                    <div>
                      <label htmlFor="qm-svc-dserver" className="block text-[11px] font-medium mb-1">
                        {t("dockerServer")}
                      </label>
                      <input
                        id="qm-svc-dserver"
                        value={svcDockerServer}
                        onChange={(e) => setSvcDockerServer(e.target.value)}
                        disabled={busy}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label htmlFor="qm-svc-dcontainer" className="block text-[11px] font-medium mb-1">
                        {t("dockerContainer")}
                      </label>
                      <input
                        id="qm-svc-dcontainer"
                        placeholder="nginx"
                        value={svcDockerContainer}
                        onChange={(e) => setSvcDockerContainer(e.target.value)}
                        disabled={busy}
                        className={inputClass}
                      />
                    </div>
                  </div>
                )}
              </>
            ) : (
              <>
                <div>
                  <label htmlFor="qm-all-search" className="block text-[11px] font-medium mb-1">
                    {t("widgetSearch")}
                  </label>
                  <input
                    id="qm-all-search"
                    placeholder={t("widgetSearchPlaceholder")}
                    value={allWidgetFilter}
                    onChange={(e) => {
                      setAllWidgetFilter(e.target.value);
                      const match = ALL_UPSTREAM_SERVICE_WIDGETS.find((w) =>
                        w.toLowerCase().includes(e.target.value.trim().toLowerCase()),
                      );
                      if (match) setGenericWidgetType(match);
                    }}
                    disabled={busy}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label htmlFor="qm-all-type" className="block text-[11px] font-medium mb-1">
                    {t("widgetType")}
                  </label>
                  <DopameSelect
                    id="qm-all-type"
                    aria-label={t("widgetType")}
                    value={genericWidgetType}
                    onChange={(e) => setGenericWidgetType(e.target.value)}
                    disabled={busy}
                    options={filteredUpstreamWidgets.map((w) => ({ value: w, label: w }))}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label htmlFor="qm-gen-url" className="block text-[11px] font-medium mb-1">
                    {t("widgetApiUrl")}
                  </label>
                  <input
                    id="qm-gen-url"
                    placeholder="http://127.0.0.1:..."
                    value={genericUrl}
                    onChange={(e) => setGenericUrl(e.target.value)}
                    disabled={busy}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label htmlFor="qm-gen-key" className="block text-[11px] font-medium mb-1">
                    {t("widgetApiKey")}
                  </label>
                  <input
                    id="qm-gen-key"
                    placeholder="{{HOMEPAGE_VAR_API_KEY}}"
                    value={genericKey}
                    onChange={(e) => setGenericKey(e.target.value)}
                    disabled={busy}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label htmlFor="qm-gen-user" className="block text-[11px] font-medium mb-1">
                    {t("widgetUsername")}
                  </label>
                  <input
                    id="qm-gen-user"
                    value={genericUsername}
                    onChange={(e) => setGenericUsername(e.target.value)}
                    disabled={busy}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label htmlFor="qm-gen-pass" className="block text-[11px] font-medium mb-1">
                    {t("widgetPassword")}
                  </label>
                  <input
                    id="qm-gen-pass"
                    placeholder="{{HOMEPAGE_VAR_PASS}}"
                    value={genericPassword}
                    onChange={(e) => setGenericPassword(e.target.value)}
                    disabled={busy}
                    className={inputClass}
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="qm-gen-fields" className="block text-[11px] font-medium mb-1">
                    {t("widgetFields")}
                  </label>
                  <input
                    id="qm-gen-fields"
                    placeholder="e.g. users, photos, videos"
                    value={genericFields}
                    onChange={(e) => setGenericFields(e.target.value)}
                    disabled={busy}
                    className={inputClass}
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="qm-gen-extra" className="block text-[11px] font-medium mb-1">
                    {t("widgetExtraYaml")}
                  </label>
                  <textarea
                    id="qm-gen-extra"
                    rows={2}
                    spellCheck={false}
                    placeholder="version: 2"
                    value={genericExtraYaml}
                    onChange={(e) => setGenericExtraYaml(e.target.value)}
                    disabled={busy}
                    className={`${inputClass} font-mono`}
                  />
                </div>
              </>
            )}

            <div className="sm:col-span-2 flex items-center justify-between pt-1 gap-2">
              <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={svcMonitor}
                  onChange={(e) => setSvcMonitor(e.target.checked)}
                  disabled={busy}
                />
                <span>{t("enableSiteMonitor")}</span>
              </label>
              <button
                type="submit"
                disabled={busy}
                className="rounded-md px-3 py-1.5 text-xs font-medium bg-sky-600 text-white hover:bg-sky-500 disabled:opacity-50 cursor-pointer shrink-0"
              >
                {t("addOrUpdateService")}
              </button>
            </div>
          </form>

          <div className="flex flex-col gap-1.5 max-h-44 overflow-y-auto">
            {servicesInfo.items.map((item) => (
              <div
                key={`${item.group}::${item.name}`}
                className="flex items-center justify-between gap-2 rounded-md border border-theme-200 dark:border-white/10 bg-theme-50/60 dark:bg-white/5 px-3 py-1.5 text-xs"
              >
                <div className="min-w-0 flex items-center gap-2">
                  <span className="rounded px-1.5 py-0.5 text-[10px] bg-theme-200/80 dark:bg-white/10 shrink-0">
                    {item.group}
                  </span>
                  <span className="font-medium truncate">{item.name}</span>
                  {item.widgetType && (
                    <span className="rounded px-1.5 py-0.5 text-[10px] bg-sky-500/20 text-sky-700 dark:text-sky-300 shrink-0">
                      {item.widgetType}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleDeleteService(item.group, item.name)}
                  className="rounded px-2 py-0.5 text-[11px] border border-rose-400/40 text-rose-600 dark:text-rose-300 hover:bg-rose-500/15 cursor-pointer shrink-0"
                >
                  {t("remove")}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {section === "bookmarks" && (
        <div className="flex flex-col gap-3">
          <form
            noValidate
            onSubmit={handleAddBookmark}
            className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 rounded-lg border border-theme-200 dark:border-white/10 bg-theme-50/70 dark:bg-white/5 p-3"
          >
            <div>
              <label htmlFor="qm-bm-group" className="block text-[11px] font-medium mb-1">
                {t("group")}
              </label>
              <input
                id="qm-bm-group"
                list="qm-bm-groups"
                value={bmGroup}
                onChange={(e) => setBmGroup(e.target.value)}
                disabled={busy}
                className={inputClass}
              />
              <datalist id="qm-bm-groups">
                {bookmarksInfo.groups.map((g) => (
                  <option key={g} value={g} />
                ))}
              </datalist>
            </div>

            <div>
              <label htmlFor="qm-bm-name" className="block text-[11px] font-medium mb-1">
                {t("bookmarkName")}
              </label>
              <input
                id="qm-bm-name"
                placeholder={t("bookmarkNamePlaceholder")}
                value={bmName}
                onChange={(e) => {
                  setBmName(e.target.value);
                  clearFieldError("bmName");
                }}
                disabled={busy}
                required
                aria-invalid={Boolean(fieldErrors.bmName)}
                className={fieldClass("bmName")}
              />
              {fieldErrors.bmName && (
                <p className="mt-1 text-[11px] text-rose-600 dark:text-rose-400">{fieldErrors.bmName}</p>
              )}
            </div>

            <div>
              <label htmlFor="qm-bm-href" className="block text-[11px] font-medium mb-1">
                {t("bookmarkHref")}
              </label>
              <input
                id="qm-bm-href"
                placeholder={t("bookmarkHrefPlaceholder")}
                value={bmHref}
                onChange={(e) => {
                  setBmHref(e.target.value);
                  clearFieldError("bmHref");
                }}
                disabled={busy}
                required
                aria-invalid={Boolean(fieldErrors.bmHref)}
                className={fieldClass("bmHref")}
              />
              {fieldErrors.bmHref && (
                <p className="mt-1 text-[11px] text-rose-600 dark:text-rose-400">{fieldErrors.bmHref}</p>
              )}
            </div>

            <div>
              <label htmlFor="qm-bm-abbr" className="block text-[11px] font-medium mb-1">
                {t("abbreviation")}
              </label>
              <input
                id="qm-bm-abbr"
                placeholder="GH"
                value={bmAbbr}
                onChange={(e) => setBmAbbr(e.target.value)}
                disabled={busy}
                className={inputClass}
              />
            </div>

            <div className="sm:col-span-2 flex items-end gap-2">
              <div className="flex-1">
                <label htmlFor="qm-bm-desc" className="block text-[11px] font-medium mb-1">
                  {t("descOptional")}
                </label>
                <input
                  id="qm-bm-desc"
                  placeholder={t("descOptionalPlaceholder")}
                  value={bmDesc}
                  onChange={(e) => setBmDesc(e.target.value)}
                  disabled={busy}
                  className={inputClass}
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="rounded-md px-3 py-1.5 text-xs font-medium bg-sky-600 text-white hover:bg-sky-500 disabled:opacity-50 cursor-pointer shrink-0"
              >
                {t("addBookmark")}
              </button>
            </div>
          </form>

          <div className="flex flex-col gap-1.5 max-h-52 overflow-y-auto">
            {bookmarksInfo.items.map((item) => (
              <div
                key={`${item.group}::${item.name}`}
                className="flex items-center justify-between gap-2 rounded-md border border-theme-200 dark:border-white/10 bg-theme-50/60 dark:bg-white/5 px-3 py-1.5 text-xs"
              >
                <div className="min-w-0 flex items-center gap-2">
                  <span className="rounded px-1.5 py-0.5 text-[10px] bg-theme-200/80 dark:bg-white/10 shrink-0">
                    {item.group}
                  </span>
                  <span className="font-mono text-[11px] opacity-70">{item.abbr}</span>
                  <span className="font-medium truncate">{item.name}</span>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleDeleteBookmark(item.group, item.name)}
                  className="rounded px-2 py-0.5 text-[11px] border border-rose-400/40 text-rose-600 dark:text-rose-300 hover:bg-rose-500/15 cursor-pointer shrink-0"
                >
                  {t("remove")}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {section === "widgets" && (
        <div className="flex flex-col gap-3">
          <form
            onSubmit={handleAddInfoWidget}
            className="flex flex-col gap-2.5 rounded-lg border border-theme-200 dark:border-white/10 bg-theme-50/70 dark:bg-white/5 p-3"
          >
            <div>
              <label htmlFor="qm-info-preset" className="block text-[11px] font-medium mb-1">
                {t("infoWidgetPreset")}
              </label>
              <DopameSelect
                id="qm-info-preset"
                aria-label={t("infoWidgetPreset")}
                value={infoPresetType}
                onChange={(e) => handleInfoPresetChange(e.target.value)}
                disabled={busy}
                options={INFO_WIDGET_PRESETS.map((p) => ({ value: p.type, label: p.label[lang] || p.label.en }))}
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="qm-info-yaml" className="block text-[11px] font-medium mb-1">
                {t("infoWidgetOptionsYaml")}
              </label>
              <textarea
                id="qm-info-yaml"
                rows={4}
                spellCheck={false}
                value={infoOptionsYaml}
                onChange={(e) => setInfoOptionsYaml(e.target.value)}
                disabled={busy}
                className={`${inputClass} font-mono`}
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={busy}
                className="rounded-md px-3 py-1.5 text-xs font-medium bg-sky-600 text-white hover:bg-sky-500 disabled:opacity-50 cursor-pointer"
              >
                {t("addInfoWidget")}
              </button>
            </div>
          </form>

          <div className="flex flex-col gap-1.5 max-h-48 overflow-y-auto">
            {infoWidgets.length === 0 ? (
              <div className="rounded-md border border-dashed border-theme-300 dark:border-white/15 p-4 text-center text-xs text-theme-500 dark:text-theme-400">
                {t("noInfoWidgets")}
              </div>
            ) : (
              infoWidgets.map((w) => (
                <div
                  key={`${w.type}-${w.index}`}
                  className="flex items-center justify-between gap-2 rounded-md border border-theme-200 dark:border-white/10 bg-theme-50/60 dark:bg-white/5 px-3 py-1.5 text-xs"
                >
                  <div className="min-w-0 flex items-center gap-2">
                    <span className="rounded px-1.5 py-0.5 text-[10px] bg-sky-500/20 text-sky-700 dark:text-sky-300 font-mono shrink-0">
                      {w.type}
                    </span>
                    <span className="truncate opacity-80">{w.summary}</span>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleRemoveInfoWidget(w.index)}
                    className="rounded px-2 py-0.5 text-[11px] border border-rose-400/40 text-rose-600 dark:text-rose-300 hover:bg-rose-500/15 cursor-pointer shrink-0"
                  >
                    {t("remove")}
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {section === "apps" && (
        <div className="flex flex-col gap-3">
          <div className="rounded-lg border border-theme-200 dark:border-white/10 bg-theme-50/70 dark:bg-white/5 p-3 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold">{t("dopameAppsHeading")}</h3>
              <button
                type="button"
                onClick={onRefreshApps}
                disabled={appsLoading || busy}
                className="rounded-md px-2 py-1 text-[11px] font-medium border border-theme-300 dark:border-white/15 hover:bg-theme-100 dark:hover:bg-white/10 cursor-pointer"
              >
                {t("refreshApps")}
              </button>
            </div>
            {installedApps.length === 0 ? (
              <p className="text-[11px] text-theme-500 dark:text-theme-400">{t("dopameAppsEmpty")}</p>
            ) : (
              <div className="flex flex-col gap-1.5 max-h-36 overflow-y-auto">
                {installedApps.map((app) => (
                  <div
                    key={app.id}
                    className="flex items-center justify-between gap-2 rounded-md border border-theme-200 dark:border-white/10 bg-white/60 dark:bg-white/5 px-2.5 py-1.5 text-xs"
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      {isDirectImageIconRef(app.icon) && (
                        <img
                          src={app.icon}
                          alt=""
                          className="w-5 h-5 rounded object-contain shrink-0 bg-black/5 dark:bg-white/10"
                        />
                      )}
                      <span className="font-medium truncate">{app.label || app.id}</span>
                      <span className="font-mono text-[10px] opacity-60 truncate">{app.id}</span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onLaunchTarget(`dopame-app://${app.id}`)}
                        className="rounded px-2 py-0.5 text-[11px] border border-theme-300 dark:border-white/15 hover:bg-theme-100 dark:hover:bg-white/10 cursor-pointer"
                      >
                        {t("launchNow")}
                      </button>
                      <button
                        type="button"
                        disabled={busy || extractingIcon}
                        onClick={() => handleAddDopameApp(app)}
                        className="rounded px-2 py-0.5 text-[11px] bg-sky-600 text-white hover:bg-sky-500 disabled:opacity-50 cursor-pointer"
                      >
                        {t("addToHomepage")}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <form
            noValidate
            onSubmit={handleAddNativeApp}
            className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 rounded-lg border border-theme-200 dark:border-white/10 bg-theme-50/70 dark:bg-white/5 p-3"
          >
            <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold">{t("nativeAppHeading")}</h3>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setAppMode("protocol");
                    clearFieldError("appExecCmd");
                  }}
                  className={`rounded-md px-2 py-1 text-[11px] font-medium border cursor-pointer ${
                    appMode === "protocol"
                      ? "border-sky-400/60 bg-sky-500/15 text-sky-600 dark:text-sky-300"
                      : "border-theme-300 dark:border-white/15 text-theme-600 dark:text-theme-400"
                  }`}
                >
                  {t("nativeAppModeProtocol")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAppMode("exec");
                    clearFieldError("appProtocolUrl");
                  }}
                  className={`rounded-md px-2 py-1 text-[11px] font-medium border cursor-pointer ${
                    appMode === "exec"
                      ? "border-sky-400/60 bg-sky-500/15 text-sky-600 dark:text-sky-300"
                      : "border-theme-300 dark:border-white/15 text-theme-600 dark:text-theme-400"
                  }`}
                >
                  {t("nativeAppModeExec")}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="qm-app-group" className="block text-[11px] font-medium mb-1">
                {t("appGroup")}
              </label>
              <input
                id="qm-app-group"
                list="qm-service-groups"
                value={appGroup}
                onChange={(e) => setAppGroup(e.target.value)}
                disabled={busy}
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="qm-app-name" className="block text-[11px] font-medium mb-1">
                {t("appDisplayName")}
              </label>
              <input
                id="qm-app-name"
                placeholder={t("appDisplayNamePlaceholder")}
                value={appName}
                onChange={(e) => {
                  setAppName(e.target.value);
                  clearFieldError("appName");
                }}
                disabled={busy}
                required
                aria-invalid={Boolean(fieldErrors.appName)}
                className={fieldClass("appName")}
              />
              {fieldErrors.appName && (
                <p className="mt-1 text-[11px] text-rose-600 dark:text-rose-400">{fieldErrors.appName}</p>
              )}
            </div>

            {appMode === "protocol" ? (
              <div>
                <label htmlFor="qm-app-proto" className="block text-[11px] font-medium mb-1">
                  {t("appProtocolUrl")}
                </label>
                <input
                  id="qm-app-proto"
                  placeholder={t("appProtocolPlaceholder")}
                  value={appProtocolUrl}
                  onChange={(e) => {
                    setAppProtocolUrl(e.target.value);
                    clearFieldError("appProtocolUrl");
                  }}
                  disabled={busy}
                  required
                  aria-invalid={Boolean(fieldErrors.appProtocolUrl)}
                  className={fieldClass("appProtocolUrl")}
                />
                {fieldErrors.appProtocolUrl && (
                  <p className="mt-1 text-[11px] text-rose-600 dark:text-rose-400">{fieldErrors.appProtocolUrl}</p>
                )}
              </div>
            ) : (
              <>
                <div>
                  <label htmlFor="qm-app-cmd" className="block text-[11px] font-medium mb-1">
                    {t("appCommand")}
                  </label>
                  <input
                    id="qm-app-cmd"
                    placeholder={t("appCommandPlaceholder")}
                    value={appExecCmd}
                    onChange={(e) => {
                      setAppExecCmd(e.target.value);
                      clearFieldError("appExecCmd");
                    }}
                    disabled={busy}
                    required
                    aria-invalid={Boolean(fieldErrors.appExecCmd)}
                    className={fieldClass("appExecCmd")}
                  />
                  {fieldErrors.appExecCmd && (
                    <p className="mt-1 text-[11px] text-rose-600 dark:text-rose-400">{fieldErrors.appExecCmd}</p>
                  )}
                </div>
                <div>
                  <label htmlFor="qm-app-args" className="block text-[11px] font-medium mb-1">
                    {t("appArgs")}
                  </label>
                  <input
                    id="qm-app-args"
                    placeholder={t("appArgsPlaceholder")}
                    value={appExecArgs}
                    onChange={(e) => setAppExecArgs(e.target.value)}
                    disabled={busy}
                    className={inputClass}
                  />
                </div>
              </>
            )}

            <div className={appMode === "exec" ? "sm:col-span-2" : ""}>
              <label htmlFor="qm-app-icon" className="block text-[11px] font-medium mb-1">
                {t("icon")}
              </label>
              <div className="flex items-center gap-1.5">
                {isDirectImageIconRef(appIcon) && (
                  <img
                    src={appIcon}
                    alt=""
                    className="w-7 h-7 rounded border border-theme-300 dark:border-white/15 object-contain shrink-0 bg-black/5 dark:bg-white/10 p-0.5"
                  />
                )}
                <input
                  id="qm-app-icon"
                  list="qm-icon-choices"
                  value={appIcon}
                  onChange={(e) => setAppIcon(e.target.value)}
                  disabled={busy || extractingIcon}
                  className={inputClass}
                />
                <button
                  type="button"
                  onClick={handleExtractNativeIcon}
                  disabled={busy || extractingIcon}
                  className="rounded-md px-2.5 py-1.5 text-[11px] font-medium border border-sky-400/50 text-sky-700 dark:text-sky-300 hover:bg-sky-500/15 disabled:opacity-50 cursor-pointer shrink-0 whitespace-nowrap"
                >
                  {extractingIcon ? t("extractingIcon") : t("extractAppIcon")}
                </button>
              </div>
            </div>

            <div className="sm:col-span-2 flex items-center justify-between gap-2 pt-1">
              <span className="text-[11px] text-theme-500 dark:text-theme-400">{t("appLauncherHint")}</span>
              <button
                type="submit"
                disabled={busy || extractingIcon}
                className="rounded-md px-3 py-1.5 text-xs font-medium bg-sky-600 text-white hover:bg-sky-500 disabled:opacity-50 cursor-pointer shrink-0"
              >
                {t("addAppShortcut")}
              </button>
            </div>
          </form>
        </div>
      )}

      {section === "appearance" && (
        <form
          onSubmit={handleSaveAppearance}
          className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 rounded-lg border border-theme-200 dark:border-white/10 bg-theme-50/70 dark:bg-white/5 p-3"
        >
          <div>
            <label htmlFor="qm-app-title" className="block text-[11px] font-medium mb-1">
              {t("dashboardTitle")}
            </label>
            <input
              id="qm-app-title"
              value={appTitle}
              onChange={(e) => setAppTitle(e.target.value)}
              disabled={busy}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="qm-app-lang" className="block text-[11px] font-medium mb-1">
              {t("interfaceLanguage")}
            </label>
            <DopameSelect
              id="qm-app-lang"
              aria-label={t("interfaceLanguage")}
              value={appLanguage}
              onChange={(e) => setAppLanguage(e.target.value)}
              disabled={busy}
              options={[
                { value: "en", label: t("langEn") },
                { value: "zh-Hans", label: t("langZhHans") },
              ]}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="qm-app-header" className="block text-[11px] font-medium mb-1">
              {t("headerStyle")}
            </label>
            <DopameSelect
              id="qm-app-header"
              aria-label={t("headerStyle")}
              value={appHeaderStyle}
              onChange={(e) => setAppHeaderStyle(e.target.value)}
              disabled={busy}
              options={[
                { value: "boxedWidgets", label: t("headerBoxedWidgets") },
                { value: "boxed", label: t("headerBoxed") },
                { value: "underlined", label: t("headerUnderlined") },
                { value: "clean", label: t("headerClean") },
              ]}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="qm-app-blur" className="block text-[11px] font-medium mb-1">
              {t("cardBlur")}
            </label>
            <DopameSelect
              id="qm-app-blur"
              aria-label={t("cardBlur")}
              value={appCardBlur}
              onChange={(e) => setAppCardBlur(e.target.value)}
              disabled={busy}
              options={[
                { value: "", label: t("blurNone") },
                { value: "sm", label: "sm" },
                { value: "md", label: "md" },
                { value: "lg", label: "lg" },
                { value: "xl", label: "xl" },
              ]}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="qm-app-block" className="block text-[11px] font-medium mb-1">
              {t("metricBlockStyle")}
            </label>
            <DopameSelect
              id="qm-app-block"
              aria-label={t("metricBlockStyle")}
              value={appBlockStyle}
              onChange={(e) => setAppBlockStyle(e.target.value)}
              disabled={busy}
              options={[
                { value: "refined", label: t("blockRefined") },
                { value: "default", label: t("blockDefault") },
              ]}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="qm-app-bg" className="block text-[11px] font-medium mb-1">
              {t("wallpaperUrl")}
            </label>
            <input
              id="qm-app-bg"
              list="qm-wallpaper-choices"
              placeholder={t("wallpaperPlaceholder")}
              value={appWallpaper}
              onChange={(e) => setAppWallpaper(e.target.value)}
              disabled={busy}
              className={inputClass}
            />
            <datalist id="qm-wallpaper-choices">
              {wallpaperChoices.map((bg) => (
                <option key={bg} value={bg} />
              ))}
            </datalist>
          </div>

          <div className="sm:col-span-2 flex items-center justify-between pt-1 gap-2">
            <span className="text-[11px] text-theme-500 dark:text-theme-400">{t("appearanceTip")}</span>
            <button
              type="submit"
              disabled={busy}
              className="rounded-md px-3.5 py-1.5 text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-500 disabled:opacity-50 cursor-pointer shrink-0"
            >
              {t("applyAppearance")}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
