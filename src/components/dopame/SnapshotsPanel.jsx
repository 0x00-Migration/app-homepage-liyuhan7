import { useState } from "react";

import { useDopameI18n } from "./i18n";

const runtimeImport = (specifier) => Function("s", "return import(s)")(specifier);

function formatTimestamp(isoString, lang) {
  if (!isoString) return "";
  try {
    const dt = new Date(isoString);
    if (Number.isNaN(dt.getTime())) return isoString;
    return dt.toLocaleString(lang === "zh-Hans" ? "zh-CN" : "en-US", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    });
  } catch {
    return isoString;
  }
}

async function saveJsonSnapshotFile(filename, jsonText) {
  // 1. Prefer acde:openFiles save dialog if exposed by host runtime
  try {
    const mod = await runtimeImport("acde:openFiles");
    const saveFn = mod?.saveFile || mod?.save || mod?.default?.saveFile || mod?.default?.save;
    if (typeof saveFn === "function") {
      const result = await saveFn({
        suggestedName: filename,
        mimeType: "application/json",
        content: jsonText,
      });
      if (result !== false) {
        return { method: "acde:openFiles" };
      }
      return { cancelled: true };
    }
  } catch {
    // acde:openFiles save dialog not available in this session; fall through
  }

  // 2. Fallback to File System Access API save picker if supported
  if (typeof window !== "undefined" && typeof window.showSaveFilePicker === "function") {
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: filename,
        types: [
          {
            description: "Homepage Config Snapshot (JSON)",
            accept: { "application/json": [".json"] },
          },
        ],
      });
      const writable = await handle.createWritable();
      await writable.write(jsonText);
      await writable.close();
      return { method: "showSaveFilePicker" };
    } catch (err) {
      if (err?.name === "AbortError") {
        return { cancelled: true };
      }
      // Fall through to standard anchor download if picker blocked/unsupported in headless
    }
  }

  // 3. Standard browser download fallback
  const blob = new Blob([jsonText], { type: "application/json;charset=utf-8" });
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  return { method: "download" };
}

