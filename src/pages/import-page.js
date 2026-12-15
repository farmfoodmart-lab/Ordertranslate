/**
 * @file หน้านำเข้าไฟล์: อ่าน Excel แสดงตัวอย่าง และบันทึกลง Firestore
 */
import { setGlobalStatus } from "../components/notifications.js";
import { customerDb, firebaseInitError, firebaseErrorDetails } from "../core/firebase.js";
import { estimateValueBytes, groupIntoBatches, chunkPurchaseIds } from "../core/firestore-batches.js";
import { addPurchaseHistoryRows } from "../core/purchase-store.js";
import { formatDateTimeForDisplay } from "../utils/date.js";
import { customerNameKey, compareCustomerCodes } from "../order/customers.js";
import { parsePurchaseHistoryRows, detectPurchaseHistoryColumns } from "../order/purchase-columns.js";
import { loadImportHistory } from "./import-history.js";
import { mergeCloudCustomers } from "./settings-page.js";
import { renderPurchaseHistoryPage } from "./purchase-history-page.js";

export const fileInput = document.querySelector("#import-file");
export const importDropzone = document.querySelector("#import-dropzone");
export const importFileName = document.querySelector("#import-file-name");
export const importTypeSelect = document.querySelector("#import-type");
export const readFileButton = document.querySelector("#read-file");
export const saveImportButton = document.querySelector("#save-import");

export const previewSection = document.querySelector("#preview-section");
export const previewTitle = document.querySelector("#preview-title");
export const previewHead = document.querySelector("#preview-head");
export const previewBody = document.querySelector("#preview-body");

export let activeWorkbook = null;
export let importedCustomerNames = [];
export let importedPurchaseRows = [];

