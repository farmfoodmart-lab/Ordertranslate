/**
 * @file ข้อมูลตั้งค่า (ลูกค้า/สินค้า) ที่เก็บใน localStorage
 */
import { setGlobalStatus } from "../components/notifications.js";
import { firebaseErrorDetails } from "./firebase.js";

export const settingsStorageKey = "order-translator-settings-v1";
export const settings = { customers: [], products: [] };

export function loadSettings() {
  try {
    const saved = localStorage.getItem(settingsStorageKey);
    if (saved) {
      const parsed = JSON.parse(saved);
      settings.customers = Array.isArray(parsed.customers) ? parsed.customers : [];
      settings.products = Array.isArray(parsed.products) ? parsed.products : [];
    }
    } catch (error) {
      setGlobalStatus(`อ่านข้อมูลที่บันทึกไว้ไม่สำเร็จ: ${firebaseErrorDetails(error)}`, true);
    }
}

export function persistSettings() {
  try {
    localStorage.setItem(settingsStorageKey, JSON.stringify(settings));
    setGlobalStatus("บันทึกข้อมูลในเบราว์เซอร์เครื่องนี้แล้ว");
    return true;
  } catch (error) {
    setGlobalStatus(`บันทึกข้อมูลไม่สำเร็จ: ${error.message}`, true);
    return false;
  }
}
