import { randomBytes } from "crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "fs";
import { dirname, join, resolve, sep } from "path";

import { withAllowedHost } from "utils/auth";
import checkAndCopyConfig, { CONF_DIR, invalidateEnvCache } from "utils/config/config";
import { invalidateDashboardData } from "utils/config/dashboard";
import { loadYaml } from "utils/config/yaml";

export const config = {
  api: {
    bodyParser: {
      sizeLimit: "4mb",
    },
  },
};

const YAML_FILES = [
  "services.yaml",
  "bookmarks.yaml",
  "widgets.yaml",
  "settings.yaml",
  "docker.yaml",
  "kubernetes.yaml",
  "proxmox.yaml",
];
const RAW_FILES = ["custom.css", "custom.js"];
const ENV_FILES = [".env"];
const ALLOWED_FILES = [...YAML_FILES, ...RAW_FILES, ...ENV_FILES];
const MAX_CHECKPOINTS = 15;
const SAFE_ID_RE = /^[a-z0-9][a-z0-9_-]{2,80}$/;

const SNAPSHOTS_DIR = process.env.ACDE_APP_DATA
  ? join(/* turbopackIgnore: true */ process.env.ACDE_APP_DATA, "snapshots")
  : join(/* turbopackIgnore: true */ dirname(/* turbopackIgnore: true */ CONF_DIR), "snapshots");

function validateDotEnv(content) {
  const lines = content.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIndex = trimmed.indexOf("=");
    if (eqIndex <= 0) {
      return `Invalid .env syntax on line ${i + 1}: expected KEY=VALUE`;
    }
    const key = trimmed.slice(0, eqIndex).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
      return `Invalid variable name "${key}" on line ${i + 1}`;
    }
  }
  return null;
}

function resolveCheckpointPath(id) {
  if (typeof id !== "string" || !SAFE_ID_RE.test(id)) {
    return null;
  }
  const baseDir = resolve(/* turbopackIgnore: true */ SNAPSHOTS_DIR);
  const fullPath = resolve(/* turbopackIgnore: true */ baseDir, `${id}.json`);
  if (!fullPath.startsWith(baseDir + sep)) {
    return null;
  }
  return fullPath;
}

function readCurrentFiles() {
  const files = {};
  for (const file of ALLOWED_FILES) {
    checkAndCopyConfig(file);
    const filePath = join(/* turbopackIgnore: true */ CONF_DIR, file);
    files[file] = existsSync(/* turbopackIgnore: true */ filePath)
      ? readFileSync(/* turbopackIgnore: true */ filePath, "utf8")
      : "";
  }
  return files;
}

