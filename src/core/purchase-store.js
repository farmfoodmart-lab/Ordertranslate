/**
 * @file ประวัติการซื้อ เก็บใน Firestore ใต้ผู้ใช้ที่ล็อกอินอยู่: users/{uid}/purchaseHistory/{docId}
 * (1 แถว = 1 document · เขียนเป็นชุดละไม่เกิน 500 รายการ)
 *
 * ข้อมูลเดิมที่เคยเก็บใน IndexedDB/localStorage ของเครื่องนี้ จะถูกอัปโหลดขึ้น Firestore ครั้งเดียว
 * แล้วเก็บสำเนาไว้ใน IndexedDB เป็นข้อมูลสำรอง (ไม่อัปโหลดซ้ำ)
 */
import { setGlobalStatus } from "../components/notifications.js";
import { customerDb, firebaseAuth, authStateReady, firebaseErrorDetails } from "./firebase.js";
import { estimateValueBytes, groupIntoBatches, mapWithConcurrency } from "./firestore-batches.js";

export const purchaseHistoryStorageKey = "order-translator-purchase-history-v1";
export const purchaseHistoryDbName = "order-translator-db";
export const purchaseHistoryStoreName = "purchaseHistory";
export const purchaseHistoryRecordKey = "records";
/** คีย์ใน IndexedDB ที่เก็บสำเนาข้อมูลเดิมหลังย้ายขึ้น Firestore แล้ว */
export const purchaseHistoryMigratedKey = "records-migrated-to-firestore";
export let purchaseHistory = [];

/** id ของแถวที่อยู่ใน Firestore แล้ว (ใช้หาว่าต้องเพิ่ม/ลบอะไรตอนบันทึก) */
let syncedIds = new Set();
/** uid ที่โหลดข้อมูลมาแล้ว — เปิดหน้าซ้ำไม่ต้องอ่าน 89,000 document ใหม่ */
let loadedUid = null;
let loadingPromise = null;

/* ---------- IndexedDB (ใช้เฉพาะย้ายข้อมูลเดิม) ---------- */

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

