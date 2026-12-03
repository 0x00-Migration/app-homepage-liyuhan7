import { useContext } from "react";
import { MdDarkMode, MdLightMode, MdToggleOff, MdToggleOn } from "react-icons/md";
import { ThemeContext } from "utils/contexts/theme";

export default function ThemeToggle() {
  const { theme, setTheme } = useContext(ThemeContext);

  if (!theme) {
    return null;
  }

  return (
    <div id="theme" className="rounded-full flex self-end items-center">
      <MdLightMode className="text-theme-800 dark:text-theme-200 w-5 h-5 m-1.5" aria-hidden="true" />
      <button
        type="button"
        aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
        aria-pressed={theme === "dark"}
        onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
        className="inline-flex items-center justify-center rounded-full cursor-pointer focus:outline-none focus:ring-2 focus:ring-theme-500"
      >
        {theme === "dark" ? (
          <MdToggleOn className="text-theme-800 dark:text-theme-200 w-8 h-8" aria-hidden="true" />
        ) : (
          <MdToggleOff className="text-theme-800 dark:text-theme-200 w-8 h-8" aria-hidden="true" />
        )}
      </button>
      <MdDarkMode className="text-theme-800 dark:text-theme-200 w-5 h-5 m-1.5" aria-hidden="true" />
    </div>
  );
}
