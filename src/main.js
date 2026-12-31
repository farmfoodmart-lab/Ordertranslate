/**
 * @file จุดเริ่มต้นแอป: สลับหน้า และโหลดข้อมูลตอนเปิด
 */
import { setMenuDrawerOpen } from "./components/app-shell.js";
import { logOut, trackSignedInUser } from "./core/auth.js";
import { authStateReady } from "./core/firebase.js";
import { loadSettings } from "./core/settings-store.js";
import { loadPurchaseHistory } from "./core/purchase-store.js";
import { loadImportHistory } from "./pages/import-history.js";
import { renderProductOptions, renderSettings, loadCloudCustomers } from "./pages/settings-page.js";
import { renderCustomerOptions } from "./pages/compare-page.js";
import { renderPurchaseHistoryPage } from "./pages/purchase-history-page.js";
import "./pages/import-page.js"; // โมดูลที่มีแค่ตัวรับอีเวนต์ ต้อง import เพื่อให้ทำงาน
import "./components/app-update.js";
import "./components/comparison-requests.js";

document.querySelectorAll(".nav-button").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".page").forEach((page) => {
      page.hidden = page.id !== button.dataset.page;
    });
    document.querySelectorAll(".nav-button, .request-button").forEach((item) => {
      item.removeAttribute("aria-current");
    });
    button.setAttribute("aria-current", "page");
    history.replaceState(null, "", `#${button.dataset.page}`);
    setMenuDrawerOpen(false);
    if (button.dataset.page === "compare-page") renderCustomerOptions();
    if (button.dataset.page === "import-page") loadImportHistory();
    if (button.dataset.page === "purchase-history-page") {
      loadPurchaseHistory().then(() => renderPurchaseHistoryPage());
    }
  });
});

// จำหน้าที่เปิดไว้ (อ่านก่อน trackSignedInUser ซึ่งอาจสลับหน้าและเขียนทับ)
const savedPageId = location.hash.slice(1);
trackSignedInUser();
document.querySelector(".logout-btn")?.addEventListener("click", () => logOut());

loadSettings();
renderSettings();
renderCustomerOptions();
renderProductOptions();
loadCloudCustomers();
// ประวัติไฟล์นำเข้าต้องล็อกอินจึงจะอ่านได้ (Firestore rules) — Guest ไม่ต้องโหลด
// โหลดประวัติไฟล์ (ข้อมูลเล็ก) ให้เสร็จก่อน แล้วค่อยดึงประวัติการซื้อ (ข้อมูลใหญ่) ไม่ให้แย่งกันโหลด
authStateReady.then(async (user) => {
  if (user) { // Guest ใช้ได้หน้าเดียว ไม่ต้องคืนหน้าเดิม
    const importHistoryLoaded = loadImportHistory();
    [...document.querySelectorAll(".nav-button")].find((button) => button.dataset.page === savedPageId)?.click();
    await importHistoryLoaded;
  }
  await loadPurchaseHistory();
  renderPurchaseHistoryPage();
});