export function renderSheet(workbook, sheetName) {
  const worksheet = workbook.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: "" });
  previewHead.replaceChildren();
  previewBody.replaceChildren();
  importedCustomerNames = [];
  importedPurchaseRows = [];
  saveImportButton.hidden = true;
  saveImportButton.disabled = true;

  if (rows.length === 0 || rows.every((row) => row.length === 0)) {
    previewSection.hidden = true;
    setGlobalStatus(`ชีต "${sheetName}" ไม่มีข้อมูล`, true);
    return;
  }

  const isCustomerImport = importTypeSelect.value === "customers";
  const isPurchaseHistoryImport = importTypeSelect.value === "purchase-history";
  const isProductsImport = importTypeSelect.value === "products";

  let columnCount, headerRow, dataRows, previewColumns = [];

  if (isCustomerImport) {
    columnCount = 1;
    headerRow = ["ชื่อลูกค้า"];
    dataRows = rows.slice(1)
      .map((row) => [row[0] ?? ""])
      .filter((row) => String(row[0]).trim() !== "");
    importedCustomerNames = dataRows.map((row) => String(row[0]).trim());
    previewColumns = [{ index: 0, label: "ชื่อลูกค้า" }];
  } else if (isPurchaseHistoryImport) {
    const { mapping, dataStartIndex } = detectPurchaseHistoryColumns(rows);
    const headerRowData = rows[dataStartIndex - 1] || [];
    
    const columnsToShow = [
      { key: "dateCol", label: "วันที่/เวลา" },
      { key: "customerCol", label: "ชื่อลูกค้า" },
      { key: "amountCol", label: "บาร์โค้ด" },
      { key: "productCol", label: "สินค้า/รายการ" },
      { key: "qtyCol", label: "จำนวน" },
      { key: "unitCol", label: "หน่วย" }
    ].filter((col) => mapping[col.key] >= 0);

    columnCount = columnsToShow.length;
    previewColumns = columnsToShow.map((col) => ({
      index: mapping[col.key],
      label: col.label
    }));

    headerRow = previewColumns.map((col) => col.label);
    
    const allDataRows = rows.slice(dataStartIndex);
    dataRows = allDataRows.filter((row) => {
      const customerName = mapping.customerCol >= 0 ? String(row[mapping.customerCol] ?? "").trim() : "";
      const productName = mapping.productCol >= 0 ? String(row[mapping.productCol] ?? "").trim() : "";
      return customerName || productName;
    });

    const file = fileInput.files[0];
    importedPurchaseRows = parsePurchaseHistoryRows(rows, file ? file.name : "");
    if (importedPurchaseRows.length > 0) {
      addPurchaseHistoryRows(importedPurchaseRows).then((saved) => {
        if (saved) renderPurchaseHistoryPage();
      });
    }
  } else {
    columnCount = rows.reduce((count, row) => Math.max(count, row.length), 0);
    headerRow = rows[0] || [];
    dataRows = rows.slice(1);
    previewColumns = Array.from({ length: columnCount }, (_, i) => ({
      index: i,
      label: String(headerRow[i] || `คอลัมน์ ${i + 1}`)
    }));
  }

  const header = document.createElement("tr");
  for (const col of previewColumns) {
    const cell = document.createElement("th");
    cell.scope = "col";
    cell.textContent = col.label;
    header.append(cell);
  }
  previewHead.append(header);

  saveImportButton.hidden = false;
  saveImportButton.disabled = fileInput.files.length === 0;
  saveImportButton.textContent = isCustomerImport
    ? "บันทึกรายชื่อลูกค้าและประวัติใน Firestore"
    : isPurchaseHistoryImport
      ? "บันทึกประวัติการซื้อของลูกค้า"
      : isProductsImport
        ? "บันทึกสินค้าใน Firestore"
        : "บันทึกประวัติใน Firestore";

  for (const row of dataRows.slice(0, 20)) {
    const tableRow = document.createElement("tr");
    for (const col of previewColumns) {
      const cell = document.createElement("td");
      let cellValue = String(row[col.index] ?? "");
      if (isPurchaseHistoryImport && col.label === "วันที่/เวลา") {
        cellValue = formatDateTimeForDisplay(row[col.index]);
      }
      cell.textContent = cellValue;
      tableRow.append(cell);
    }
    previewBody.append(tableRow);
  }

  if (dataRows.length === 0) {
    const tableRow = document.createElement("tr");
    const cell = document.createElement("td");
    cell.className = "empty-row";
    cell.colSpan = previewColumns.length;
    cell.textContent = "ไม่พบแถวข้อมูล";
    tableRow.append(cell);
    previewBody.append(tableRow);
  }

  previewTitle.textContent = isCustomerImport ? "รายชื่อลูกค้า" : "ตัวอย่างข้อมูล";
  previewSection.hidden = false;
  const suffix = dataRows.length > 20 ? " (แสดงตัวอย่าง 20 แถวแรก)" : "";
  setGlobalStatus(
    isCustomerImport
      ? `อ่านชื่อลูกค้าจากคอลัมน์ A ในชีต "${sheetName}" ได้ ${dataRows.length} รายการ${suffix}`
      : isPurchaseHistoryImport
        ? `อ่านชีต "${sheetName}" สำเร็จ ${dataRows.length} แถว, แปลงเป็นประวัติการซื้อได้ ${importedPurchaseRows.length} รายการ${suffix}`
        : `อ่านชีต "${sheetName}" สำเร็จ ${dataRows.length} แถว${suffix}`
  );
}

fileInput.addEventListener("change", () => {
  const file = fileInput.files[0];
  if (importFileName) {
    importFileName.textContent = file ? file.name : "ลากไฟล์ Excel มาวางที่นี่";
  }
  if (importDropzone) {
    importDropzone.classList.toggle("has-file", Boolean(file));
  }
  readFileButton.disabled = !file;
  activeWorkbook = null;
  importedCustomerNames = [];
  importedPurchaseRows = [];
  saveImportButton.hidden = true;
  saveImportButton.disabled = true;
  previewSection.hidden = true;
  setGlobalStatus("", false);
});

