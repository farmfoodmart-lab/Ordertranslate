/**
 * @file ตารางประวัติไฟล์นำเข้า และกล่องยืนยันลบไฟล์พร้อมข้อมูลที่เชื่อมโยง
 */
import { setGlobalStatus } from "../components/notifications.js";
import { customerDb, firebaseAuth, authStateReady, firebaseInitError, firebaseErrorDetails } from "../core/firebase.js";
import { estimateValueBytes, groupIntoBatches } from "../core/firestore-batches.js";
import { settings, persistSettings } from "../core/settings-store.js";
import { purchaseHistory, persistPurchaseHistory, setPurchaseHistory } from "../core/purchase-store.js";
import { customerUsageStorageKey, getCustomerUsageCounts, customerNameKey } from "../order/customers.js";
import { renderProductOptions, renderSettings } from "./settings-page.js";
import { renderCustomerOptions } from "./compare-page.js";
import { renderPurchaseHistoryPage } from "./purchase-history-page.js";

export const importHistoryBody = document.querySelector("#import-history-body");

export function renderImportHistory(documents) {
  importHistoryBody.replaceChildren();
  if (documents.length === 0) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.className = "empty-row";
    cell.colSpan = 4;
    cell.textContent = "ยังไม่มีประวัติไฟล์นำเข้า";
    row.append(cell);
    importHistoryBody.append(row);
    return;
  }

  for (const historyDocument of documents) {
    const record = historyDocument.data();
    const row = document.createElement("tr");
    const fileNameCell = document.createElement("td");
    fileNameCell.textContent = String(record.fileName ?? "ไม่ทราบชื่อไฟล์");
    row.append(fileNameCell);

    const typeCell = document.createElement("td");
    typeCell.textContent = record.fileType === "customers"
      ? "ชื่อลูกค้า"
      : record.fileType === "purchase-history"
        ? "ประวัติการซื้อขาย"
        : "สินค้า";
    row.append(typeCell);

    const dateCell = document.createElement("td");
    const uploadedAt = record.uploadedAt && typeof record.uploadedAt.toDate === "function"
      ? record.uploadedAt.toDate()
      : null;
    dateCell.textContent = uploadedAt ? uploadedAt.toLocaleString("th-TH") : "—";
    row.append(dateCell);

    const actionCell = document.createElement("td");
    const deleteButton = document.createElement("button");
    deleteButton.className = "remove-button";
    deleteButton.type = "button";
    deleteButton.dataset.deleteImportId = historyDocument.id;
    deleteButton.textContent = "ลบไฟล์";
    deleteButton.setAttribute("aria-label", `ลบไฟล์ที่นำเข้า ${fileNameCell.textContent}`);
    actionCell.append(deleteButton);
    row.append(actionCell);
    importHistoryBody.append(row);
  }
}

export async function loadImportHistory() {
  setGlobalStatus("กำลังโหลดประวัติไฟล์...");
  try {
    if (!customerDb) {
      throw firebaseInitError || new Error("Firebase ยังไม่พร้อมใช้งาน");
    }
    const snapshot = await customerDb
      .collection("importHistory")
      .orderBy("uploadedAt", "desc")
      .get();
    renderImportHistory(snapshot.docs);
    setGlobalStatus(`แสดงประวัติ ${snapshot.size} รายการ`);
  } catch (error) {
    setGlobalStatus(`โหลดประวัติไฟล์ไม่สำเร็จ: ${firebaseErrorDetails(error)}`, true);
    importHistoryBody.replaceChildren();
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.className = "empty-row";
    cell.colSpan = 4;
    cell.textContent = "โหลดประวัติไม่สำเร็จ";
    row.append(cell);
    importHistoryBody.append(row);
  }
}

export const deleteImportDialog = document.querySelector("#delete-import-dialog");
export const deleteImportForm = document.querySelector("#delete-import-form");
export const deleteImportUserInput = document.querySelector("#delete-import-user");
export const deleteImportPasswordInput = document.querySelector("#delete-import-password");
export const deleteImportError = document.querySelector("#delete-import-error");
export const deleteImportFileName = document.querySelector("#delete-import-file-name");
export const deleteImportSummary = document.querySelector("#delete-import-summary");
export const deleteImportCredentials = document.querySelector("#delete-import-credentials");
export let pendingDeleteImport = null;

