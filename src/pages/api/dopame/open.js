import { spawn } from "child_process";

import { withAllowedHost } from "utils/auth";

const ALLOWED_PROTOCOLS = new Set([
  "http:",
  "https:",
  "vscode:",
  "cursor:",
  "obsidian:",
  "notion:",
  "steam:",
  "weixin:",
  "wechat:",
  "feishu:",
  "lark:",
  "dingtalk:",
  "slack:",
  "discord:",
  "tg:",
  "mailto:",
]);

function parseSafeOpenUrl(rawUrl) {
  if (typeof rawUrl !== "string") {
    return null;
  }
  const trimmed = rawUrl.trim();
  if (!trimmed || /[\u0000-\u001F\u007F]/.test(trimmed)) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) {
      return null;
    }
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.toString() : trimmed;
  } catch {
    return null;
  }
}

function openWithHostHandler(url) {
  return new Promise((resolve, reject) => {
    let command;
    let args;

    if (process.platform === "win32") {
      command = "rundll32.exe";
      args = ["url.dll,FileProtocolHandler", url];
    } else if (process.platform === "darwin") {
      command = "open";
      args = [url];
    } else {
      command = "xdg-open";
      args = [url];
    }

    const child = spawn(/* turbopackIgnore: true */ command, args, {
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
      resolve({ command });
    });
  });
}

async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", ["POST"]);
    return res.status(405).json({ ok: false, error: "Method Not Allowed" });
  }

  const safeUrl = parseSafeOpenUrl(req.body?.url);
  if (!safeUrl) {
    return res.status(400).json({
      ok: false,
      error: "url must use http://, https://, or an allowlisted desktop application protocol",
    });
  }

  try {
    const { command } = await openWithHostHandler(safeUrl);
    return res.status(200).json({
      ok: true,
      url: safeUrl,
      method: "host-browser",
      command,
    });
  } catch (error) {
    return res.status(500).json({
      ok: false,
      error: error?.message || "Failed to open target with host handler",
    });
  }
}

export default withAllowedHost(handler);
