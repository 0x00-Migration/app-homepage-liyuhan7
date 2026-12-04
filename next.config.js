const { i18n } = require("./next-i18next.config");

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  output: "standalone",
  // for serverSideTranslations and Dopame standalone skeleton files
  outputFileTracingIncludes: {
    "/**": [
      "./next-i18next.config.js",
      "./src/skeleton/**",
      "./public/locales/en/**",
      "./public/locales/zh-Hans/**",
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