export async function collectLinkedImportData(record, historyId) {
  const fileType = String(record.fileType ?? "");
  const fileName = String(record.fileName ?? "");
  const storedCustomerNames = Array.isArray(record.customerNames)
    ? record.customerNames.map((name) => String(name ?? "").trim()).filter(Boolean)
    : [];
  const storedCustomerIds = Array.isArray(record.customerIds)
    ? record.customerIds.map((id) => String(id ?? "")).filter(Boolean)
    : [];
  const inlinePurchaseIds = Array.isArray(record.purchaseIds)
    ? record.purchaseIds.map((id) => String(id ?? "")).filter(Boolean)
    : [];
  let chunkedPurchaseIds = [];
  let purchaseLinkCheckFailed = false;
  if (historyId && customerDb) {
    try {
      const chunkSnapshot = await customerDb
        .collection("importHistory")
        .doc(historyId)
        .collection("purchaseIdChunks")
        .get();
      for (const chunkDocument of chunkSnapshot.docs) {
        const chunkIds = chunkDocument.data().purchaseIds;
        if (Array.isArray(chunkIds)) {
          chunkedPurchaseIds.push(...chunkIds.map((id) => String(id ?? "")).filter(Boolean));
        }
      }
    } catch {
      purchaseLinkCheckFailed = true;
    }
  }
  const linkedPurchaseIds = new Set([...inlinePurchaseIds, ...chunkedPurchaseIds]);
  const storedNameKeys = new Set(storedCustomerNames.map(customerNameKey).filter(Boolean));

  let cloudCustomers = null;
  if (fileType === "customers" && customerDb) {
    try {
      const snapshot = await customerDb.collection("customers").get();
      cloudCustomers = snapshot.docs.map((document) => ({
        id: document.id,
        name: String(document.data().name ?? "").trim()
      }));
    } catch {
      cloudCustomers = null;
    }
  }

  const storedIdSet = new Set(storedCustomerIds);
  const matchedCustomers = (cloudCustomers ?? []).filter((customer) =>
    storedIdSet.has(customer.id) || storedNameKeys.has(customerNameKey(customer.name))
  );
  const customerNameKeys = new Set([
    ...storedNameKeys,
    ...matchedCustomers.map((customer) => customerNameKey(customer.name)).filter(Boolean)
  ]);

  let purchaseRowIds = [];
  if (fileType === "purchase-history") {
    purchaseRowIds = purchaseHistory
      .filter((item) => linkedPurchaseIds.size > 0
        ? linkedPurchaseIds.has(item.id)
        : String(item.note ?? "") === `นำเข้า: ${fileName}`)
      .map((item) => item.id);
  } else if (fileType === "customers") {
    purchaseRowIds = purchaseHistory
      .filter((item) => customerNameKeys.has(customerNameKey(item.customerName)))
      .map((item) => item.id);
  }

  return {
    fileType,
    fileName,
    storedCustomerNames,
    storedCustomerIds,
    hasCustomerLink: storedCustomerNames.length > 0 || storedCustomerIds.length > 0,
    cloudCheckFailed: fileType === "customers" && Boolean(customerDb) && cloudCustomers === null,
    purchaseLinkCheckFailed,
    matchedCustomers,
    customerNameKeys,
    purchaseRowIds
  };
}

export function renderDeleteImportSummary(linked) {
  deleteImportSummary.replaceChildren();
  const intro = document.createElement("p");
  intro.textContent = "การลบไฟล์นี้จะลบข้อมูลที่เชื่อมโยงทั้งหมดและไม่สามารถย้อนกลับได้:";
  deleteImportSummary.append(intro);
  const list = document.createElement("ul");
  const items = [];
  if (linked.fileType === "customers") {
    items.push(`รายชื่อลูกค้าทั้งหมดที่อยู่ในไฟล์นี้ ${linked.customerNameKeys.size} ราย (ใน Firestore และในเครื่องนี้)`);
  }
  items.push(`รายการประวัติการซื้อที่เชื่อมโยง ${linked.purchaseRowIds.length} รายการ`);
  items.push("ประวัติไฟล์นำเข้า 1 รายการ");
  for (const text of items) {
    const item = document.createElement("li");
    item.textContent = text;
    list.append(item);
  }
  deleteImportSummary.append(list);
  if (linked.fileType === "customers" && !linked.hasCustomerLink) {
    const warn = document.createElement("p");
    warn.className = "delete-import-warn";
    warn.textContent = "ไฟล์นี้ถูกนำเข้าก่อนระบบเก็บข้อมูลเชื่อมโยง จึงไม่ทราบว่าลูกค้ารายใดมาจากไฟล์นี้ จะลบได้เฉพาะประวัติไฟล์เท่านั้น";
    deleteImportSummary.append(warn);
  }
  if (linked.cloudCheckFailed) {
    const warn = document.createElement("p");
    warn.className = "delete-import-warn";
    warn.textContent = "ขณะนี้ตรวจสอบรายชื่อลูกค้าใน Firestore ไม่ได้ การลบจะหยุดหากยังเชื่อมต่อไม่ได้";
    deleteImportSummary.append(warn);
  }
  if (linked.purchaseLinkCheckFailed) {
    const warn = document.createElement("p");
    warn.className = "delete-import-warn";
    warn.textContent = "ขณะนี้อ่านรายการประวัติการซื้อที่เชื่อมโยงใน Firestore ไม่ได้ การลบจะหยุดหากยังเชื่อมต่อไม่ได้";
    deleteImportSummary.append(warn);
  }
}

