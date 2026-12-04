const { i18n } = require("./next-i18next.config");

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  output: "standalone",
  compress: false,
  // for serverSideTranslations, Dopame standalone skeleton files, and Bun export targets
  outputFileTracingIncludes: {
    "/**": [
      "./next-i18next.config.js",
      "./src/skeleton/**",
      "./public/locales/en/**",
      "./public/locales/zh-Hans/**",
      "./node_modules/jose/dist/browser/**",
      "./node_modules/@panva/hkdf/dist/web/**",
      "./node_modules/react-dom/server.bun.js",
      "./node_modules/react-dom/cjs/react-dom-server.bun.*",
      "./node_modules/react-dom/cjs/react-dom-server-legacy.browser.*",
    ],
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "cdn.jsdelivr.net",
      },
    ],
    unoptimized: true,
  },
  i18n,
};

module.exports = nextConfig;
