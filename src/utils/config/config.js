import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { dirname, join } from "path";

import cache from "memory-cache";

import { loadYaml } from "utils/config/yaml";

const cacheKey = "homepageEnvironmentVariables";
const homepageVarPrefix = "HOMEPAGE_VAR_";
const homepageFilePrefix = "HOMEPAGE_FILE_";

const DEFAULT_SKELETON_CONTENTS = {
  "services.yaml": `---
- Live Services:
    - npmmirror Registry:
        icon: /icons/npm.svg
        href: https://npmmirror.com/
        description: Live npmmirror package registry metrics
        siteMonitor: https://npmmirror.com
        widget:
          type: customapi
          url: https://registry.npmmirror.com/
          refreshInterval: 30000
          mappings:
            - field: doc_count
              label: Packages
              format: number
            - field: download.today
              label: Today DL
              format: number
    - GitHub Status:
        icon: /icons/github.svg
        href: https://www.githubstatus.com/
        description: Real-time GitHub infrastructure & incident monitor
        siteMonitor: https://www.githubstatus.com
        widget:
          type: customapi
          url: https://www.githubstatus.com/api/v2/summary.json
          refreshInterval: 60000
          mappings:
            - field: status.indicator
              label: Status
              remap:
                - value: none
                  to: Operational
                - value: minor
                  to: Degraded
                - value: major
                  to: Outage
                - value: critical
                  to: Critical
            - field: components
              label: Services
              format: size
            - field: incidents
              label: Incidents
              format: size
    - Cloudflare Status:
        icon: /icons/cloudflare.svg
        href: https://www.cloudflarestatus.com/
        description: Real-time Cloudflare edge network status
        siteMonitor: https://www.cloudflarestatus.com
        widget:
          type: customapi
          url: https://www.cloudflarestatus.com/api/v2/summary.json
          refreshInterval: 60000
          mappings:
            - field: status.indicator
              label: Status
              remap:
                - value: none
                  to: Operational
                - value: minor
                  to: Degraded
                - value: major
                  to: Outage
                - value: critical
                  to: Critical
            - field: components
              label: Services
              format: size
            - field: incidents
              label: Incidents
              format: size

- Dopame & Docs:
    - 0x00 Community:
        icon: /icons/dopame-community.svg
        href: https://0x00.community/
        description: Dopame OS developer community and Star Hunter portal
        siteMonitor: https://0x00.community
    - Dopame Docs:
        icon: /icons/dopame-docs.svg
        href: https://docs.dopame.ai/
        description: Dopame OS documentation and acdev guides
        siteMonitor: https://docs.dopame.ai
    - Homepage Docs:
        icon: /icons/homepage.svg
        href: https://gethomepage.dev/
        description: Official Homepage configuration & widget reference
        siteMonitor: https://gethomepage.dev

- Developer Feeds:
    - Next.js Blog:
        icon: /icons/nextjs.svg
        href: https://nextjs.org/blog
        description: Latest Next.js releases and engineering posts
        widget:
          type: feed
          url: https://nextjs.org/feed.xml
          maxItems: 5
          images: false
    - Node.js Blog:
        icon: /icons/nodejs.svg
        href: https://nodejs.org/en/blog
        description: Official Node.js releases and security updates
        widget:
          type: feed
          url: https://nodejs.org/en/feed/blog.xml
          maxItems: 5
          images: false

- Schedule:
    - Calendar:
        icon: /icons/calendar.svg
        description: Monthly schedule & iCal / *arr integrations
        widget:
          type: calendar
          firstDayInWeek: monday
          view: monthly
          maxEvents: 10
          showTime: true
`,
  "bookmarks.yaml": `---
- Community & Docs:
    - 0x00 Community:
        - abbr: "00"
          href: https://0x00.community/
    - Dopame Docs:
        - abbr: DD
          href: https://docs.dopame.ai/
    - Homepage Docs:
        - abbr: HP
          href: https://gethomepage.dev/

- Tools & Search:
    - Bing:
        - abbr: BG
          href: https://www.bing.com/
    - Baidu:
        - abbr: BD
          href: https://www.baidu.com/
    - npmmirror:
        - abbr: NM
          href: https://npmmirror.com/
`,
  "widgets.yaml": `---
- resources:
    cpu: true
    memory: true
    disk: /
    uptime: true

- openmeteo:
    label: Shanghai
    latitude: 31.2304
    longitude: 121.4737
    units: metric
    cache: 15

- datetime:
    text_size: lg
    format:
      month: short
      day: numeric
      hour: 2-digit
      minute: 2-digit

- search:
    provider: [bing, baidu, duckduckgo, google]
    target: _blank
    showSearchSuggestions: true
`,
  "settings.yaml": `---
title: Homepage
# Uncomment theme or color below to lock them; leave omitted to keep the footer Theme/Color toggles enabled.
# theme: dark
# color: slate
headerStyle: boxedWidgets
cardBlur: md
blockStyle: refined
hideVersion: true
quicklaunch:
  searchDescriptions: true
background:
  image: /images/backdrop.jpg
  blur: sm
  saturate: 70
  brightness: 55
  opacity: 65
layout:
  Live Services:
    tab: Dashboard
    style: row
    columns: 3
  Dopame & Docs:
    tab: Dashboard
    style: row
    columns: 3
  Community & Docs:
    tab: Dashboard
    style: row
    columns: 3
  Tools & Search:
    tab: Dashboard
    style: row
    columns: 3
  Developer Feeds:
    tab: Feeds & Calendar
    style: row
    columns: 2
  Schedule:
    tab: Feeds & Calendar
    style: row
    columns: 1

providers:
  openweathermap: openweathermapapikey
  weatherapi: weatherapiapikey
`,
  "docker.yaml": `---
# For configuration options and examples, please see:
# https://gethomepage.dev/configs/docker/

# my-docker:
#   socket: /var/run/docker.sock

# remote-docker:
#   host: 127.0.0.1
#   port: 2375
`,
  "kubernetes.yaml": `---
# For configuration options and examples, please see:
# https://gethomepage.dev/configs/kubernetes/

# mode: cluster
`,
  "proxmox.yaml": `---
# For configuration options and examples, please see:
# https://gethomepage.dev/configs/proxmox/

# pve:
#   url: https://proxmox.example.com:8006
#   token: user@pam!tokenid
#   secret: token-secret
`,
  "custom.css": `/* Custom CSS loaded by Homepage (/api/config/custom.css) */
`,
  "custom.js": `/* Custom JavaScript loaded by Homepage (/api/config/custom.js) */
`,
  ".env": `# Local Homepage environment variables (stored in ACDE_APP_DATA/config/.env)
# Reference any HOMEPAGE_VAR_* entry in YAML files as {{HOMEPAGE_VAR_*}}.
# Example:
# HOMEPAGE_VAR_JELLYFIN_KEY=your-api-key
# Optional outbound HTTPS proxy for widgets & search suggestions (localhost is always bypassed):
# HTTPS_PROXY=http://127.0.0.1:7897
`,
};