export async function openDeleteImportDialog(historyId, button) {
  if (!customerDb) {
    setGlobalStatus(`เชื่อมต่อ Firebase ไม่สำเร็จ: ${firebaseErrorDetails(firebaseInitError || new Error("Firebase ยังไม่พร้อมใช้งาน"))}`, true);
    return;
  }
  button.disabled = true;
  setGlobalStatus("กำลังตรวจสอบข้อมูลที่เชื่อมโยงกับไฟล์...");
  try {
    const historySnapshot = await customerDb.collection("importHistory").doc(historyId).get();
    if (!historySnapshot.exists) {
      await loadImportHistory();
      setGlobalStatus("ไม่พบรายการประวัตินี้ อาจถูกลบไปแล้ว");
      return;
    }
    const linked = await collectLinkedImportData(historySnapshot.data(), historyId);
    pendingDeleteImport = { historyId };
    deleteImportFileName.textContent = linked.fileName || "ไม่ทราบชื่อไฟล์";
    renderDeleteImportSummary(linked);
    deleteImportUserInput.value = "";
    deleteImportPasswordInput.value = "";
    deleteImportError.hidden = true;
    deleteImportError.textContent = "";
    // เข้าสู่ระบบแล้วไม่ต้องกรอกซ้ำ (แบบเดียวกับ Procurement)
    await authStateReady;
    const isSignedIn = Boolean(firebaseAuth && firebaseAuth.currentUser);
    deleteImportCredentials.hidden = isSignedIn;
    deleteImportUserInput.required = !isSignedIn;
    deleteImportPasswordInput.required = !isSignedIn;
    deleteImportDialog.showModal();
    (isSignedIn ? deleteImportDialog.querySelector("#delete-import-confirm") : deleteImportUserInput).focus();
  } catch (error) {
    setGlobalStatus(`ตรวจสอบข้อมูลก่อนลบไม่สำเร็จ: ${firebaseErrorDetails(error)}`, true);
  } finally {
    if (button.isConnected) button.disabled = false;
  }
}

