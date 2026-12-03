import classNames from "classnames";
import { useTranslation } from "next-i18next/pages";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { BiLogoBing } from "react-icons/bi";
import { FiChevronDown, FiSearch } from "react-icons/fi";
import { SiBaidu, SiBrave, SiDuckduckgo, SiGoogle } from "react-icons/si";

import ContainerForm from "../widget/container_form";
import Raw from "../widget/raw";

export const searchProviders = {
  google: {
    name: "Google",
    url: "https://www.google.com/search?q=",
    suggestionUrl: "https://www.google.com/complete/search?client=chrome&q=",
    icon: SiGoogle,
  },
  duckduckgo: {
    name: "DuckDuckGo",
    url: "https://duckduckgo.com/?q=",
    suggestionUrl: "https://duckduckgo.com/ac/?type=list&q=",
    icon: SiDuckduckgo,
  },
  bing: {
    name: "Bing",
    url: "https://www.bing.com/search?q=",
    suggestionUrl: "https://api.bing.com/osjson.aspx?query=",
    icon: BiLogoBing,
  },
  baidu: {
    name: "Baidu",
    url: "https://www.baidu.com/s?wd=",
    suggestionUrl: "https://suggestion.baidu.com/su?&action=opensearch&ie=utf-8&wd=",
    icon: SiBaidu,
  },
  brave: {
    name: "Brave",
    url: "https://search.brave.com/search?q=",
    suggestionUrl: "https://search.brave.com/api/suggest?&rich=false&q=",
    icon: SiBrave,
  },
  custom: {
    name: "Custom",
    url: false,
    icon: FiSearch,
  },
};

function getAvailableProviderIds(provider) {
  if (provider && Array.isArray(provider)) {
    return provider.filter((value) => Object.prototype.hasOwnProperty.call(searchProviders, value));
  }
  if (provider && searchProviders[provider]) {
    return [provider];
  }
  return null;
}

const localStorageKey = "search-name";

export function getStoredProvider() {
  if (typeof window !== "undefined") {
    const storedName = localStorage.getItem(localStorageKey);
    if (storedName) {
      return Object.values(searchProviders).find((el) => el.name === storedName);
    }
  }
  return null;
}

function subscribeToStoredProvider(onStoreChange) {
  const handleStorage = (event) => {
    if (event.key === localStorageKey) onStoreChange();
  };

  window.addEventListener("storage", handleStorage);
  return () => window.removeEventListener("storage", handleStorage);
}

