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

/* ---------- ปุ่มบันทึกรายการใหม่ (แบบระบบบัญชี) ---------- */
function openNewEntry() {
  document.querySelector('.nav-button[data-page="purchase-history-page"]')?.click();
  const card = document.querySelector("#purchase-history-add-card");
  if (!card) return;
  card.open = true;
  card.scrollIntoView({ block: "start" });
  card.querySelector('input[name="customerName"]')?.focus();
}
document.querySelector("#new-entry")?.addEventListener("click", openNewEntry);

/* ---------- กล่องค้นหาเมนูและคำสั่ง (Ctrl/⌘ + K) ---------- */
let palette = null;
let commands = [];
let matches = [];
let highlighted = 0;

/** สร้างจากเมนูที่มองเห็นอยู่ตอนเปิด จึงตรงกับสิทธิ์ Guest / ล็อกอินเสมอ */
function collectCommands() {
  const pages = [...document.querySelectorAll(".nav-button:not([hidden])")].map((button) => ({
    label: button.textContent.trim(),
    group: "เมนู",
    icon: button.querySelector("svg").outerHTML,
    run: () => button.click()
  }));
  const quick = [];
  if (!document.querySelector('.nav-button[data-page="purchase-history-page"]')?.hidden) {
    quick.push({ label: "บันทึกรายการใหม่", keywords: "new เพิ่ม ประวัติการซื้อ", icon: document.querySelector("#new-entry svg").outerHTML, run: openNewEntry });
  }
  quick.push({ label: "สลับโหมดสว่าง/มืด", keywords: "theme dark light ธีม", icon: THEME_ICONS.moon, run: () => window.AppTheme?.toggle() });
  const account = document.querySelector(".logout-btn");
  if (account) quick.push({ label: account.title, keywords: "login logout ออก เข้าสู่ระบบ", icon: account.querySelector("svg").outerHTML, run: () => account.click() });
  return [...quick.map((command) => ({ ...command, group: "คำสั่งด่วน" })), ...pages];
}

function renderCommands(query) {
  const text = query.trim().toLowerCase();
  matches = commands.filter((command) => `${command.label} ${command.group} ${command.keywords || ""}`.toLowerCase().includes(text));
  highlighted = 0;
  const list = palette.querySelector(".command-palette-list");
  if (!matches.length) {
    list.innerHTML = '<li class="command-palette-empty">ไม่พบเมนูที่ค้นหา</li>';
    return;
  }
  let group = "";
  list.innerHTML = matches.map((command, index) => {
    const header = command.group !== group ? `<li class="command-palette-group">${command.group}</li>` : "";
    group = command.group;
    return `${header}<li role="option" data-command-index="${index}">${command.icon}<span>${command.label}</span></li>`;
  }).join("");
  updateHighlight();
}

function updateHighlight() {
  palette.querySelectorAll("[data-command-index]").forEach((item, index) => {
    item.classList.toggle("is-active", index === highlighted);
    item.setAttribute("aria-selected", String(index === highlighted));
    if (index === highlighted) item.scrollIntoView({ block: "nearest" });
  });
}

function runCommand(command) {
  if (!command) return;
  palette.close();
  command.run();
}

function createPalette() {
  palette = document.createElement("dialog");
  palette.className = "command-palette";
  palette.setAttribute("aria-label", "ค้นหาเมนูและคำสั่ง");
  palette.innerHTML = `
    <div class="command-palette-search"><input type="text" placeholder="พิมพ์เพื่อค้นหาเมนูหรือคำสั่ง..." aria-label="ค้นหา" autocomplete="off"><kbd>Esc</kbd></div>
    <ul class="command-palette-list" role="listbox"></ul>
    <div class="command-palette-footer"><span><kbd>↑</kbd><kbd>↓</kbd> เลือก</span><span><kbd>Enter</kbd> เปิด</span><span><kbd>Ctrl K</kbd> เปิด/ปิด</span></div>`;
  document.body.append(palette);
  const input = palette.querySelector("input");
  input.addEventListener("input", () => renderCommands(input.value));
  input.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      highlighted = Math.max(0, Math.min(matches.length - 1, highlighted + step));
      updateHighlight();
    } else if (event.key === "Enter") {
      event.preventDefault();
      runCommand(matches[highlighted]);
    }
  });
  palette.addEventListener("click", (event) => {
    if (event.target === palette) palette.close();
    const item = event.target.closest("[data-command-index]");
    if (item) runCommand(matches[Number(item.dataset.commandIndex)]);
  });
}

function togglePalette() {
  if (!palette) createPalette();
  if (palette.open) {
    palette.close();
    return;
  }
  // มีกล่องโต้ตอบอื่นเปิดอยู่: ไม่เปิดซ้อน
  if (document.querySelector("dialog[open]")) return;
  setMenuDrawerOpen(false);
  commands = collectCommands();
  const input = palette.querySelector("input");
  input.value = "";
  renderCommands("");
  palette.showModal();
  input.focus();
}

document.querySelectorAll("[data-open-palette]").forEach((button) => button.addEventListener("click", togglePalette));
document.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.code === "KeyK") { // code: ใช้ได้แม้แป้นภาษาไทย
    event.preventDefault();
    togglePalette();
  } else if (event.key === "Escape") {
    setMenuDrawerOpen(false);
  }
});

/* ---------- ช่องค้นหาในตาราง: <input data-table-filter="#id-tbody"> ---------- */
document.querySelectorAll("[data-table-filter]").forEach((input) => {
  const body = document.querySelector(input.dataset.tableFilter);
  if (!body) return;
  const apply = () => {
    const text = input.value.trim().toLowerCase();
    for (const row of body.rows) {
      if (row.cells.length > 1) row.hidden = !row.textContent.toLowerCase().includes(text);
    }
  };
  input.addEventListener("input", apply);
  new MutationObserver(apply).observe(body, { childList: true }); // ตารางวาดใหม่ก็ยังกรองอยู่
});
