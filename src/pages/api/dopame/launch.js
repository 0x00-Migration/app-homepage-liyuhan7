import { spawn } from "child_process";
import { existsSync, readFileSync } from "fs";
import { join } from "path";

import { withAllowedHost } from "utils/auth";
import { CONF_DIR, substituteEnvironmentVars } from "utils/config/config";
import { loadYaml } from "utils/config/yaml";

function decodeExecTarget(rawTarget) {
  if (typeof rawTarget !== "string") return null;
  const trimmed = rawTarget.trim();
  if (!trimmed.toLowerCase().startsWith("dopame-exec://") || /[\u0000-\u001F\u007F]/.test(trimmed)) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "dopame-exec:") return null;
    const queryCmd = parsed.searchParams.get("cmd");
    let command = "";
    if (queryCmd && queryCmd.trim()) {
      command = queryCmd.trim();
    } else {
      const hostPath = decodeURIComponent(
        `${parsed.hostname || ""}${parsed.pathname && parsed.pathname !== "/" ? parsed.pathname : ""}`,
      ).trim();
      if (hostPath && hostPath !== "run") {
        command = hostPath;
      }
    }
    if (!command || /[\u0000-\u001F\u007F]/.test(command)) return null;
    const args = parsed.searchParams
      .getAll("arg")
      .filter((a) => typeof a === "string" && a.length > 0 && !/[\u0000-\u001F\u007F]/.test(a));
    return { target: trimmed, command, args };
  } catch {
    return null;
  }
}

function collectConfiguredHrefs(node, results) {
  if (!node) return;
  if (Array.isArray(node)) {
    for (const item of node) {
      collectConfiguredHrefs(item, results);
    }
    return;
  }
  if (typeof node === "object") {
    if (typeof node.href === "string" && node.href.trim()) {
      results.add(node.href.trim());
    }
    for (const value of Object.values(node)) {
      collectConfiguredHrefs(value, results);
    }
  }
}

function isTargetConfiguredInYaml(target) {
  const configured = new Set();
  for (const filename of ["services.yaml", "bookmarks.yaml"]) {
    const filePath = join(/* turbopackIgnore: true */ CONF_DIR, filename);
    if (!existsSync(/* turbopackIgnore: true */ filePath)) continue;
    try {
      const raw = readFileSync(/* turbopackIgnore: true */ filePath, "utf8");
      const parsed = loadYaml(substituteEnvironmentVars(raw));
      collectConfiguredHrefs(parsed, configured);
    } catch {
      // ignore malformed YAML during lookup
    }
  }
  return configured.has(target);
}

function spawnDetached(command, args) {
  return new Promise((resolve, reject) => {
    let execCommand = command;
    let execArgs = args;

    if (process.platform === "win32" && command.toLowerCase().endsWith(".lnk")) {
      execCommand = "rundll32.exe";
      execArgs = ["shell32.dll,ShellExec_RunDLL", command];
    }

    const child = spawn(/* turbopackIgnore: true */ execCommand, execArgs, {
      detached: true,
      stdio: "ignore",
      shell: false,
      windowsHide: true,
    });

    let settled = false;
    child.once("error", (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });

    child.once("spawn", () => {
      if (settled) return;
      settled = true;
      child.unref();
      resolve({ command: execCommand, args: execArgs });
    });
  });
}

async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", ["POST"]);
    return res.status(405).json({ ok: false, error: "Method Not Allowed" });
  }

  const decoded = decodeExecTarget(req.body?.target);
  if (!decoded) {
    return res.status(400).json({
      ok: false,
      error: "target must be a valid dopame-exec:// URI",
    });
  }

  if (!isTargetConfiguredInYaml(decoded.target)) {
    return res.status(403).json({
      ok: false,
      error: "Launch target is not saved in services.yaml or bookmarks.yaml",
    });
  }

  try {
    const launched = await spawnDetached(decoded.command, decoded.args);
    return res.status(200).json({
      ok: true,
      target: decoded.target,
      command: launched.command,
      args: launched.args,
      method: "host-launch",
    });
  } catch (error) {
    return res.status(500).json({
      ok: false,
      error: error?.message || "Failed to launch local application",
    });
  }
}

export default withAllowedHost(handler);
