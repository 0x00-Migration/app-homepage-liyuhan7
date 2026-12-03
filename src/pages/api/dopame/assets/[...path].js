import { existsSync, readFileSync } from "fs";
import { extname, resolve, sep } from "path";

import { withAllowedHost } from "utils/auth";
import { ASSETS_DIR } from "utils/config/config";

const ALLOWED_CATEGORIES = new Set(["icons", "images"]);
const SAFE_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/;
const MIME_TYPES = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", ["GET", "HEAD"]);
    return res.status(405).end("Method Not Allowed");
  }

  const segments = Array.isArray(req.query.path) ? req.query.path : [];
  if (segments.length !== 2) {
    return res.status(404).end("Not Found");
  }

  const [category, name] = segments;
  if (!ALLOWED_CATEGORIES.has(category) || !SAFE_NAME_RE.test(name) || name.includes("..")) {
    return res.status(400).end("Invalid asset path");
  }

  const ext = extname(name).toLowerCase();
  const mimeType = MIME_TYPES[ext];
  if (!mimeType) {
    return res.status(415).end("Unsupported asset type");
  }

  const categoryDir = resolve(/* turbopackIgnore: true */ ASSETS_DIR, category);
  const filePath = resolve(/* turbopackIgnore: true */ categoryDir, name);
  if (!filePath.startsWith(`${categoryDir}${sep}`)) {
    return res.status(400).end("Invalid asset path");
  }

  if (!existsSync(/* turbopackIgnore: true */ filePath)) {
    return res.status(404).end("Not Found");
  }

  try {
    const content = readFileSync(/* turbopackIgnore: true */ filePath);
    res.setHeader("Content-Type", mimeType);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "public, max-age=3600");
    if (ext === ".svg") {
      res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; sandbox");
    }
    if (req.method === "HEAD") {
      return res.status(200).end();
    }
    return res.status(200).send(content);
  } catch (error) {
    return res.status(500).end(error?.message || "Failed to read asset");
  }
}

export default withAllowedHost(handler);