export default function Search({ options }) {
  const { t } = useTranslation();

  const availableProviderIds = useMemo(() => getAvailableProviderIds(options.provider) ?? [], [options.provider]);
  const storedProvider = useSyncExternalStore(subscribeToStoredProvider, getStoredProvider, () => null);
  const storedProviderId = Object.keys(searchProviders).find(
    (providerId) => searchProviders[providerId] === storedProvider,
  );
  const initialProvider = availableProviderIds.includes(storedProviderId)
    ? storedProvider
    : searchProviders[availableProviderIds[0] ?? "bing"];

  const [query, setQuery] = useState("");
  const [providerOverride, setProviderOverride] = useState(null);
  const [suggestions, setSuggestions] = useState([]);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [providerMenuOpen, setProviderMenuOpen] = useState(false);

  const containerRef = useRef(null);
  const selectedProvider = providerOverride ?? initialProvider;

  useEffect(() => {
    const trimmed = query.trim();
    if (
      !options.showSearchSuggestions ||
      !(selectedProvider?.suggestionUrl || options.suggestionUrl) ||
      trimmed.length === 0
    ) {
      setSuggestions([]);
      setSuggestionsOpen(false);
      setActiveIndex(-1);
      return undefined;
    }

    const abortController = new AbortController();
    const timer = setTimeout(() => {
      fetch(
        `/api/search/searchSuggestion?query=${encodeURIComponent(trimmed)}&providerName=${encodeURIComponent(selectedProvider.name)}`,
        { signal: abortController.signal },
      )
        .then((res) => (res.ok ? res.json() : null))
        .then((payload) => {
          if (Array.isArray(payload) && Array.isArray(payload[1])) {
            const nextList = payload[1].filter((item) => typeof item === "string" && item.trim()).slice(0, 5);
            setSuggestions(nextList);
            setSuggestionsOpen(nextList.length > 0);
            setActiveIndex(-1);
          } else {
            setSuggestions([]);
            setSuggestionsOpen(false);
          }
        })
        .catch(() => {
          // Ignore aborted or failed suggestion requests cleanly
        });
    }, 150);

    return () => {
      clearTimeout(timer);
      abortController.abort();
    };
  }, [selectedProvider, options.showSearchSuggestions, options.suggestionUrl, query]);

  useEffect(() => {
    const handleOutsideClick = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setSuggestionsOpen(false);
        setProviderMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  if (!availableProviderIds.length) {
    return null;
  }

  function doSearch(rawValue) {
    const value = typeof rawValue === "string" ? rawValue.trim() : "";
    if (!value) return;

    const q = encodeURIComponent(value);
    const baseUrl = selectedProvider?.url || options.url;
    if (!baseUrl) return;

    const targetUrl = `${baseUrl}${q}`;
    if (typeof window !== "undefined" && typeof window.__dopameOpenExternal === "function") {
      window.__dopameOpenExternal(targetUrl);
    } else {
      window.open(targetUrl, options.target || "_blank");
    }

    setQuery("");
    setSuggestions([]);
    setSuggestionsOpen(false);
    setActiveIndex(-1);
  }

  const handleSubmit = (event) => {
    event.preventDefault();
    const chosen = activeIndex >= 0 && suggestions[activeIndex] ? suggestions[activeIndex] : query;
    doSearch(chosen);
  };

  const handleKeyDown = (event) => {
    if (event.key === "ArrowDown") {
      if (suggestions.length > 0) {
        event.preventDefault();
        setSuggestionsOpen(true);
        setActiveIndex((prev) => (prev + 1) % suggestions.length);
      }
    } else if (event.key === "ArrowUp") {
      if (suggestions.length > 0) {
        event.preventDefault();
        setSuggestionsOpen(true);
        setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
      }
    } else if (event.key === "Escape") {
      setSuggestionsOpen(false);
      setProviderMenuOpen(false);
      setActiveIndex(-1);
    }
  };

  const onChangeProvider = (provider) => {
    setProviderOverride(provider);
    setProviderMenuOpen(false);
    if (typeof window !== "undefined") {
      localStorage.setItem(localStorageKey, provider.name);
    }
  };

  const ProviderIcon = selectedProvider.icon;

  return (
    <ContainerForm options={options} callback={handleSubmit} additionalClassNames="grow information-widget-search">
      <Raw>
        <div ref={containerRef} className="relative my-3 min-w-[260px] sm:min-w-[320px] z-30">
          <div className="flex items-center w-full h-9 rounded-lg border border-theme-300/60 dark:border-white/15 bg-white/70 dark:bg-theme-900/60 backdrop-blur-md shadow-sm focus-within:ring-2 focus-within:ring-sky-400/60">
            <input
              type="text"
              role="combobox"
              aria-expanded={suggestionsOpen && suggestions.length > 0}
              aria-controls="dopame-search-suggestions"
              aria-autocomplete="list"
              aria-label={t("search.placeholder")}
              placeholder={t("search.placeholder")}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setActiveIndex(-1);
              }}
              onFocus={() => {
                if (suggestions.length > 0) setSuggestionsOpen(true);
              }}
              onKeyDown={handleKeyDown}
              autoCapitalize="off"
              autoCorrect="off"
              autoComplete="off"
              autoFocus={options.focus}
              className="flex-1 min-w-0 h-full px-3 text-xs bg-transparent border-0 text-theme-900 dark:text-white placeholder-theme-600 dark:placeholder-white/75 focus:outline-none focus:ring-0"
            />

            <button
              type="submit"
              aria-label="Submit search"
              title="Search"
              className="h-full px-2.5 inline-flex items-center justify-center text-theme-700 hover:text-theme-900 dark:text-white/80 dark:hover:text-white cursor-pointer focus:outline-none"
            >
              <FiSearch className="w-3.5 h-3.5" aria-hidden="true" />
            </button>

            {availableProviderIds.length > 1 ? (
              <div className="relative h-full border-l border-theme-300/60 dark:border-white/15">
                <button
                  type="button"
                  aria-label={t("search.provider", { name: selectedProvider.name })}
                  aria-haspopup="listbox"
                  aria-expanded={providerMenuOpen}
                  onClick={() => setProviderMenuOpen((prev) => !prev)}
                  className="h-full px-2.5 inline-flex items-center gap-1 rounded-r-lg text-xs font-medium text-theme-800 dark:text-white/90 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer focus:outline-none"
                >
                  <ProviderIcon className="w-3.5 h-3.5" aria-hidden="true" />
                  <FiChevronDown className="w-3 h-3 opacity-70" aria-hidden="true" />
                </button>

                {providerMenuOpen && (
                  <ul
                    role="listbox"
                    aria-label={t("search.select_provider")}
                    className="absolute right-0 mt-1.5 w-36 rounded-lg border border-theme-300/60 dark:border-white/15 bg-white/95 dark:bg-theme-900/95 backdrop-blur-md shadow-xl py-1 z-40"
                  >
                    {availableProviderIds.map((providerId) => {
                      const p = searchProviders[providerId];
                      const IconComp = p.icon;
                      const isSelected = p.name === selectedProvider.name;
                      return (
                        <li key={providerId} role="option" aria-selected={isSelected}>
                          <button
                            type="button"
                            onClick={() => onChangeProvider(p)}
                            className={classNames(
                              "w-full px-3 py-1.5 flex items-center gap-2 text-xs text-left cursor-pointer",
                              isSelected
                                ? "bg-sky-500/20 text-sky-700 dark:text-sky-300 font-semibold"
                                : "text-theme-800 dark:text-theme-100 hover:bg-black/5 dark:hover:bg-white/10",
                            )}
                          >
                            <IconComp className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>{p.name}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            ) : (
              <div className="h-full px-2.5 inline-flex items-center border-l border-theme-300/60 dark:border-white/15 text-theme-700 dark:text-white/80">
                <ProviderIcon className="w-3.5 h-3.5" aria-hidden="true" />
              </div>
            )}
          </div>

          {suggestionsOpen && suggestions.length > 0 && (
            <div
              id="dopame-search-suggestions"
              role="listbox"
              aria-label="Search suggestions"
              className="absolute left-0 right-0 mt-1.5 rounded-lg border border-theme-300/60 dark:border-white/15 bg-white/95 dark:bg-theme-900/95 backdrop-blur-md shadow-xl overflow-hidden z-40"
            >
              <div className="p-1 text-xs text-theme-900 dark:text-white/90">
                {suggestions.map((suggestion, idx) => {
                  const isActive = idx === activeIndex;
                  return (
                    <div
                      key={suggestion}
                      role="option"
                      aria-selected={isActive}
                      onMouseDown={(event) => event.preventDefault()}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => doSearch(suggestion)}
                      className={classNames(
                        "px-2.5 py-1.5 rounded-md cursor-pointer flex items-center gap-2 transition-colors",
                        isActive
                          ? "bg-sky-500/25 text-sky-900 dark:text-white"
                          : "hover:bg-black/5 dark:hover:bg-white/10",
                      )}
                    >
                      <FiSearch className="w-3 h-3 opacity-50 shrink-0" aria-hidden="true" />
                      <span className="truncate">{suggestion}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </Raw>
    </ContainerForm>
  );
}
