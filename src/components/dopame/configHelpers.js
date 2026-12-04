import * as yaml from "js-yaml";

import { normalizeDopameLang } from "./i18n";

export const LOCAL_ICON_OPTIONS = [
  "/icons/dopame-community.svg",
  "/icons/dopame-docs.svg",
  "/icons/homepage.svg",
  "/icons/app-launcher.svg",
  "/icons/terminal.svg",
  "/icons/npm.svg",
  "/icons/github.svg",
  "/icons/cloudflare.svg",
  "/icons/nextjs.svg",
  "/icons/nodejs.svg",
  "/icons/calendar.svg",
  "/icons/bing.svg",
  "/icons/gitee.svg",
  "/icons/docker.svg",
  "/icons/portainer.svg",
  "/icons/proxmox.svg",
  "/icons/grafana.svg",
  "/icons/prometheus.svg",
  "/icons/jellyfin.svg",
  "/icons/immich.svg",
  "/icons/gitea.svg",
  "/icons/nextcloud.svg",
  "/icons/uptimekuma.svg",
  "/icons/homeassistant.svg",
  "/icons/qbittorrent.svg",
  "/icons/adguard.svg",
];

export const SAFE_APP_PROTOCOLS = new Set([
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

export function encodeDopameExecUri(command, args = []) {
  const cmd = String(command || "").trim();
  if (!cmd) return "";
  const argList = Array.isArray(args)
    ? args.map((a) => String(a).trim()).filter(Boolean)
    : typeof args === "string"
      ? args
          .trim()
          .split(/\s+/)
          .filter(Boolean)
      : [];
  const params = new URLSearchParams();
  params.set("cmd", cmd);
  for (const arg of argList) {
    params.append("arg", arg);
  }
  return `dopame-exec://run?${params.toString()}`;
}

export function decodeDopameExecUri(rawUri) {
  if (typeof rawUri !== "string" || !rawUri.trim().toLowerCase().startsWith("dopame-exec://")) {
    return null;
  }
  try {
    const parsed = new URL(rawUri.trim());
    if (parsed.protocol !== "dopame-exec:") return null;
    const queryCmd = parsed.searchParams.get("cmd");
    if (queryCmd && queryCmd.trim()) {
      return {
        command: queryCmd.trim(),
        args: parsed.searchParams.getAll("arg").filter((a) => typeof a === "string" && a.length > 0),
      };
    }
    const rawHostPath = decodeURIComponent(
      `${parsed.hostname || ""}${parsed.pathname && parsed.pathname !== "/" ? parsed.pathname : ""}`,
    ).trim();
    if (!rawHostPath || rawHostPath === "run") return null;
    return {
      command: rawHostPath,
      args: parsed.searchParams.getAll("arg").filter((a) => typeof a === "string" && a.length > 0),
    };
  } catch {
    return null;
  }
}

export function validateHttpUrl(rawUrl) {
  const trimmed = typeof rawUrl === "string" ? rawUrl.trim() : "";
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

export function validateTargetHref(rawUrl) {
  const trimmed = typeof rawUrl === "string" ? rawUrl.trim() : "";
  if (!trimmed) return null;
  if (trimmed.toLowerCase().startsWith("dopame-app://")) {
    const appId = trimmed.slice("dopame-app://".length).replace(/\/+$/, "").trim();
    if (/^[A-Za-z0-9._-]+$/.test(appId)) {
      return `dopame-app://${appId}`;
    }
    return null;
  }
  if (trimmed.toLowerCase().startsWith("dopame-exec://")) {
    const decoded = decodeDopameExecUri(trimmed);
    return decoded ? trimmed : null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:" || SAFE_APP_PROTOCOLS.has(parsed.protocol)) {
      return trimmed;
    }
  } catch {
    return null;
  }
  return null;
}

export const YAML_SNIPPETS = {
  "services.yaml": [
    {
      label: "Custom API Service Card",
      snippet: `\n- Custom Group:\n    - API Monitor:\n        icon: /icons/npm.svg\n        href: https://example.org/\n        description: Live JSON metrics\n        siteMonitor: https://example.org\n        widget:\n          type: customapi\n          url: https://registry.npmmirror.com/\n          refreshInterval: 60000\n          mappings:\n            - field: doc_count\n              label: Packages\n              format: number\n`,
    },
    {
      label: "RSS Feed Service Card",
      snippet: `\n- Developer Feeds:\n    - Tech Feed:\n        icon: /icons/nextjs.svg\n        href: https://nextjs.org/blog\n        description: Live RSS articles\n        widget:\n          type: feed\n          url: https://nextjs.org/feed.xml\n          maxItems: 5\n          images: false\n`,
    },
    {
      label: "Jellyfin Widget (uses .env key)",
      snippet: `\n- Media:\n    - Jellyfin:\n        icon: /icons/jellyfin.svg\n        href: http://127.0.0.1:8096\n        description: Self-hosted media server\n        widget:\n          type: jellyfin\n          url: http://127.0.0.1:8096\n          key: "{{HOMEPAGE_VAR_JELLYFIN_KEY}}"\n          enableBlocks: true\n`,
    },
    {
      label: "Immich Photo Server",
      snippet: `\n- Media:\n    - Immich:\n        icon: /icons/immich.svg\n        href: http://127.0.0.1:2283\n        description: Self-hosted photo library\n        widget:\n          type: immich\n          url: http://127.0.0.1:2283\n          key: "{{HOMEPAGE_VAR_IMMICH_KEY}}"\n          version: 2\n`,
    },
    {
      label: "Portainer Container Manager",
      snippet: `\n- Infrastructure:\n    - Portainer:\n        icon: /icons/portainer.svg\n        href: http://127.0.0.1:9000\n        description: Docker & stack management\n        widget:\n          type: portainer\n          url: http://127.0.0.1:9000\n          env: 1\n          key: "{{HOMEPAGE_VAR_PORTAINER_KEY}}"\n`,
    },
    {
      label: "Uptime Kuma Monitor",
      snippet: `\n- Infrastructure:\n    - Uptime Kuma:\n        icon: /icons/uptimekuma.svg\n        href: http://127.0.0.1:3001\n        description: Service uptime monitor\n        widget:\n          type: uptimekuma\n          url: http://127.0.0.1:3001\n          slug: default\n`,
    },
    {
      label: "Docker Container Service Card",
      snippet: `\n- Infrastructure:\n    - Nginx Proxy:\n        icon: /icons/docker.svg\n        href: http://127.0.0.1:8080\n        server: my-docker\n        container: nginx\n        widget:\n          type: docker\n          server: my-docker\n          container: nginx\n`,
    },
    {
      label: "Desktop App Shortcut (VS Code)",
      snippet: `\n- Apps:\n    - VS Code:\n        icon: /icons/terminal.svg\n        href: vscode://\n        description: Launch Visual Studio Code\n`,
    },
    {
      label: "Dopame OS App Shortcut",
      snippet: `\n- Apps:\n    - Dopame App:\n        icon: /icons/app-launcher.svg\n        href: dopame-app://files\n        description: Launch installed Dopame OS app\n`,
    },
  ],
  "widgets.yaml": [
    {
      label: "Open-Meteo Weather (Beijing)",
      snippet: `\n- openmeteo:\n    label: Beijing\n    latitude: 39.9042\n    longitude: 116.4074\n    units: metric\n    cache: 15\n`,
    },
    {
      label: "Greeting Banner",
      snippet: `\n- greeting:\n    text_size: xl\n    text: Welcome back\n`,
    },
    {
      label: "Stocks Ticker",
      snippet: `\n- stocks:\n    watchlist:\n      - AAPL\n      - MSFT\n      - NVDA\n`,
    },
    {
      label: "Glances Remote Host",
      snippet: `\n- glances:\n    url: http://127.0.0.1:61208\n    cpu: true\n    mem: true\n    version: 4\n`,
    },
  ],
  "docker.yaml": [
    {
      label: "Local Linux Docker Socket",
      snippet: `\nmy-docker:\n  socket: /var/run/docker.sock\n`,
    },
    {
      label: "Remote Docker TCP Proxy",
      snippet: `\nremote-docker:\n  host: 127.0.0.1\n  port: 2375\n`,
    },
  ],
  "proxmox.yaml": [
    {
      label: "Proxmox VE API Token",
      snippet: `\npve:\n  url: https://192.168.1.10:8006\n  token: root@pam!homepage\n  secret: "{{HOMEPAGE_VAR_PROXMOX_SECRET}}"\n`,
    },
  ],
  "settings.yaml": [
    {
      label: "Switch Language to Simplified Chinese",
      snippet: `\nlanguage: zh-Hans\n`,
    },
    {
      label: "Enable Collapsible Groups",
      snippet: `\ngroupsInitiallyCollapsed: false\nuseEqualHeights: true\n`,
    },
  ],
};

export function deriveAbbr(name) {
  const cleaned = String(name || "")
    .replace(/\s+/g, "")
    .slice(0, 2)
    .toUpperCase();
  return cleaned || "BM";
}

function dumpYamlDoc(data) {
  return `---\n${yaml.dump(data, { lineWidth: 120, noRefs: true })}`;
}

export function parseServicesList(existingYaml) {
  const items = [];
  const groups = [];
  if (!existingYaml?.trim()) return { groups, items };
  try {
    const parsed = yaml.load(existingYaml);
    if (!Array.isArray(parsed)) return { groups, items };
    for (const groupObj of parsed) {
      if (!groupObj || typeof groupObj !== "object" || Array.isArray(groupObj)) continue;
      const groupName = Object.keys(groupObj)[0];
      if (!groupName || !Array.isArray(groupObj[groupName])) continue;
      groups.push(groupName);
      for (const entry of groupObj[groupName]) {
        if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
        const name = Object.keys(entry)[0];
        const cfg = entry[name];
        if (!name || !cfg || typeof cfg !== "object" || Array.isArray(cfg)) continue;
        items.push({
          group: groupName,
          name,
          href: cfg.href || "",
          description: cfg.description || "",
          icon: cfg.icon || "",
          siteMonitor: cfg.siteMonitor || "",
          widgetType: cfg.widget?.type || null,
        });
      }
    }
  } catch {
    // ignore parse errors for visual summary
  }
  return { groups, items };
}

export function parseBookmarksList(existingYaml) {
  const items = [];
  const groups = [];
  if (!existingYaml?.trim()) return { groups, items };
  try {
    const parsed = yaml.load(existingYaml);
    if (!Array.isArray(parsed)) return { groups, items };
    for (const groupObj of parsed) {
      if (!groupObj || typeof groupObj !== "object" || Array.isArray(groupObj)) continue;
      const groupName = Object.keys(groupObj)[0];
      if (!groupName || !Array.isArray(groupObj[groupName])) continue;
      groups.push(groupName);
      for (const entry of groupObj[groupName]) {
        if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
        const name = Object.keys(entry)[0];
        const detail = Array.isArray(entry[name]) ? entry[name][0] : entry[name];
        if (!name || !detail || typeof detail !== "object") continue;
        items.push({
          group: groupName,
          name,
          href: detail.href || "",
          abbr: detail.abbr || "",
          description: detail.description || "",
        });
      }
    }
  } catch {
    // ignore parse errors for visual summary
  }
  return { groups, items };
}

export function parseInfoWidgetsList(existingYaml) {
  const items = [];
  if (!existingYaml?.trim()) return items;
  try {
    const parsed = yaml.load(existingYaml);
    if (!Array.isArray(parsed)) return items;
    parsed.forEach((entry, index) => {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) return;
      const type = Object.keys(entry)[0];
      if (!type) return;
      const options = entry[type] && typeof entry[type] === "object" ? entry[type] : {};
      const summary =
        options.label ||
        options.text ||
        options.url ||
        (Array.isArray(options.provider) ? options.provider.join(", ") : options.provider) ||
        (Array.isArray(options.watchlist) ? options.watchlist.join(", ") : "") ||
        Object.keys(options).slice(0, 4).join(", ");
      items.push({ index, type, options, summary });
    });
  } catch {
    // ignore parse errors
  }
  return items;
}

export function addInfoWidgetToYaml(existingYaml, { type, options }) {
  const widgetType = String(type || "").trim();
  if (!widgetType) return { error: "Info widget type is required." };
  if (!options || typeof options !== "object" || Array.isArray(options)) {
    return { error: "Info widget options must be a YAML mapping." };
  }

  let parsed = [];
  if (existingYaml?.trim()) {
    const loaded = yaml.load(existingYaml);
    if (Array.isArray(loaded)) parsed = loaded;
  }

  parsed.push({ [widgetType]: options });
  return { ok: true, yaml: dumpYamlDoc(parsed), type: widgetType };
}

export function removeInfoWidgetFromYaml(existingYaml, index) {
  let parsed = [];
  if (existingYaml?.trim()) {
    const loaded = yaml.load(existingYaml);
    if (Array.isArray(loaded)) parsed = loaded;
  }
  if (!Number.isInteger(index) || index < 0 || index >= parsed.length) {
    return { error: "Info widget index out of range." };
  }
  const removed = parsed.splice(index, 1)[0];
  const removedType = removed && typeof removed === "object" ? Object.keys(removed)[0] : "widget";
  return { ok: true, yaml: dumpYamlDoc(parsed), removedType };
}

export function parseAppearanceSettings(existingYaml) {
  const defaults = {
    title: "Homepage",
    language: "en",
    headerStyle: "boxedWidgets",
    cardBlur: "md",
    blockStyle: "refined",
    backgroundImage: "/images/backdrop.jpg",
  };
  if (!existingYaml?.trim()) return defaults;
  try {
    const parsed = yaml.load(existingYaml);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return defaults;
    const bgImage =
      typeof parsed.background === "string"
        ? parsed.background
        : typeof parsed.background?.image === "string"
          ? parsed.background.image
          : defaults.backgroundImage;
    return {
      title: typeof parsed.title === "string" ? parsed.title : defaults.title,
      language: normalizeDopameLang(parsed.language),
      headerStyle: typeof parsed.headerStyle === "string" ? parsed.headerStyle : defaults.headerStyle,
      cardBlur: typeof parsed.cardBlur === "string" ? parsed.cardBlur : "",
      blockStyle: typeof parsed.blockStyle === "string" ? parsed.blockStyle : "default",
      backgroundImage: bgImage,
    };
  } catch {
    return defaults;
  }
}

export function addBookmarkToYaml(existingYaml, args) {
  const name = typeof args?.name === "string" ? args.name.trim() : "";
  const validHref = validateTargetHref(args?.href);
  const groupName =
    typeof args?.group === "string" && args.group.trim() ? args.group.trim() : "Community & Docs";
  const abbr = typeof args?.abbr === "string" && args.abbr.trim() ? args.abbr.trim() : deriveAbbr(name);
  const description = typeof args?.description === "string" ? args.description.trim() : "";

  if (!name) return { error: "name must be a non-empty string" };
  if (!validHref) return { error: "href must be a valid http/https, dopame-app://, dopame-exec://, or supported app URI" };

  let parsed = [];
  if (existingYaml?.trim()) {
    const loaded = yaml.load(existingYaml);
    if (Array.isArray(loaded)) parsed = loaded;
  }

  const bookmarkEntry = { abbr, href: validHref };
  if (description) bookmarkEntry.description = description;

  let groupObj = parsed.find((item) => item && typeof item === "object" && Object.hasOwn(item, groupName));
  if (!groupObj) {
    groupObj = { [groupName]: [] };
    parsed.push(groupObj);
  }
  if (!Array.isArray(groupObj[groupName])) {
    groupObj[groupName] = [];
  }

  groupObj[groupName].push({ [name]: [bookmarkEntry] });

  return {
    ok: true,
    yaml: dumpYamlDoc(parsed),
    group: groupName,
    bookmark: { name, href: validHref, abbr, ...(description ? { description } : {}) },
  };
}

export function removeBookmarkFromYaml(existingYaml, args) {
  const name = typeof args?.name === "string" ? args.name.trim() : "";
  const targetGroup = typeof args?.group === "string" ? args.group.trim() : "";
  if (!name) return { error: "name must be a non-empty string" };

  let parsed = [];
  if (existingYaml?.trim()) {
    const loaded = yaml.load(existingYaml);
    if (Array.isArray(loaded)) parsed = loaded;
  }

  let removedCount = 0;
  const nextParsed = [];
  for (const groupObj of parsed) {
    if (!groupObj || typeof groupObj !== "object" || Array.isArray(groupObj)) {
      nextParsed.push(groupObj);
      continue;
    }
    const groupName = Object.keys(groupObj)[0];
    if (!groupName || !Array.isArray(groupObj[groupName])) {
      nextParsed.push(groupObj);
      continue;
    }
    if (targetGroup && groupName !== targetGroup) {
      nextParsed.push(groupObj);
      continue;
    }
    const filtered = groupObj[groupName].filter((entry) => {
      const entryName = entry && typeof entry === "object" ? Object.keys(entry)[0] : null;
      if (entryName === name) {
        removedCount += 1;
        return false;
      }
      return true;
    });
    if (filtered.length > 0) {
      nextParsed.push({ [groupName]: filtered });
    }
  }

  if (removedCount === 0) {
    return { error: `Bookmark "${name}" was not found${targetGroup ? ` in group "${targetGroup}"` : ""}.` };
  }

  return { ok: true, yaml: dumpYamlDoc(nextParsed), removedCount };
}

export function upsertServiceInYaml(existingYaml, args) {
  const name = typeof args?.name === "string" ? args.name.trim() : "";
  const groupName = typeof args?.group === "string" && args.group.trim() ? args.group.trim() : "Dopame & Docs";
  if (!name) return { error: "name must be a non-empty string" };

  const serviceConfig = {};
  if (typeof args?.icon === "string" && args.icon.trim()) {
    serviceConfig.icon = args.icon.trim();
  }
  if (args?.href !== undefined && args.href !== "") {
    const validHref = validateTargetHref(args.href);
    if (!validHref) {
      return { error: "href must be a valid http/https, dopame-app://, dopame-exec://, or supported app URI" };
    }
    serviceConfig.href = validHref;
  }
  if (typeof args?.description === "string" && args.description.trim()) {
    serviceConfig.description = args.description.trim();
  }
  if (args?.siteMonitor !== undefined && args.siteMonitor !== "") {
    const validMonitor = validateHttpUrl(args.siteMonitor);
    if (!validMonitor) return { error: "siteMonitor must be a valid http or https URL" };
    serviceConfig.siteMonitor = validMonitor;
  }
  if (typeof args?.ping === "string" && args.ping.trim()) {
    serviceConfig.ping = args.ping.trim();
  }
  if (typeof args?.server === "string" && args.server.trim()) {
    serviceConfig.server = args.server.trim();
  }
  if (typeof args?.container === "string" && args.container.trim()) {
    serviceConfig.container = args.container.trim();
  }
  if (args?.widget !== undefined && args.widget !== null) {
    if (
      typeof args.widget !== "object" ||
      Array.isArray(args.widget) ||
      typeof args.widget.type !== "string" ||
      !args.widget.type.trim()
    ) {
      return { error: "widget must be an object containing a non-empty string 'type'" };
    }
    serviceConfig.widget = args.widget;
  }

  if (Object.keys(serviceConfig).length === 0) {
    return { error: "At least one service field (href, description, widget, etc.) is required." };
  }

  let parsed = [];
  if (existingYaml?.trim()) {
    const loaded = yaml.load(existingYaml);
    if (Array.isArray(loaded)) parsed = loaded;
  }

  let groupObj = parsed.find((item) => item && typeof item === "object" && Object.hasOwn(item, groupName));
  if (!groupObj) {
    groupObj = { [groupName]: [] };
    parsed.push(groupObj);
  }
  if (!Array.isArray(groupObj[groupName])) {
    groupObj[groupName] = [];
  }

  const existingIndex = groupObj[groupName].findIndex(
    (entry) => entry && typeof entry === "object" && Object.hasOwn(entry, name),
  );
  let updated = false;
  if (existingIndex >= 0) {
    const prev = groupObj[groupName][existingIndex][name] || {};
    groupObj[groupName][existingIndex] = { [name]: { ...prev, ...serviceConfig } };
    updated = true;
  } else {
    groupObj[groupName].push({ [name]: serviceConfig });
  }

  return {
    ok: true,
    yaml: dumpYamlDoc(parsed),
    group: groupName,
    service: { name, ...serviceConfig },
    updated,
  };
}

export function removeServiceFromYaml(existingYaml, args) {
  const name = typeof args?.name === "string" ? args.name.trim() : "";
  const targetGroup = typeof args?.group === "string" ? args.group.trim() : "";
  if (!name) return { error: "name must be a non-empty string" };

  let parsed = [];
  if (existingYaml?.trim()) {
    const loaded = yaml.load(existingYaml);
    if (Array.isArray(loaded)) parsed = loaded;
  }

  let removedCount = 0;
  const nextParsed = [];
  for (const groupObj of parsed) {
    if (!groupObj || typeof groupObj !== "object" || Array.isArray(groupObj)) {
      nextParsed.push(groupObj);
      continue;
    }
    const groupName = Object.keys(groupObj)[0];
    if (!groupName || !Array.isArray(groupObj[groupName])) {
      nextParsed.push(groupObj);
      continue;
    }
    if (targetGroup && groupName !== targetGroup) {
      nextParsed.push(groupObj);
      continue;
    }
    const filtered = groupObj[groupName].filter((entry) => {
      const entryName = entry && typeof entry === "object" ? Object.keys(entry)[0] : null;
      if (entryName === name) {
        removedCount += 1;
        return false;
      }
      return true;
    });
    if (filtered.length > 0) {
      nextParsed.push({ [groupName]: filtered });
    }
  }

  if (removedCount === 0) {
    return { error: `Service "${name}" was not found${targetGroup ? ` in group "${targetGroup}"` : ""}.` };
  }

  return { ok: true, yaml: dumpYamlDoc(nextParsed), removedCount };
}

export function updateSettingsInYaml(existingYaml, patch) {
  let parsed = {};
  if (existingYaml?.trim()) {
    const loaded = yaml.load(existingYaml);
    if (loaded && typeof loaded === "object" && !Array.isArray(loaded)) {
      parsed = { ...loaded };
    }
  }

  const applied = {};
  if (typeof patch?.title === "string" && patch.title.trim()) {
    parsed.title = patch.title.trim();
    applied.title = parsed.title;
  }
  if (typeof patch?.language === "string" && ["en", "zh-Hans", "zh-CN", "zh-cn"].includes(patch.language.trim())) {
    const normalized = normalizeDopameLang(patch.language);
    parsed.language = normalized;
    applied.language = normalized;
  }
  if (typeof patch?.headerStyle === "string" && ["boxedWidgets", "boxed", "underlined", "clean"].includes(patch.headerStyle)) {
    parsed.headerStyle = patch.headerStyle;
    applied.headerStyle = parsed.headerStyle;
  }
  if (typeof patch?.cardBlur === "string" && ["", "sm", "md", "lg", "xl"].includes(patch.cardBlur)) {
    if (patch.cardBlur === "") {
      delete parsed.cardBlur;
    } else {
      parsed.cardBlur = patch.cardBlur;
    }
    applied.cardBlur = patch.cardBlur;
  }
  if (typeof patch?.blockStyle === "string" && ["default", "refined"].includes(patch.blockStyle)) {
    if (patch.blockStyle === "default") {
      delete parsed.blockStyle;
    } else {
      parsed.blockStyle = patch.blockStyle;
    }
    applied.blockStyle = patch.blockStyle;
  }
  if (typeof patch?.theme === "string" && ["", "dark", "light"].includes(patch.theme)) {
    if (patch.theme === "") {
      delete parsed.theme;
    } else {
      parsed.theme = patch.theme;
    }
    applied.theme = patch.theme;
  }
  if (typeof patch?.color === "string") {
    const trimmed = patch.color.trim();
    if (!trimmed) {
      delete parsed.color;
    } else {
      parsed.color = trimmed;
    }
    applied.color = trimmed;
  }
  if (typeof patch?.backgroundImage === "string") {
    const trimmed = patch.backgroundImage.trim();
    if (!trimmed) {
      delete parsed.background;
    } else if (parsed.background && typeof parsed.background === "object") {
      parsed.background = { ...parsed.background, image: trimmed };
    } else {
      parsed.background = {
        image: trimmed,
        blur: "sm",
        saturate: 70,
        brightness: 55,
        opacity: 65,
      };
    }
    applied.backgroundImage = trimmed;
  }
  if (typeof patch?.hideVersion === "boolean") {
    parsed.hideVersion = patch.hideVersion;
    applied.hideVersion = patch.hideVersion;
  }

  if (Object.keys(applied).length === 0) {
    return { error: "No valid settings fields were provided to update." };
  }

  return { ok: true, yaml: dumpYamlDoc(parsed), applied };
}
