import * as yaml from "js-yaml";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSWRConfig } from "swr";

const CONFIG_FILES = ["services.yaml", "bookmarks.yaml", "widgets.yaml", "settings.yaml"];

const PROVIDER_NAME_MAP = {
  bing: "Bing",
  duckduckgo: "DuckDuckGo",
  baidu: "Baidu",
  google: "Google",
  brave: "Brave",
  custom: "Custom",
};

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

function deriveAbbr(name) {
  const cleaned = name.replace(/\s+/g, "").slice(0, 2).toUpperCase();
  return cleaned || "BM";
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

export default function DopameBridge() {
  const { mutate } = useSWRConfig();

  const [isOpen, setIsOpen] = useState(false);
  const [configDir, setConfigDir] = useState("");
  const [files, setFiles] = useState({});
  const [selectedFile, setSelectedFile] = useState("bookmarks.yaml");
  const [editorContent, setEditorContent] = useState("");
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
          // 501 unsupported is expected in single-app `acdev dev` standalone mode; fall through cleanly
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
        showToast(
          {
            kind: "error",
            text: `Could not open ${hostname}: ${reason}`,
            url: externalUrl,
          },
          6000,
        );
        return { ok: false, error: reason, acdeError: acdeErrorMessage, url: externalUrl };
      } catch (err) {
        const reason = err?.message || acdeErrorMessage || "Unable to open external link";
        showToast(
          {
            kind: "error",
            text: `Could not open ${hostname}: ${reason}`,
            url: externalUrl,
          },
          6000,
        );
        return { ok: false, error: reason, acdeError: acdeErrorMessage, url: externalUrl };
      }
    },
    [showToast],
  );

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
        setFiles(nextFiles);
        setEditorContent(nextFiles[activeFile] ?? "");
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
  }, [loadConfigFiles, selectedFile]);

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

  const handleSaveConfig = useCallback(async () => {
    setSaving(true);
    setErrorMessage("");
    setStatusMessage("");
    try {
      const response = await fetch("/api/dopame/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ file: selectedFile, content: editorContent }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || `HTTP ${response.status}`);
      }
      setFiles((prev) => ({ ...prev, [selectedFile]: editorContent }));
      setStatusMessage(`Saved ${selectedFile}. Reloading dashboard...`);
      await fetch("/api/revalidate").catch(() => null);
      await Promise.all([
        mutate("/api/services"),
        mutate("/api/bookmarks"),
        mutate("/api/widgets"),
        mutate("/api/hash"),
      ]).catch(() => null);
      setTimeout(() => {
        window.location.reload();
      }, 150);
    } catch (err) {
      setErrorMessage(err?.message || "Failed to save configuration.");
    } finally {
      setSaving(false);
    }
  }, [editorContent, mutate, selectedFile]);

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
            output: {
              query,
              providerName,
              suggestions,
            },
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
          const name = typeof args?.name === "string" ? args.name.trim() : "";
          const rawHref = typeof args?.href === "string" ? args.href.trim() : "";
          const groupName =
            typeof args?.group === "string" && args.group.trim() ? args.group.trim() : "Community & Docs";
          const abbr =
            typeof args?.abbr === "string" && args.abbr.trim() ? args.abbr.trim() : deriveAbbr(name);
          const description = typeof args?.description === "string" ? args.description.trim() : "";

          if (!name) {
            return { error: { code: "invalid_args", message: "name must be a non-empty string" } };
          }

          let parsedHref;
          try {
            parsedHref = new URL(rawHref);
            if (parsedHref.protocol !== "http:" && parsedHref.protocol !== "https:") {
              throw new Error("Unsupported protocol");
            }
          } catch {
            return { error: { code: "invalid_args", message: "href must be a valid http or https URL" } };
          }

          const configRes = await fetch("/api/dopame/config");
          const configData = await configRes.json();
          if (!configRes.ok) {
            return {
              error: {
                code: "config_read_failed",
                message: configData?.error || `Failed to read config (HTTP ${configRes.status})`,
              },
            };
          }

          const existingYaml = configData?.files?.["bookmarks.yaml"] || "";
          let parsed = [];
          if (existingYaml.trim()) {
            const loaded = yaml.load(existingYaml);
            if (Array.isArray(loaded)) {
              parsed = loaded;
            }
          }

          const bookmarkEntry = {
            abbr,
            href: parsedHref.toString(),
          };
          if (description) {
            bookmarkEntry.description = description;
          }

          let groupObj = parsed.find((item) => item && typeof item === "object" && Object.hasOwn(item, groupName));
          if (!groupObj) {
            groupObj = { [groupName]: [] };
            parsed.push(groupObj);
          }
          if (!Array.isArray(groupObj[groupName])) {
            groupObj[groupName] = [];
          }

          groupObj[groupName].push({
            [name]: [bookmarkEntry],
          });

          const updatedYaml = `---\n${yaml.dump(parsed, { lineWidth: 120, noRefs: true })}`;

          const saveRes = await fetch("/api/dopame/config", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ file: "bookmarks.yaml", content: updatedYaml }),
          });
          const saveData = await saveRes.json();
          if (!saveRes.ok) {
            return {
              error: {
                code: "config_write_failed",
                message: saveData?.error || `Failed to persist bookmarks.yaml (HTTP ${saveRes.status})`,
              },
            };
          }

          await fetch("/api/revalidate").catch(() => null);
          await mutate("/api/bookmarks").catch(() => null);

          return {
            ok: true,
            output: {
              group: groupName,
              name,
              href: parsedHref.toString(),
              abbr,
              ...(description ? { description } : {}),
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
  }, [mutate]);

  return (
    <>
      <div className="fixed bottom-6 inset-x-0 z-40 pointer-events-none">
        <div className="container mx-auto px-8 flex justify-start">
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
        >
          <div className="w-full max-w-3xl rounded-xl shadow-2xl border border-white/15 bg-white/95 dark:bg-slate-900/95 text-theme-900 dark:text-theme-100 flex flex-col max-h-[90vh]">
            <div className="flex items-center justify-between px-4 py-3 border-b border-theme-200 dark:border-white/10">
              <div>
                <h2 className="text-sm font-semibold">Edit Homepage Configuration</h2>
                {configDir && (
                  <p className="text-xs text-theme-500 dark:text-theme-400 font-mono truncate max-w-xl">
                    {configDir}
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

            <div className="p-4 flex flex-col gap-3 overflow-y-auto">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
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
                    <option key={file} value={file}>
                      {file}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="dopame-config-content" className="text-xs font-medium">
                  YAML Content
                </label>
                <textarea
                  id="dopame-config-content"
                  aria-label="YAML Content"
                  value={editorContent}
                  onChange={(e) => setEditorContent(e.target.value)}
                  rows={16}
                  spellCheck={false}
                  disabled={loading || saving}
                  className="w-full rounded-md border border-theme-300 dark:border-white/15 bg-theme-50 dark:bg-slate-950 p-3 font-mono text-xs text-theme-900 dark:text-theme-100 focus:outline-none focus:ring-2 focus:ring-sky-400/60"
                />
              </div>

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
                onClick={() => loadConfigFiles(selectedFile)}
                disabled={loading || saving}
                className="rounded-md px-3 py-1.5 text-xs font-medium border border-theme-300 dark:border-white/15 hover:bg-theme-100 dark:hover:bg-white/10 cursor-pointer"
              >
                Reload
              </button>
              <button
                type="button"
                onClick={handleCloseEditor}
                disabled={saving}
                className="rounded-md px-3 py-1.5 text-xs font-medium border border-theme-300 dark:border-white/15 hover:bg-theme-100 dark:hover:bg-white/10 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveConfig}
                disabled={loading || saving}
                className="rounded-md px-3.5 py-1.5 text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
              >
                {saving ? "Saving..." : "Save Config"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
