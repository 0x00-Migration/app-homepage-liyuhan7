import { useCallback, useEffect, useRef, useState } from "react";
import { useSWRConfig } from "swr";

import QuickManagePanel from "./QuickManagePanel";
import {
  YAML_SNIPPETS,
  addBookmarkToYaml,
  removeBookmarkFromYaml,
  removeServiceFromYaml,
  updateSettingsInYaml,
  upsertServiceInYaml,
} from "./configHelpers";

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

function isExternalHttpUrl(rawUrl) {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) return null;
  try {
    const parsed = new URL(rawUrl, window.location.href);
    if ((parsed.protocol === "http:" || parsed.protocol === "https:") && parsed.origin !== window.location.origin) {
      return parsed.toString();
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

  const [isOpen, setIsOpen] = useState(false);
  const [activeModalTab, setActiveModalTab] = useState("quick");
  const [configDir, setConfigDir] = useState("");
  const [assetsDir, setAssetsDir] = useState("");
  const [files, setFiles] = useState({});
  const [selectedFile, setSelectedFile] = useState("services.yaml");
  const [editorContent, setEditorContent] = useState("");
  const [envContent, setEnvContent] = useState("");
  const [assets, setAssets] = useState({ icons: [], images: [] });
  const [assetCategory, setAssetCategory] = useState("icons");
  const [uploadingAsset, setUploadingAsset] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [toast, setToast] = useState(null);

  const acdeOpenRef = useRef(null);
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

  const openExternalUrl = useCallback(
    async (rawUrl) => {
      const externalUrl = isExternalHttpUrl(rawUrl);
      if (!externalUrl) {
        return { ok: false, error: "Invalid external URL" };
      }

      let hostname = externalUrl;
      try {
        hostname = new URL(externalUrl).hostname;
      } catch {
        // fallback to full URL
      }

      let acdeErrorMessage = null;
      const acdeOpenFn = acdeOpenRef.current;

      // 1. Primary path: Dopame OS native acde:open (desktop / session mode)
      if (typeof acdeOpenFn === "function") {
        try {
          await acdeOpenFn({ kind: "open-link", url: externalUrl });
          showToast({ kind: "success", text: `Opened ${hostname}`, url: externalUrl });
          return { ok: true, method: "acde:open", url: externalUrl };
        } catch (err) {
          acdeErrorMessage = err?.message || String(err);
        }
      }

      // 2. Fallback path: host default browser via local Next.js backend (for `acdev dev` standalone mode)
      try {
        const res = await fetch("/api/dopame/open", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: externalUrl }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data?.ok) {
          showToast({ kind: "success", text: `Opened ${hostname} in default browser`, url: externalUrl });
          return { ok: true, method: "host-browser", url: externalUrl };
        }
        const reason = data?.error || `HTTP ${res.status}`;
        showToast({ kind: "error", text: `Could not open ${hostname}: ${reason}`, url: externalUrl }, 6000);
        return { ok: false, error: reason, acdeError: acdeErrorMessage, url: externalUrl };
      } catch (err) {
        const reason = err?.message || acdeErrorMessage || "Unable to open external link";
        showToast({ kind: "error", text: `Could not open ${hostname}: ${reason}`, url: externalUrl }, 6000);
        return { ok: false, error: reason, acdeError: acdeErrorMessage, url: externalUrl };
      }
    },
    [showToast],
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
      setErrorMessage(err?.message || "Failed to load custom assets.");
    }
  }, []);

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
        setErrorMessage(err?.message || "Failed to load configuration files.");
      } finally {
        setLoading(false);
      }
    },
    [selectedFile],
  );

  const handleOpenEditor = useCallback(() => {
    setIsOpen(true);
    loadConfigFiles(selectedFile);
    loadAssets();
  }, [loadAssets, loadConfigFiles, selectedFile]);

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
        setStatusMessage(successNote || `Saved ${file}.`);
        await refreshDashboardCaches();
        if (shouldReload) {
          setTimeout(() => {
            window.location.reload();
          }, 150);
        }
        return true;
      } catch (err) {
        setErrorMessage(err?.message || `Failed to save ${file}.`);
        return false;
      } finally {
        setSaving(false);
      }
    },
    [refreshDashboardCaches, selectedFile],
  );

  const handleSaveConfig = useCallback(async () => {
    const targetFile = activeModalTab === "env" ? ".env" : selectedFile;
    const targetContent = activeModalTab === "env" ? envContent : editorContent;
    await persistFile(targetFile, targetContent, `Saved ${targetFile}. Reloading dashboard...`, true);
  }, [activeModalTab, editorContent, envContent, persistFile, selectedFile]);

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
      setStatusMessage(`Restored default ${targetFile}. Reloading dashboard...`);
      await refreshDashboardCaches();
      setTimeout(() => {
        window.location.reload();
      }, 200);
    } catch (err) {
      setErrorMessage(err?.message || `Failed to reset ${targetFile}.`);
    } finally {
      setSaving(false);
    }
  }, [activeModalTab, refreshDashboardCaches, selectedFile]);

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
        setStatusMessage(`Imported "${file.name}" into editor. Click Save to apply.`);
      } catch (err) {
        setErrorMessage(err?.message || "Failed to read imported file.");
      }
    },
    [activeModalTab],
  );

  const handleExportFile = useCallback(() => {
    const targetFile = activeModalTab === "env" ? ".env" : selectedFile;
    const targetContent = activeModalTab === "env" ? envContent : editorContent;
    downloadTextFile(targetFile, targetContent);
    setStatusMessage(`Exported ${targetFile}.`);
  }, [activeModalTab, editorContent, envContent, selectedFile]);

  const handleUploadAsset = useCallback(
    async (event) => {
      const file = event.target.files?.[0];
      event.target.value = "";
      if (!file) return;

      const safeName = sanitizeAssetFilename(file.name);
      if (!safeName) {
        setErrorMessage("Invalid filename.");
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
        setStatusMessage(`Uploaded ${data.asset.url}`);
        await loadAssets();
      } catch (err) {
        setErrorMessage(err?.message || "Failed to upload asset.");
      } finally {
        setUploadingAsset(false);
      }
    },
    [assetCategory, loadAssets],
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
        setStatusMessage(`Deleted ${category}/${name}`);
        await loadAssets();
      } catch (err) {
        setErrorMessage(err?.message || "Failed to delete asset.");
      }
    },
    [loadAssets],
  );

  const handleSetWallpaper = useCallback(
    async (assetUrl) => {
      const res = updateSettingsInYaml(files["settings.yaml"] || "", { backgroundImage: assetUrl });
      if (res.error) {
        setErrorMessage(res.error);
        return;
      }
      await persistFile("settings.yaml", res.yaml, `Applied wallpaper ${assetUrl}. Reloading dashboard...`, true);
    },
    [files, persistFile],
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

  // Register external link bridge (acde:open + standalone host-browser fallback)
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
        // Running outside acde runtime; openExternalUrl will use backend fallback
      }
    })();

    const origWindowOpen = typeof window.open === "function" ? window.open.bind(window) : null;
    window.__dopameOpenExternal = openExternalUrl;

    const handleClick = (event) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

      const anchor = event.target?.closest?.("a[href]");
      if (!anchor) return;

      const externalUrl = isExternalHttpUrl(anchor.href);
      if (!externalUrl) return;

      event.preventDefault();
      openExternalUrl(externalUrl);
    };

    document.addEventListener("click", handleClick);

    if (origWindowOpen) {
      window.open = (url, target, features) => {
        const externalUrl = isExternalHttpUrl(typeof url === "string" ? url : url?.toString?.());
        if (externalUrl) {
          openExternalUrl(externalUrl);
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
      if (window.__dopameOpenExternal === openExternalUrl) {
        delete window.__dopameOpenExternal;
      }
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, [openExternalUrl]);

  // Register acde:actions handlers (dynamic import only, never top-level)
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
      await refreshDashboardCaches();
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
          const result = upsertServiceInYaml(configData?.files?.["services.yaml"] || "", args);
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
          return {
            ok: true,
            output: {
              applied: result.applied,
              configDir: saveData?.configDir || configData?.configDir || null,
              persisted: true,
            },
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
  }, [refreshDashboardCaches]);

  const currentSnippets = YAML_SNIPPETS[selectedFile] || [];

  return (
    <>
      <div className="fixed bottom-6 inset-x-0 z-40 pointer-events-none">
        <div className="container mx-auto px-8 flex items-center justify-center gap-2">
          <button
            type="button"
            aria-label="Edit Config"
            onClick={handleOpenEditor}
            className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium shadow-lg backdrop-blur-md border border-theme-400/30 bg-white/75 text-theme-900 hover:bg-white/95 dark:bg-white/10 dark:text-white/90 dark:border-white/15 dark:hover:bg-white/20 transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-sky-400/60"
          >
            <svg className="w-3.5 h-3.5 opacity-80" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M12 20h9" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4L16.5 3.5z" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span>Edit Config</span>
          </button>
          <button
            type="button"
            aria-label="Quick Launch"
            onClick={(event) => {
              event.stopPropagation();
              window.dispatchEvent(new CustomEvent("dopame:quicklaunch"));
            }}
            className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium shadow-lg backdrop-blur-md border border-theme-400/30 bg-white/75 text-theme-900 hover:bg-white/95 dark:bg-white/10 dark:text-white/90 dark:border-white/15 dark:hover:bg-white/20 transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-sky-400/60"
          >
            <svg className="w-3.5 h-3.5 opacity-80" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-3.5-3.5" strokeLinecap="round" />
            </svg>
            <span>Quick Launch</span>
            <kbd className="ml-0.5 rounded px-1 py-0.2 bg-black/10 dark:bg-white/10 text-[10px] font-mono opacity-75">
              Ctrl+K
            </kbd>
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
                showToast({ kind: "success", text: "Copied URL to clipboard" }, 2000);
              }}
              className="rounded-full px-2 py-0.5 bg-white/15 hover:bg-white/25 text-white cursor-pointer"
            >
              Copy URL
            </button>
          )}
        </div>
      )}

      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Edit Homepage Configuration"
          data-dopame-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
        >
          <div className="w-full max-w-3xl rounded-xl shadow-2xl border border-white/15 bg-white/95 dark:bg-slate-900/95 text-theme-900 dark:text-theme-100 flex flex-col max-h-[90vh]">
            <div className="flex items-center justify-between px-4 py-3 border-b border-theme-200 dark:border-white/10">
              <div>
                <h2 className="text-sm font-semibold">Edit Homepage Configuration</h2>
                {(activeModalTab === "assets" ? assetsDir : configDir) && (
                  <p className="text-xs text-theme-500 dark:text-theme-400 font-mono truncate max-w-xl">
                    {activeModalTab === "assets" ? assetsDir : configDir}
                  </p>
                )}
              </div>
              <button
                type="button"
                aria-label="Close Config Editor"
                onClick={handleCloseEditor}
                className="rounded-md px-2.5 py-1 text-xs font-medium border border-theme-300 dark:border-white/15 hover:bg-theme-100 dark:hover:bg-white/10 cursor-pointer"
              >
                Close
              </button>
            </div>

            <div
              role="tablist"
              aria-label="Configuration sections"
              className="flex flex-wrap items-center gap-1 px-4 pt-3 border-b border-theme-200 dark:border-white/10"
            >
              {[
                { id: "quick", label: "Quick Manage" },
                { id: "configs", label: "Config Files (9)" },
                { id: "env", label: "Variables (.env)" },
                { id: "assets", label: "Assets (Icons & Wallpapers)" },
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
                  busy={loading || saving}
                  onError={(msg) => {
                    setStatusMessage("");
                    setErrorMessage(msg);
                  }}
                  onSaveYaml={(file, content, note) =>
                    persistFile(
                      file,
                      content,
                      `${note}.${file === "settings.yaml" ? " Reloading dashboard..." : " Dashboard updated."}`,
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
                        Configuration File
                      </label>
                      <select
                        id="dopame-config-file"
                        aria-label="Configuration File"
                        value={selectedFile}
                        onChange={handleSelectFile}
                        disabled={loading || saving}
                        className="rounded-md border border-theme-300 dark:border-white/15 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-theme-900 dark:text-theme-100"
                      >
                        {CONFIG_FILES.map((file) => (
                          <option key={file.name} value={file.name}>
                            {file.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {currentSnippets.length > 0 && (
                        <select
                          aria-label="Insert Preset Snippet"
                          value=""
                          onChange={(e) => {
                            const idx = Number(e.target.value);
                            if (Number.isInteger(idx) && currentSnippets[idx]) {
                              setEditorContent((prev) => `${prev.trimEnd()}\n${currentSnippets[idx].snippet.trimStart()}`);
                              setStatusMessage(`Inserted "${currentSnippets[idx].label}" snippet.`);
                            }
                          }}
                          disabled={loading || saving}
                          className="rounded-md border border-sky-400/40 bg-sky-500/10 px-2 py-1 text-[11px] font-medium text-sky-700 dark:text-sky-300 cursor-pointer"
                        >
                          <option value="">+ Insert Preset...</option>
                          {currentSnippets.map((item, index) => (
                            <option key={item.label} value={index}>
                              {item.label}
                            </option>
                          ))}
                        </select>
                      )}
                      <label className="rounded-md px-2 py-1 text-[11px] font-medium border border-theme-300 dark:border-white/15 hover:bg-theme-100 dark:hover:bg-white/10 cursor-pointer">
                        Import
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
                        Export
                      </button>
                      <button
                        type="button"
                        onClick={handleResetFile}
                        disabled={loading || saving}
                        className="rounded-md px-2 py-1 text-[11px] font-medium border border-amber-400/40 text-amber-700 dark:text-amber-300 hover:bg-amber-500/15 cursor-pointer"
                      >
                        Reset Default
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1">
                    <label htmlFor="dopame-config-content" className="text-xs font-medium">
                      {selectedFile.endsWith(".yaml") ? "YAML Content" : `File Content (${selectedFile})`}
                    </label>
                    <textarea
                      id="dopame-config-content"
                      aria-label="YAML Content"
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
                    <p className="text-xs text-theme-600 dark:text-theme-400">
                      Define <code className="font-mono">HOMEPAGE_VAR_*</code> variables or{" "}
                      <code className="font-mono">HTTPS_PROXY</code> here. Stored in{" "}
                      <code className="font-mono">ACDE_APP_DATA/config/.env</code>.
                    </p>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleExportFile}
                        disabled={loading || saving}
                        className="rounded-md px-2 py-1 text-[11px] font-medium border border-theme-300 dark:border-white/15 hover:bg-theme-100 dark:hover:bg-white/10 cursor-pointer"
                      >
                        Export
                      </button>
                      <button
                        type="button"
                        onClick={handleResetFile}
                        disabled={loading || saving}
                        className="rounded-md px-2 py-1 text-[11px] font-medium border border-amber-400/40 text-amber-700 dark:text-amber-300 hover:bg-amber-500/15 cursor-pointer"
                      >
                        Reset Default
                      </button>
                    </div>
                  </div>
                  <label htmlFor="dopame-env-content" className="text-xs font-medium">
                    Environment Variables (.env)
                  </label>
                  <textarea
                    id="dopame-env-content"
                    aria-label="Environment Variables"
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
                        Category
                      </label>
                      <select
                        id="dopame-asset-category"
                        aria-label="Asset Category"
                        value={assetCategory}
                        onChange={(e) => setAssetCategory(e.target.value)}
                        disabled={uploadingAsset}
                        className="rounded-md border border-theme-300 dark:border-white/15 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-theme-900 dark:text-theme-100"
                      >
                        {ASSET_CATEGORIES.map((cat) => (
                          <option key={cat.id} value={cat.id}>
                            {cat.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <label className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium bg-sky-600 text-white hover:bg-sky-500 cursor-pointer">
                      <span>{uploadingAsset ? "Uploading..." : "Upload File"}</span>
                      <input
                        type="file"
                        accept=".png,.jpg,.jpeg,.webp,.gif,.svg,.ico"
                        onChange={handleUploadAsset}
                        disabled={uploadingAsset}
                        className="sr-only"
                      />
                    </label>
                  </div>

                  <p className="text-xs text-theme-600 dark:text-theme-400">
                    Use uploaded URLs directly in <code className="font-mono">services.yaml</code> (
                    <code className="font-mono">icon: /api/dopame/assets/icons/...</code>) or{" "}
                    <code className="font-mono">settings.yaml</code> (
                    <code className="font-mono">background.image: /api/dopame/assets/images/...</code>).
                  </p>

                  <div className="flex flex-col gap-2 max-h-72 overflow-y-auto">
                    {(assets[assetCategory] || []).length === 0 ? (
                      <div className="rounded-md border border-dashed border-theme-300 dark:border-white/15 p-6 text-center text-xs text-theme-500 dark:text-theme-400">
                        No custom {assetCategory} uploaded yet.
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
                                Set Wallpaper
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText?.(asset.url).catch(() => null);
                                setStatusMessage(`Copied ${asset.url}`);
                              }}
                              className="rounded px-2 py-1 text-[11px] font-medium border border-theme-300 dark:border-white/15 hover:bg-theme-100 dark:hover:bg-white/10 cursor-pointer"
                            >
                              Copy URL
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteAsset(asset.category, asset.name)}
                              className="rounded px-2 py-1 text-[11px] font-medium border border-rose-400/40 text-rose-600 dark:text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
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
                onClick={() => (activeModalTab === "assets" ? loadAssets() : loadConfigFiles(selectedFile))}
                disabled={loading || saving || uploadingAsset}
                className="rounded-md px-3 py-1.5 text-xs font-medium border border-theme-300 dark:border-white/15 hover:bg-theme-100 dark:hover:bg-white/10 cursor-pointer"
              >
                Reload
              </button>
              <button
                type="button"
                onClick={handleCloseEditor}
                disabled={saving || uploadingAsset}
                className="rounded-md px-3 py-1.5 text-xs font-medium border border-theme-300 dark:border-white/15 hover:bg-theme-100 dark:hover:bg-white/10 cursor-pointer"
              >
                {activeModalTab === "quick" ? "Done" : "Cancel"}
              </button>
              {(activeModalTab === "configs" || activeModalTab === "env") && (
                <button
                  type="button"
                  onClick={handleSaveConfig}
                  disabled={loading || saving}
                  className="rounded-md px-3.5 py-1.5 text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
                >
                  {saving ? "Saving..." : activeModalTab === "env" ? "Save Variables" : "Save Config"}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