if (importDropzone) {
  importDropzone.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      fileInput.click();
    }
  });
  importDropzone.addEventListener("dragover", (event) => {
    event.preventDefault();
    importDropzone.classList.add("is-dragover");
  });
  importDropzone.addEventListener("dragleave", () => {
    importDropzone.classList.remove("is-dragover");
  });
  importDropzone.addEventListener("drop", (event) => {
    event.preventDefault();
    importDropzone.classList.remove("is-dragover");
    if (event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files.length > 0) {
      fileInput.files = event.dataTransfer.files;
      fileInput.dispatchEvent(new Event("change"));
    }
  });
}

readFileButton.addEventListener("click", async () => {
  const file = fileInput.files[0];
  if (!file) {
    setGlobalStatus("กรุณาเลือกไฟล์ Excel ก่อน", true);
    return;
  }
  if (!window.XLSX) {
    setGlobalStatus("โหลดเครื่องมืออ่าน Excel ไม่สำเร็จ กรุณาตรวจสอบอินเทอร์เน็ตแล้วเปิดหน้านี้ใหม่", true);
    return;
  }

  try {
    setGlobalStatus("กำลังอ่านไฟล์", false);
    const workbook = XLSX.read(await file.arrayBuffer(), { type: "array" });
    if (workbook.SheetNames.length === 0) {
      throw new Error("ไม่พบชีตในไฟล์");
    }
    activeWorkbook = workbook;
    renderSheet(workbook, workbook.SheetNames[0]);
  } catch (error) {
    previewSection.hidden = true;
    setGlobalStatus(`อ่านไฟล์ไม่สำเร็จ: ${error.message}`, true);
  }
});

export function updateImportCheatSheet() {
  const el = document.querySelector("#import-cheat-sheet");
  if (!el) return;
  const type = importTypeSelect.value;
  if (type === "customers") {
    el.innerHTML = "<strong>ชื่อลูกค้า:</strong> อ่านจากคอลัมน์ A (ชื่อลูกค้า) ตั้งแต่แถวที่ 2 เป็นต้นไป";
  } else if (type === "products") {
    el.innerHTML = "<strong>สินค้า:</strong> แสดงตัวอย่างทุกคอลัมน์ ระบบยังไม่ได้กำหนดคอลัมน์อ่านเฉพาะสำหรับสินค้า";
  } else if (type === "purchase-history") {
    el.innerHTML = '<strong>ประวัติการซื้อขาย (R06.101):</strong> คอลัมน์ D (วันที่และเวลา), คอลัมน์ AZ (ชื่อลูกค้า), คอลัมน์ T (ชื่อสินค้าหรือรายการ), คอลัมน์ W (จำนวน), คอลัมน์ AX (หน่วย), คอลัมน์ R (บาร์โค้ด) ส่วนหมายเหตุอ่านจากหัวคอลัมน์ “หมายเหตุ” ถ้ามี มิฉะนั้นใช้ชื่อไฟล์ หากไฟล์มีหัวคอลัมน์ที่ตรงชื่อ (วันที่/ลูกค้า/สินค้า/จำนวน/หน่วย/ยอด/หมายเหตุ) ระบบจะอ่านตามหัวคอลัมน์ก่อน';
  }
}

importTypeSelect.addEventListener("change", () => {
  updateImportCheatSheet();
  if (activeWorkbook) renderSheet(activeWorkbook, activeWorkbook.SheetNames[0]);
});

updateImportCheatSheet();

