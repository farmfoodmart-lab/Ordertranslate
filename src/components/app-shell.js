/**
 * @file เมนูด้านข้าง (มือถือ) และปุ่มสลับธีม
 */

export const THEME_ICONS = {
  moon: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
  sun: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>'
};

export function updateThemeButtons() {
  const isDark = window.AppTheme && window.AppTheme.get() === "dark";
  const label = isDark ? "เปลี่ยนเป็นโหมดสว่าง" : "เปลี่ยนเป็นโหมดมืด";
  const title = isDark ? "โหมดสว่าง" : "โหมดมืด";
  const iconHtml = isDark ? THEME_ICONS.sun : THEME_ICONS.moon;
  for (const button of [document.querySelector("#theme-toggle"), document.querySelector("#theme-toggle-mobile")]) {
    if (!button) continue;
    button.innerHTML = iconHtml;
    button.setAttribute("aria-pressed", String(isDark));
    button.setAttribute("aria-label", label);
    button.title = title;
  }
}

updateThemeButtons();
for (const button of [document.querySelector("#theme-toggle"), document.querySelector("#theme-toggle-mobile")]) {
  if (button) button.addEventListener("click", () => window.AppTheme && window.AppTheme.toggle());
}
document.addEventListener("app-theme-change", updateThemeButtons);

export const setMenuDrawerOpen = (isOpen) => document.body.classList.toggle("nav-open", isOpen);
document.querySelector("#nav-open")?.addEventListener("click", () => setMenuDrawerOpen(true));
document.querySelector("#nav-close")?.addEventListener("click", () => setMenuDrawerOpen(false));
document.querySelector("#sidebar-backdrop")?.addEventListener("click", () => setMenuDrawerOpen(false));
