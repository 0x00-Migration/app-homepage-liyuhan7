import { useTranslation } from "next-i18next/pages";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSWRConfig } from "swr";

import DopameSelect from "./DopameSelect";
import QuickManagePanel from "./QuickManagePanel";
import SnapshotsPanel from "./SnapshotsPanel";
import {
  SAFE_APP_PROTOCOLS,
  YAML_SNIPPETS,
  addBookmarkToYaml,
  decodeDopameExecUri,
  removeBookmarkFromYaml,
  removeServiceFromYaml,
  updateSettingsInYaml,
  upsertServiceInYaml,
} from "./configHelpers";
import { useDopameI18n } from "./i18n";

const CONFIG_FILES = [
  { name: "services.yaml", label: "services.yaml — Services & live widgets" },
  { name: "bookmarks.yaml", label: "bookmarks.yaml — Bookmark groups" },
  { name: "widgets.yaml", label: "widgets.yaml — Information bar widgets" },
  { name: "settings.yaml", label: "settings.yaml — Layout, tabs & appearance" },
  { name: "docker.yaml", label: "docker.yaml — Docker hosts & sockets" },
  { name: "kubernetes.yaml", label: "kubernetes.yaml — Kubernetes cluster" },
  { name: "proxmox.yaml", label: "proxmox.yaml — Proxmox VE API" },
  { name: "custom.css", label: "custom.css — Custom stylesheet" },
  { name: "custom.js", label: "custom.js — Custom JavaScript" },
];

const ASSET_CATEGORIES = [
  { id: "icons", label: "Icons (/api/dopame/assets/icons/...)" },
  { id: "images", label: "Wallpapers (/api/dopame/assets/images/...)" },
];