export default function SnapshotsPanel({
  checkpoints,
  loading,
  busy,
  onCheckpointsChanged,
  onRestored,
  onNotice,
  onError,
}) {
  const { lang, t } = useDopameI18n();
  const [label, setLabel] = useState("");
  const [working, setWorking] = useState(false);
  const [pendingImport, setPendingImport] = useState(null);
  const [confirmRestoreId, setConfirmRestoreId] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState("");

  const isDisabled = loading || busy || working;

  const handleExportSnapshot = async () => {
    setWorking(true);
    onError("");
    onNotice("");
    try {
      const res = await fetch("/api/dopame/snapshot");
      const data = await res.json();
      if (!res.ok || !data?.ok || !data?.snapshot) {
        throw new Error(data?.error || `HTTP ${res.status}`);
      }
      if (Array.isArray(data.checkpoints)) {
        onCheckpointsChanged(data.checkpoints, data.snapshotsDir);
      }
      const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..+$/, "").replace("T", "-");
      const filename = `homepage-snapshot-${stamp}.json`;
      const jsonText = `${JSON.stringify(data.snapshot, null, 2)}\n`;
      const saveResult = await saveJsonSnapshotFile(filename, jsonText);
      if (saveResult?.cancelled) {
        onNotice(t("statusSnapshotExportCancelled"));
      } else {
        onNotice(t("statusSnapshotExported", { file: filename }));
      }
    } catch (err) {
      onError(err?.message || t("errSnapshotExport"));
    } finally {
      setWorking(false);
    }
  };

  const handleSelectImportFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    onError("");
    onNotice("");
    setConfirmRestoreId("");
    setConfirmDeleteId("");
    try {
      const rawText = await file.text();
      let parsed;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        throw new Error(t("errSnapshotInvalidJson"));
      }
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) || !parsed.files || typeof parsed.files !== "object") {
        throw new Error(t("errSnapshotInvalidStructure"));
      }
      setPendingImport({
        filename: file.name,
        fileCount: Object.keys(parsed.files).length,
        exportedAt: parsed.exportedAt || parsed.createdAt || "",
        snapshot: parsed,
      });
    } catch (err) {
      setPendingImport(null);
      onError(err?.message || t("errSnapshotInvalidJson"));
    }
  };

  const handleConfirmImportRestore = async () => {
    if (!pendingImport) return;
    setWorking(true);
    onError("");
    onNotice("");
    try {
      const res = await fetch("/api/dopame/snapshot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "restore",
          snapshot: pendingImport.snapshot,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || `HTTP ${res.status}`);
      }
      setPendingImport(null);
      if (Array.isArray(data.checkpoints)) {
        onCheckpointsChanged(data.checkpoints, data.snapshotsDir);
      }
      await onRestored(
        t("statusSnapshotRestored", {
          count: Array.isArray(data.restoredFiles) ? data.restoredFiles.length : 0,
        }),
      );
    } catch (err) {
      onError(err?.message || t("errSnapshotRestore"));
    } finally {
      setWorking(false);
    }
  };

  const handleCreateCheckpoint = async (event) => {
    event.preventDefault();
    setWorking(true);
    onError("");
    onNotice("");
    setConfirmRestoreId("");
    setConfirmDeleteId("");
    try {
      const res = await fetch("/api/dopame/snapshot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create",
          label: label.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || `HTTP ${res.status}`);
      }
      setLabel("");
      if (Array.isArray(data.checkpoints)) {
        onCheckpointsChanged(data.checkpoints, data.snapshotsDir);
      }
      onNotice(t("statusCheckpointCreated", { label: data.checkpoint?.label || data.checkpoint?.id || "" }));
    } catch (err) {
      onError(err?.message || t("errCheckpointCreate"));
    } finally {
      setWorking(false);
    }
  };

  const handleConfirmRollback = async (id) => {
    setWorking(true);
    onError("");
    onNotice("");
    try {
      const res = await fetch("/api/dopame/snapshot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "restore_checkpoint",
          id,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || `HTTP ${res.status}`);
      }
      setConfirmRestoreId("");
      if (Array.isArray(data.checkpoints)) {
        onCheckpointsChanged(data.checkpoints, data.snapshotsDir);
      }
      const prunedCount = typeof data.prunedCount === "number" ? data.prunedCount : 0;
      await onRestored(
        prunedCount > 0
          ? t("statusCheckpointRolledBackPruned", {
              label: data.restoredFrom?.label || id,
              count: prunedCount,
            })
          : t("statusCheckpointRolledBack", {
              label: data.restoredFrom?.label || id,
            }),
      );
    } catch (err) {
      onError(err?.message || t("errSnapshotRestore"));
    } finally {
      setWorking(false);
    }
  };

  const handleConfirmDelete = async (id) => {
    setWorking(true);
    onError("");
    onNotice("");
    try {
      const res = await fetch("/api/dopame/snapshot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "delete_checkpoint",
          id,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || `HTTP ${res.status}`);
      }
      setConfirmDeleteId("");
      if (Array.isArray(data.checkpoints)) {
        onCheckpointsChanged(data.checkpoints, data.snapshotsDir);
      }
      onNotice(t("statusCheckpointDeleted", { id }));
    } catch (err) {
      onError(err?.message || t("errCheckpointDelete"));
    } finally {
      setWorking(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-theme-600 dark:text-theme-400">{t("snapshotsHint")}</p>

      {/* Export & Import JSON Snapshot */}
      <div className="rounded-lg border border-theme-200 dark:border-white/10 bg-theme-50/70 dark:bg-slate-800/50 p-3 flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold text-theme-900 dark:text-theme-100">{t("snapshotTransferTitle")}</h3>
            <p className="text-[11px] text-theme-500 dark:text-theme-400">{t("snapshotTransferDesc")}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportSnapshot}
              disabled={isDisabled}
              className="rounded-md px-3 py-1.5 text-xs font-medium bg-sky-600 text-white hover:bg-sky-500 disabled:opacity-50 cursor-pointer"
            >
              {t("exportSnapshotJson")}
            </button>
            <label className="rounded-md px-3 py-1.5 text-xs font-medium border border-theme-300 dark:border-white/15 bg-white dark:bg-slate-800 hover:bg-theme-100 dark:hover:bg-slate-700 cursor-pointer">
              <span>{t("importAndRestore")}</span>
              <input
                type="file"
                accept=".json,application/json"
                aria-label={t("importAndRestore")}
                onChange={handleSelectImportFile}
                disabled={isDisabled}
                className="sr-only"
              />
            </label>
          </div>
        </div>

        {pendingImport && (
          <div
            role="region"
            aria-label={t("confirmImportTitle")}
            className="rounded-md border border-amber-400/60 bg-amber-50 dark:bg-amber-950/40 p-3 flex flex-col gap-2"
          >
            <div className="text-xs font-medium text-amber-900 dark:text-amber-200">
              {t("confirmImportPrompt", {
                name: pendingImport.filename,
                count: pendingImport.fileCount,
              })}
            </div>
            {pendingImport.exportedAt && (
              <div className="text-[11px] text-amber-800/90 dark:text-amber-300/80 font-mono">
                {t("snapshotExportedAt")}: {formatTimestamp(pendingImport.exportedAt, lang)}
              </div>
            )}
            <div className="text-[11px] text-amber-800 dark:text-amber-300">{t("preRestoreSafetyNote")}</div>
            <div className="flex items-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={handleConfirmImportRestore}
                disabled={isDisabled}
                className="rounded-md px-3 py-1 text-xs font-medium bg-amber-600 text-white hover:bg-amber-500 disabled:opacity-50 cursor-pointer"
              >
                {t("confirmRestore")}
              </button>
              <button
                type="button"
                onClick={() => setPendingImport(null)}
                disabled={isDisabled}
                className="rounded-md px-2.5 py-1 text-xs font-medium border border-amber-400/50 text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/40 cursor-pointer"
              >
                {t("cancel")}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Create Local Checkpoint */}
      <form
        onSubmit={handleCreateCheckpoint}
        className="rounded-lg border border-theme-200 dark:border-white/10 bg-theme-50/70 dark:bg-slate-800/50 p-3 flex flex-col gap-2"
      >
        <label htmlFor="dopame-snapshot-label" className="text-xs font-semibold text-theme-900 dark:text-theme-100">
          {t("createCheckpointTitle")}
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <input
            id="dopame-snapshot-label"
            type="text"
            value={label}
            maxLength={80}
            onChange={(e) => setLabel(e.target.value)}
            placeholder={t("checkpointLabelPlaceholder")}
            disabled={isDisabled}
            className="flex-1 min-w-[200px] rounded-md border border-theme-300 dark:border-white/15 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-theme-900 dark:text-theme-100 focus:outline-none focus:ring-2 focus:ring-sky-400/60"
          />
          <button
            type="submit"
            disabled={isDisabled}
            className="rounded-md px-3 py-1.5 text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
          >
            {t("createCheckpoint")}
          </button>
        </div>
      </form>

      {/* Local Checkpoints History */}
      <div className="rounded-lg border border-theme-200 dark:border-white/10 bg-theme-50/70 dark:bg-slate-800/50 p-3 flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-theme-900 dark:text-theme-100">
            {t("savedCheckpointsTitle", { count: checkpoints.length })}
          </h3>
          <span className="text-[11px] text-theme-500 dark:text-theme-400">{t("checkpointRetentionNote")}</span>
        </div>

        {checkpoints.length === 0 ? (
          <p className="text-xs text-theme-500 dark:text-theme-400 py-2">{t("noCheckpoints")}</p>
        ) : (
          <div className="flex flex-col gap-2 max-h-60 overflow-y-auto pr-1">
            {checkpoints.map((cp, index) => {
              const isConfirmingRestore = confirmRestoreId === cp.id;
              const isConfirmingDelete = confirmDeleteId === cp.id;
              const isAuto = cp.source === "pre-restore";
              const newerCount = index;
              return (
                <div
                  key={cp.id}
                  className="rounded-md border border-theme-200 dark:border-white/10 bg-white dark:bg-slate-900/80 px-3 py-2 flex flex-col gap-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-medium text-theme-900 dark:text-theme-100 truncate">
                          {cp.label}
                        </span>
                        <span
                          className={`inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-medium ${
                            isAuto
                              ? "bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200"
                              : "bg-sky-100 text-sky-800 dark:bg-sky-900/50 dark:text-sky-200"
                          }`}
                        >
                          {isAuto ? t("checkpointSourceAuto") : t("checkpointSourceManual")}
                        </span>
                      </div>
                      <div className="text-[11px] text-theme-500 dark:text-theme-400 font-mono mt-0.5">
                        {formatTimestamp(cp.createdAt, lang)} · {t("checkpointFilesCount", { count: cp.fileCount })}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteId("");
                          setConfirmRestoreId(isConfirmingRestore ? "" : cp.id);
                        }}
                        disabled={isDisabled}
                        className="rounded px-2.5 py-1 text-[11px] font-medium bg-sky-600 text-white hover:bg-sky-500 disabled:opacity-50 cursor-pointer"
                      >
                        {t("restore")}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmRestoreId("");
                          setConfirmDeleteId(isConfirmingDelete ? "" : cp.id);
                        }}
                        disabled={isDisabled}
                        className="rounded px-2 py-1 text-[11px] font-medium border border-rose-300 dark:border-rose-700/60 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-50 cursor-pointer"
                      >
                        {t("deleteBtn")}
                      </button>
                    </div>
                  </div>

                  {isConfirmingRestore && (
                    <div className="rounded bg-amber-50 dark:bg-amber-950/40 border border-amber-300/70 dark:border-amber-700/60 px-2.5 py-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] text-amber-900 dark:text-amber-200">
                        {newerCount > 0
                          ? t("confirmRollbackPrunePrompt", { count: newerCount })
                          : t("confirmRollbackPrompt")}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleConfirmRollback(cp.id)}
                          disabled={isDisabled}
                          className="rounded px-2.5 py-1 text-[11px] font-medium bg-amber-600 text-white hover:bg-amber-500 disabled:opacity-50 cursor-pointer"
                        >
                          {t("confirmRollback")}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmRestoreId("")}
                          disabled={isDisabled}
                          className="rounded px-2 py-1 text-[11px] border border-amber-400/50 text-amber-900 dark:text-amber-200 cursor-pointer"
                        >
                          {t("cancel")}
                        </button>
                      </div>
                    </div>
                  )}

                  {isConfirmingDelete && (
                    <div className="rounded bg-rose-50 dark:bg-rose-950/40 border border-rose-300/70 dark:border-rose-700/60 px-2.5 py-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] text-rose-900 dark:text-rose-200">
                        {t("confirmDeleteCheckpointPrompt")}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleConfirmDelete(cp.id)}
                          disabled={isDisabled}
                          className="rounded px-2.5 py-1 text-[11px] font-medium bg-rose-600 text-white hover:bg-rose-500 disabled:opacity-50 cursor-pointer"
                        >
                          {t("confirmDelete")}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId("")}
                          disabled={isDisabled}
                          className="rounded px-2 py-1 text-[11px] border border-rose-400/50 text-rose-900 dark:text-rose-200 cursor-pointer"
                        >
                          {t("cancel")}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
