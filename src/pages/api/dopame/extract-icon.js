import { execFile } from "child_process";
import { createHash } from "crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync } from "fs";
import { homedir } from "os";
import { basename, dirname, extname, join, resolve } from "path";

import { withAllowedHost } from "utils/auth";
import { ASSETS_DIR } from "utils/config/config";

const ALLOWED_PROTOCOLS = new Set([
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

const IMAGE_EXTS = new Set([".png", ".svg", ".webp", ".jpg", ".jpeg", ".ico"]);

// Matches @acde/api legacy-icons.json semantic icon names -> freedesktop XDG names
const DOPAME_LEGACY_ICON_MAP = {
  files: "system-file-manager",
  browser: "web-browser",
  editor: "accessories-text-editor",
  term: "utilities-terminal",
  store: "system-software-install",
  settings: "preferences-desktop",
  office: "x-office-document",
  calendar: "x-office-calendar",
  app: "application-x-executable",
  music: "applications-multimedia",
  video: "camera-video",
  photo: "camera-photo",
  calc: "accessories-calculator",
  book: "accessories-dictionary",
  mail: "internet-mail",
  paint: "applications-graphics",
  game: "applications-games",
  code: "applications-development",
  weather: "weather-few-clouds",
  projects: "dopame-projects",
  dash: "dopame-dash",
  team: "dopame-team",
  dopa: "dopame-boss",
  timer: "dopame-timer",
  cards: "dopame-cards",
  list: "dopame-list",
  chart: "dopame-chart",
  chat: "dopame-chat",
  map: "dopame-map",
};

function execFileAsync(command, args, options = {}) {
  return new Promise((resolvePromise, rejectPromise) => {
    execFile(
      /* turbopackIgnore: true */ command,
      args,
      {
        windowsHide: true,
        timeout: 12000,
        maxBuffer: 2 * 1024 * 1024,
        ...options,
      },
      (error, stdout, stderr) => {
        if (error) {
          error.stdout = stdout;
          error.stderr = stderr;
          rejectPromise(error);
          return;
        }
        resolvePromise({ stdout: String(stdout || ""), stderr: String(stderr || "") });
      },
    );
  });
}

function normalizeTargetInput(rawTarget) {
  if (typeof rawTarget !== "string") return null;
  let trimmed = rawTarget.trim();
  if (!trimmed || /[\u0000-\u001F\u007F]/.test(trimmed)) return null;

  // Strip surrounding quotes users often get from "Copy as path" on Windows
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2)
  ) {
    trimmed = trimmed.slice(1, -1).trim();
  }
  if (!trimmed) return null;

  if (trimmed.toLowerCase().startsWith("dopame-app://")) {
    const appId = trimmed.slice("dopame-app://".length).replace(/^\/+|\/+$/g, "");
    if (!appId || !/^[A-Za-z0-9._-]+$/.test(appId)) return null;
    return { kind: "dopame-app", appId, value: `dopame-app://${appId}` };
  }

  if (trimmed.toLowerCase().startsWith("dopame-exec://")) {
    try {
      const parsed = new URL(trimmed);
      const queryCmd = parsed.searchParams.get("cmd");
      if (queryCmd && queryCmd.trim()) {
        return { kind: "exec", value: queryCmd.trim() };
      }
      const hostPath = decodeURIComponent(
        `${parsed.hostname || ""}${parsed.pathname && parsed.pathname !== "/" ? parsed.pathname : ""}`,
      ).trim();
      if (hostPath && hostPath !== "run") {
        return { kind: "exec", value: hostPath };
      }
      return null;
    } catch {
      return null;
    }
  }

  // Detect URI protocol (avoid confusing Windows drive letters like C:\...)
  if (!/^[A-Za-z]:[\\/]/.test(trimmed) && /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) {
        return null;
      }
      return { kind: "protocol", scheme: parsed.protocol.slice(0, -1).toLowerCase(), value: trimmed };
    } catch {
      return null;
    }
  }

  return { kind: "exec", value: trimmed };
}

