/**
 * @file หน้าตั้งค่า: ลูกค้า สินค้า และซิงก์รายชื่อลูกค้าจาก Firebase
 */
import { setGlobalStatus } from "../components/notifications.js";
import { customerDb, firebaseInitError, firebaseErrorDetails } from "../core/firebase.js";
import { settings, persistSettings } from "../core/settings-store.js";
import { customerNameKey, compareCustomerCodes } from "../order/customers.js";
import { openCompareProductDialog } from "./compare-product-dialog.js";
import { renderCustomerOptions, updateAutomaticComparison } from "./compare-page.js";

export function formatRelatedProducts(codes) {
  if (!Array.isArray(codes)) return "";
  const productsByCode = new Map(
    settings.products.map((product) => [String(product.code), String(product.name)])
  );
  return codes
    .map((code) => productsByCode.get(String(code)) || String(code))
    .join(", ");
}

export function renderProductOptions() {
  const productSelect = document.querySelector("#related-product-codes");
  const selectedCodes = new Set(
    Array.from(productSelect.selectedOptions, (option) => option.value)
  );
  productSelect.replaceChildren();
  productSelect.disabled = settings.products.length === 0;

  for (const product of settings.products) {
    const option = document.createElement("option");
    option.value = String(product.code);
    option.textContent = product.name;
    option.selected = selectedCodes.has(option.value);
    productSelect.append(option);
  }
}

export function renderRecords(type, columns) {
  const body = document.querySelector(`#${type}-body`);
  body.replaceChildren();
  let records = settings[type];
  if (type === "customers") {
    const form = document.querySelector("#customer-form");
    const code = form?.querySelector('input[name="code"]')?.value?.trim() || "";
    const name = form?.querySelector('input[name="name"]')?.value?.trim() || "";
    const q = customerNameKey(code || name);
    if (q) records = records.filter((record) => customerNameKey(`${record.code} ${record.name}`).includes(q));
  }
  if (records.length === 0) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.className = "empty-row";
    cell.colSpan = columns.length + 1;
    cell.textContent = "ยังไม่มีรายการ";
    row.append(cell);
    body.append(row);
    return;
  }

  for (const record of records) {
    const row = document.createElement("tr");
    for (const column of columns) {
      const cell = document.createElement("td");
      if (type === "customers" && column === "compareProduct") {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "link-button compare-product-button";
        button.dataset.compareCustomerCode = record.code;
        button.textContent = "สินค้า";
        cell.append(button);
      } else {
        cell.textContent = type === "products" && column === "relatedProductCodes"
          ? formatRelatedProducts(record.relatedProductCodes)
          : String(record[column] ?? "");
      }
      row.append(cell);
    }
    const actionCell = document.createElement("td");
    const removeButton = document.createElement("button");
    removeButton.className = "remove-button";
    removeButton.type = "button";
    removeButton.dataset.removeType = type;
    removeButton.dataset.removeCode = record.code;
    removeButton.textContent = "ลบ";
    actionCell.append(removeButton);
    row.append(actionCell);
    body.append(row);
  }
}

export function renderSettings() {
  renderRecords("customers", ["code", "name", "compareProduct"]);
  renderRecords("products", ["code", "name", "relatedProductCodes", "unit", "price"]);
}

export function mergeCloudCustomers(cloudCustomers) {
  const orderedCloudCustomers = [...cloudCustomers].sort(compareCustomerCodes);
  const localCustomersByName = new Map(
    settings.customers.map((customer) => [customerNameKey(customer.name), customer])
  );
  for (const customer of orderedCloudCustomers) {
    const localCustomer = localCustomersByName.get(customerNameKey(customer.name));
    // คู่สินค้าบนคลาวด์ใหม่กว่าเสมอ ใช้ของในเครื่องเฉพาะเมื่อคลาวด์ยังไม่มี
    if (!Array.isArray(customer.productComparisons) && localCustomer && Array.isArray(localCustomer.productComparisons)) {
      customer.productComparisons = localCustomer.productComparisons;
    }
  }
  const cloudNames = new Set(
    orderedCloudCustomers.map((customer) => customerNameKey(customer.name))
  );
  const usedCodes = new Set(
    orderedCloudCustomers
      .map((customer) => Number(customer.code))
      .filter((code) => Number.isSafeInteger(code) && code > 0)
  );
  let nextCode = 1;
  for (const code of usedCodes) nextCode = Math.max(nextCode, code + 1);
  const localOnlyCustomers = settings.customers
    .filter((customer) => !cloudNames.has(customerNameKey(customer.name)))
    .sort(compareCustomerCodes)
    .map((customer) => {
      let code = Number(customer.code);
      if (!Number.isSafeInteger(code) || code <= 0 || usedCodes.has(code)) {
        while (usedCodes.has(nextCode)) nextCode += 1;
        code = nextCode;
        nextCode += 1;
      } else {
        nextCode = Math.max(nextCode, code + 1);
      }
      usedCodes.add(code);
      return { ...customer, code: String(code) };
    });

  settings.customers = [...orderedCloudCustomers, ...localOnlyCustomers];
  const savedLocally = persistSettings();
  renderSettings();
  renderCustomerOptions();
  return savedLocally;
}

