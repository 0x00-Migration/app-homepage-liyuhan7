import { existsSync, mkdirSync, readdirSync, statSync, unlinkSync, writeFileSync } from "fs";
import { extname, join, resolve, sep } from "path";

import { withAllowedHost } from "utils/auth";
import { ASSETS_DIR } from "utils/config/config";

export const config = {
  api: {
    bodyParser: {
      sizeLimit: "8mb",
    },
  },
};

const ALLOWED_CATEGORIES = ["icons", "images"];
const ALLOWED_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg", ".ico"]);
const MAX_ASSET_BYTES = 5 * 1024 * 1024;
const SAFE_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/;

function validateCategoryAndName(category, name) {
  if (typeof category !== "string" || !ALLOWED_CATEGORIES.includes(category)) {
    return { error: `Invalid asset category. Allowed: ${ALLOWED_CATEGORIES.join(", ")}` };
  }
  if (typeof name !== "string" || !SAFE_NAME_RE.test(name) || name.includes("..")) {
    return { error: "Invalid filename. Use letters, digits, dots, hyphens, or underscores." };
  }
  const ext = extname(name).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return { error: `Unsupported file extension "${ext}". Allowed: ${[...ALLOWED_EXTENSIONS].join(", ")}` };
  }
  const categoryDir = resolve(/* turbopackIgnore: true */ ASSETS_DIR, category);
  const filePath = resolve(/* turbopackIgnore: true */ categoryDir, name);
  if (!filePath.startsWith(`${categoryDir}${sep}`)) {
    return { error: "Invalid asset path." };
  }
  return { categoryDir, filePath, ext };
}

function listCategory(category) {
  const categoryDir = join(/* turbopackIgnore: true */ ASSETS_DIR, category);
  if (!existsSync(/* turbopackIgnore: true */ categoryDir)) {
    return [];
  }
  return readdirSync(/* turbopackIgnore: true */ categoryDir)
    .filter((name) => SAFE_NAME_RE.test(name) && ALLOWED_EXTENSIONS.has(extname(name).toLowerCase()))
    .map((name) => {
      const fullPath = join(/* turbopackIgnore: true */ categoryDir, name);
      const stats = statSync(/* turbopackIgnore: true */ fullPath);
      return {
        name,
        category,
        url: `/api/dopame/assets/${category}/${encodeURIComponent(name)}`,
        size: stats.size,
        updatedAt: stats.mtime.toISOString(),
      };
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

async function handler(req, res) {
  if (req.method === "GET") {
    try {
      return res.status(200).json({
        assetsDir: ASSETS_DIR,
        icons: listCategory("icons"),
        images: listCategory("images"),
      });
    } catch (error) {
      return res.status(500).json({ error: error?.message || "Failed to list assets." });
    }
  }

  if (req.method === "POST") {
    const { category, name, dataBase64 } = req.body || {};
    const checked = validateCategoryAndName(category, name);
    if (checked.error) {
      return res.status(400).json({ error: checked.error });
    }
    if (typeof dataBase64 !== "string" || !dataBase64.trim()) {
      return res.status(400).json({ error: "Asset file content is required." });
    }

    const stripped = dataBase64.includes(",") ? dataBase64.slice(dataBase64.indexOf(",") + 1) : dataBase64;
    const buffer = Buffer.from(stripped.trim(), "base64");
    if (buffer.length === 0) {
      return res.status(400).json({ error: "Decoded asset content is empty." });
    }
    if (buffer.length > MAX_ASSET_BYTES) {
      return res.status(413).json({ error: "Asset exceeds the 5 MB size limit." });
    }

    try {
      if (!existsSync(/* turbopackIgnore: true */ checked.categoryDir)) {
        mkdirSync(/* turbopackIgnore: true */ checked.categoryDir, { recursive: true });
      }
      writeFileSync(/* turbopackIgnore: true */ checked.filePath, buffer);
      return res.status(200).json({
        ok: true,
        asset: {
          name,
          category,
          url: `/api/dopame/assets/${category}/${encodeURIComponent(name)}`,
          size: buffer.length,
        },
      });
    } catch (error) {
      return res.status(500).json({ error: error?.message || "Failed to save asset." });
    }
  }

  if (req.method === "DELETE") {
    const category = req.body?.category ?? req.query?.category;
    const name = req.body?.name ?? req.query?.name;
    const checked = validateCategoryAndName(category, name);
    if (checked.error) {
      return res.status(400).json({ error: checked.error });
    }

    try {
      if (!existsSync(/* turbopackIgnore: true */ checked.filePath)) {
        return res.status(404).json({ error: "Asset not found." });
      }
      unlinkSync(/* turbopackIgnore: true */ checked.filePath);
      return res.status(200).json({ ok: true, category, name });
    } catch (error) {
      return res.status(500).json({ error: error?.message || "Failed to delete asset." });
    }
  }

  res.setHeader("Allow", ["GET", "POST", "DELETE"]);
  return res.status(405).json({ error: "Method Not Allowed" });
}

export default withAllowedHost(handler);