function makeIconFilename(targetValue, hintName, ext = ".png") {
  const safeExt = IMAGE_EXTS.has(ext.toLowerCase()) ? ext.toLowerCase() : ".png";
  const baseHint = (hintName || basename(targetValue) || "app")
    .replace(/\.[^.]+$/, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  const slug = baseHint || "app";
  const hash = createHash("sha1").update(`${process.platform}:${targetValue}`).digest("hex").slice(0, 8);
  return `app-${slug}-${hash}${safeExt}`;
}

function copyFoundIcon(foundIconPath, targetValue, hintName, iconsDir, sourceLabel) {
  const ext = extname(foundIconPath).toLowerCase() || ".png";
  if (!IMAGE_EXTS.has(ext)) {
    return { ok: false, error: `Unsupported icon file type "${ext}".` };
  }
  const filename = makeIconFilename(targetValue, hintName, ext);
  const outPath = resolve(/* turbopackIgnore: true */ iconsDir, filename);
  copyFileSync(/* turbopackIgnore: true */ foundIconPath, /* turbopackIgnore: true */ outPath);
  return {
    ok: true,
    filename,
    url: `/api/dopame/assets/icons/${encodeURIComponent(filename)}`,
    source: sourceLabel || foundIconPath,
    width: null,
    height: null,
  };
}

function findDopamePackageIconOnDisk(appId) {
  const home = homedir();
  const packageRoots = [
    process.env.ACDE_PACKAGES_DIR,
    process.env.ACDE_DATA_DIR ? join(/* turbopackIgnore: true */ process.env.ACDE_DATA_DIR, "packages") : null,
    process.env.ACDE_APP_DATA ? resolve(/* turbopackIgnore: true */ process.env.ACDE_APP_DATA, "..", "..", "packages") : null,
    join(/* turbopackIgnore: true */ home, ".local/share/acde/packages"),
    join(/* turbopackIgnore: true */ home, ".acde/packages"),
    "/usr/share/acde/packages",
    "/usr/local/share/acde/packages",
    "/opt/dopame/packages",
    "/opt/acde/packages",
  ].filter(Boolean);

  const visited = new Set();
  for (const root of packageRoots) {
    const resolvedRoot = resolve(/* turbopackIgnore: true */ root);
    if (visited.has(resolvedRoot) || !existsSync(/* turbopackIgnore: true */ resolvedRoot)) continue;
    visited.add(resolvedRoot);

    let entries = [];
    try {
      entries = readdirSync(/* turbopackIgnore: true */ resolvedRoot, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const pkgDir = join(/* turbopackIgnore: true */ resolvedRoot, entry.name);
      const manifestPath = join(/* turbopackIgnore: true */ pkgDir, "package.json");
      if (!existsSync(/* turbopackIgnore: true */ manifestPath)) continue;
      try {
        const manifest = JSON.parse(readFileSync(/* turbopackIgnore: true */ manifestPath, "utf8"));
        const acdeMeta = manifest?.acde || manifest;
        const candidates = [];
        if (acdeMeta?.id === appId && typeof acdeMeta?.icon === "string") {
          candidates.push(acdeMeta.icon);
        }
        if (Array.isArray(acdeMeta?.apps)) {
          const matchedApp = acdeMeta.apps.find((a) => a?.id === appId);
          if (matchedApp && typeof matchedApp.icon === "string") {
            candidates.push(matchedApp.icon);
          }
        }
        for (const iconRef of candidates) {
          const cleaned = iconRef.trim();
          if (!cleaned) continue;
          const tryPaths = [
            resolve(/* turbopackIgnore: true */ pkgDir, cleaned),
            resolve(/* turbopackIgnore: true */ pkgDir, "public", cleaned),
          ];
          for (const candidatePath of tryPaths) {
            if (
              candidatePath.startsWith(pkgDir) &&
              existsSync(/* turbopackIgnore: true */ candidatePath) &&
              IMAGE_EXTS.has(extname(candidatePath).toLowerCase())
            ) {
              return { path: candidatePath, source: manifestPath };
            }
          }
        }
      } catch {
        // ignore unreadable package manifests
      }
    }
  }
  return null;
}

function buildWindowsPowerShellScript() {
  return String.raw`
$ErrorActionPreference = 'Stop'
$target = $env:DOPAME_ICON_TARGET
$kind = $env:DOPAME_ICON_KIND
$scheme = $env:DOPAME_ICON_SCHEME
$outPath = $env:DOPAME_ICON_OUT

function Split-IconSpec([string]$spec) {
  if ([string]::IsNullOrWhiteSpace($spec)) { return $null }
  $s = $spec.Trim()
  $idx = 0
  if ($s -match '^(.*),\s*(-?\d+)\s*$') {
    $s = $Matches[1].Trim()
    $idx = [int]$Matches[2]
  }
  $s = $s.Trim('"', "'")
  if ([string]::IsNullOrWhiteSpace($s)) { return $null }
  $s = [Environment]::ExpandEnvironmentVariables($s)
  return @{ Path = $s; Index = $idx }
}

function Extract-ExeFromCommandLine([string]$cmdLine) {
  if ([string]::IsNullOrWhiteSpace($cmdLine)) { return $null }
  $c = $cmdLine.Trim()
  if ($c -match '^"([^"]+)"') {
    return [Environment]::ExpandEnvironmentVariables($Matches[1])
  }
  if ($c -match '(?i)^(.+?\.(?:exe|lnk|ico|bat|cmd))(?:\s|$)') {
    return [Environment]::ExpandEnvironmentVariables($Matches[1].Trim())
  }
  $first = ($c -split '\s+', 2)[0]
  return [Environment]::ExpandEnvironmentVariables($first)
}

$resolvedPath = $null
$iconIndex = 0

if ($kind -eq 'protocol' -and -not [string]::IsNullOrWhiteSpace($scheme)) {
  $regDefaultIcon = "Registry::HKEY_CLASSES_ROOT\$scheme\DefaultIcon"
  if (Test-Path -LiteralPath $regDefaultIcon) {
    $val = (Get-ItemProperty -LiteralPath $regDefaultIcon -ErrorAction SilentlyContinue).'(default)'
    $spec = Split-IconSpec $val
    if ($spec -and (Test-Path -LiteralPath $spec.Path -PathType Leaf)) {
      $resolvedPath = $spec.Path
      $iconIndex = $spec.Index
    }
  }
  if (-not $resolvedPath) {
    $regCmd = "Registry::HKEY_CLASSES_ROOT\$scheme\shell\open\command"
    if (Test-Path -LiteralPath $regCmd) {
      $cmdVal = (Get-ItemProperty -LiteralPath $regCmd -ErrorAction SilentlyContinue).'(default)'
      $exePath = Extract-ExeFromCommandLine $cmdVal
      if ($exePath -and (Test-Path -LiteralPath $exePath -PathType Leaf)) {
        $resolvedPath = $exePath
      }
    }
  }
} else {
  $expanded = [Environment]::ExpandEnvironmentVariables($target)
  if ($expanded.ToLowerInvariant().EndsWith('.lnk') -and (Test-Path -LiteralPath $expanded -PathType Leaf)) {
    $wsh = New-Object -ComObject WScript.Shell
    $sc = $wsh.CreateShortcut($expanded)
    $spec = Split-IconSpec $sc.IconLocation
    if ($spec -and (Test-Path -LiteralPath $spec.Path -PathType Leaf)) {
      $resolvedPath = $spec.Path
      $iconIndex = $spec.Index
    } elseif ($sc.TargetPath) {
      $tp = [Environment]::ExpandEnvironmentVariables($sc.TargetPath)
      if (Test-Path -LiteralPath $tp -PathType Leaf) {
        $resolvedPath = $tp
      }
    }
  } elseif (Test-Path -LiteralPath $expanded -PathType Leaf) {
    $resolvedPath = (Resolve-Path -LiteralPath $expanded).Path
  } else {
    $cmdInfo = Get-Command -Name $expanded -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($cmdInfo -and $cmdInfo.Source -and (Test-Path -LiteralPath $cmdInfo.Source -PathType Leaf)) {
      $src = $cmdInfo.Source
      $ext = [System.IO.Path]::GetExtension($src).ToLowerInvariant()
      if ($ext -eq '.cmd' -or $ext -eq '.bat') {
        $parentDir = Split-Path -Parent (Split-Path -Parent $src)
        $baseName = [System.IO.Path]::GetFileNameWithoutExtension($src)
        $candidate = Join-Path $parentDir "$baseName.exe"
        if (Test-Path -LiteralPath $candidate -PathType Leaf) {
          $resolvedPath = $candidate
        } else {
          $resolvedPath = $src
        }
      } else {
        $resolvedPath = $src
      }
    }
  }
}

if (-not $resolvedPath -or -not (Test-Path -LiteralPath $resolvedPath -PathType Leaf)) {
  Write-Output '{"ok":false,"error":"Target executable or registered protocol handler was not found."}'
  exit 0
}

Add-Type -AssemblyName System.Drawing
$ext = [System.IO.Path]::GetExtension($resolvedPath).ToLowerInvariant()

if ($ext -in @('.png', '.jpg', '.jpeg', '.bmp', '.gif')) {
  $img = [System.Drawing.Image]::FromFile($resolvedPath)
  try {
    $img.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)
    $w = $img.Width
    $h = $img.Height
  } finally {
    $img.Dispose()
  }
  Write-Output (@{ ok = $true; source = $resolvedPath; width = $w; height = $h } | ConvertTo-Json -Compress)
  exit 0
}

if ($ext -eq '.ico') {
  $ico = New-Object System.Drawing.Icon($resolvedPath, 256, 256)
  try {
    $bmp = $ico.ToBitmap()
    try {
      $bmp.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)
      $w = $bmp.Width
      $h = $bmp.Height
    } finally {
      $bmp.Dispose()
    }
  } finally {
    $ico.Dispose()
  }
  Write-Output (@{ ok = $true; source = $resolvedPath; width = $w; height = $h } | ConvertTo-Json -Compress)
  exit 0
}

$nativeDef = @"
using System;
using System.Runtime.InteropServices;
public static class DopameWinIcon {
  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  public static extern uint PrivateExtractIconsW(
    string lpszFile,
    int nIconIndex,
    int cxIcon,
    int cyIcon,
    IntPtr[] phicon,
    uint[] piconid,
    uint nIcons,
    uint flags
  );
  [DllImport("user32.dll", SetLastError = true)]
  [return: MarshalAs(UnmanagedType.Bool)]
  public static extern bool DestroyIcon(IntPtr hIcon);
}
"@
if (-not ([System.Management.Automation.PSTypeName]'DopameWinIcon').Type) {
  Add-Type -TypeDefinition $nativeDef -Language CSharp
}

$saved = $false
$outW = 0
$outH = 0

foreach ($size in @(256, 128, 64, 48)) {
  $hIcons = New-Object IntPtr[] 1
  $ids = New-Object uint32[] 1
  $count = [DopameWinIcon]::PrivateExtractIconsW($resolvedPath, $iconIndex, $size, $size, $hIcons, $ids, 1, 0)
  if ($count -gt 0 -and $hIcons[0] -ne [IntPtr]::Zero) {
    try {
      $ico = [System.Drawing.Icon]::FromHandle($hIcons[0])
      $bmp = $ico.ToBitmap()
      try {
        $bmp.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)
        $outW = $bmp.Width
        $outH = $bmp.Height
        $saved = $true
      } finally {
        $bmp.Dispose()
        $ico.Dispose()
      }
    } finally {
      [void][DopameWinIcon]::DestroyIcon($hIcons[0])
    }
    if ($saved) { break }
  }
}

if (-not $saved) {
  $assoc = [System.Drawing.Icon]::ExtractAssociatedIcon($resolvedPath)
  if ($assoc) {
    try {
      $bmp = $assoc.ToBitmap()
      try {
        $bmp.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)
        $outW = $bmp.Width
        $outH = $bmp.Height
        $saved = $true
      } finally {
        $bmp.Dispose()
      }
    } finally {
      $assoc.Dispose()
    }
  }
}

if (-not $saved) {
  Write-Output '{"ok":false,"error":"No extractable icon resource found in target."}'
  exit 0
}

Write-Output (@{ ok = $true; source = $resolvedPath; width = $outW; height = $outH } | ConvertTo-Json -Compress)
`;
}

async function extractIconWindows(parsed, hintName, iconsDir) {
  const filename = makeIconFilename(parsed.value, hintName, ".png");
  const outPath = resolve(/* turbopackIgnore: true */ iconsDir, filename);
  const encodedScript = Buffer.from(buildWindowsPowerShellScript(), "utf16le").toString("base64");

  const { stdout } = await execFileAsync(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-STA", "-ExecutionPolicy", "Bypass", "-EncodedCommand", encodedScript],
    {
      env: {
        ...process.env,
        DOPAME_ICON_TARGET: parsed.value,
        DOPAME_ICON_KIND: parsed.kind,
        DOPAME_ICON_SCHEME: parsed.scheme || "",
        DOPAME_ICON_OUT: outPath,
      },
    },
  );

  const lines = stdout
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const lastJsonLine = [...lines].reverse().find((l) => l.startsWith("{") && l.endsWith("}"));
  if (!lastJsonLine) {
    return { ok: false, error: "Icon extraction returned no result." };
  }

  let result;
  try {
    result = JSON.parse(lastJsonLine);
  } catch {
    return { ok: false, error: "Failed to parse icon extraction result." };
  }

  if (!result.ok || !existsSync(/* turbopackIgnore: true */ outPath)) {
    return { ok: false, error: result.error || "Could not extract application icon." };
  }

  return {
    ok: true,
    filename,
    url: `/api/dopame/assets/icons/${encodeURIComponent(filename)}`,
    source: result.source || parsed.value,
    width: result.width || null,
    height: result.height || null,
  };
}

function parseDesktopEntry(content) {
  let inDesktopEntry = false;
  let execValue = "";
  let iconValue = "";
  let nameValue = "";
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    if (line.startsWith("[")) {
      inDesktopEntry = line === "[Desktop Entry]";
      continue;
    }
    if (!inDesktopEntry) continue;
    if (line.startsWith("Exec=") && !execValue) {
      execValue = line.slice(5).trim();
    } else if (line.startsWith("Icon=") && !iconValue) {
      iconValue = line.slice(5).trim();
    } else if (line.startsWith("Name=") && !nameValue) {
      nameValue = line.slice(5).trim();
    }
  }
  return { exec: execValue, icon: iconValue, name: nameValue };
}

function extractFirstExecToken(execLine) {
  if (!execLine) return "";
  const trimmed = execLine.trim();
  if (trimmed.startsWith('"')) {
    const endQuote = trimmed.indexOf('"', 1);
    return endQuote > 1 ? trimmed.slice(1, endQuote) : trimmed.slice(1);
  }
  return trimmed.split(/\s+/)[0] || "";
}

function findLinuxIconFile(iconName) {
  if (!iconName) return null;
  if (iconName.startsWith("/") && existsSync(/* turbopackIgnore: true */ iconName)) {
    const ext = extname(iconName).toLowerCase();
    if (IMAGE_EXTS.has(ext)) return iconName;
  }

  const home = homedir();
  const baseName = iconName.replace(/\.(png|svg|xpm|ico)$/i, "");
  const iconRoots = [
    join(/* turbopackIgnore: true */ home, ".local/share/icons"),
    "/usr/local/share/icons",
    "/usr/share/icons",
    "/var/lib/flatpak/exports/share/icons",
    join(/* turbopackIgnore: true */ home, ".local/share/flatpak/exports/share/icons"),
  ];
  const preferredThemes = ["hicolor", "dopame", "Papirus", "Papirus-Dark", "Adwaita", "Yaru", "breeze"];
  const sizes = ["scalable", "256x256", "128x128", "96x96", "64x64", "48x48", "32x32"];
  const categories = ["apps", "places", "categories", "mimetypes"];
  const exts = [".svg", ".png"];

  for (const root of iconRoots) {
    if (!existsSync(/* turbopackIgnore: true */ root)) continue;
    let discoveredThemes = [];
    try {
      discoveredThemes = readdirSync(/* turbopackIgnore: true */ root, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name);
    } catch {
      discoveredThemes = [];
    }
    const orderedThemes = [
      ...preferredThemes.filter((t) => discoveredThemes.includes(t)),
      ...discoveredThemes.filter((t) => !preferredThemes.includes(t)),
    ];

    for (const theme of orderedThemes) {
      for (const size of sizes) {
        for (const cat of categories) {
          for (const ext of exts) {
            const candidate = join(/* turbopackIgnore: true */ root, theme, size, cat, `${baseName}${ext}`);
            if (existsSync(/* turbopackIgnore: true */ candidate)) {
              return candidate;
            }
          }
        }
      }
    }
  }

  for (const pixDir of ["/usr/share/pixmaps", join(/* turbopackIgnore: true */ home, ".icons")]) {
    for (const ext of [".svg", ".png", ".ico"]) {
      const candidate = join(/* turbopackIgnore: true */ pixDir, `${baseName}${ext}`);
      if (existsSync(/* turbopackIgnore: true */ candidate)) {
        return candidate;
      }
    }
  }

  return null;
}

function findNearbyBinaryIcon(targetPath) {
  if (!targetPath || !targetPath.startsWith("/") || !existsSync(/* turbopackIgnore: true */ targetPath)) {
    return null;
  }
  const stem = basename(targetPath).replace(/\.[^.]+$/, "").toLowerCase();
  const dir = dirname(targetPath);
  const dirs = [
    dir,
    join(/* turbopackIgnore: true */ dir, "resources"),
    join(/* turbopackIgnore: true */ dir, "icons"),
    resolve(/* turbopackIgnore: true */ dir, "..", "share/pixmaps"),
  ];
  for (const d of dirs) {
    if (!existsSync(/* turbopackIgnore: true */ d)) continue;
    for (const name of [`${stem}.svg`, `${stem}.png`, "icon.svg", "icon.png", "logo.png"]) {
      const candidate = join(/* turbopackIgnore: true */ d, name);
      if (existsSync(/* turbopackIgnore: true */ candidate)) {
        return candidate;
      }
    }
  }
  return null;
}

async function extractIconLinux(parsed, hintName, iconNameHint, iconsDir) {
  const home = homedir();
  const desktopDirs = [
    join(/* turbopackIgnore: true */ home, ".local/share/applications"),
    "/usr/local/share/applications",
    "/usr/share/applications",
    "/var/lib/flatpak/exports/share/applications",
    join(/* turbopackIgnore: true */ home, ".local/share/flatpak/exports/share/applications"),
    "/var/lib/snapd/desktop/applications",
  ];

  // Direct icon name lookup first when explicitly provided (e.g. from Dopame OS app metadata)
  if (iconNameHint) {
    const candidates = [iconNameHint];
    if (DOPAME_LEGACY_ICON_MAP[iconNameHint]) {
      candidates.push(DOPAME_LEGACY_ICON_MAP[iconNameHint]);
    }
    for (const candidateName of candidates) {
      const found = findLinuxIconFile(candidateName);
      if (found) {
        return copyFoundIcon(found, parsed.value, hintName, iconsDir, found);
      }
    }
  }

  let matchedIconName = "";
  let matchedSource = "";

  // Direct .desktop file path
  if (parsed.kind === "exec" && parsed.value.endsWith(".desktop") && existsSync(/* turbopackIgnore: true */ parsed.value)) {
    try {
      const entry = parseDesktopEntry(readFileSync(/* turbopackIgnore: true */ parsed.value, "utf8"));
      if (entry.icon) {
        matchedIconName = entry.icon;
        matchedSource = parsed.value;
      }
    } catch {
      // fall through
    }
  }

  if (!matchedIconName && parsed.kind === "protocol" && parsed.scheme) {
    try {
      const { stdout } = await execFileAsync("xdg-mime", ["query", "default", `x-scheme-handler/${parsed.scheme}`]);
      const desktopFile = stdout.trim();
      if (desktopFile) {
        for (const dir of desktopDirs) {
          const candidate = join(/* turbopackIgnore: true */ dir, desktopFile);
          if (existsSync(/* turbopackIgnore: true */ candidate)) {
            const entry = parseDesktopEntry(readFileSync(/* turbopackIgnore: true */ candidate, "utf8"));
            if (entry.icon) {
              matchedIconName = entry.icon;
              matchedSource = candidate;
              break;
            }
          }
        }
      }
    } catch {
      // fall through to desktop scan
    }
  }

  if (!matchedIconName) {
    const targetValue = parsed.value;
    const targetBase = basename(targetValue).toLowerCase();
    const hintLower = String(hintName || "").trim().toLowerCase();

    for (const dir of desktopDirs) {
      if (!existsSync(/* turbopackIgnore: true */ dir)) continue;
      let files = [];
      try {
        files = readdirSync(/* turbopackIgnore: true */ dir).filter((f) => f.endsWith(".desktop"));
      } catch {
        continue;
      }
      for (const file of files) {
        const fullPath = join(/* turbopackIgnore: true */ dir, file);
        try {
          const entry = parseDesktopEntry(readFileSync(/* turbopackIgnore: true */ fullPath, "utf8"));
          if (!entry.icon) continue;
          const execToken = extractFirstExecToken(entry.exec);
          const execBase = basename(execToken).toLowerCase();
          const stem = file.replace(/\.desktop$/i, "").toLowerCase();
          if (
            execToken === targetValue ||
            (targetBase && execBase === targetBase) ||
            (targetBase && stem === targetBase) ||
            (parsed.scheme && stem === parsed.scheme) ||
            (parsed.appId && stem === parsed.appId.toLowerCase()) ||
            (hintLower && entry.name.toLowerCase() === hintLower)
          ) {
            matchedIconName = entry.icon;
            matchedSource = fullPath;
            break;
          }
        } catch {
          // ignore unreadable desktop files
        }
      }
      if (matchedIconName) break;
    }
  }

  let foundIconPath = findLinuxIconFile(matchedIconName);
  if (!foundIconPath && parsed.kind === "exec") {
    foundIconPath = findLinuxIconFile(basename(parsed.value).toLowerCase()) || findNearbyBinaryIcon(parsed.value);
  }
  if (!foundIconPath) {
    return {
      ok: false,
      error: "No matching .desktop or XDG theme icon found for this target on Linux.",
    };
  }

  return copyFoundIcon(foundIconPath, parsed.value, hintName, iconsDir, matchedSource || foundIconPath);
}

async function extractIconDarwin(parsed, hintName, iconsDir) {
  let appBundle = null;
  const raw = parsed.value;
  if (raw.includes(".app")) {
    const idx = raw.indexOf(".app");
    const candidate = raw.slice(0, idx + 4);
    if (existsSync(/* turbopackIgnore: true */ candidate)) {
      appBundle = candidate;
    }
  } else if (parsed.kind === "exec") {
    const stem = basename(raw).replace(/\.app$/i, "");
    for (const candidate of [
      `/Applications/${stem}.app`,
      join(/* turbopackIgnore: true */ homedir(), "Applications", `${stem}.app`),
    ]) {
      if (existsSync(/* turbopackIgnore: true */ candidate)) {
        appBundle = candidate;
        break;
      }
    }
  }

  if (!appBundle) {
    return { ok: false, error: "Could not locate matching .app bundle on macOS." };
  }

  const plistPath = join(/* turbopackIgnore: true */ appBundle, "Contents/Info.plist");
  if (!existsSync(/* turbopackIgnore: true */ plistPath)) {
    return { ok: false, error: "Application bundle has no Info.plist." };
  }

  let iconFile = "";
  for (const key of ["CFBundleIconFile", "CFBundleIconName"]) {
    try {
      const { stdout } = await execFileAsync("plutil", ["-extract", key, "raw", "-o", "-", plistPath]);
      if (stdout.trim()) {
        iconFile = stdout.trim();
        break;
      }
    } catch {
      // try next key
    }
  }

  if (!iconFile) {
    return { ok: false, error: "No CFBundleIconFile entry found in Info.plist." };
  }

  const resourcesDir = join(/* turbopackIgnore: true */ appBundle, "Contents/Resources");
  const candidates = [
    join(/* turbopackIgnore: true */ resourcesDir, iconFile),
    join(/* turbopackIgnore: true */ resourcesDir, `${iconFile}.icns`),
    join(/* turbopackIgnore: true */ resourcesDir, `${iconFile}.png`),
  ];
  const foundPath = candidates.find((p) => existsSync(/* turbopackIgnore: true */ p));
  if (!foundPath) {
    return { ok: false, error: "Icon file referenced by Info.plist was not found." };
  }

  if (foundPath.toLowerCase().endsWith(".png")) {
    return copyFoundIcon(foundPath, parsed.value, hintName, iconsDir, foundPath);
  }

  const filename = makeIconFilename(parsed.value, hintName, ".png");
  const outPath = resolve(/* turbopackIgnore: true */ iconsDir, filename);
  await execFileAsync("sips", ["-s", "format", "png", foundPath, "--out", outPath]);

  if (!existsSync(/* turbopackIgnore: true */ outPath)) {
    return { ok: false, error: "Failed to convert macOS .icns icon to PNG." };
  }

  return {
    ok: true,
    filename,
    url: `/api/dopame/assets/icons/${encodeURIComponent(filename)}`,
    source: foundPath,
    width: null,
    height: null,
  };
}

async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", ["POST"]);
    return res.status(405).json({ ok: false, error: "Method Not Allowed" });
  }

  const parsed = normalizeTargetInput(req.body?.target);
  if (!parsed) {
    return res.status(400).json({
      ok: false,
      error: "target must be a Dopame app URI, local executable/shortcut path, dopame-exec:// URI, or allowlisted protocol URI",
    });
  }

  const hintName = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  const iconNameHint = typeof req.body?.iconName === "string" ? req.body.iconName.trim() : "";
  const iconsDir = resolve(/* turbopackIgnore: true */ ASSETS_DIR, "icons");
  if (!existsSync(/* turbopackIgnore: true */ iconsDir)) {
    mkdirSync(/* turbopackIgnore: true */ iconsDir, { recursive: true });
  }

  try {
    let result = null;

    // 1. Dopame OS installed app: resolve directly from installed package manifest or XDG icon theme
    if (parsed.kind === "dopame-app") {
      const pkgIcon = findDopamePackageIconOnDisk(parsed.appId);
      if (pkgIcon) {
        result = copyFoundIcon(pkgIcon.path, parsed.value, hintName || parsed.appId, iconsDir, pkgIcon.source);
      } else if (process.platform === "linux") {
        result = await extractIconLinux(parsed, hintName || parsed.appId, iconNameHint || parsed.appId, iconsDir);
      } else {
        result = { ok: false, error: "Installed Dopame OS package icon was not found on disk." };
      }
    } else if (process.platform === "win32") {
      result = await extractIconWindows(parsed, hintName, iconsDir);
    } else if (process.platform === "darwin") {
      result = await extractIconDarwin(parsed, hintName, iconsDir);
    } else {
      result = await extractIconLinux(parsed, hintName, iconNameHint, iconsDir);
    }

    if (!result || !result.ok) {
      return res.status(404).json({ ok: false, error: result?.error || "Could not extract application icon." });
    }

    const fullPath = resolve(/* turbopackIgnore: true */ iconsDir, result.filename);
    const size = existsSync(/* turbopackIgnore: true */ fullPath) ? statSync(/* turbopackIgnore: true */ fullPath).size : 0;

    return res.status(200).json({
      ok: true,
      iconUrl: result.url,
      filename: result.filename,
      source: result.source,
      width: result.width,
      height: result.height,
      size,
    });
  } catch (error) {
    return res.status(500).json({
      ok: false,
      error: error?.message || "Failed to extract application icon.",
    });
  }
}

export default withAllowedHost(handler);