function validateSnapshotPayload(snapshot) {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) {
    return { error: "Snapshot payload must be a JSON object." };
  }
  if (snapshot.schemaVersion !== 1) {
    return { error: "Unsupported snapshot schemaVersion (expected 1)." };
  }
  if (snapshot.app !== undefined && snapshot.app !== "homepage") {
    return { error: `Invalid snapshot app "${String(snapshot.app)}" (expected "homepage").` };
  }
  if (!snapshot.files || typeof snapshot.files !== "object" || Array.isArray(snapshot.files)) {
    return { error: "Snapshot must contain a valid 'files' object." };
  }

  const keys = Object.keys(snapshot.files);
  if (keys.length === 0) {
    return { error: "Snapshot 'files' object cannot be empty." };
  }

  const validatedFiles = {};
  for (const file of keys) {
    if (!ALLOWED_FILES.includes(file)) {
      return { error: `Unsupported file "${file}" in snapshot.`, file };
    }
    const content = snapshot.files[file];
    if (typeof content !== "string") {
      return { error: `Content for "${file}" must be a UTF-8 string.`, file };
    }

    if (YAML_FILES.includes(file)) {
      let parsed;
      try {
        parsed = loadYaml(content);
      } catch (error) {
        const line = typeof error?.mark?.line === "number" ? error.mark.line + 1 : null;
        const column = typeof error?.mark?.column === "number" ? error.mark.column + 1 : null;
        const loc = line ? ` (Line ${line}${column ? `, Col ${column}` : ""})` : "";
        return {
          error: `Invalid YAML syntax in ${file}${loc}: ${error?.reason || error?.message || "parse error"}`,
          file,
          line,
          column,
        };
      }

      if ((file === "bookmarks.yaml" || file === "services.yaml") && parsed !== undefined && parsed !== null) {
        if (!Array.isArray(parsed)) {
          return { error: `${file} must be a YAML list of groups.`, file };
        }
        for (const group of parsed) {
          if (!group || typeof group !== "object" || Array.isArray(group)) {
            return { error: `Each group entry in ${file} must be a YAML mapping.`, file };
          }
          const entries = Object.values(group);
          if (entries.length === 0 || !Array.isArray(entries[0])) {
            return { error: `Each group in ${file} must map to a list of items.`, file };
          }
        }
      } else if (file === "widgets.yaml" && parsed !== undefined && parsed !== null) {
        if (!Array.isArray(parsed)) {
          return { error: "widgets.yaml must be a YAML list.", file };
        }
      } else if (file === "settings.yaml" && parsed !== undefined && parsed !== null) {
        if (typeof parsed !== "object" || Array.isArray(parsed)) {
          return { error: "settings.yaml must be a YAML mapping.", file };
        }
      }
    } else if (ENV_FILES.includes(file)) {
      const envError = validateDotEnv(content);
      if (envError) {
        return { error: `${file}: ${envError}`, file };
      }
    }

    validatedFiles[file] = content;
  }

  return { files: validatedFiles };
}

