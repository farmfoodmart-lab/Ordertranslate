/**
 * @file ประวัติการซื้อที่เก็บใน IndexedDB (สำรองด้วย localStorage)
 */
import { setGlobalStatus } from "../components/notifications.js";

export const purchaseHistoryStorageKey = "order-translator-purchase-history-v1";
export const purchaseHistoryDbName = "order-translator-db";
export const purchaseHistoryStoreName = "purchaseHistory";
export const purchaseHistoryRecordKey = "records";
export let purchaseHistory = [];

export let purchaseHistoryDbPromise = null;

export function openPurchaseHistoryDb() {
  if (!window.indexedDB) {
    return Promise.reject(new Error("เบราว์เซอร์นี้ไม่รองรับ IndexedDB"));
  }
  if (!purchaseHistoryDbPromise) {
    purchaseHistoryDbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(purchaseHistoryDbName, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore(purchaseHistoryStoreName);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    purchaseHistoryDbPromise.catch(() => {
      purchaseHistoryDbPromise = null;
    });
  }
  return purchaseHistoryDbPromise;
}

export async function idbGetPurchaseHistory() {
  const db = await openPurchaseHistoryDb();
  return new Promise((resolve, reject) => {
    const request = db
      .transaction(purchaseHistoryStoreName)
      .objectStore(purchaseHistoryStoreName)
      .get(purchaseHistoryRecordKey);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function idbPutPurchaseHistory(value) {
  const db = await openPurchaseHistoryDb();
  await new Promise((resolve, reject) => {
    const transaction = db.transaction(purchaseHistoryStoreName, "readwrite");
    transaction.objectStore(purchaseHistoryStoreName).put(value, purchaseHistoryRecordKey);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error("ธุรกรรม IndexedDB ล้มเหลว"));
    transaction.onabort = () => reject(transaction.error || new Error("ธุรกรรม IndexedDB ล้มเหลว"));
  });
}

export async function loadPurchaseHistory() {
  try {
    const saved = await idbGetPurchaseHistory();
    if (Array.isArray(saved)) {
      purchaseHistory = saved;
      try {
        localStorage.removeItem(purchaseHistoryStorageKey);
      } catch {}
      return purchaseHistory;
    }
    const legacy = localStorage.getItem(purchaseHistoryStorageKey);
    if (legacy) {
      const parsed = JSON.parse(legacy);
      purchaseHistory = Array.isArray(parsed) ? parsed : [];
      await idbPutPurchaseHistory(purchaseHistory);
      try {
        localStorage.removeItem(purchaseHistoryStorageKey);
      } catch {}
    }
  } catch (error) {
    try {
      const legacy = localStorage.getItem(purchaseHistoryStorageKey);
      if (legacy) {
        const parsed = JSON.parse(legacy);
        purchaseHistory = Array.isArray(parsed) ? parsed : [];
        return purchaseHistory;
      }
    } catch {}
    setGlobalStatus(`อ่านประวัติการซื้อไม่สำเร็จ: ${error.message}`, true);
  }
  return purchaseHistory;
}

export async function persistPurchaseHistory() {
  try {
    await idbPutPurchaseHistory(purchaseHistory);
    try {
      localStorage.removeItem(purchaseHistoryStorageKey);
    } catch {}
    return true;
  } catch (error) {
    try {
      localStorage.setItem(purchaseHistoryStorageKey, JSON.stringify(purchaseHistory));
      return true;
    } catch {
      setGlobalStatus(`บันทึกประวัติการซื้อไม่สำเร็จ: ${error.message}`, true);
      return false;
    }
  }
}

export async function addPurchaseHistoryRows(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return false;
  const existingIds = new Set(purchaseHistory.map((item) => item && item.id));
  let added = false;
  for (const row of rows) {
    if (!row || existingIds.has(row.id)) continue;
    purchaseHistory.unshift(row);
    existingIds.add(row.id);
    added = true;
  }
  if (!added) return true;
  return persistPurchaseHistory();
}

/** แทนที่ประวัติการซื้อทั้งชุด (โมดูลอื่นกำหนดค่าตัวแปรที่ import มาเองไม่ได้) */
export function setPurchaseHistory(records) {
  purchaseHistory = records;
}
