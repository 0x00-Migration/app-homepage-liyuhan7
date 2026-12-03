import { spawn } from "child_process";

import { withAllowedHost } from "utils/auth";

function parseSafeHttpUrl(rawUrl) {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) {
    return null;
  }
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function openWithHostBrowser(url) {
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

  const safeUrl = parseSafeHttpUrl(req.body?.url);
  if (!safeUrl) {
    return res.status(400).json({
      ok: false,
      error: "url must be a valid http:// or https:// URL",
    });
  }

  try {
    const { command } = await openWithHostBrowser(safeUrl);
    return res.status(200).json({
      ok: true,
      url: safeUrl,
      method: "host-browser",
      command,
    });
  } catch (error) {
    return res.status(500).json({
      ok: false,
      error: error?.message || "Failed to launch host default browser",
    });
  }
}

export default withAllowedHost(handler);