function atomicWriteUtf8(targetPath, content) {
  const dir = dirname(/* turbopackIgnore: true */ targetPath);
  if (!existsSync(/* turbopackIgnore: true */ dir)) {
    mkdirSync(/* turbopackIgnore: true */ dir, { recursive: true });
  }
  const tmpPath = `${targetPath}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
  writeFileSync(/* turbopackIgnore: true */ tmpPath, content, "utf8");
  try {
    renameSync(/* turbopackIgnore: true */ tmpPath, /* turbopackIgnore: true */ targetPath);
  } catch {
    writeFileSync(/* turbopackIgnore: true */ targetPath, content, "utf8");
    try {
      unlinkSync(/* turbopackIgnore: true */ tmpPath);
    } catch {
      // ignore temp cleanup errors
    }
  }
}

function listCheckpoints() {
  if (!existsSync(/* turbopackIgnore: true */ SNAPSHOTS_DIR)) {
    return [];
  }
  const entries = readdirSync(/* turbopackIgnore: true */ SNAPSHOTS_DIR);
  const items = [];
  for (const name of entries) {
    if (!name.endsWith(".json")) continue;
    const id = name.slice(0, -5);
    const fullPath = resolveCheckpointPath(id);
    if (!fullPath) continue;
    try {
      const parsed = JSON.parse(readFileSync(/* turbopackIgnore: true */ fullPath, "utf8"));
      if (!parsed || typeof parsed !== "object" || !parsed.files) continue;
      items.push({
        id,
        label: typeof parsed.label === "string" && parsed.label.trim() ? parsed.label.trim() : id,
        createdAt: typeof parsed.createdAt === "string" ? parsed.createdAt : parsed.exportedAt || "",
        fileCount: Object.keys(parsed.files || {}).length,
        source: typeof parsed.source === "string" ? parsed.source : "manual",
      });
    } catch {
      // skip malformed snapshot files
    }
  }
  items.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  return items;
}

function pruneOldCheckpoints() {
  const items = listCheckpoints();
  if (items.length <= MAX_CHECKPOINTS) return;
  const toDelete = items.slice(MAX_CHECKPOINTS);
  for (const item of toDelete) {
    const fullPath = resolveCheckpointPath(item.id);
    if (!fullPath) continue;
    try {
      unlinkSync(/* turbopackIgnore: true */ fullPath);
    } catch {
      // ignore pruning error
    }
  }
}

function createCheckpoint({ label, source = "manual" } = {}) {
  const now = new Date();
  const createdAt = now.toISOString();
  const stamp = createdAt.replace(/[-:]/g, "").replace(/\..+$/, "").replace("T", "-");
  const suffix = randomBytes(3).toString("hex");
  const id = `snap-${stamp}-${suffix}`.toLowerCase();
  const cleanLabel =
    typeof label === "string" && label.trim()
      ? label.trim().slice(0, 80)
      : source === "pre-restore"
        ? "Auto backup before restore"
        : "Manual checkpoint";

  const files = readCurrentFiles();
  const payload = {
    schemaVersion: 1,
    app: "homepage",
    id,
    label: cleanLabel,
    source,
    createdAt,
    exportedAt: createdAt,
    fileCount: Object.keys(files).length,
    files,
  };

  const fullPath = resolveCheckpointPath(id);
  atomicWriteUtf8(fullPath, `${JSON.stringify(payload, null, 2)}\n`);
  pruneOldCheckpoints();

  return {
    id,
    label: cleanLabel,
    createdAt,
    fileCount: payload.fileCount,
    source,
  };
}

function applyFiles(validatedFiles) {
  if (!existsSync(/* turbopackIgnore: true */ CONF_DIR)) {
    mkdirSync(/* turbopackIgnore: true */ CONF_DIR, { recursive: true });
  }
  for (const [file, content] of Object.entries(validatedFiles)) {
    const targetPath = join(/* turbopackIgnore: true */ CONF_DIR, file);
    atomicWriteUtf8(targetPath, content);
  }
  invalidateEnvCache();
  invalidateDashboardData();
}

async function handler(req, res) {
  if (req.method === "GET") {
    try {
      const requestedId = typeof req.query?.id === "string" ? req.query.id.trim() : "";
      if (requestedId) {
        const checkpointPath = resolveCheckpointPath(requestedId);
        if (!checkpointPath) {
          return res.status(400).json({ ok: false, error: "Invalid snapshot id." });
        }
        if (!existsSync(/* turbopackIgnore: true */ checkpointPath)) {
          return res.status(404).json({ ok: false, error: "Snapshot checkpoint not found." });
        }
        const parsed = JSON.parse(readFileSync(/* turbopackIgnore: true */ checkpointPath, "utf8"));
        return res.status(200).json({ ok: true, snapshot: parsed, snapshotsDir: SNAPSHOTS_DIR });
      }

      const files = readCurrentFiles();
      const exportedAt = new Date().toISOString();
      return res.status(200).json({
        ok: true,
        snapshotsDir: SNAPSHOTS_DIR,
        configDir: CONF_DIR,
        snapshot: {
          schemaVersion: 1,
          app: "homepage",
          exportedAt,
          files,
        },
        checkpoints: listCheckpoints(),
      });
    } catch (error) {
      return res.status(500).json({
        ok: false,
        error: error?.message || "Failed to read configuration snapshot.",
      });
    }
  }

  if (req.method === "POST") {
    const { action, label, snapshot, id } = req.body || {};

    if (action === "create") {
      try {
        const checkpoint = createCheckpoint({ label, source: "manual" });
        return res.status(200).json({
          ok: true,
          checkpoint,
          checkpoints: listCheckpoints(),
          snapshotsDir: SNAPSHOTS_DIR,
        });
      } catch (error) {
        return res.status(500).json({
          ok: false,
          error: error?.message || "Failed to create snapshot checkpoint.",
        });
      }
    }

    if (action === "restore") {
      const validation = validateSnapshotPayload(snapshot);
      if (validation.error) {
        return res.status(400).json({
          ok: false,
          error: validation.error,
          file: validation.file || null,
          line: validation.line || null,
          column: validation.column || null,
        });
      }

      try {
        const preRestoreCheckpoint = createCheckpoint({
          label: "Auto backup before JSON restore",
          source: "pre-restore",
        });
        applyFiles(validation.files);
        return res.status(200).json({
          ok: true,
          restoredFiles: Object.keys(validation.files),
          preRestoreCheckpoint,
          checkpoints: listCheckpoints(),
          configDir: CONF_DIR,
          snapshotsDir: SNAPSHOTS_DIR,
        });
      } catch (error) {
        return res.status(500).json({
          ok: false,
          error: error?.message || "Failed to restore configuration snapshot.",
        });
      }
    }

    if (action === "restore_checkpoint") {
      const checkpointPath = resolveCheckpointPath(id);
      if (!checkpointPath) {
        return res.status(400).json({ ok: false, error: "Invalid snapshot id." });
      }
      if (!existsSync(/* turbopackIgnore: true */ checkpointPath)) {
        return res.status(404).json({ ok: false, error: "Snapshot checkpoint not found." });
      }

      let parsed;
      try {
        parsed = JSON.parse(readFileSync(/* turbopackIgnore: true */ checkpointPath, "utf8"));
      } catch {
        return res.status(400).json({ ok: false, error: "Stored snapshot file is not valid JSON." });
      }

      const validation = validateSnapshotPayload(parsed);
      if (validation.error) {
        return res.status(400).json({
          ok: false,
          error: validation.error,
          file: validation.file || null,
          line: validation.line || null,
          column: validation.column || null,
        });
      }

      try {
        const targetLabel = typeof parsed.label === "string" && parsed.label.trim() ? parsed.label.trim() : id;
        const currentList = listCheckpoints();
        const targetIndex = currentList.findIndex((item) => item.id === id);
        const newerCheckpoints = targetIndex > 0 ? currentList.slice(0, targetIndex) : [];

        applyFiles(validation.files);

        const prunedIds = [];
        for (const newer of newerCheckpoints) {
          const newerPath = resolveCheckpointPath(newer.id);
          if (!newerPath) continue;
          try {
            unlinkSync(/* turbopackIgnore: true */ newerPath);
            prunedIds.push(newer.id);
          } catch {
            // ignore individual cleanup errors
          }
        }

        return res.status(200).json({
          ok: true,
          restoredFrom: {
            id,
            label: targetLabel,
            createdAt: parsed.createdAt || parsed.exportedAt || "",
          },
          restoredFiles: Object.keys(validation.files),
          prunedCount: prunedIds.length,
          prunedIds,
          checkpoints: listCheckpoints(),
          configDir: CONF_DIR,
          snapshotsDir: SNAPSHOTS_DIR,
        });
      } catch (error) {
        return res.status(500).json({
          ok: false,
          error: error?.message || "Failed to restore snapshot checkpoint.",
        });
      }
    }

    if (action === "delete_checkpoint") {
      const checkpointPath = resolveCheckpointPath(id);
      if (!checkpointPath) {
        return res.status(400).json({ ok: false, error: "Invalid snapshot id." });
      }
      if (!existsSync(/* turbopackIgnore: true */ checkpointPath)) {
        return res.status(404).json({ ok: false, error: "Snapshot checkpoint not found." });
      }

      try {
        unlinkSync(/* turbopackIgnore: true */ checkpointPath);
        return res.status(200).json({
          ok: true,
          deletedId: id,
          checkpoints: listCheckpoints(),
          snapshotsDir: SNAPSHOTS_DIR,
        });
      } catch (error) {
        return res.status(500).json({
          ok: false,
          error: error?.message || "Failed to delete snapshot checkpoint.",
        });
      }
    }

    return res.status(400).json({
      ok: false,
      error: "Invalid action. Expected one of: create, restore, restore_checkpoint, delete_checkpoint.",
    });
  }

  res.setHeader("Allow", ["GET", "POST"]);
  return res.status(405).json({ ok: false, error: "Method Not Allowed" });
}

export default withAllowedHost(handler);
