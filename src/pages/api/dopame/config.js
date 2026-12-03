import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { join } from "path";

import { withAllowedHost } from "utils/auth";
import checkAndCopyConfig, { ASSETS_DIR, CONF_DIR, invalidateEnvCache, resetConfigToDefault } from "utils/config/config";
import { invalidateDashboardData } from "utils/config/dashboard";
import { loadYaml } from "utils/config/yaml";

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

async function handler(req, res) {
  if (req.method === "GET") {
    try {
      const files = {};
      for (const file of ALLOWED_FILES) {
        checkAndCopyConfig(file);
        const filePath = join(/* turbopackIgnore: true */ CONF_DIR, file);
        files[file] = existsSync(/* turbopackIgnore: true */ filePath)
          ? readFileSync(/* turbopackIgnore: true */ filePath, "utf8")
          : "";
      }
      return res.status(200).json({
        configDir: CONF_DIR,
        assetsDir: ASSETS_DIR,
        files,
      });
    } catch (error) {
      return res.status(500).json({
        error: error?.message || "Failed to read configuration files.",
      });
    }
  }

  if (req.method === "POST") {
    const { file, content, action } = req.body || {};

    if (typeof file !== "string" || !ALLOWED_FILES.includes(file)) {
      return res.status(400).json({
        error: `Invalid config file. Allowed files: ${ALLOWED_FILES.join(", ")}`,
      });
    }

    if (action === "reset") {
      try {
        const restoredContent = resetConfigToDefault(file);
        invalidateDashboardData();
        return res.status(200).json({ ok: true, file, content: restoredContent, configDir: CONF_DIR });
      } catch (error) {
        return res.status(500).json({
          error: error?.message || "Failed to reset configuration file.",
        });
      }
    }

    if (typeof content !== "string") {
      return res.status(400).json({
        error: "Config content must be a UTF-8 string.",
      });
    }

    if (YAML_FILES.includes(file)) {
      let parsed;
      try {
        parsed = loadYaml(content);
      } catch (error) {
        const line = typeof error?.mark?.line === "number" ? error.mark.line + 1 : null;
        const column = typeof error?.mark?.column === "number" ? error.mark.column + 1 : null;
        const loc = line ? ` (Line ${line}${column ? `, Col ${column}` : ""})` : "";
        return res.status(400).json({
          error: `Invalid YAML syntax${loc}: ${error?.reason || error?.message || "parse error"}`,
          line,
          column,
        });
      }

      if ((file === "bookmarks.yaml" || file === "services.yaml") && parsed !== undefined && parsed !== null) {
        if (!Array.isArray(parsed)) {
          return res.status(400).json({ error: `${file} must be a YAML list of groups.` });
        }
        for (const group of parsed) {
          if (!group || typeof group !== "object" || Array.isArray(group)) {
            return res.status(400).json({ error: `Each group entry in ${file} must be a YAML mapping.` });
          }
          const entries = Object.values(group);
          if (entries.length === 0 || !Array.isArray(entries[0])) {
            return res.status(400).json({ error: `Each group in ${file} must map to a list of items.` });
          }
        }
      }
    } else if (ENV_FILES.includes(file)) {
      const envError = validateDotEnv(content);
      if (envError) {
        return res.status(400).json({ error: envError });
      }
    }

    try {
      if (!existsSync(/* turbopackIgnore: true */ CONF_DIR)) {
        mkdirSync(/* turbopackIgnore: true */ CONF_DIR, { recursive: true });
      }
      writeFileSync(/* turbopackIgnore: true */ join(/* turbopackIgnore: true */ CONF_DIR, file), content, "utf8");
      invalidateEnvCache();
      invalidateDashboardData();
      return res.status(200).json({ ok: true, file, configDir: CONF_DIR });
    } catch (error) {
      return res.status(500).json({
        error: error?.message || "Failed to write configuration file.",
      });
    }
  }

  res.setHeader("Allow", ["GET", "POST"]);
  return res.status(405).json({ error: "Method Not Allowed" });
}

export default withAllowedHost(handler);
