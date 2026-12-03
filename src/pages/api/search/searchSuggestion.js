import { searchProviders } from "components/widgets/search/search";

import { withAuth } from "utils/auth";
import { getSettings } from "utils/config/config";
import { widgetsFromConfig } from "utils/config/widget-helpers";
import { cachedRequest } from "utils/proxy/http";

async function handler(req, res) {
  const { query, providerName } = req.query;

  const provider = Object.values(searchProviders).find(({ name }) => name === providerName);

  if (!provider) {
    return res.json([query, []]);
  }

  if (provider.name === "Custom") {
    const widgets = await widgetsFromConfig();
    const searchWidget = widgets.find((w) => w.type === "search");

    if (searchWidget) {
      provider.url = searchWidget.options.url;
      provider.suggestionUrl = searchWidget.options.suggestionUrl;
    } else {
      const settings = getSettings();
      if (settings.quicklaunch && settings.quicklaunch.provider === "custom") {
        provider.url = settings.quicklaunch.url;
        provider.suggestionUrl = settings.quicklaunch.suggestionUrl;
      }
    }
  }

  if (!provider.suggestionUrl) {
    return res.json([query, []]); // Responde with the same array format but with no suggestions.
  }

  const result = await cachedRequest(
    `${provider.suggestionUrl}${encodeURIComponent(query)}`,
    5,
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
    { timeout: 4000, silentErrors: true },
  );

  if (!result || (typeof result === "object" && !Array.isArray(result) && result.error)) {
    return res.json([query, []]);
  }

  return res.send(result);
}

export default withAuth(handler);
