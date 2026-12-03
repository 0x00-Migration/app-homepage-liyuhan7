import { useMemo, useState } from "react";

import {
  LOCAL_ICON_OPTIONS,
  WIDGET_PRESETS,
  addBookmarkToYaml,
  parseAppearanceSettings,
  parseBookmarksList,
  parseServicesList,
  removeBookmarkFromYaml,
  removeServiceFromYaml,
  updateSettingsInYaml,
  upsertServiceInYaml,
} from "./configHelpers";

export default function QuickManagePanel({ files, assets, busy, onSaveYaml, onError }) {
  const [section, setSection] = useState("services");

  const servicesInfo = useMemo(() => parseServicesList(files["services.yaml"] || ""), [files]);
  const bookmarksInfo = useMemo(() => parseBookmarksList(files["bookmarks.yaml"] || ""), [files]);
  const initialAppearance = useMemo(() => parseAppearanceSettings(files["settings.yaml"] || ""), [files]);

  // Service form state
  const [svcGroup, setSvcGroup] = useState("Dopame & Docs");
  const [svcName, setSvcName] = useState("");
  const [svcHref, setSvcHref] = useState("");
  const [svcDesc, setSvcDesc] = useState("");
  const [svcIcon, setSvcIcon] = useState("/icons/homepage.svg");
  const [svcMonitor, setSvcMonitor] = useState(true);
  const [svcPreset, setSvcPreset] = useState("none");
  const [svcWidgetUrl, setSvcWidgetUrl] = useState("");
  const [svcDockerServer, setSvcDockerServer] = useState("my-docker");
  const [svcDockerContainer, setSvcDockerContainer] = useState("");

  // Bookmark form state
  const [bmGroup, setBmGroup] = useState("Community & Docs");
  const [bmName, setBmName] = useState("");
  const [bmHref, setBmHref] = useState("");
  const [bmAbbr, setBmAbbr] = useState("");
  const [bmDesc, setBmDesc] = useState("");

  // Appearance form state
  const [appTitle, setAppTitle] = useState(initialAppearance.title);
  const [appHeaderStyle, setAppHeaderStyle] = useState(initialAppearance.headerStyle);
  const [appCardBlur, setAppCardBlur] = useState(initialAppearance.cardBlur);
  const [appBlockStyle, setAppBlockStyle] = useState(initialAppearance.blockStyle);
  const [appWallpaper, setAppWallpaper] = useState(initialAppearance.backgroundImage);

  const iconChoices = useMemo(
    () => [...(assets?.icons || []).map((a) => a.url), ...LOCAL_ICON_OPTIONS],
    [assets?.icons],
  );
  const wallpaperChoices = useMemo(
    () => ["/images/backdrop.jpg", ...(assets?.images || []).map((a) => a.url)],
    [assets?.images],
  );

  const handlePresetChange = (nextPresetId) => {
    setSvcPreset(nextPresetId);
    const preset = WIDGET_PRESETS.find((p) => p.id === nextPresetId);
    if (preset?.defaultUrl) {
      setSvcWidgetUrl(preset.defaultUrl);
    } else {
      setSvcWidgetUrl("");
    }
  };

  const handleAddService = async (event) => {
    event.preventDefault();
    const preset = WIDGET_PRESETS.find((p) => p.id === svcPreset);
    let widget;
    if (preset?.buildWidget) {
      widget = preset.buildWidget(svcWidgetUrl || svcHref, {
        server: svcDockerServer,
        container: svcDockerContainer,
      });
    }

    const res = upsertServiceInYaml(files["services.yaml"] || "", {
      group: svcGroup,
      name: svcName,
      href: svcHref,
      description: svcDesc,
      icon: svcIcon,
      siteMonitor: svcMonitor && svcHref.trim() ? svcHref.trim() : "",
      ...(svcPreset === "docker"
        ? { server: svcDockerServer, container: svcDockerContainer }
        : {}),
      ...(widget ? { widget } : {}),
    });

    if (res.error) {
      onError(res.error);
      return;
    }
    const ok = await onSaveYaml("services.yaml", res.yaml, `Saved service "${svcName.trim()}"`);
    if (ok) {
      setSvcName("");
      setSvcHref("");
      setSvcDesc("");
      setSvcPreset("none");
      setSvcWidgetUrl("");
    }
  };

  const handleDeleteService = async (group, name) => {
    const res = removeServiceFromYaml(files["services.yaml"] || "", { group, name });
    if (res.error) {
      onError(res.error);
      return;
    }
    await onSaveYaml("services.yaml", res.yaml, `Removed service "${name}"`);
  };

  const handleAddBookmark = async (event) => {
    event.preventDefault();
    const res = addBookmarkToYaml(files["bookmarks.yaml"] || "", {
      group: bmGroup,
      name: bmName,
      href: bmHref,
      abbr: bmAbbr,
      description: bmDesc,
    });
    if (res.error) {
      onError(res.error);
      return;
    }
    const ok = await onSaveYaml("bookmarks.yaml", res.yaml, `Added bookmark "${bmName.trim()}"`);
    if (ok) {
      setBmName("");
      setBmHref("");
      setBmAbbr("");
      setBmDesc("");
    }
  };

  const handleDeleteBookmark = async (group, name) => {
    const res = removeBookmarkFromYaml(files["bookmarks.yaml"] || "", { group, name });
    if (res.error) {
      onError(res.error);
      return;
    }
    await onSaveYaml("bookmarks.yaml", res.yaml, `Removed bookmark "${name}"`);
  };

  const handleSaveAppearance = async (event) => {
    event.preventDefault();
    const res = updateSettingsInYaml(files["settings.yaml"] || "", {
      title: appTitle,
      headerStyle: appHeaderStyle,
      cardBlur: appCardBlur,
      blockStyle: appBlockStyle,
      backgroundImage: appWallpaper,
    });
    if (res.error) {
      onError(res.error);
      return;
    }
    await onSaveYaml("settings.yaml", res.yaml, "Updated appearance settings");
  };

  const inputClass =
    "w-full rounded-md border border-theme-300 dark:border-white/15 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-theme-900 dark:text-theme-100 focus:outline-none focus:ring-2 focus:ring-sky-400/60";

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-1.5">
        {[
          { id: "services", label: `Services (${servicesInfo.items.length})` },
          { id: "bookmarks", label: `Bookmarks (${bookmarksInfo.items.length})` },
          { id: "appearance", label: "Appearance" },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSection(item.id)}
            className={`rounded-full px-3 py-1 text-xs font-medium border transition-colors cursor-pointer ${
              section === item.id
                ? "border-sky-400/60 bg-sky-500/15 text-sky-600 dark:text-sky-300"
                : "border-theme-300 dark:border-white/15 text-theme-600 dark:text-theme-400 hover:bg-theme-100 dark:hover:bg-white/10"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {section === "services" && (
        <div className="flex flex-col gap-3">
          <form
            onSubmit={handleAddService}
            className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 rounded-lg border border-theme-200 dark:border-white/10 bg-theme-50/70 dark:bg-white/5 p-3"
          >
            <div>
              <label htmlFor="qm-svc-group" className="block text-[11px] font-medium mb-1">
                Group
              </label>
              <input
                id="qm-svc-group"
                list="qm-service-groups"
                value={svcGroup}
                onChange={(e) => setSvcGroup(e.target.value)}
                disabled={busy}
                className={inputClass}
              />
              <datalist id="qm-service-groups">
                {servicesInfo.groups.map((g) => (
                  <option key={g} value={g} />
                ))}
              </datalist>
            </div>

            <div>
              <label htmlFor="qm-svc-name" className="block text-[11px] font-medium mb-1">
                Service Name *
              </label>
              <input
                id="qm-svc-name"
                placeholder="e.g. Jellyfin"
                value={svcName}
                onChange={(e) => setSvcName(e.target.value)}
                disabled={busy}
                required
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="qm-svc-href" className="block text-[11px] font-medium mb-1">
                URL (href)
              </label>
              <input
                id="qm-svc-href"
                placeholder="https://example.org"
                value={svcHref}
                onChange={(e) => setSvcHref(e.target.value)}
                disabled={busy}
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="qm-svc-icon" className="block text-[11px] font-medium mb-1">
                Icon
              </label>
              <input
                id="qm-svc-icon"
                list="qm-icon-choices"
                placeholder="/icons/homepage.svg or jellyfin.svg"
                value={svcIcon}
                onChange={(e) => setSvcIcon(e.target.value)}
                disabled={busy}
                className={inputClass}
              />
              <datalist id="qm-icon-choices">
                {iconChoices.map((icon) => (
                  <option key={icon} value={icon} />
                ))}
              </datalist>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="qm-svc-desc" className="block text-[11px] font-medium mb-1">
                Description
              </label>
              <input
                id="qm-svc-desc"
                placeholder="Short service summary"
                value={svcDesc}
                onChange={(e) => setSvcDesc(e.target.value)}
                disabled={busy}
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="qm-svc-preset" className="block text-[11px] font-medium mb-1">
                Widget Preset
              </label>
              <select
                id="qm-svc-preset"
                value={svcPreset}
                onChange={(e) => handlePresetChange(e.target.value)}
                disabled={busy}
                className={inputClass}
              >
                {WIDGET_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            {svcPreset !== "none" && svcPreset !== "calendar" && svcPreset !== "docker" && (
              <div>
                <label htmlFor="qm-svc-wurl" className="block text-[11px] font-medium mb-1">
                  Widget API / Feed URL
                </label>
                <input
                  id="qm-svc-wurl"
                  placeholder="https://..."
                  value={svcWidgetUrl}
                  onChange={(e) => setSvcWidgetUrl(e.target.value)}
                  disabled={busy}
                  className={inputClass}
                />
              </div>
            )}

            {svcPreset === "docker" && (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="qm-svc-dserver" className="block text-[11px] font-medium mb-1">
                    Docker Server
                  </label>
                  <input
                    id="qm-svc-dserver"
                    value={svcDockerServer}
                    onChange={(e) => setSvcDockerServer(e.target.value)}
                    disabled={busy}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label htmlFor="qm-svc-dcontainer" className="block text-[11px] font-medium mb-1">
                    Container Name
                  </label>
                  <input
                    id="qm-svc-dcontainer"
                    placeholder="nginx"
                    value={svcDockerContainer}
                    onChange={(e) => setSvcDockerContainer(e.target.value)}
                    disabled={busy}
                    className={inputClass}
                  />
                </div>
              </div>
            )}

            <div className="sm:col-span-2 flex items-center justify-between pt-1">
              <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={svcMonitor}
                  onChange={(e) => setSvcMonitor(e.target.checked)}
                  disabled={busy}
                />
                <span>Enable live siteMonitor latency badge</span>
              </label>
              <button
                type="submit"
                disabled={busy}
                className="rounded-md px-3 py-1.5 text-xs font-medium bg-sky-600 text-white hover:bg-sky-500 disabled:opacity-50 cursor-pointer"
              >
                Add / Update Service
              </button>
            </div>
          </form>

          <div className="flex flex-col gap-1.5 max-h-48 overflow-y-auto">
            {servicesInfo.items.map((item) => (
              <div
                key={`${item.group}::${item.name}`}
                className="flex items-center justify-between gap-2 rounded-md border border-theme-200 dark:border-white/10 bg-theme-50/60 dark:bg-white/5 px-3 py-1.5 text-xs"
              >
                <div className="min-w-0 flex items-center gap-2">
                  <span className="rounded px-1.5 py-0.5 text-[10px] bg-theme-200/80 dark:bg-white/10 shrink-0">
                    {item.group}
                  </span>
                  <span className="font-medium truncate">{item.name}</span>
                  {item.widgetType && (
                    <span className="rounded px-1.5 py-0.5 text-[10px] bg-sky-500/20 text-sky-700 dark:text-sky-300 shrink-0">
                      {item.widgetType}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleDeleteService(item.group, item.name)}
                  className="rounded px-2 py-0.5 text-[11px] border border-rose-400/40 text-rose-600 dark:text-rose-300 hover:bg-rose-500/15 cursor-pointer shrink-0"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {section === "bookmarks" && (
        <div className="flex flex-col gap-3">
          <form
            onSubmit={handleAddBookmark}
            className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 rounded-lg border border-theme-200 dark:border-white/10 bg-theme-50/70 dark:bg-white/5 p-3"
          >
            <div>
              <label htmlFor="qm-bm-group" className="block text-[11px] font-medium mb-1">
                Group
              </label>
              <input
                id="qm-bm-group"
                list="qm-bm-groups"
                value={bmGroup}
                onChange={(e) => setBmGroup(e.target.value)}
                disabled={busy}
                className={inputClass}
              />
              <datalist id="qm-bm-groups">
                {bookmarksInfo.groups.map((g) => (
                  <option key={g} value={g} />
                ))}
              </datalist>
            </div>

            <div>
              <label htmlFor="qm-bm-name" className="block text-[11px] font-medium mb-1">
                Bookmark Name *
              </label>
              <input
                id="qm-bm-name"
                placeholder="e.g. GitHub"
                value={bmName}
                onChange={(e) => setBmName(e.target.value)}
                disabled={busy}
                required
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="qm-bm-href" className="block text-[11px] font-medium mb-1">
                URL (href) *
              </label>
              <input
                id="qm-bm-href"
                placeholder="https://github.com"
                value={bmHref}
                onChange={(e) => setBmHref(e.target.value)}
                disabled={busy}
                required
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="qm-bm-abbr" className="block text-[11px] font-medium mb-1">
                Abbreviation (optional)
              </label>
              <input
                id="qm-bm-abbr"
                placeholder="GH"
                value={bmAbbr}
                onChange={(e) => setBmAbbr(e.target.value)}
                disabled={busy}
                className={inputClass}
              />
            </div>

            <div className="sm:col-span-2 flex items-end gap-2">
              <div className="flex-1">
                <label htmlFor="qm-bm-desc" className="block text-[11px] font-medium mb-1">
                  Description (optional)
                </label>
                <input
                  id="qm-bm-desc"
                  placeholder="Short note"
                  value={bmDesc}
                  onChange={(e) => setBmDesc(e.target.value)}
                  disabled={busy}
                  className={inputClass}
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="rounded-md px-3 py-1.5 text-xs font-medium bg-sky-600 text-white hover:bg-sky-500 disabled:opacity-50 cursor-pointer shrink-0"
              >
                Add Bookmark
              </button>
            </div>
          </form>

          <div className="flex flex-col gap-1.5 max-h-52 overflow-y-auto">
            {bookmarksInfo.items.map((item) => (
              <div
                key={`${item.group}::${item.name}`}
                className="flex items-center justify-between gap-2 rounded-md border border-theme-200 dark:border-white/10 bg-theme-50/60 dark:bg-white/5 px-3 py-1.5 text-xs"
              >
                <div className="min-w-0 flex items-center gap-2">
                  <span className="rounded px-1.5 py-0.5 text-[10px] bg-theme-200/80 dark:bg-white/10 shrink-0">
                    {item.group}
                  </span>
                  <span className="font-mono text-[11px] opacity-70">{item.abbr}</span>
                  <span className="font-medium truncate">{item.name}</span>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleDeleteBookmark(item.group, item.name)}
                  className="rounded px-2 py-0.5 text-[11px] border border-rose-400/40 text-rose-600 dark:text-rose-300 hover:bg-rose-500/15 cursor-pointer shrink-0"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {section === "appearance" && (
        <form
          onSubmit={handleSaveAppearance}
          className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 rounded-lg border border-theme-200 dark:border-white/10 bg-theme-50/70 dark:bg-white/5 p-3"
        >
          <div>
            <label htmlFor="qm-app-title" className="block text-[11px] font-medium mb-1">
              Dashboard Title
            </label>
            <input
              id="qm-app-title"
              value={appTitle}
              onChange={(e) => setAppTitle(e.target.value)}
              disabled={busy}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="qm-app-header" className="block text-[11px] font-medium mb-1">
              Header Style
            </label>
            <select
              id="qm-app-header"
              value={appHeaderStyle}
              onChange={(e) => setAppHeaderStyle(e.target.value)}
              disabled={busy}
              className={inputClass}
            >
              <option value="boxedWidgets">boxedWidgets (Frosted Boxes)</option>
              <option value="boxed">boxed (Unified Bar)</option>
              <option value="underlined">underlined (Classic)</option>
              <option value="clean">clean (Minimal)</option>
            </select>
          </div>

          <div>
            <label htmlFor="qm-app-blur" className="block text-[11px] font-medium mb-1">
              Card Blur
            </label>
            <select
              id="qm-app-blur"
              value={appCardBlur}
              onChange={(e) => setAppCardBlur(e.target.value)}
              disabled={busy}
              className={inputClass}
            >
              <option value="">None</option>
              <option value="sm">sm</option>
              <option value="md">md</option>
              <option value="lg">lg</option>
              <option value="xl">xl</option>
            </select>
          </div>

          <div>
            <label htmlFor="qm-app-block" className="block text-[11px] font-medium mb-1">
              Metric Block Style
            </label>
            <select
              id="qm-app-block"
              value={appBlockStyle}
              onChange={(e) => setAppBlockStyle(e.target.value)}
              disabled={busy}
              className={inputClass}
            >
              <option value="refined">refined (Tabular Compact)</option>
              <option value="default">default (Classic)</option>
            </select>
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="qm-app-bg" className="block text-[11px] font-medium mb-1">
              Wallpaper Image URL
            </label>
            <input
              id="qm-app-bg"
              list="qm-wallpaper-choices"
              placeholder="/images/backdrop.jpg or /api/dopame/assets/images/..."
              value={appWallpaper}
              onChange={(e) => setAppWallpaper(e.target.value)}
              disabled={busy}
              className={inputClass}
            />
            <datalist id="qm-wallpaper-choices">
              {wallpaperChoices.map((bg) => (
                <option key={bg} value={bg} />
              ))}
            </datalist>
          </div>

          <div className="sm:col-span-2 flex items-center justify-between pt-1">
            <span className="text-[11px] text-theme-500 dark:text-theme-400">
              Tip: Use the bottom-left palette &amp; bottom-right theme switch for instant dark/light &amp; 22-color changes.
            </span>
            <button
              type="submit"
              disabled={busy}
              className="rounded-md px-3.5 py-1.5 text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-500 disabled:opacity-50 cursor-pointer shrink-0"
            >
              Apply Appearance
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
