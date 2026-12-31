/**
 * @file ตรวจและติดตั้งเวอร์ชันใหม่จาก GitHub (แบบเดียวกับโปรแกรม Procurement)
 * ออกเวอร์ชันใหม่: แก้ APP_VERSION ที่นี่ และ "version" / "notes" ใน version.json ให้ตรงกัน
 * ถ้าเพิ่มหรือย้ายไฟล์ ต้องแก้รายการ "files" ใน version.json ด้วย แล้ว push ขึ้น branch main
 */
import { setGlobalStatus } from "./notifications.js";

export const APP_VERSION = "1.0.10";
const UPDATE_REPO = "farmfoodmart-lab/Ordertranslate";
const UPDATE_BRANCH = "main";
const APP_ENTRY_FILE = "ordertranslate.html";

const checkButton = document.querySelector("#update-version");
const updateDialog = document.querySelector("#update-dialog");
const updateTitle = document.querySelector("#update-title");
const updateSummary = document.querySelector("#update-summary");
const updateApply = document.querySelector("#update-apply");
const updateDismiss = document.querySelector("#update-dismiss");
let pendingRelease = null;

function buildRawUrl(path) {
  return `https://raw.githubusercontent.com/${UPDATE_REPO}/${UPDATE_BRANCH}/`
    + path.split("/").map(encodeURIComponent).join("/");
}

/** เทียบเลขเวอร์ชันแบบ 1.2.3 คืนค่า 1 / 0 / -1 */
export function compareVersions(left, right) {
  const leftParts = String(left).split(".").map((part) => parseInt(part, 10) || 0);
  const rightParts = String(right).split(".").map((part) => parseInt(part, 10) || 0);
  for (let index = 0; index < Math.max(leftParts.length, rightParts.length); index += 1) {
    const difference = (leftParts[index] || 0) - (rightParts[index] || 0);
    if (difference !== 0) return difference > 0 ? 1 : -1;
  }
  return 0;
}

/** ป้องกัน version.json ที่ถูกแก้ไขให้เขียนไฟล์ออกนอกโฟลเดอร์โปรแกรม */
export function isSafePath(path) {
  return typeof path === "string" && path !== "" && !path.startsWith("/")
    && !path.includes("\\") && path.split("/").every((part) => part && part !== "." && part !== "..");
}

async function checkForUpdates() {
  checkButton.disabled = true;
  checkButton.classList.add("checking");
  try {
    const response = await fetch(`${buildRawUrl("version.json")}?t=${Date.now()}`, { cache: "no-store" });
    if (!response.ok) throw new Error(`ไม่พบข้อมูลเวอร์ชันบน GitHub (${response.status})`);
    const release = await response.json();
    if (!release || !release.version) throw new Error("ข้อมูลเวอร์ชันบน GitHub ไม่ถูกต้อง");
    if (compareVersions(release.version, APP_VERSION) <= 0) {
      setGlobalStatus(`คุณใช้เวอร์ชันล่าสุดแล้ว (v${APP_VERSION})`);
      return;
    }
    pendingRelease = release;
    updateTitle.textContent = `มีเวอร์ชันใหม่ v${release.version}`;
    updateSummary.textContent = `เวอร์ชันปัจจุบัน v${APP_VERSION}${release.notes ? ` · ${release.notes}` : ""}`;
    updateDialog.showModal();
    updateApply.focus();
  } catch (error) {
    setGlobalStatus(error instanceof TypeError ? "เชื่อมต่อ GitHub ไม่ได้ กรุณาตรวจสอบอินเทอร์เน็ต" : error.message, true);
  } finally {
    checkButton.disabled = false;
    checkButton.classList.remove("checking");
  }
}

// จำโฟลเดอร์โปรแกรมไว้ใน IndexedDB เพื่อครั้งต่อไปไม่ต้องเลือกใหม่
function withHandleStore(mode, action) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("ordertranslate-updater", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("handles");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const transaction = open.result.transaction("handles", mode);
      const request = action(transaction.objectStore("handles"));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error);
    };
  });
}