export async function loadCloudCustomers() {
  const applyPillState = (text, state) => {
    const pill = document.querySelector("#topbar-firebase-status");
    if (!pill) return;
    pill.textContent = text;
    if (state) pill.dataset.state = state;
    else delete pill.dataset.state;
  };
  try {
    if (!customerDb) {
      throw firebaseInitError || new Error("Firebase ยังไม่พร้อมใช้งาน");
    }
    let firstLoad = true;
    // ฟังการเปลี่ยนแปลงตลอด: เครื่องอื่นบันทึกแล้วเครื่องนี้เห็นทันที
    customerDb.collection("customers").onSnapshot((snapshot) => {
      const cloudCustomers = snapshot.docs.map((document) => {
        const data = document.data();
        return {
          id: document.id,
          code: String(data.code ?? document.id),
          name: String(data.name ?? "").trim(),
          phone: String(data.phone ?? ""),
          ...(Array.isArray(data.productComparisons) ? { productComparisons: data.productComparisons, comparisonsInCloud: true } : {})
        };
      });

      applyPillState("เชื่อมต่อ Firebase แล้ว", null);
      const saved = mergeCloudCustomers(cloudCustomers);
      updateAutomaticComparison();
      document.dispatchEvent(new Event("customers-updated"));
      if (!saved) {
        setGlobalStatus(`โหลดรายชื่อจาก Firebase แล้ว แต่บันทึกสำเนาในเบราว์เซอร์ไม่สำเร็จ`, true);
      } else if (firstLoad) {
        setGlobalStatus(`โหลดรายชื่อลูกค้าจาก Firebase แล้ว ${cloudCustomers.length} รายการ`);
      }
      firstLoad = false;
    }, showLoadError);
  } catch (error) {
    showLoadError(error);
  }

  function showLoadError(error) {
    applyPillState("ออฟไลน์ · แสดงข้อมูลที่บันทึกไว้ในเครื่อง", "error");
    setGlobalStatus(`โหลดรายชื่อลูกค้าจาก Firebase ไม่สำเร็จ: ${firebaseErrorDetails(error)}`, true);
  }
}

export function handleSettingsSubmit(event, type) {
  event.preventDefault();
  const form = event.currentTarget;
  const formData = new FormData(form);
  const values = Object.fromEntries(formData.entries());
  const record = Object.fromEntries(
    Object.entries(values).map(([key, value]) => [key, String(value).trim()])
  );
  if (type === "products") {
    record.relatedProductCodes = formData.getAll("relatedProductCodes").map(String);
  }
  if (!record.code || !record.name) {
    setGlobalStatus("กรุณากรอกรหัสและชื่อให้ครบถ้วน", true);
    return;
  }
  if (settings[type].some((item) => item.code.toLowerCase() === record.code.toLowerCase())) {
    setGlobalStatus(`มีรหัส "${record.code}" อยู่แล้ว`, true);
    return;
  }

  settings[type].push(record);
  if (persistSettings()) {
    form.reset();
    renderSettings();
    renderCustomerOptions();
    renderProductOptions();
  } else {
    settings[type].pop();
  }
}

document.querySelector("#customer-form").addEventListener("submit", (event) => {
  handleSettingsSubmit(event, "customers");
});
document.querySelector("#product-form").addEventListener("submit", (event) => {
  handleSettingsSubmit(event, "products");
});

document.querySelector("#customer-form").addEventListener("input", () => {
  renderSettings();
});

document.querySelector(".settings-grid").addEventListener("click", (event) => {
  const compareButton = event.target.closest("[data-compare-customer-code]");
  if (compareButton) {
    openCompareProductDialog(compareButton.dataset.compareCustomerCode);
    return;
  }

  const button = event.target.closest("[data-remove-type]");
  if (!button) return;
  const { removeType, removeCode } = button.dataset;
  const originalRecords = settings[removeType];
  settings[removeType] = originalRecords.filter((record) => record.code !== removeCode);
  if (persistSettings()) {
    renderSettings();
    renderCustomerOptions();
    renderProductOptions();
  }
  else settings[removeType] = originalRecords;
});