function resolveSkeletonFile(config) {
  const candidates = [
    join(process.cwd(), "src", "skeleton", config),
    process.argv[1] ? join(dirname(process.argv[1]), "src", "skeleton", config) : null,
    typeof __dirname !== "undefined" ? join(__dirname, "..", "..", "skeleton", config) : null,
    typeof __dirname !== "undefined" ? join(__dirname, "..", "..", "..", "src", "skeleton", config) : null,
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

export const CONF_DIR = process.env.HOMEPAGE_CONFIG_DIR
  ? process.env.HOMEPAGE_CONFIG_DIR
  : process.env.ACDE_APP_DATA
    ? join(process.env.ACDE_APP_DATA, "config")
    : join(process.cwd(), "config");

export const ASSETS_DIR = process.env.HOMEPAGE_ASSETS_DIR
  ? process.env.HOMEPAGE_ASSETS_DIR
  : process.env.ACDE_APP_DATA
    ? join(process.env.ACDE_APP_DATA, "assets")
    : join(CONF_DIR, "assets");

export const ENV_FILE = join(CONF_DIR, ".env");

export function parseDotEnv(content) {
  const vars = {};
  if (typeof content !== "string") return vars;
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIndex = line.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    }
    vars[key] = value;
  }
  return vars;
}

export function getDotEnvVars() {
  if (!existsSync(/* turbopackIgnore: true */ ENV_FILE)) {
    return {};
  }
  try {
    return parseDotEnv(readFileSync(/* turbopackIgnore: true */ ENV_FILE, "utf8"));
  } catch (err) {
    console.warn(`Could not read ${ENV_FILE}: ${err.message}`);
    return {};
  }
}

export function invalidateEnvCache() {
  cache.del(cacheKey);
}