const PROVIDER_NAME_MAP = {
  bing: "Bing",
  duckduckgo: "DuckDuckGo",
  baidu: "Baidu",
  google: "Google",
  brave: "Brave",
  custom: "Custom",
};

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function sanitizeAssetFilename(rawName) {
  const cleaned = String(rawName || "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^A-Za-z0-9._-]/g, "");
  return cleaned.replace(/^\.+/, "");
}

function runtimeImport(specifier) {
  return new Function("s", "return import(s)")(specifier);
}

function classifyInterceptableTarget(rawUrl) {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  const lower = trimmed.toLowerCase();
  if (lower.startsWith("dopame-app://")) {
    const appId = trimmed.slice("dopame-app://".length).replace(/\/+$/, "").trim();
    if (/^[A-Za-z0-9._-]+$/.test(appId)) {
      return { kind: "dopame-app", appId, raw: `dopame-app://${appId}` };
    }
    return null;
  }

  if (lower.startsWith("dopame-exec://")) {
    const decoded = decodeDopameExecUri(trimmed);
    if (decoded) {
      return { kind: "dopame-exec", command: decoded.command, args: decoded.args, raw: trimmed };
    }
    return null;
  }

  try {
    const parsed = new URL(trimmed, window.location.href);
    if (SAFE_APP_PROTOCOLS.has(parsed.protocol)) {
      return { kind: "app-protocol", protocol: parsed.protocol, raw: trimmed };
    }
    if ((parsed.protocol === "http:" || parsed.protocol === "https:") && parsed.origin !== window.location.origin) {
      return { kind: "external-http", hostname: parsed.hostname, raw: parsed.toString() };
    }
  } catch {
    return null;
  }
  return null;
}

function flattenGroupServices(group, results = []) {
  if (Array.isArray(group?.services)) {
    for (const service of group.services) {
      results.push({ groupName: group.name, service });
    }
  }
  if (Array.isArray(group?.groups)) {
    for (const child of group.groups) {
      flattenGroupServices(child, results);
    }
  }
  return results;
}

function downloadTextFile(filename, content) {
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

export default function DopameBridge() {
  const { mutate } = useSWRConfig();
  const { i18n } = useTranslation();
  const { lang, t } = useDopameI18n();

  const [isOpen, setIsOpen] = useState(false);
  const [activeModalTab, setActiveModalTab] = useState("quick");
  const [configDir, setConfigDir] = useState("");
  const [assetsDir, setAssetsDir] = useState("");
  const [snapshotsDir, setSnapshotsDir] = useState("");
  const [checkpoints, setCheckpoints] = useState([]);
  const [snapshotsLoading, setSnapshotsLoading] = useState(false);
  const [files, setFiles] = useState({});
  const [selectedFile, setSelectedFile] = useState("services.yaml");
  const [editorContent, setEditorContent] = useState("");
  const [envContent, setEnvContent] = useState("");
  const [assets, setAssets] = useState({ icons: [], images: [] });
  const [assetCategory, setAssetCategory] = useState("icons");
  const [installedApps, setInstalledApps] = useState([]);
  const [appsLoading, setAppsLoading] = useState(false);
  const [uploadingAsset, setUploadingAsset] = useState(false);
  const [switchingLang, setSwitchingLang] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [toast, setToast] = useState(null);

  const acdeOpenRef = useRef(null);
  const acdeAppsRef = useRef(null);
  const acdeLaunchRef = useRef(null);
  const toastTimerRef = useRef(null);

  const showToast = useCallback((nextToast, durationMs = 3200) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(nextToast);
    if (durationMs > 0) {
      toastTimerRef.current = setTimeout(() => {
        setToast(null);
      }, durationMs);
    }
  }, []);

  const refreshDashboardCaches = useCallback(
    async (allowHashReload = false) => {
      await fetch("/api/revalidate").catch(() => null);
      if (!allowHashReload) {
        try {
          const hashRes = await fetch("/api/hash");
          const hashData = await hashRes.json();
          if (hashData?.hash && typeof window !== "undefined") {
            localStorage.setItem("hash", hashData.hash);
          }
        } catch {
          // ignore hash sync failures
        }
      }
      await Promise.all([
        mutate("/api/services"),
        mutate("/api/bookmarks"),
        mutate("/api/widgets"),
        ...(allowHashReload ? [mutate("/api/hash")] : []),
      ]).catch(() => null);
    },
    [mutate],
  );

  const fetchInstalledApps = useCallback(async () => {
    setAppsLoading(true);
    try {
      let appsApi = acdeAppsRef.current;
      if (!appsApi) {
        try {
          const mod = await runtimeImport("acde:apps");
          appsApi = mod?.apps ?? mod?.default ?? mod;
          if (appsApi && typeof appsApi.list === "function") {
            acdeAppsRef.current = appsApi;
          }
        } catch {
          appsApi = null;
        }
      }
      if (!appsApi || typeof appsApi.list !== "function") {
        setInstalledApps([]);
        return { supported: false, apps: [] };
      }
      const list = await appsApi.list();
      const normalized = Array.isArray(list)
        ? list.map((app) => ({
            id: app.id,
            label: app.label || app.id,
            icon: app.icon || null,
          }))
        : [];
      setInstalledApps(normalized);
      return { supported: true, apps: normalized };
    } catch (err) {
      setInstalledApps([]);
      return { supported: false, apps: [], reason: err?.message || String(err) };
    } finally {
      setAppsLoading(false);
    }
  }, []);

  const launchTarget = useCallback(
    async (rawTarget) => {
      const classified = classifyInterceptableTarget(rawTarget);
      if (!classified) {
        return { ok: false, error: "Unsupported or invalid target URI" };
      }

      // 1. Installed Dopame OS app: dopame-app://<appId>
      if (classified.kind === "dopame-app") {
        const acdeOpenFn = acdeOpenRef.current;
        if (typeof acdeOpenFn === "function") {
          try {
            await acdeOpenFn(classified.appId);
            showToast({ kind: "success", text: t("toastLaunched", { target: classified.appId }), url: classified.raw });
            return { ok: true, method: "acde:open", target: classified.raw, appId: classified.appId };
          } catch (err) {
            const reason = err?.message || String(err);
            showToast(
              { kind: "error", text: t("toastLaunchFailed", { target: classified.appId, reason }), url: classified.raw },
              6000,
            );
            return { ok: false, error: reason, target: classified.raw };
          }
        }
        const reason = "acde:open is unavailable in this environment";
        showToast(
          { kind: "error", text: t("toastLaunchFailed", { target: classified.appId, reason }), url: classified.raw },
          6000,
        );
        return { ok: false, error: reason, target: classified.raw };
      }

      // 2. Local desktop executable: dopame-exec://...
      if (classified.kind === "dopame-exec") {
        const argv = [classified.command, ...classified.args];
        const acdeLaunch = acdeLaunchRef.current;
        if (acdeLaunch && typeof acdeLaunch.start === "function") {
          try {
            await acdeLaunch.start(argv);
            showToast({ kind: "success", text: t("toastLaunched", { target: classified.command }), url: classified.raw });
            return { ok: true, method: "acde:launch", target: classified.raw, argv };
          } catch {
            // Fall through to local verified host launcher endpoint
          }
        }

        try {
          const res = await fetch("/api/dopame/launch", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ target: classified.raw }),
          });
          const data = await res.json().catch(() => ({}));
          if (res.ok && data?.ok) {
            showToast({ kind: "success", text: t("toastLaunched", { target: classified.command }), url: classified.raw });
            return { ok: true, method: "host-launch", target: classified.raw, command: data.command };
          }
          const reason = data?.error || `HTTP ${res.status}`;
          showToast(
            { kind: "error", text: t("toastLaunchFailed", { target: classified.command, reason }), url: classified.raw },
            6000,
          );
          return { ok: false, error: reason, status: res.status, target: classified.raw };
        } catch (err) {
          const reason = err?.message || "Failed to launch local application";
          showToast(
            { kind: "error", text: t("toastLaunchFailed", { target: classified.command, reason }), url: classified.raw },
            6000,
          );
          return { ok: false, error: reason, target: classified.raw };
        }
      }

      // 3. External http/https or allowlisted desktop protocol URI (vscode://, obsidian://, etc.)
      const targetLabel = classified.kind === "external-http" ? classified.hostname : classified.raw;
      let acdeErrorMessage = null;
      const acdeOpenFn = acdeOpenRef.current;

      if (typeof acdeOpenFn === "function") {
        try {
          await acdeOpenFn({ kind: "open-link", url: classified.raw });
          showToast({ kind: "success", text: t("toastOpened", { target: targetLabel }), url: classified.raw });
          return { ok: true, method: "acde:open", url: classified.raw };
        } catch (err) {
          acdeErrorMessage = err?.message || String(err);
        }
      }

      try {
        const res = await fetch("/api/dopame/open", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: classified.raw }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data?.ok) {
          const msgKey = classified.kind === "external-http" ? "toastOpenedBrowser" : "toastOpened";
          showToast({ kind: "success", text: t(msgKey, { target: targetLabel }), url: classified.raw });
          return { ok: true, method: "host-browser", url: classified.raw };
        }
        const reason = data?.error || `HTTP ${res.status}`;
        showToast(
          { kind: "error", text: t("toastOpenFailed", { target: targetLabel, reason }), url: classified.raw },
          6000,
        );
        return { ok: false, error: reason, status: res.status, acdeError: acdeErrorMessage, url: classified.raw };
      } catch (err) {
        const reason = err?.message || acdeErrorMessage || "Unable to open target";
        showToast(
          { kind: "error", text: t("toastOpenFailed", { target: targetLabel, reason }), url: classified.raw },
          6000,
        );
        return { ok: false, error: reason, acdeError: acdeErrorMessage, url: classified.raw };
      }
    },
    [showToast, t],
  );

  const loadAssets = useCallback(async () => {
    try {
      const response = await fetch("/api/dopame/assets");
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || `HTTP ${response.status}`);
      }
      setAssetsDir(data.assetsDir || "");
      setAssets({
        icons: Array.isArray(data.icons) ? data.icons : [],
        images: Array.isArray(data.images) ? data.images : [],
      });
    } catch (err) {
      setErrorMessage(err?.message || t("errLoadAssets"));
    }
  }, [t]);

  const loadConfigFiles = useCallback(
    async (fileToSelect) => {
      setLoading(true);
      setErrorMessage("");
      setStatusMessage("");
      try {
        const response = await fetch("/api/dopame/config");
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data?.error || `HTTP ${response.status}`);
        }
        const nextFiles = data.files || {};
        const activeFile = fileToSelect || selectedFile;
        setConfigDir(data.configDir || "");
        if (data.assetsDir) setAssetsDir(data.assetsDir);
        setFiles(nextFiles);
        setEditorContent(nextFiles[activeFile] ?? "");
        setEnvContent(nextFiles[".env"] ?? "");
      } catch (err) {
        setErrorMessage(err?.message || t("errLoadConfig"));
      } finally {
        setLoading(false);
      }
    },
    [selectedFile, t],
  );

  const loadSnapshots = useCallback(async () => {
    setSnapshotsLoading(true);
    try {
      const response = await fetch("/api/dopame/snapshot");
      const data = await response.json();
      if (!response.ok || !data?.ok) {
        throw new Error(data?.error || `HTTP ${response.status}`);
      }
      setCheckpoints(Array.isArray(data.checkpoints) ? data.checkpoints : []);
      setSnapshotsDir(data.snapshotsDir || "");
    } catch (err) {
      setErrorMessage(err?.message || t("errSnapshotLoad"));
    } finally {
      setSnapshotsLoading(false);
    }
  }, [t]);

  const handleOpenEditor = useCallback(() => {
    setIsOpen(true);
    loadConfigFiles(selectedFile);
    loadAssets();
    loadSnapshots();
    fetchInstalledApps();
  }, [fetchInstalledApps, loadAssets, loadConfigFiles, loadSnapshots, selectedFile]);

  const handleOpenSnapshots = useCallback(() => {
    setActiveModalTab("snapshots");
    setIsOpen(true);
    setErrorMessage("");
    setStatusMessage("");
    loadConfigFiles(selectedFile);
    loadSnapshots();
  }, [loadConfigFiles, loadSnapshots, selectedFile]);

  const handleCloseEditor = useCallback(() => {
    setIsOpen(false);
    setErrorMessage("");
    setStatusMessage("");
  }, []);

  const handleSelectFile = useCallback(
    (event) => {
      const nextFile = event.target.value;
      setSelectedFile(nextFile);
      setEditorContent(files[nextFile] ?? "");
      setErrorMessage("");
      setStatusMessage("");
    },
    [files],
  );

  const persistFile = useCallback(
    async (file, content, successNote, shouldReload = true) => {
      setSaving(true);
      setErrorMessage("");
      setStatusMessage("");
      try {
        const response = await fetch("/api/dopame/config", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ file, content }),
        });
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data?.error || `HTTP ${response.status}`);
        }
        setFiles((prev) => ({ ...prev, [file]: content }));
        if (file === selectedFile) setEditorContent(content);
        if (file === ".env") setEnvContent(content);
        setStatusMessage(successNote || t("statusSavedReload", { file }));
        await refreshDashboardCaches(false);
        if (shouldReload) {
          setTimeout(() => {
            window.location.reload();
          }, 150);
        }
        return true;
      } catch (err) {
        setErrorMessage(err?.message || t("errSaveFile", { file }));
        return false;
      } finally {
        setSaving(false);
      }
    },
    [refreshDashboardCaches, selectedFile, t],
  );

  const handleToggleLanguage = useCallback(async () => {
    if (switchingLang) return;
    const nextLang = lang === "zh-Hans" ? "en" : "zh-Hans";
    setSwitchingLang(true);
    showToast({ kind: "success", text: t("toastSwitchingLang") }, 2500);
    try {
      const res = await fetch("/api/dopame/config");
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      const updated = updateSettingsInYaml(data?.files?.["settings.yaml"] || "", { language: nextLang });
      if (updated.error) throw new Error(updated.error);
      const saveRes = await fetch("/api/dopame/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ file: "settings.yaml", content: updated.yaml }),
      });
      if (!saveRes.ok) throw new Error(`HTTP ${saveRes.status}`);
      await refreshDashboardCaches(false);
      await i18n?.changeLanguage?.(nextLang).catch(() => null);
      window.location.reload();
    } catch (err) {
      showToast({ kind: "error", text: err?.message || "Failed to switch language" }, 4000);
      setSwitchingLang(false);
    }
  }, [i18n, lang, refreshDashboardCaches, showToast, switchingLang, t]);

  useEffect(() => {
    const onOpenConfig = () => handleOpenEditor();
    const onOpenSnapshots = () => handleOpenSnapshots();
    const onToggleLanguage = () => handleToggleLanguage();
    window.addEventListener("dopame:open-config", onOpenConfig);
    window.addEventListener("dopame:open-snapshots", onOpenSnapshots);
    window.addEventListener("dopame:toggle-language", onToggleLanguage);
    return () => {
      window.removeEventListener("dopame:open-config", onOpenConfig);
      window.removeEventListener("dopame:open-snapshots", onOpenSnapshots);
      window.removeEventListener("dopame:toggle-language", onToggleLanguage);
    };
  }, [handleOpenEditor, handleOpenSnapshots, handleToggleLanguage]);

  const handleSaveConfig = useCallback(async () => {
    const targetFile = activeModalTab === "env" ? ".env" : selectedFile;
    const targetContent = activeModalTab === "env" ? envContent : editorContent;
    await persistFile(targetFile, targetContent, t("statusSavedReload", { file: targetFile }), true);
  }, [activeModalTab, editorContent, envContent, persistFile, selectedFile, t]);

  const handleResetFile = useCallback(async () => {
    const targetFile = activeModalTab === "env" ? ".env" : selectedFile;
    setSaving(true);
    setErrorMessage("");
    setStatusMessage("");
    try {
      const response = await fetch("/api/dopame/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ file: targetFile, action: "reset" }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || `HTTP ${response.status}`);
      }
      const nextContent = data.content ?? "";
      setFiles((prev) => ({ ...prev, [targetFile]: nextContent }));
      if (targetFile === ".env") {
        setEnvContent(nextContent);
      } else {
        setEditorContent(nextContent);
      }
      setStatusMessage(t("statusResetReload", { file: targetFile }));
      await refreshDashboardCaches(false);
      setTimeout(() => {
        window.location.reload();
      }, 200);
    } catch (err) {
      setErrorMessage(err?.message || t("errResetFile", { file: targetFile }));
    } finally {
      setSaving(false);
    }
  }, [activeModalTab, refreshDashboardCaches, selectedFile, t]);

  const handleImportFile = useCallback(
    async (event) => {
      const file = event.target.files?.[0];
      event.target.value = "";
      if (!file) return;
      setErrorMessage("");
      setStatusMessage("");
      try {
        const text = await file.text();
        if (activeModalTab === "env") {
          setEnvContent(text);
        } else {
          setEditorContent(text);
        }
        setStatusMessage(t("statusImported", { name: file.name }));
      } catch (err) {
        setErrorMessage(err?.message || t("errReadImport"));
      }
    },
    [activeModalTab, t],
  );

  const handleExportFile = useCallback(() => {
    const targetFile = activeModalTab === "env" ? ".env" : selectedFile;
    const targetContent = activeModalTab === "env" ? envContent : editorContent;
    downloadTextFile(targetFile, targetContent);
    setStatusMessage(t("statusExported", { file: targetFile }));
  }, [activeModalTab, editorContent, envContent, selectedFile, t]);

  const handleUploadAsset = useCallback(
    async (event) => {
      const file = event.target.files?.[0];
      event.target.value = "";
      if (!file) return;

      const safeName = sanitizeAssetFilename(file.name);
      if (!safeName) {
        setErrorMessage(t("errInvalidFilename"));
        return;
      }

      setUploadingAsset(true);
      setErrorMessage("");
      setStatusMessage("");
      try {
        const dataUrl = await new Promise((resolvePromise, rejectPromise) => {
          const reader = new FileReader();
          reader.onload = () => resolvePromise(String(reader.result || ""));
          reader.onerror = () => rejectPromise(new Error("Failed to read selected file."));
          reader.readAsDataURL(file);
        });

        const response = await fetch("/api/dopame/assets", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            category: assetCategory,
            name: safeName,
            dataBase64: dataUrl,
          }),
        });
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data?.error || `HTTP ${response.status}`);
        }
        setStatusMessage(t("statusUploaded", { url: data.asset.url }));
        await loadAssets();
      } catch (err) {
        setErrorMessage(err?.message || t("errUploadAsset"));
      } finally {
        setUploadingAsset(false);
      }
    },
    [assetCategory, loadAssets, t],
  );

  const handleDeleteAsset = useCallback(
    async (category, name) => {
      setErrorMessage("");
      setStatusMessage("");
      try {
        const response = await fetch("/api/dopame/assets", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ category, name }),
        });
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data?.error || `HTTP ${response.status}`);
        }
        setStatusMessage(t("statusDeletedAsset", { category, name }));
        await loadAssets();
      } catch (err) {
        setErrorMessage(err?.message || t("errDeleteAsset"));
      }
    },
    [loadAssets, t],
  );

  const handleSetWallpaper = useCallback(
    async (assetUrl) => {
      const res = updateSettingsInYaml(files["settings.yaml"] || "", { backgroundImage: assetUrl });
      if (res.error) {
        setErrorMessage(res.error);
        return;
      }
      await persistFile("settings.yaml", res.yaml, t("statusWallpaperApplied", { url: assetUrl }), true);
    },
    [files, persistFile, t],
  );

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        handleCloseEditor();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleCloseEditor, isOpen]);

  // Register external link & app launcher bridge (acde:open, acde:apps, optional acde:launch + fallbacks)
  useEffect(() => {
    let active = true;

    (async () => {
      try {
        const mod = await runtimeImport("acde:open");
        const openFn = typeof mod === "function" ? mod : mod?.open ?? mod?.default;
        if (active && typeof openFn === "function") {
          acdeOpenRef.current = openFn;
        }
      } catch {
        // Running outside acde runtime
      }

      try {
        const mod = await runtimeImport("acde:apps");
        const appsApi = mod?.apps ?? mod?.default ?? mod;
        if (active && appsApi && typeof appsApi.list === "function") {
          acdeAppsRef.current = appsApi;
        }
      } catch {
        // acde:apps unavailable
      }

      try {
        const mod = await runtimeImport("acde:launch");
        const launchApi = mod?.launch ?? mod?.default ?? mod;
        if (active && launchApi && typeof launchApi.start === "function") {
          acdeLaunchRef.current = launchApi;
        }
      } catch {
        // Optional acde:launch unavailable; falls back to verified /api/dopame/launch
      }
    })();

    const origWindowOpen = typeof window.open === "function" ? window.open.bind(window) : null;
    window.__dopameOpenExternal = launchTarget;

    const handleClick = (event) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

      const anchor = event.target?.closest?.("a[href]");
      if (!anchor) return;

      const rawHref = anchor.getAttribute("href") || anchor.href;
      const classified = classifyInterceptableTarget(rawHref) || classifyInterceptableTarget(anchor.href);
      if (!classified) return;

      event.preventDefault();
      launchTarget(classified.raw);
    };

    document.addEventListener("click", handleClick);

    if (origWindowOpen) {
      window.open = (url, target, features) => {
        const raw = typeof url === "string" ? url : url?.toString?.();
        if (raw === "dopame-cmd://config") {
          window.dispatchEvent(new CustomEvent("dopame:open-config"));
          return null;
        }
        if (raw === "dopame-cmd://snapshots") {
          window.dispatchEvent(new CustomEvent("dopame:open-snapshots"));
          return null;
        }
        if (raw === "dopame-cmd://toggle-language") {
          window.dispatchEvent(new CustomEvent("dopame:toggle-language"));
          return null;
        }
        const classified = classifyInterceptableTarget(raw);
        if (classified) {
          launchTarget(classified.raw);
          return null;
        }
        return origWindowOpen(url, target, features);
      };
    }

    return () => {
      active = false;
      document.removeEventListener("click", handleClick);
      if (origWindowOpen) {
        window.open = origWindowOpen;
      }
      if (window.__dopameOpenExternal === launchTarget) {
        delete window.__dopameOpenExternal;
      }
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, [launchTarget]);

  // Register all 11 acde:actions handlers (dynamic import only, never top-level)
  useEffect(() => {
    let active = true;
    const unsubscribers = [];

    const readConfigMap = async () => {
      const configRes = await fetch("/api/dopame/config");
      const configData = await configRes.json();
      if (!configRes.ok) {
        throw new Error(configData?.error || `Failed to read config (HTTP ${configRes.status})`);
      }
      return configData;
    };

    const writeConfigFile = async (file, content) => {
      const saveRes = await fetch("/api/dopame/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ file, content }),
      });
      const saveData = await saveRes.json();
      if (!saveRes.ok) {
        throw new Error(saveData?.error || `Failed to persist ${file} (HTTP ${saveRes.status})`);
      }
      await refreshDashboardCaches(false);
      return saveData;
    };

    (async () => {
      try {
        const mod = await runtimeImport("acde:actions");
        const actionsApi = mod?.actions ?? mod?.default ?? mod;
        if (!active || !actionsApi || typeof actionsApi.handle !== "function") return;

        const register = (name, handler) => {
          const off = actionsApi.handle(name, async (args, call) => {
            try {
              return await handler(args ?? {}, call);
            } catch (err) {
              return {
                error: {
                  code: "internal_error",
                  message: err?.message || `Action ${name} failed`,
                },
              };
            }
          });
          if (typeof off === "function") {
            unsubscribers.push(off);
          }
        };

        register("list_services", async (args) => {
          const includeStatus = args?.includeStatus !== false;
          const res = await fetch("/api/services");
          if (!res.ok) {
            return { error: { code: "fetch_failed", message: `Failed to fetch services (HTTP ${res.status})` } };
          }
          const groups = await res.json();

          if (!includeStatus) {
            return { ok: true, output: { groups } };
          }

          const flatEntries = [];
          for (const group of Array.isArray(groups) ? groups : []) {
            flattenGroupServices(group, flatEntries);
          }

          const statusEntries = await Promise.all(
            flatEntries.map(async ({ groupName, service }) => {
              if (!service?.siteMonitor) return null;
              try {
                const params = new URLSearchParams({ groupName, serviceName: service.name });
                const monitorRes = await fetch(`/api/siteMonitor?${params.toString()}`);
                const monitorData = await monitorRes.json();
                return {
                  key: `${groupName}::${service.name}`,
                  value: monitorRes.ok
                    ? { status: monitorData.status, latencyMs: Math.round(monitorData.latency) }
                    : { error: monitorData?.error || `HTTP ${monitorRes.status}` },
                };
              } catch (err) {
                return {
                  key: `${groupName}::${service.name}`,
                  value: { error: err?.message || "siteMonitor probe failed" },
                };
              }
            }),
          );

          const statusMap = new Map(statusEntries.filter(Boolean).map((entry) => [entry.key, entry.value]));

          const attachStatus = (group) => ({
            name: group.name,
            services: (group.services || []).map((service) => ({
              name: service.name,
              href: service.href || null,
              description: service.description || null,
              widgetType: service.widget?.type ?? service.widgets?.[0]?.type ?? null,
              siteMonitor: service.siteMonitor || null,
              siteMonitorStatus: statusMap.get(`${group.name}::${service.name}`) ?? null,
            })),
            groups: (group.groups || []).map(attachStatus),
          });

          return {
            ok: true,
            output: {
              groups: (Array.isArray(groups) ? groups : []).map(attachStatus),
            },
          };
        });

        register("list_bookmarks", async () => {
          const res = await fetch("/api/bookmarks");
          if (!res.ok) {
            return { error: { code: "fetch_failed", message: `Failed to fetch bookmarks (HTTP ${res.status})` } };
          }
          const groups = await res.json();
          return { ok: true, output: { groups } };
        });

        register("search_suggestions", async (args) => {
          const query = typeof args?.query === "string" ? args.query.trim() : "";
          if (!query) {
            return { error: { code: "invalid_args", message: "query must be a non-empty string" } };
          }

          const rawProvider = typeof args?.providerName === "string" ? args.providerName.trim() : "";
          const providerName = rawProvider
            ? PROVIDER_NAME_MAP[rawProvider.toLowerCase()] || rawProvider
            : "Bing";

          const params = new URLSearchParams({ query, providerName });
          const res = await fetch(`/api/search/searchSuggestion?${params.toString()}`);
          if (!res.ok) {
            return {
              error: { code: "fetch_failed", message: `Failed to fetch search suggestions (HTTP ${res.status})` },
            };
          }
          const payload = await res.json();
          const suggestions = Array.isArray(payload) && Array.isArray(payload[1]) ? payload[1] : [];
          return {
            ok: true,
            output: { query, providerName, suggestions },
          };
        });

        register("get_system_resources", async (args) => {
          const diskTarget =
            typeof args?.diskTarget === "string" && args.diskTarget.trim() ? args.diskTarget.trim() : "/";

          const [cpuRes, memRes, diskRes] = await Promise.all([
            fetch("/api/widgets/resources?type=cpu"),
            fetch("/api/widgets/resources?type=memory"),
            fetch(`/api/widgets/resources?${new URLSearchParams({ type: "disk", target: diskTarget }).toString()}`),
          ]);

          const [cpuData, memData, diskData] = await Promise.all([
            cpuRes.json().catch(() => null),
            memRes.json().catch(() => null),
            diskRes.json().catch(() => null),
          ]);

          if (!cpuRes.ok || !memRes.ok || !diskRes.ok) {
            return {
              error: {
                code: "fetch_failed",
                message: `Resource query failed (cpu=${cpuRes.status}, memory=${memRes.status}, disk=${diskRes.status})`,
              },
            };
          }

          return {
            ok: true,
            output: {
              cpu: cpuData?.cpu ?? null,
              memory: memData?.memory ?? null,
              disk: diskData?.drive ?? null,
            },
          };
        });

        register("add_bookmark", async (args) => {
          const configData = await readConfigMap();
          const result = addBookmarkToYaml(configData?.files?.["bookmarks.yaml"] || "", args);
          if (result.error) {
            return { error: { code: "invalid_args", message: result.error } };
          }
          const saveData = await writeConfigFile("bookmarks.yaml", result.yaml);
          return {
            ok: true,
            output: {
              group: result.group,
              ...result.bookmark,
              configDir: saveData?.configDir || configData?.configDir || null,
              persisted: true,
            },
          };
        });

        register("remove_bookmark", async (args) => {
          const configData = await readConfigMap();
          const result = removeBookmarkFromYaml(configData?.files?.["bookmarks.yaml"] || "", args);
          if (result.error) {
            return { error: { code: "not_found", message: result.error } };
          }
          const saveData = await writeConfigFile("bookmarks.yaml", result.yaml);
          return {
            ok: true,
            output: {
              name: args.name,
              ...(args.group ? { group: args.group } : {}),
              removedCount: result.removedCount,
              configDir: saveData?.configDir || configData?.configDir || null,
              persisted: true,
            },
          };
        });

        register("upsert_service", async (args) => {
          const configData = await readConfigMap();
          let nextArgs = args;
          const href = typeof args?.href === "string" ? args.href.trim() : "";
          const hasCustomIcon =
            typeof args?.icon === "string" && args.icon.trim() && args.icon.trim() !== "/icons/app-launcher.svg";
          if (href && !hasCustomIcon && !/^https?:\/\//i.test(href)) {
            try {
              const extractRes = await fetch("/api/dopame/extract-icon", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ target: href, name: args?.name || "" }),
              });
              const extractData = await extractRes.json().catch(() => ({}));
              if (extractRes.ok && extractData?.ok && extractData?.iconUrl) {
                nextArgs = { ...args, icon: extractData.iconUrl };
              }
            } catch {
              // keep caller icon / default fallback
            }
          }
          const result = upsertServiceInYaml(configData?.files?.["services.yaml"] || "", nextArgs);
          if (result.error) {
            return { error: { code: "invalid_args", message: result.error } };
          }
          const saveData = await writeConfigFile("services.yaml", result.yaml);
          return {
            ok: true,
            output: {
              group: result.group,
              service: result.service,
              updated: result.updated,
              configDir: saveData?.configDir || configData?.configDir || null,
              persisted: true,
            },
          };
        });

        register("remove_service", async (args) => {
          const configData = await readConfigMap();
          const result = removeServiceFromYaml(configData?.files?.["services.yaml"] || "", args);
          if (result.error) {
            return { error: { code: "not_found", message: result.error } };
          }
          const saveData = await writeConfigFile("services.yaml", result.yaml);
          return {
            ok: true,
            output: {
              name: args.name,
              ...(args.group ? { group: args.group } : {}),
              removedCount: result.removedCount,
              configDir: saveData?.configDir || configData?.configDir || null,
              persisted: true,
            },
          };
        });

        register("update_settings", async (args) => {
          const configData = await readConfigMap();
          const result = updateSettingsInYaml(configData?.files?.["settings.yaml"] || "", args);
          if (result.error) {
            return { error: { code: "invalid_args", message: result.error } };
          }
          const saveData = await writeConfigFile("settings.yaml", result.yaml);
          if (result.applied?.language) {
            await i18n?.changeLanguage?.(result.applied.language).catch(() => null);
          }
          return {
            ok: true,
            output: {
              applied: result.applied,
              configDir: saveData?.configDir || configData?.configDir || null,
              persisted: true,
            },
          };
        });

        register("list_installed_apps", async () => {
          const res = await fetchInstalledApps();
          return {
            ok: true,
            output: res,
          };
        });

        register("launch_app", async (args) => {
          const rawTarget = typeof args?.target === "string" ? args.target.trim() : "";
          if (!rawTarget) {
            return { error: { code: "invalid_args", message: "target must be a non-empty string" } };
          }
          const normalizedTarget = /^[A-Za-z0-9._-]+$/.test(rawTarget) ? `dopame-app://${rawTarget}` : rawTarget;
          const result = await launchTarget(normalizedTarget);
          if (!result.ok) {
            return {
              error: {
                code: result.status === 403 ? "forbidden" : result.status === 400 ? "invalid_args" : "launch_failed",
                message: result.error || "Failed to launch target",
              },
            };
          }
          return {
            ok: true,
            output: result,
          };
        });
      } catch {
        // Gracefully degrade outside Dopame runtime
      }
    })();

    return () => {
      active = false;
      for (const off of unsubscribers) {
        try {
          off();
        } catch {
          // ignore cleanup errors
        }
      }
    };
  }, [fetchInstalledApps, i18n, launchTarget, refreshDashboardCaches]);

  const currentSnippets = YAML_SNIPPETS[selectedFile] || [];

  return (
    <>
      <style>{`
        html.light, html.scheme-light {
          color-scheme: light;
        }
        html.dark, html.scheme-dark {
          color-scheme: dark;
        }
        .service-card,
        .bookmark > a {
          transition: background-color 150ms ease, border-color 150ms ease !important;
        }
        html.scheme-dark .service-card,
        html.scheme-dark .bookmark > a,
        html.scheme-dark #information-widgets .shadow-md {
          background-color: rgba(15, 23, 42, 0.58) !important;
          border: 1px solid rgba(255, 255, 255, 0.08);
        }
        html.scheme-dark .service-card:hover,
        html.scheme-dark .bookmark > a:hover {
          background-color: rgba(30, 41, 59, 0.74) !important;
          border-color: rgba(255, 255, 255, 0.14);
        }
        html.scheme-dark #tabs ul[role="tablist"] {
          background-color: rgba(15, 23, 42, 0.56) !important;
          border: 1px solid rgba(255, 255, 255, 0.08);
        }
        html.scheme-light #background {
          filter: blur(8px) saturate(105%) brightness(106%) !important;
        }
        html.scheme-light #background::after {
          content: "";
          position: absolute;
          inset: 0;
          background: linear-gradient(180deg, rgba(248, 250, 252, 0.80) 0%, rgba(241, 245, 249, 0.88) 100%);
          pointer-events: none;
        }
        html.scheme-light .service-card,
        html.scheme-light .bookmark > a,
        html.scheme-light #information-widgets .shadow-md {
          background-color: rgba(255, 255, 255, 0.86) !important;
          border: 1px solid rgba(15, 23, 42, 0.08);
          box-shadow: 0 2px 10px rgba(15, 23, 42, 0.05);
        }
        html.scheme-light .service-card:hover,
        html.scheme-light .bookmark > a:hover {
          background-color: rgba(255, 255, 255, 0.95) !important;
          border-color: rgba(15, 23, 42, 0.14);
        }
        html.scheme-light .service-block {
          background-color: rgba(241, 245, 249, 0.88) !important;
          border: 1px solid rgba(15, 23, 42, 0.05);
        }
        html.scheme-light .service-description,
        html.scheme-light .bookmark-description {
          color: rgb(71 85 105) !important;
        }
        html.scheme-light #tabs ul[role="tablist"] {
          background-color: rgba(255, 255, 255, 0.68) !important;
          border: 1px solid rgba(15, 23, 42, 0.08);
        }
        html.scheme-light #tabs button[role="tab"][aria-selected="true"] {
          background-color: rgba(255, 255, 255, 0.96) !important;
          box-shadow: 0 1px 4px rgba(15, 23, 42, 0.08);
        }
        #footer {
          padding-bottom: 4.5rem;
        }
      `}</style>
      <div className="fixed bottom-6 inset-x-0 z-40 pointer-events-none">
        <div className="container mx-auto px-8 flex items-center justify-center gap-2">
          <button
            type="button"
            aria-label={t("editConfig")}
            onClick={handleOpenEditor}
            className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium shadow-lg border border-theme-400/30 bg-white/92 text-theme-900 hover:bg-white dark:bg-slate-900/90 dark:text-white/90 dark:border-white/15 dark:hover:bg-slate-800 transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-sky-400/60"
          >
            <svg className="w-3.5 h-3.5 opacity-80" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M12 20h9" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4L16.5 3.5z" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span>{t("editConfig")}</span>
          </button>
          <button
            type="button"
            aria-label={t("quickLaunch")}
            onClick={(event) => {
              event.stopPropagation();
              window.dispatchEvent(new CustomEvent("dopame:quicklaunch"));
            }}
            className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium shadow-lg border border-theme-400/30 bg-white/92 text-theme-900 hover:bg-white dark:bg-slate-900/90 dark:text-white/90 dark:border-white/15 dark:hover:bg-slate-800 transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-sky-400/60"
          >
            <svg className="w-3.5 h-3.5 opacity-80" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-3.5-3.5" strokeLinecap="round" />
            </svg>
            <span>{t("quickLaunch")}</span>
            <kbd className="ml-0.5 rounded px-1 py-0.2 bg-black/10 dark:bg-white/10 text-[10px] font-mono opacity-75">
              Ctrl+K
            </kbd>
          </button>
          <button
            type="button"
            aria-label={t("switchLanguageLabel")}
            onClick={handleToggleLanguage}
            disabled={switchingLang}
            className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium shadow-lg border border-theme-400/30 bg-white/92 text-theme-900 hover:bg-white dark:bg-slate-900/90 dark:text-white/90 dark:border-white/15 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-sky-400/60"
          >
            <svg className="w-3.5 h-3.5 opacity-80" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
            </svg>
            <span>{t("languageButtonText")}</span>
          </button>
        </div>
      </div>

      {toast && (
        <div
          role={toast.kind === "error" ? "alert" : "status"}
          className={`fixed bottom-5 right-6 z-50 flex items-center gap-2.5 rounded-full px-4 py-2 text-xs font-medium shadow-xl backdrop-blur-md border ${
            toast.kind === "error"
              ? "bg-rose-950/90 text-rose-100 border-rose-500/40"
              : "bg-slate-900/85 text-slate-100 border-white/15"
          }`}
        >
          <span className="max-w-xs truncate">{toast.text}</span>
          {toast.kind === "error" && toast.url && (
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText?.(toast.url).catch(() => null);
                showToast({ kind: "success", text: t("toastCopiedUrl") }, 2000);
              }}
              className="rounded-full px-2 py-0.5 bg-white/15 hover:bg-white/25 text-white cursor-pointer"
            >
              {t("copyUrl")}
            </button>
          )}
        </div>
      )}

      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t("modalTitle")}
          data-dopame-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
        >
          <style>{`
            html.light {
              color-scheme: light;
            }
            html.dark {
              color-scheme: dark;
            }
            [data-dopame-modal="true"] select {
              color-scheme: light;
            }
            [data-dopame-modal="true"] select option,
            [data-dopame-modal="true"] select optgroup {
              background-color: #ffffff;
              color: #0f172a;
            }
            .dark [data-dopame-modal="true"] {
              color-scheme: dark;
            }
            .dark [data-dopame-modal="true"] select {
              color-scheme: dark;
              background-color: #1e293b;
              color: #f1f5f9;
            }
            .dark [data-dopame-modal="true"] select option,
            .dark [data-dopame-modal="true"] select optgroup {
              background-color: #1e293b;
              color: #f1f5f9;
            }
          `}</style>
          <div className="w-full max-w-3xl rounded-xl shadow-2xl border border-white/15 bg-white/95 dark:bg-slate-900/95 text-theme-900 dark:text-theme-100 flex flex-col max-h-[90vh]">
            <div className="flex items-center justify-between px-4 py-3 border-b border-theme-200 dark:border-white/10">
              <div>
                <h2 className="text-sm font-semibold">{t("modalTitle")}</h2>
                {(activeModalTab === "assets"
                  ? assetsDir
                  : activeModalTab === "snapshots"
                    ? snapshotsDir
                    : configDir) && (
                  <p className="text-xs text-theme-500 dark:text-theme-400 font-mono truncate max-w-xl">
                    {activeModalTab === "assets"
                      ? assetsDir
                      : activeModalTab === "snapshots"
                        ? snapshotsDir
                        : configDir}
                  </p>
                )}
              </div>
              <button
                type="button"
                aria-label={t("close")}
                onClick={handleCloseEditor}
                className="rounded-md px-2.5 py-1 text-xs font-medium border border-theme-300 dark:border-white/15 hover:bg-theme-100 dark:hover:bg-white/10 cursor-pointer"
              >
                {t("close")}
              </button>
            </div>

            <div
              role="tablist"
              aria-label="Configuration sections"
              className="flex flex-wrap items-center gap-1 px-4 pt-3 border-b border-theme-200 dark:border-white/10"
            >
              {[
                { id: "quick", label: t("tabQuickManage") },
                { id: "configs", label: t("tabConfigFiles") },
                { id: "env", label: t("tabVariables") },
                { id: "assets", label: t("tabAssets") },
                { id: "snapshots", label: t("tabSnapshots") },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={activeModalTab === tab.id}
                  onClick={() => {
                    setActiveModalTab(tab.id);
                    setErrorMessage("");
                    setStatusMessage("");
                  }}
                  className={`px-3 py-2 text-xs font-medium rounded-t-md border-b-2 transition-colors cursor-pointer ${
                    activeModalTab === tab.id
                      ? "border-sky-400 text-sky-600 dark:text-sky-300 bg-theme-100/60 dark:bg-white/5"
                      : "border-transparent text-theme-600 dark:text-theme-400 hover:text-theme-900 dark:hover:text-theme-100"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="p-4 flex flex-col gap-3 overflow-y-auto">
              {activeModalTab === "quick" && (
                <QuickManagePanel
                  files={files}
                  assets={assets}
                  installedApps={installedApps}
                  appsLoading={appsLoading}
                  onRefreshApps={fetchInstalledApps}
                  onLaunchTarget={launchTarget}
                  onAssetsChanged={loadAssets}
                  onNotice={(msg) => {
                    setErrorMessage("");
                    setStatusMessage(msg);
                  }}
                  busy={loading || saving}
                  onError={(msg) => {
                    setStatusMessage("");
                    setErrorMessage(msg);
                  }}
                  onSaveYaml={(file, content, note) =>
                    persistFile(
                      file,
                      content,
                      file === "settings.yaml"
                        ? t("statusSavedReloadNote", { note })
                        : t("statusSavedUpdated", { note }),
                      file === "settings.yaml",
                    )
                  }
                />
              )}

              {activeModalTab === "configs" && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <label htmlFor="dopame-config-file" className="text-xs font-medium shrink-0">
                        {t("configFile")}
                      </label>
                      <DopameSelect
                        id="dopame-config-file"
                        aria-label={t("configFile")}
                        value={selectedFile}
                        onChange={handleSelectFile}
                        disabled={loading || saving}
                        options={CONFIG_FILES.map((file) => ({ value: file.name, label: file.label }))}
                        className="min-w-[230px] rounded-md border border-theme-300 dark:border-white/15 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-theme-900 dark:text-theme-100 focus:outline-none focus:ring-2 focus:ring-sky-400/60"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {currentSnippets.length > 0 && (
                        <DopameSelect
                          aria-label={t("insertPreset")}
                          value=""
                          placeholder={t("insertPreset")}
                          onChange={(e) => {
                            const idx = Number(e.target.value);
                            if (Number.isInteger(idx) && currentSnippets[idx]) {
                              setEditorContent((prev) => `${prev.trimEnd()}\n${currentSnippets[idx].snippet.trimStart()}`);
                              setStatusMessage(t("statusInsertedSnippet", { label: currentSnippets[idx].label }));
                            }
                          }}
                          disabled={loading || saving}
                          options={currentSnippets.map((item, index) => ({ value: index, label: item.label }))}
                          className="rounded-md border border-sky-400/40 bg-sky-500/10 px-2 py-1 text-[11px] font-medium text-sky-700 dark:text-sky-300"
                        />
                      )}
                      <label className="rounded-md px-2 py-1 text-[11px] font-medium border border-theme-300 dark:border-white/15 hover:bg-theme-100 dark:hover:bg-white/10 cursor-pointer">
                        {t("importBtn")}
                        <input
                          type="file"
                          accept=".yaml,.yml,.css,.js,.txt"
                          onChange={handleImportFile}
                          className="sr-only"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={handleExportFile}
                        disabled={loading || saving}
                        className="rounded-md px-2 py-1 text-[11px] font-medium border border-theme-300 dark:border-white/15 hover:bg-theme-100 dark:hover:bg-white/10 cursor-pointer"
                      >
                        {t("exportBtn")}
                      </button>
                      <button
                        type="button"
                        onClick={handleResetFile}
                        disabled={loading || saving}
                        className="rounded-md px-2 py-1 text-[11px] font-medium border border-amber-400/40 text-amber-700 dark:text-amber-300 hover:bg-amber-500/15 cursor-pointer"
                      >
                        {t("resetDefault")}
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1">
                    <label htmlFor="dopame-config-content" className="text-xs font-medium">
                      {selectedFile.endsWith(".yaml") ? t("yamlContent") : t("fileContent", { file: selectedFile })}
                    </label>
                    <textarea
                      id="dopame-config-content"
                      aria-label={t("yamlContent")}
                      value={editorContent}
                      onChange={(e) => setEditorContent(e.target.value)}
                      rows={15}
                      spellCheck={false}
                      disabled={loading || saving}
                      className="w-full rounded-md border border-theme-300 dark:border-white/15 bg-theme-50 dark:bg-slate-950 p-3 font-mono text-xs text-theme-900 dark:text-theme-100 focus:outline-none focus:ring-2 focus:ring-sky-400/60"
                    />
                  </div>
                </>
              )}

              {activeModalTab === "env" && (
                <div className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-theme-600 dark:text-theme-400">{t("envHint")}</p>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleExportFile}
                        disabled={loading || saving}
                        className="rounded-md px-2 py-1 text-[11px] font-medium border border-theme-300 dark:border-white/15 hover:bg-theme-100 dark:hover:bg-white/10 cursor-pointer"
                      >
                        {t("exportBtn")}
                      </button>
                      <button
                        type="button"
                        onClick={handleResetFile}
                        disabled={loading || saving}
                        className="rounded-md px-2 py-1 text-[11px] font-medium border border-amber-400/40 text-amber-700 dark:text-amber-300 hover:bg-amber-500/15 cursor-pointer"
                      >
                        {t("resetDefault")}
                      </button>
                    </div>
                  </div>
                  <label htmlFor="dopame-env-content" className="text-xs font-medium">
                    {t("envLabel")}
                  </label>
                  <textarea
                    id="dopame-env-content"
                    aria-label={t("envLabel")}
                    value={envContent}
                    onChange={(e) => setEnvContent(e.target.value)}
                    rows={14}
                    spellCheck={false}
                    disabled={loading || saving}
                    className="w-full rounded-md border border-theme-300 dark:border-white/15 bg-theme-50 dark:bg-slate-950 p-3 font-mono text-xs text-theme-900 dark:text-theme-100 focus:outline-none focus:ring-2 focus:ring-sky-400/60"
                  />
                </div>
              )}

              {activeModalTab === "assets" && (
                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <label htmlFor="dopame-asset-category" className="text-xs font-medium">
                        {t("assetCategory")}
                      </label>
                      <DopameSelect
                        id="dopame-asset-category"
                        aria-label={t("assetCategory")}
                        value={assetCategory}
                        onChange={(e) => setAssetCategory(e.target.value)}
                        disabled={uploadingAsset}
                        options={ASSET_CATEGORIES.map((cat) => ({ value: cat.id, label: cat.label }))}
                        className="min-w-[160px] rounded-md border border-theme-300 dark:border-white/15 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-theme-900 dark:text-theme-100 focus:outline-none focus:ring-2 focus:ring-sky-400/60"
                      />
                    </div>
                    <label className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium bg-sky-600 text-white hover:bg-sky-500 cursor-pointer">
                      <span>{uploadingAsset ? t("uploading") : t("uploadFile")}</span>
                      <input
                        type="file"
                        accept=".png,.jpg,.jpeg,.webp,.gif,.svg,.ico"
                        onChange={handleUploadAsset}
                        disabled={uploadingAsset}
                        className="sr-only"
                      />
                    </label>
                  </div>

                  <p className="text-xs text-theme-600 dark:text-theme-400">{t("assetsHint")}</p>

                  <div className="flex flex-col gap-2 max-h-72 overflow-y-auto">
                    {(assets[assetCategory] || []).length === 0 ? (
                      <div className="rounded-md border border-dashed border-theme-300 dark:border-white/15 p-6 text-center text-xs text-theme-500 dark:text-theme-400">
                        {t("noAssetsYet", { category: assetCategory })}
                      </div>
                    ) : (
                      (assets[assetCategory] || []).map((asset) => (
                        <div
                          key={`${asset.category}/${asset.name}`}
                          className="flex items-center justify-between gap-3 rounded-md border border-theme-200 dark:border-white/10 bg-theme-50/70 dark:bg-white/5 px-3 py-2"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <img
                              src={asset.url}
                              alt={asset.name}
                              className="w-8 h-8 rounded object-cover bg-black/20 shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-medium truncate">{asset.name}</div>
                              <div className="text-[11px] font-mono text-theme-500 dark:text-theme-400 truncate">
                                {asset.url} ({formatBytes(asset.size)})
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {asset.category === "images" && (
                              <button
                                type="button"
                                onClick={() => handleSetWallpaper(asset.url)}
                                className="rounded px-2 py-1 text-[11px] font-medium border border-sky-400/40 text-sky-600 dark:text-sky-300 hover:bg-sky-500/15 cursor-pointer"
                              >
                                {t("setWallpaper")}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText?.(asset.url).catch(() => null);
                                setStatusMessage(t("statusCopied", { url: asset.url }));
                              }}
                              className="rounded px-2 py-1 text-[11px] font-medium border border-theme-300 dark:border-white/15 hover:bg-theme-100 dark:hover:bg-white/10 cursor-pointer"
                            >
                              {t("copyUrl")}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteAsset(asset.category, asset.name)}
                              className="rounded px-2 py-1 text-[11px] font-medium border border-rose-400/40 text-rose-600 dark:text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                            >
                              {t("deleteBtn")}
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {activeModalTab === "snapshots" && (
                <SnapshotsPanel
                  checkpoints={checkpoints}
                  loading={snapshotsLoading}
                  busy={loading || saving}
                  onCheckpointsChanged={(nextList, nextDir) => {
                    setCheckpoints(nextList);
                    if (nextDir) setSnapshotsDir(nextDir);
                  }}
                  onRestored={async (msg) => {
                    setErrorMessage("");
                    setStatusMessage(msg);
                    await loadConfigFiles(selectedFile);
                    await refreshDashboardCaches(true);
                  }}
                  onNotice={(msg) => {
                    setErrorMessage("");
                    setStatusMessage(msg);
                  }}
                  onError={(msg) => {
                    setStatusMessage("");
                    setErrorMessage(msg);
                  }}
                />
              )}

              {errorMessage && (
                <div
                  role="alert"
                  className="rounded-md bg-rose-100 dark:bg-rose-900/50 border border-rose-300 dark:border-rose-700 px-3 py-2 text-xs text-rose-800 dark:text-rose-200"
                >
                  {errorMessage}
                </div>
              )}

              {statusMessage && (
                <div
                  role="status"
                  className="rounded-md bg-emerald-100 dark:bg-emerald-900/50 border border-emerald-300 dark:border-emerald-700 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-200"
                >
                  {statusMessage}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-theme-200 dark:border-white/10">
              <button
                type="button"
                onClick={() => {
                  if (activeModalTab === "assets") loadAssets();
                  else if (activeModalTab === "snapshots") loadSnapshots();
                  else loadConfigFiles(selectedFile);
                }}
                disabled={loading || saving || uploadingAsset || snapshotsLoading}
                className="rounded-md px-3 py-1.5 text-xs font-medium border border-theme-300 dark:border-white/15 hover:bg-theme-100 dark:hover:bg-white/10 cursor-pointer"
              >
                {t("reload")}
              </button>
              <button
                type="button"
                onClick={handleCloseEditor}
                disabled={saving || uploadingAsset}
                className="rounded-md px-3 py-1.5 text-xs font-medium border border-theme-300 dark:border-white/15 hover:bg-theme-100 dark:hover:bg-white/10 cursor-pointer"
              >
                {activeModalTab === "quick" || activeModalTab === "snapshots" ? t("done") : t("cancel")}
              </button>
              {(activeModalTab === "configs" || activeModalTab === "env") && (
                <button
                  type="button"
                  onClick={handleSaveConfig}
                  disabled={loading || saving}
                  className="rounded-md px-3.5 py-1.5 text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
                >
                  {saving ? t("saving") : activeModalTab === "env" ? t("saveVariables") : t("saveConfig")}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
