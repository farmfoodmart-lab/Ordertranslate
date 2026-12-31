/**
 * @file กระดิ่งแจ้งเตือนข้อผิดพลาด และข้อความสถานะบนแถบบน
 */

export const topbarStatusMessage = document.querySelector("#topbar-status-message");
export const sidebarStatusMessage = document.querySelector("#sidebar-status-message");

export const notificationBells = document.querySelectorAll(".notification-bell");
export const notificationBadges = document.querySelectorAll(".notification-badge");
export const notificationPanels = document.querySelectorAll(".notification-panel");
export const notificationLists = document.querySelectorAll(".notification-list");
export const notificationEmpties = document.querySelectorAll(".notification-empty");
export const notificationClearButtons = document.querySelectorAll(".notification-clear");
export const errorNotifications = [];
export let unreadErrorCount = 0;

// จำรายการแจ้งเตือนข้ามการรีเฟรช/เปิดโปรแกรมใหม่ (แบบระบบบัญชี)
const ALERT_STORAGE_KEY = "order_translator_alerts";
try {
  const saved = JSON.parse(localStorage.getItem(ALERT_STORAGE_KEY));
  errorNotifications.push(...saved.items.map((item) => ({ message: String(item.message), at: new Date(item.at) })));
  unreadErrorCount = Number(saved.unread) || 0;
} catch {
  // ยังไม่เคยบันทึก หรือ localStorage ถูกปิดกั้น
}
function saveNotifications() {
  try {
    localStorage.setItem(ALERT_STORAGE_KEY, JSON.stringify({ items: errorNotifications, unread: unreadErrorCount }));
  } catch {
    // บันทึกไม่ได้ก็ยังแสดงในหน้านี้
  }
}

export function renderNotifications() {
  saveNotifications();
  const hasUnread = unreadErrorCount > 0;
  notificationBadges.forEach((badge) => {
    badge.hidden = !hasUnread;
    badge.textContent = unreadErrorCount > 99 ? "99+" : String(unreadErrorCount);
  });
  notificationBells.forEach((bell) => {
    bell.classList.toggle("has-unread", hasUnread);
    bell.setAttribute(
      "aria-label",
      hasUnread ? `การแจ้งเตือนข้อผิดพลาด ${unreadErrorCount} รายการที่ยังไม่อ่าน` : "การแจ้งเตือนข้อผิดพลาด"
    );
  });
  notificationLists.forEach((list) => {
    list.replaceChildren();
    for (const notification of errorNotifications) {
      const item = document.createElement("li");
      const message = document.createElement("span");
      message.textContent = notification.message;
      const time = document.createElement("span");
      time.className = "notification-time";
      time.textContent = notification.at.toLocaleString("th-TH", {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit"
      });
      item.append(message, time);
      list.append(item);
    }
  });
  notificationEmpties.forEach((empty) => {
    empty.hidden = errorNotifications.length > 0;
  });
  notificationClearButtons.forEach((button) => {
    button.disabled = errorNotifications.length === 0;
  });
}

export function addErrorNotification(message) {
  const text = String(message || "").trim();
  if (!text) return;
  if (errorNotifications[0] && errorNotifications[0].message === text) return;
  errorNotifications.unshift({ message: text, at: new Date() });
  if (errorNotifications.length > 50) errorNotifications.pop();
  unreadErrorCount += 1;
  renderNotifications();
  notificationBells.forEach((bell) => {
    bell.classList.remove("notification-ring");
    void bell.offsetWidth;
    bell.classList.add("notification-ring");
  });
}

export function closeNotificationPanels() {
  notificationPanels.forEach((panel) => {
    panel.hidden = true;
  });
  notificationBells.forEach((bell) => {
    bell.setAttribute("aria-expanded", "false");
  });
}

notificationBells.forEach((bell) => {
  bell.addEventListener("click", () => {
    const panel = bell.closest(".notification-wrap")?.querySelector(".notification-panel");
    if (!panel) return;
    const willOpen = panel.hidden;
    closeNotificationPanels();
    if (willOpen) {
      panel.hidden = false;
      bell.setAttribute("aria-expanded", "true");
      unreadErrorCount = 0;
      renderNotifications();
    }
  });
});

document.addEventListener("click", (event) => {
  if (event.target.closest(".notification-wrap")) return;
  closeNotificationPanels();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeNotificationPanels();
});

notificationClearButtons.forEach((button) => {
  button.addEventListener("click", () => {
    errorNotifications.length = 0;
    unreadErrorCount = 0;
    renderNotifications();
  });
});

renderNotifications();

export function setGlobalStatus(message, isError) {
  if (topbarStatusMessage) {
    topbarStatusMessage.textContent = message;
    if (isError) topbarStatusMessage.dataset.error = "true";
    else delete topbarStatusMessage.dataset.error;
  }
  if (sidebarStatusMessage && message) {
    sidebarStatusMessage.textContent = message;
    sidebarStatusMessage.title = message;
    // สีจุดสถานะแบบระบบบัญชี: busy = เหลือง, ok = เขียว, error = แดง
    sidebarStatusMessage.dataset.state = isError ? "error" : /กำลัง/.test(message) ? "busy" : "ok";
  }
  if (isError) addErrorNotification(message);
}