export function resetConfigToDefault(config) {
  if (!existsSync(CONF_DIR)) {
    mkdirSync(CONF_DIR, { recursive: true });
  }
  const targetPath = join(/* turbopackIgnore: true */ CONF_DIR, config);
  const skeletonPath = resolveSkeletonFile(config);
  if (skeletonPath) {
    copyFileSync(/* turbopackIgnore: true */ skeletonPath, /* turbopackIgnore: true */ targetPath);
  } else {
    const fallbackContent = DEFAULT_SKELETON_CONTENTS[config] ?? "";
    writeFileSync(/* turbopackIgnore: true */ targetPath, fallbackContent, "utf8");
  }
  invalidateEnvCache();
  return readFileSync(/* turbopackIgnore: true */ targetPath, "utf8");
}

export default function checkAndCopyConfig(config) {
  // Ensure config directory exists
  if (!existsSync(CONF_DIR)) {
    try {
      mkdirSync(CONF_DIR, { recursive: true });
    } catch (e) {
      console.warn(`Could not create config directory ${CONF_DIR}: ${e.message}`);
      return false;
    }
  }

  const configYaml = join(CONF_DIR, config);

  // If the config file doesn't exist, try to copy the skeleton or fall back to built-in defaults
  if (!existsSync(configYaml)) {
    const configSkeleton = resolveSkeletonFile(config);
    try {
      if (configSkeleton) {
        copyFileSync(configSkeleton, configYaml);
        console.info("%s was copied to the config folder", config);
      } else {
        const fallbackContent = DEFAULT_SKELETON_CONTENTS[config] ?? "";
        writeFileSync(configYaml, fallbackContent, "utf8");
        console.info("%s was initialized from built-in defaults in the config folder", config);
      }
    } catch (err) {
      console.error("❌ Failed to initialize required config: %s", configYaml);
      console.error("Reason: %s", err.message);
      console.error("Hint: Make /app/config writable or manually place the config file.");
      process.exit(1);
    }

    return true;
  }

  if (!config.endsWith(".yaml") && !config.endsWith(".yml")) {
    return true;
  }

  try {
    loadYaml(readFileSync(configYaml, "utf8"));
    return true;
  } catch (e) {
    return { ...e, config };
  }
}

function getCachedEnvironmentVars() {
  let cachedVars = cache.get(cacheKey);
  if (!cachedVars) {
    // Merge local ACDE_APP_DATA/config/.env with process.env (process.env takes precedence)
    const merged = {};
    if (existsSync(/* turbopackIgnore: true */ ENV_FILE)) {
      try {
        const dotEnvVars = parseDotEnv(readFileSync(/* turbopackIgnore: true */ ENV_FILE, "utf8"));
        Object.assign(merged, dotEnvVars);
      } catch (err) {
        console.warn(`Could not read ${ENV_FILE}: ${err.message}`);
      }
    }
    for (const [key, value] of Object.entries(process.env)) {
      if (key.includes(homepageVarPrefix) || key.includes(homepageFilePrefix)) {
        merged[key] = value;
      }
    }
    cachedVars = Object.entries(merged).filter(
      ([key]) => key.includes(homepageVarPrefix) || key.includes(homepageFilePrefix),
    );
    cache.put(cacheKey, cachedVars);
  }
  return cachedVars;
}

export function substituteEnvironmentVars(str) {
  let result = str;
  if (result.includes("{{")) {
    // crude check if we have vars to replace
    const cachedVars = getCachedEnvironmentVars();
    cachedVars.forEach(([key, value]) => {
      if (key.startsWith(homepageVarPrefix)) {
        result = result.replaceAll(`{{${key}}}`, () => value);
      } else if (key.startsWith(homepageFilePrefix)) {
        const filename = value;
        const fileContents = readFileSync(filename, "utf8");
        result = result.replaceAll(`{{${key}}}`, () => fileContents);
      }
    });
  }
  return result;
}

export function getSettings() {
  checkAndCopyConfig("settings.yaml");

  const settingsYaml = join(CONF_DIR, "settings.yaml");
  const rawFileContents = readFileSync(settingsYaml, "utf8");
  const fileContents = substituteEnvironmentVars(rawFileContents);
  const initialSettings = loadYaml(fileContents) ?? {};

  if (initialSettings.layout) {
    // support yaml list but old spec was object so convert to that
    // see https://github.com/gethomepage/homepage/issues/1546
    if (Array.isArray(initialSettings.layout)) {
      const layoutItems = initialSettings.layout;
      initialSettings.layout = {};
      layoutItems.forEach((i) => {
        const name = Object.keys(i)[0];
        initialSettings.layout[name] = i[name];
      });
    }
  }
  return initialSettings;
}