export async function saveImportToFirebase() {
  const file = fileInput.files[0];
  if (!file) {
    setGlobalStatus("กรุณาเลือกและอ่านไฟล์ก่อนบันทึก", true);
    return;
  }
  if (!customerDb) {
    setGlobalStatus(
      `เชื่อมต่อ Firebase ไม่สำเร็จ: ${firebaseErrorDetails(firebaseInitError || new Error("Firebase ยังไม่พร้อมใช้งาน"))}`,
      true
    );
    return;
  }

  const isCustomerImport = importTypeSelect.value === "customers";
  const isPurchaseHistoryImport = importTypeSelect.value === "purchase-history";
  const uniqueNames = Array.from(
    new Map(
      (isCustomerImport ? importedCustomerNames : [])
        .map((name) => String(name).trim())
        .filter(Boolean)
        .map((name) => [customerNameKey(name), name])
    ).values()
  );

  saveImportButton.disabled = true;
  setGlobalStatus(
    isCustomerImport
      ? "กำลังบันทึกรายชื่อลูกค้าและประวัติใน Firestore..."
      : "กำลังบันทึกประวัติใน Firestore..."
  );
  const committedCustomers = [];
  let savedNewCount = 0;
  let savedSuccessfully = false;
  const historyReference = customerDb.collection("importHistory").doc();
  try {
    const operations = [];
    const linkedCustomerIds = [];
    let orderedCloudCustomers = [];
    let newNames = [];
    if (isCustomerImport) {
      const collection = customerDb.collection("customers");
      const customerSnapshot = await collection.get();
      const existingDocuments = customerSnapshot.docs.slice().sort((left, right) => {
        const leftData = left.data();
        const rightData = right.data();
        return compareCustomerCodes(
          { code: leftData.code ?? left.id },
          { code: rightData.code ?? right.id }
        ) || left.id.localeCompare(right.id);
      });
      const existingNames = new Set(
        existingDocuments
          .map((document) => customerNameKey(document.data().name))
          .filter(Boolean)
      );
      newNames = uniqueNames.filter((name) => !existingNames.has(customerNameKey(name)));

      const existingByName = new Map();
      for (const document of existingDocuments) {
        const nameKey = customerNameKey(document.data().name);
        if (nameKey && !existingByName.has(nameKey)) {
          existingByName.set(nameKey, document);
        }
      }

      const includedDocumentIds = new Set();
      for (const name of uniqueNames) {
        const nameKey = customerNameKey(name);
        const existingDocument = existingByName.get(nameKey);
        const code = orderedCloudCustomers.length + 1;
        if (existingDocument) {
          includedDocumentIds.add(existingDocument.id);
          linkedCustomerIds.push(existingDocument.id);
          const data = existingDocument.data();
          const customer = {
            code: String(code),
            name: String(data.name ?? "").trim() || name,
            phone: String(data.phone ?? "")
          };
          orderedCloudCustomers.push(customer);
          operations.push({
            type: "update",
            reference: existingDocument.ref,
            data: { code },
            customer
          });
        } else {
          const reference = collection.doc();
          linkedCustomerIds.push(reference.id);
          const customer = { code: String(code), name, phone: "" };
          orderedCloudCustomers.push(customer);
          operations.push({
            type: "set",
            reference,
            data: {
              code,
              name,
              phone: "",
              createdAt: firebase.firestore.FieldValue.serverTimestamp()
            },
            customer
          });
        }
      }

      for (const document of existingDocuments) {
        if (includedDocumentIds.has(document.id)) continue;
        const data = document.data();
        const code = orderedCloudCustomers.length + 1;
        const customer = {
          code: String(code),
          name: String(data.name ?? "").trim(),
          phone: String(data.phone ?? "")
        };
        orderedCloudCustomers.push(customer);
        operations.push({
          type: "update",
          reference: document.ref,
          data: { code },
          customer
        });
      }
    }

    operations.push({
      type: "set",
      reference: historyReference,
        data: {
          fileName: file.name,
          fileType: importTypeSelect.value,
          uploadedAt: firebase.firestore.FieldValue.serverTimestamp(),
          ...(isCustomerImport ? { customerNames: uniqueNames, customerIds: linkedCustomerIds } : {}),
          ...(isPurchaseHistoryImport ? { purchaseCount: importedPurchaseRows.length } : {})
        }
    });

    if (isPurchaseHistoryImport) {
      const purchaseIdChunks = chunkPurchaseIds(importedPurchaseRows.map((row) => row.id));
      purchaseIdChunks.forEach((purchaseIds, index) => {
        operations.push({
          type: "set",
          reference: historyReference
            .collection("purchaseIdChunks")
            .doc(String(index).padStart(6, "0")),
          data: { purchaseIds }
        });
      });
    }

    if (isCustomerImport && operations.length > 500) {
      throw new Error("จำนวนรายการเกิน 499 ลูกค้า ไม่สามารถจัดเรียงและบันทึกในครั้งเดียวได้");
    }
    const operationBatches = groupIntoBatches(
      operations,
      (operation) => estimateValueBytes(operation.data) + 256
    );
    for (const [batchIndex, batchOperations] of operationBatches.entries()) {
      const batch = customerDb.batch();
      for (const operation of batchOperations) {
        if (operation.type === "update") batch.update(operation.reference, operation.data);
        else batch.set(operation.reference, operation.data);
      }
      await batch.commit();
      if (batchIndex === 0) {
        committedCustomers.push(...orderedCloudCustomers);
      }
    }
    savedNewCount = newNames.length;

    let savedLocally = true;
    if (isCustomerImport) {
      savedLocally = mergeCloudCustomers(orderedCloudCustomers);
    }
    let purchaseSummary = "";
    if (isPurchaseHistoryImport && importedPurchaseRows.length > 0) {
      if (await addPurchaseHistoryRows(importedPurchaseRows)) {
        renderPurchaseHistoryPage();
        purchaseSummary = ` และเพิ่มประวัติการซื้อของลูกค้า ${importedPurchaseRows.length} รายการแล้ว.`;
      } else {
        purchaseSummary = " (บันทึกประวัติการซื้อในเบราว์เซอร์ไม่สำเร็จ)";
      }
    } else if (isPurchaseHistoryImport) {
      purchaseSummary = " (แปลงประวัติการซื้อจากไฟล์นี้ไม่ได้: ไม่พบรายการที่ใช้งานได้)";
    }
    await loadImportHistory();
    const duplicateCount = uniqueNames.length - newNames.length;
    const customerSummary = isCustomerImport
      ? ` เพิ่มลูกค้า ${savedNewCount} รายการใหม่, ข้ามรายการซ้ำ ${duplicateCount} รายการ และเรียงรหัสตามลำดับในไฟล์แล้ว.`
      : "";
    savedSuccessfully = true;
    setGlobalStatus(
      `บันทึกประวัติใน Firestore สำเร็จ.${customerSummary}${purchaseSummary}${
        savedLocally ? "" : " บันทึกรายชื่อลูกค้าในเบราว์เซอร์ไม่สำเร็จ"
      }`,
      !savedLocally
    );
  } catch (error) {
    if (committedCustomers.length) mergeCloudCustomers(committedCustomers);
    const partialMessage = savedNewCount
      ? ` (บันทึกไปแล้ว ${savedNewCount} รายการก่อนเกิดข้อผิดพลาด)`
      : "";
    setGlobalStatus(`บันทึก Firestore ไม่สำเร็จ${partialMessage}: ${firebaseErrorDetails(error)}`, true);
  } finally {
    if (savedSuccessfully) {
      saveImportButton.hidden = true;
      saveImportButton.disabled = true;
      previewSection.hidden = true;
      importedCustomerNames = [];
      importedPurchaseRows = [];
      activeWorkbook = null;
      fileInput.value = "";
      if (importFileName) {
        importFileName.textContent = "ลากไฟล์ Excel มาวางที่นี่";
      }
      if (importDropzone) {
        importDropzone.classList.remove("has-file");
      }
      readFileButton.disabled = true;
    } else {
      saveImportButton.disabled = !fileInput.files.length;
    }
  }
}

saveImportButton.addEventListener("click", saveImportToFirebase);