export async function executeDeleteImport(historyId) {
  setGlobalStatus("กำลังลบไฟล์และข้อมูลที่เชื่อมโยง...");
  try {
    const historyReference = customerDb.collection("importHistory").doc(historyId);
    const historySnapshot = await historyReference.get();
    if (!historySnapshot.exists) {
      await loadImportHistory();
      setGlobalStatus("ไม่พบรายการประวัตินี้ อาจถูกลบไปแล้ว");
      return;
    }
    const linked = await collectLinkedImportData(historySnapshot.data(), historyId);
    if (linked.cloudCheckFailed) {
      throw new Error("เชื่อมต่อ Firestore เพื่อตรวจสอบรายชื่อลูกค้าไม่สำเร็จ กรุณาลองใหม่เมื่อเชื่อมต่อได้");
    }
    if (linked.purchaseLinkCheckFailed) {
      throw new Error("อ่านรายการประวัติการซื้อที่เชื่อมโยงใน Firestore ไม่สำเร็จ กรุณาลองใหม่เมื่อเชื่อมต่อได้");
    }

    const customerRefs = linked.matchedCustomers.map((customer) =>
      customerDb.collection("customers").doc(customer.id)
    );
    for (let index = 0; index < customerRefs.length; index += 400) {
      const batch = customerDb.batch();
      for (const reference of customerRefs.slice(index, index + 400)) batch.delete(reference);
      await batch.commit();
    }
    const purchaseIdChunkSnapshot = await historyReference.collection("purchaseIdChunks").get();
    const purchaseIdChunkBatches = groupIntoBatches(
      purchaseIdChunkSnapshot.docs,
      (chunkDocument) => estimateValueBytes(chunkDocument.data()) + 256
    );
    for (const batchDocuments of purchaseIdChunkBatches) {
      const batch = customerDb.batch();
      for (const chunkDocument of batchDocuments) {
        batch.delete(chunkDocument.ref);
      }
      await batch.commit();
    }
    await historyReference.delete();

    let removedCustomerCount = 0;
    if (linked.fileType === "customers" && linked.customerNameKeys.size > 0) {
      const originalCustomers = settings.customers;
      settings.customers = originalCustomers.filter(
        (customer) => !linked.customerNameKeys.has(customerNameKey(customer.name))
      );
      removedCustomerCount = originalCustomers.length - settings.customers.length;
      if (persistSettings()) {
        try {
          const usage = getCustomerUsageCounts();
          for (const key of linked.customerNameKeys) delete usage[key];
          localStorage.setItem(customerUsageStorageKey, JSON.stringify(usage));
        } catch {}
      } else {
        settings.customers = originalCustomers;
        removedCustomerCount = 0;
      }
    }

    let removedPurchaseCount = 0;
    if (linked.purchaseRowIds.length > 0) {
      const purchaseIdSet = new Set(linked.purchaseRowIds);
      const originalPurchaseHistory = purchaseHistory;
      setPurchaseHistory(originalPurchaseHistory.filter((item) => !purchaseIdSet.has(item.id)));
      removedPurchaseCount = originalPurchaseHistory.length - purchaseHistory.length;
      if (!(await persistPurchaseHistory())) {
        setPurchaseHistory(originalPurchaseHistory);
        removedPurchaseCount = 0;
      }
    }

    renderSettings();
    renderCustomerOptions();
    renderProductOptions();
    renderPurchaseHistoryPage();
    await loadImportHistory();
    const customerSummary = linked.fileType === "customers"
      ? ` ลูกค้า ${linked.customerNameKeys.size} ราย (ลบในเครื่องนี้ ${removedCustomerCount} ราย)`
      : "";
    setGlobalStatus(`ลบไฟล์ "${linked.fileName}" และข้อมูลที่เชื่อมโยงแล้ว.${customerSummary} ประวัติการซื้อ ${linked.purchaseRowIds.length} รายการ (ลบในเครื่องนี้ ${removedPurchaseCount} รายการ)`);
  } catch (error) {
    setGlobalStatus(`ลบไฟล์และข้อมูลที่เชื่อมโยงไม่สำเร็จ: ${firebaseErrorDetails(error)}`, true);
    renderSettings();
    renderCustomerOptions();
    renderProductOptions();
    renderPurchaseHistoryPage();
    await loadImportHistory();
  }
}

deleteImportForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!pendingDeleteImport) return;
  const { historyId } = pendingDeleteImport;
  if (!firebaseAuth) {
    deleteImportError.textContent = "Firebase Authentication ยังไม่พร้อมใช้งาน";
    deleteImportError.hidden = false;
    return;
  }
  if (!firebaseAuth.currentUser) {
    try {
      await firebaseAuth.signInWithEmailAndPassword(deleteImportUserInput.value.trim(), deleteImportPasswordInput.value);
    } catch (error) {
      deleteImportError.textContent = `เข้าสู่ระบบไม่สำเร็จ จึงไม่สามารถลบได้ (${error.code || error.message})`;
      deleteImportError.hidden = false;
      deleteImportPasswordInput.value = "";
      deleteImportPasswordInput.focus();
      return;
    }
  }
  if (!deleteImportDialog.open) return; // ปิดกล่องระหว่างรอเข้าสู่ระบบ = ยกเลิก
  pendingDeleteImport = null;
  deleteImportDialog.close();
  await executeDeleteImport(historyId);
});

document.querySelector("#delete-import-cancel").addEventListener("click", () => {
  pendingDeleteImport = null;
  deleteImportDialog.close();
});

deleteImportDialog.addEventListener("close", () => {
  pendingDeleteImport = null;
  deleteImportPasswordInput.value = "";
  deleteImportError.hidden = true;
  deleteImportError.textContent = "";
});

importHistoryBody.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-delete-import-id]");
  if (!button) return;
  await openDeleteImportDialog(button.dataset.deleteImportId, button);
});