export async function idbGetPurchaseHistory(key = purchaseHistoryRecordKey) {
  const db = await openPurchaseHistoryDb();
  return new Promise((resolve, reject) => {
    const request = db
      .transaction(purchaseHistoryStoreName)
      .objectStore(purchaseHistoryStoreName)
      .get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** ย้ายข้อมูลจากคีย์เดิมไปคีย์สำรอง ในธุรกรรมเดียว เพื่อไม่ให้อัปโหลดซ้ำ */
async function idbMarkMigrated(records) {
  const db = await openPurchaseHistoryDb();
  await new Promise((resolve, reject) => {
    const transaction = db.transaction(purchaseHistoryStoreName, "readwrite");
    const store = transaction.objectStore(purchaseHistoryStoreName);
    store.put(records, purchaseHistoryMigratedKey);
    store.delete(purchaseHistoryRecordKey);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error("ธุรกรรม IndexedDB ล้มเหลว"));
    transaction.onabort = () => reject(transaction.error || new Error("ธุรกรรม IndexedDB ล้มเหลว"));
  });
}

/** อ่านข้อมูลเดิมของเครื่องนี้ที่ยังไม่ได้ย้าย (IndexedDB ก่อน แล้วค่อย localStorage รุ่นเก่า) */
async function readLegacyLocalRecords() {
  const records = [];
  try {
    const saved = await idbGetPurchaseHistory();
    if (Array.isArray(saved)) records.push(...saved);
  } catch {}
  try {
    const legacy = localStorage.getItem(purchaseHistoryStorageKey);
    if (legacy) {
      const parsed = JSON.parse(legacy);
      if (Array.isArray(parsed)) records.push(...parsed);
    }
  } catch {}
  return records.filter((row) => row && row.id !== undefined && row.id !== null && row.id !== "");
}

/* ---------- Firestore ---------- */

/** hash 53 บิต (cyrb53) */
function hash53(text, seed) {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

/**
 * id ของแถวมีชื่อสินค้าอยู่ด้วย (อาจมี "/" หรือยาวเกิน) จึงใช้ค่า hash เป็นชื่อ document
 * ส่วน id จริงเก็บไว้ในฟิลด์ id
 */
export function purchaseDocId(rowId) {
  const text = String(rowId);
  return `p${hash53(text, 1).toString(36)}${hash53(text, 2).toString(36)}`;
}

/** Firestore ไม่รับค่า undefined */
function toFirestoreData(row) {
  const data = {};
  for (const [key, value] of Object.entries(row)) {
    if (value !== undefined) data[key] = value;
  }
  return data;
}

async function requireSignedInUser() {
  await authStateReady;
  const user = firebaseAuth && firebaseAuth.currentUser;
  if (!customerDb || !user) return null;
  return user;
}

function purchaseCollection(uid) {
  return customerDb.collection("users").doc(uid).collection("purchaseHistory");
}

/** ชื่อ document ขึ้นต้น "p" ตามด้วย base36 จึงแบ่งช่วงอ่านตามตัวอักษรที่สองได้ 38 ช่วง (ครอบคลุมทุก id) */
const READ_RANGES = (() => {
  const digits = "0123456789abcdefghijklmnopqrstuvwxyz";
  const ranges = [{ end: "p0" }];
  for (let index = 0; index < digits.length; index += 1) {
    ranges.push({ start: `p${digits[index]}`, end: index + 1 < digits.length ? `p${digits[index + 1]}` : "p{" });
  }
  ranges.push({ start: "p{" });
  return ranges;
})();
const READ_PAGE_SIZE = 5000;
const READ_CONCURRENCY = 6;
const WRITE_CONCURRENCY = 4;

/** อ่านหนึ่งช่วง id เป็นหน้า ๆ ละ 5,000 รายการ */
async function fetchRange(uid, range, onRows) {
  const idPath = firebase.firestore.FieldPath.documentId();
  const rows = [];
  let lastDocument = null;
  for (;;) {
    let query = purchaseCollection(uid).orderBy(idPath);
    if (range.start !== undefined) query = query.where(idPath, ">=", range.start);
    if (range.end !== undefined) query = query.where(idPath, "<", range.end);
    query = query.limit(READ_PAGE_SIZE);
    if (lastDocument) query = query.startAfter(lastDocument);
    const snapshot = await query.get();
    for (const document of snapshot.docs) {
      const data = document.data();
      if (data && data.id !== undefined) rows.push(data);
    }
    onRows(snapshot.size);
    if (snapshot.size < READ_PAGE_SIZE) break;
    lastDocument = snapshot.docs[snapshot.docs.length - 1];
  }
  return rows;
}

/** อ่านทุก document โดยแบ่งช่วง id แล้วอ่านพร้อมกันหลายช่วง (เร็วกว่าอ่านทีละหน้าต่อเนื่อง) */
async function fetchAllCloudRows(uid) {
  let total = 0;
  const parts = await mapWithConcurrency(READ_RANGES, READ_CONCURRENCY, (range) =>
    fetchRange(uid, range, (count) => {
      total += count;
      if (count > 0) setGlobalStatus(`กำลังโหลดประวัติการซื้อ ${total.toLocaleString("th-TH")} รายการ...`);
    })
  );
  return parts.flat();
}

/** เขียน/ลบ document เป็นชุด ชุดละไม่เกิน 500 รายการ · เขียนพร้อมกันหลายชุด · อัปเดต syncedIds ทีละชุดที่สำเร็จ */
async function commitChanges(uid, rowsToSet, idsToDelete, label) {
  const collection = purchaseCollection(uid);
  const operations = [
    ...rowsToSet.map((row) => ({ type: "set", row })),
    ...idsToDelete.map((id) => ({ type: "delete", id }))
  ];
  if (operations.length === 0) return;
  const batches = groupIntoBatches(operations, (operation) =>
    operation.type === "set" ? estimateValueBytes(operation.row) + 256 : 256
  );
  let done = 0;
  await mapWithConcurrency(batches, WRITE_CONCURRENCY, async (batchOperations) => {
    const batch = customerDb.batch();
    for (const operation of batchOperations) {
      if (operation.type === "set") {
        batch.set(collection.doc(purchaseDocId(operation.row.id)), toFirestoreData(operation.row));
      } else {
        batch.delete(collection.doc(purchaseDocId(operation.id)));
      }
    }
    await batch.commit();
    for (const operation of batchOperations) {
      if (operation.type === "set") syncedIds.add(operation.row.id);
      else syncedIds.delete(operation.id);
    }
    done += batchOperations.length;
    if (operations.length > 500) {
      setGlobalStatus(`${label} ${done.toLocaleString("th-TH")}/${operations.length.toLocaleString("th-TH")} รายการ...`);
    }
  });
}

/** อัปโหลดข้อมูลเดิมในเครื่องนี้ขึ้น Firestore ครั้งเดียว (ข้ามแถวที่มีอยู่แล้ว) */
async function migrateLocalRecords(uid) {
  const localRecords = await readLegacyLocalRecords();
  if (localRecords.length === 0) return;
  const seen = new Set(syncedIds);
  const toUpload = [];
  for (const row of localRecords) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    toUpload.push(row);
  }
  await commitChanges(uid, toUpload, [], "กำลังย้ายประวัติการซื้อเดิมขึ้น Firestore");
  purchaseHistory.push(...toUpload);
  try {
    await idbMarkMigrated(localRecords);
  } catch {}
  try {
    localStorage.removeItem(purchaseHistoryStorageKey);
  } catch {}
  if (toUpload.length > 0) {
    setGlobalStatus(`ย้ายประวัติการซื้อเดิม ${toUpload.length.toLocaleString("th-TH")} รายการขึ้น Firestore แล้ว`);
  }
}

async function loadFromFirestore(force) {
  const user = await requireSignedInUser();
  if (!user) {
    // Guest / ออฟไลน์: ไม่มีที่เก็บบนคลาวด์
    purchaseHistory = [];
    syncedIds = new Set();
    loadedUid = null;
    return purchaseHistory;
  }
  if (!force && loadedUid === user.uid) return purchaseHistory;
  const rows = await fetchAllCloudRows(user.uid);
  purchaseHistory = rows;
  syncedIds = new Set(rows.map((row) => row.id));
  loadedUid = user.uid;
  if (rows.length > 0) setGlobalStatus(`โหลดประวัติการซื้อแล้ว ${rows.length.toLocaleString("th-TH")} รายการ`);
  await migrateLocalRecords(user.uid);
  return purchaseHistory;
}

/** โหลดประวัติการซื้อจาก Firestore (โหลดครั้งเดียวต่อผู้ใช้ · force = อ่านใหม่) */
export async function loadPurchaseHistory({ force = false } = {}) {
  if (!loadingPromise) {
    loadingPromise = loadFromFirestore(force)
      .catch((error) => {
        setGlobalStatus(`อ่านประวัติการซื้อไม่สำเร็จ: ${firebaseErrorDetails(error)}`, true);
        return purchaseHistory;
      })
      .finally(() => {
        loadingPromise = null;
      });
  }
  return loadingPromise;
}

/**
 * บันทึก purchaseHistory ปัจจุบันลง Firestore: เพิ่มแถวใหม่ และลบแถวที่หายไป เทียบกับที่อยู่บนคลาวด์
 * คืนค่า false ถ้าบันทึกไม่สำเร็จ (ผู้เรียกจะย้อนข้อมูลในหน้าจอกลับ)
 */
export async function persistPurchaseHistory() {
  try {
    if (loadingPromise) await loadingPromise;
    const user = await requireSignedInUser();
    if (!user) throw new Error("ต้องเข้าสู่ระบบก่อนจึงจะบันทึกประวัติการซื้อได้");
    if (loadedUid !== user.uid) {
      throw new Error("ยังโหลดประวัติการซื้อของผู้ใช้นี้ไม่เสร็จ กรุณาลองใหม่");
    }
    const currentIds = new Set();
    const rowsToSet = [];
    for (const row of purchaseHistory) {
      if (!row) continue;
      currentIds.add(row.id);
      if (!syncedIds.has(row.id)) rowsToSet.push(row);
    }
    const idsToDelete = [...syncedIds].filter((id) => !currentIds.has(id));
    await commitChanges(user.uid, rowsToSet, idsToDelete, "กำลังบันทึกประวัติการซื้อ");
    return true;
  } catch (error) {
    setGlobalStatus(`บันทึกประวัติการซื้อไม่สำเร็จ: ${firebaseErrorDetails(error)}`, true);
    return false;
  }
}

export async function addPurchaseHistoryRows(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return false;
  await loadPurchaseHistory();
  const existingIds = new Set(purchaseHistory.map((item) => item && item.id));
  const addedIds = new Set();
  for (const row of rows) {
    if (!row || existingIds.has(row.id)) continue;
    purchaseHistory.unshift(row);
    existingIds.add(row.id);
    addedIds.add(row.id);
  }
  if (addedIds.size === 0) return true;
  const saved = await persistPurchaseHistory();
  // บันทึกไม่สำเร็จ: เอาแถวที่ยังไม่ขึ้นคลาวด์ออก ไม่ให้การกดบันทึกซ้ำเข้าใจว่าบันทึกแล้ว
  if (!saved) purchaseHistory = purchaseHistory.filter((row) => !addedIds.has(row.id) || syncedIds.has(row.id));
  return saved;
}

/** แทนที่ประวัติการซื้อทั้งชุด (โมดูลอื่นกำหนดค่าตัวแปรที่ import มาเองไม่ได้) */
export function setPurchaseHistory(records) {
  purchaseHistory = records;
}
