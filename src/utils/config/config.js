import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { dirname, join } from "path";

import cache from "memory-cache";

import { loadYaml } from "utils/config/yaml";

const cacheKey = "homepageEnvironmentVariables";
const homepageVarPrefix = "HOMEPAGE_VAR_";
const homepageFilePrefix = "HOMEPAGE_FILE_";

const DEFAULT_SKELETON_CONTENTS = {
  "services.yaml": `---
- Dopame Ecosystem:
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

- Developer & Web:
    - Bing:
        icon: /icons/bing.svg
        href: https://www.bing.com/
        description: Web search and live suggestion service
        siteMonitor: https://www.bing.com
    - npmmirror:
        icon: /icons/npm.svg
        href: https://npmmirror.com/
        description: Fast npm package registry & mirror status
        siteMonitor: https://npmmirror.com
    - Gitee:
        icon: /icons/gitee.svg
        href: https://gitee.com/
        description: Git code hosting and open-source repositories
        siteMonitor: https://gitee.com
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

- datetime:
    text_size: xl
    format:
      timeStyle: short
      dateStyle: medium

- search:
    provider: [bing, baidu, duckduckgo, google]
    target: _blank
    showSearchSuggestions: true
`,
  "settings.yaml": `---
title: Homepage
theme: dark
color: slate
headerStyle: boxedWidgets
cardBlur: md
hideVersion: true
background:
  image: /images/backdrop.jpg
  blur: sm
  saturate: 70
  brightness: 55
  opacity: 65
layout:
  Dopame Ecosystem:
    style: row
    columns: 3
  Developer & Web:
    style: row
    columns: 3
  Community & Docs:
    style: row
    columns: 3
  Tools & Search:
    style: row
    columns: 3

providers:
  openweathermap: openweathermapapikey
  weatherapi: weatherapiapikey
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
    // initialize cache
    cachedVars = Object.entries(process.env).filter(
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