async function findAppFolder() {
  let folder = null;
  try { folder = await withHandleStore("readonly", (store) => store.get("app-folder")); } catch { folder = null; }
  if (folder && await folder.requestPermission({ mode: "readwrite" }) === "granted") return folder;
  setGlobalStatus(`เลือกโฟลเดอร์ที่ติดตั้งโปรแกรม (โฟลเดอร์ที่มีไฟล์ ${APP_ENTRY_FILE})`);
  folder = await window.showDirectoryPicker({ id: "ordertranslate-app", mode: "readwrite" });
  try {
    await folder.getFileHandle(APP_ENTRY_FILE);
  } catch {
    throw new Error(`โฟลเดอร์นี้ไม่มีไฟล์ ${APP_ENTRY_FILE} กรุณาเลือกโฟลเดอร์ของโปรแกรม`);
  }
  try { await withHandleStore("readwrite", (store) => store.put(folder, "app-folder")); } catch { /* ไม่จำก็ได้ */ }
  return folder;
}

async function writeFile(folder, path, data) {
  const parts = path.split("/");
  let directory = folder;
  for (const part of parts.slice(0, -1)) directory = await directory.getDirectoryHandle(part, { create: true });
  const writable = await (await directory.getFileHandle(parts[parts.length - 1], { create: true })).createWritable();
  await writable.write(data);
  await writable.close();
}

async function applyUpdate() {
  const release = pendingRelease;
  if (!release) return;
  const files = Array.isArray(release.files) ? release.files : [];
  if (files.length === 0 || !files.every(isSafePath)) {
    setGlobalStatus("รายการไฟล์ในเวอร์ชันใหม่ไม่ถูกต้อง", true);
    return;
  }
  if (!window.showDirectoryPicker) {
    // เบราว์เซอร์นี้เขียนไฟล์ลงเครื่องเองไม่ได้ ให้ดาวน์โหลด ZIP ไปแตกทับแทน
    window.open(`https://github.com/${UPDATE_REPO}/archive/refs/heads/${UPDATE_BRANCH}.zip`, "_blank");
    setGlobalStatus("ดาวน์โหลดไฟล์ ZIP แล้วแตกไฟล์ทับโฟลเดอร์โปรแกรมเดิม");
    updateDialog.close();
    return;
  }
  updateApply.disabled = true;
  updateDismiss.disabled = true;
  updateApply.textContent = "กำลังอัปเดต...";
  try {
    const folder = await findAppFolder();
    // ดาวน์โหลดครบทุกไฟล์ก่อน ถ้าไฟล์ใดล้มเหลวจะไม่เขียนทับอะไรเลย
    const downloads = await Promise.all(files.map(async (path) => {
      const response = await fetch(`${buildRawUrl(path)}?t=${Date.now()}`, { cache: "no-store" });
      if (!response.ok) throw new Error(`ดาวน์โหลดไฟล์ ${path} ไม่สำเร็จ`);
      return { path, data: await response.blob() };
    }));
    for (const file of downloads) await writeFile(folder, file.path, file.data);
    setGlobalStatus(`อัปเดตเป็น v${release.version} แล้ว กำลังเปิดโปรแกรมใหม่...`);
    window.setTimeout(() => window.location.reload(), 1200);
  } catch (error) {
    if (error && error.name === "AbortError") setGlobalStatus("ยกเลิกการอัปเดต");
    else setGlobalStatus(error && error.message ? error.message : "อัปเดตไม่สำเร็จ", true);
    updateApply.disabled = false;
    updateDismiss.disabled = false;
    updateApply.textContent = "อัปเดตเลย";
  }
}

document.querySelectorAll(".app-version").forEach((label) => { label.textContent = `V ${APP_VERSION}`; });
checkButton.disabled = false;
checkButton.title = "ตรวจสอบการอัปเดตเวอร์ชันโปรแกรม";
checkButton.addEventListener("click", checkForUpdates);
updateApply.addEventListener("click", applyUpdate);
updateDismiss.addEventListener("click", () => updateDialog.close());
updateDialog.addEventListener("close", () => { pendingRelease = null; });
