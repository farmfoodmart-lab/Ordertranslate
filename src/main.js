/**
 * @file จุดเริ่มต้นแอป: สลับหน้า และโหลดข้อมูลตอนเปิด
 */
import { setMenuDrawerOpen } from "./components/app-shell.js";
import { loadSettings } from "./core/settings-store.js";
import { loadPurchaseHistory } from "./core/purchase-store.js";
import { loadImportHistory } from "./pages/import-history.js";
import { renderProductOptions, renderSettings, loadCloudCustomers } from "./pages/settings-page.js";
import { renderCustomerOptions } from "./pages/compare-page.js";
import { renderPurchaseHistoryPage } from "./pages/purchase-history-page.js";
import "./pages/import-page.js"; // โมดูลที่มีแค่ตัวรับอีเวนต์ ต้อง import เพื่อให้ทำงาน
import "./components/app-update.js";

document.querySelectorAll(".nav-button").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".page").forEach((page) => {
      page.hidden = page.id !== button.dataset.page;
    });
    document.querySelectorAll(".nav-button").forEach((item) => {
      item.removeAttribute("aria-current");
    });
    button.setAttribute("aria-current", "page");
    setMenuDrawerOpen(false);
    if (button.dataset.page === "compare-page") renderCustomerOptions();
    if (button.dataset.page === "import-page") loadImportHistory();
    if (button.dataset.page === "purchase-history-page") {
      loadPurchaseHistory().then(() => renderPurchaseHistoryPage());
    }
  });
});

loadSettings();
renderSettings();
renderCustomerOptions();
renderProductOptions();
loadPurchaseHistory().then(() => renderPurchaseHistoryPage());
loadCloudCustomers();
loadImportHistory();
