(() => {
  const THEME_STORAGE_KEY = "order_translator_theme";
  const rootElement = document.documentElement;
  function readSavedTheme() {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === "light" || saved === "dark") return saved;
    } catch {
      // ignore storage errors
    }
    return null;
  }
  function getSystemTheme() {
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  function applyTheme(theme) {
    rootElement.dataset.theme = theme;
    rootElement.style.colorScheme = theme;
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.content = theme === "dark" ? "#0e1418" : "#f4f6f8";
    document.dispatchEvent(new CustomEvent("app-theme-change", { detail: theme }));
  }
  applyTheme(readSavedTheme() || getSystemTheme());
  window.AppTheme = {
    get() {
      return rootElement.dataset.theme === "dark" ? "dark" : "light";
    },
    toggle() {
      const nextTheme = this.get() === "dark" ? "light" : "dark";
      applyTheme(nextTheme);
      try {
        localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
      } catch {
        // ignore storage errors
      }
      return nextTheme;
    }
  };
})();
