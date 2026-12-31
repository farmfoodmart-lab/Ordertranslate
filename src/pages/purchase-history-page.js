/**
 * @file หน้าประวัติการซื้อ: ตัวกรอง สรุป และเพิ่ม/ลบรายการ
 */
import { setGlobalStatus } from "../components/notifications.js";
import { settings } from "../core/settings-store.js";
import { purchaseHistory, loadPurchaseHistory, persistPurchaseHistory, setPurchaseHistory } from "../core/purchase-store.js";
import { formatDisplayDate, formatThaiMonth } from "../utils/date.js";
import { parseNumberCell, formatNumberDisplay } from "../utils/format.js";
import { customerNameKey } from "../order/customers.js";

export let purchaseMonthFilterInitialised = false;

export function getPurchaseBarcode(item) {
  if (!item) return "";
  if (item.barcode !== undefined) return String(item.barcode ?? "").trim();
  if (item.source === "manual") return "";
  const amount = Number(item.amount);
  return Number.isFinite(amount) && amount !== 0 ? String(item.amount) : "";
}

export function syncPurchaseDatalistsAndFilter() {
  const filterSelect = document.querySelector("#history-customer-filter");
  const monthSelect = document.querySelector("#history-month-filter");
  const customerDatalist = document.querySelector("#purchase-customer-list");
  const productDatalist = document.querySelector("#purchase-product-list");
  if (!filterSelect) return;

  const selectedValue = filterSelect.value;
  const selectedMonth = monthSelect ? monthSelect.value : "";
  const nameMap = new Map();
  for (const customer of settings.customers) {
    const name = String(customer.name ?? "").trim();
    if (name && !nameMap.has(customerNameKey(name))) nameMap.set(customerNameKey(name), name);
  }
  for (const item of purchaseHistory) {
    const name = String(item.customerName ?? "").trim();
    if (name && !nameMap.has(customerNameKey(name))) nameMap.set(customerNameKey(name), name);
  }
  const customerNames = Array.from(nameMap.values()).sort((left, right) =>
    left.localeCompare(right, "th")
  );

  filterSelect.replaceChildren();
  const allOption = document.createElement("option");
  allOption.value = "";
  allOption.textContent = "ลูกค้าทั้งหมด";
  filterSelect.append(allOption);
  for (const name of customerNames) {
    const option = document.createElement("option");
    option.value = name;
    option.textContent = name;
    filterSelect.append(option);
  }
  filterSelect.value = customerNames.includes(selectedValue) ? selectedValue : "";

  if (monthSelect) {
    const monthMap = new Map();
    for (const item of purchaseHistory) {
      const match = String(item.date ?? "").match(/^(\d{4})-(\d{2})/);
      if (match) monthMap.set(match[0], match[0]);
    }
    const months = Array.from(monthMap.keys()).sort((left, right) => left.localeCompare(right));
    monthSelect.replaceChildren();
    const allMonthOption = document.createElement("option");
    allMonthOption.value = "";
    allMonthOption.textContent = "ทุกเดือน";
    monthSelect.append(allMonthOption);
    for (const month of months) {
      const option = document.createElement("option");
      option.value = month;
      option.textContent = formatThaiMonth(month);
      monthSelect.append(option);
    }
    if (!purchaseMonthFilterInitialised) {
      // ครั้งแรก: เลือกเดือนล่าสุดที่มีข้อมูลจริง (ยังไม่มีข้อมูลเลย = ทุกเดือน และรอเลือกใหม่เมื่อข้อมูลโหลดเสร็จ)
      monthSelect.value = months.length > 0 ? months[months.length - 1] : "";
      if (months.length > 0) purchaseMonthFilterInitialised = true;
    } else {
      monthSelect.value = months.includes(selectedMonth) ? selectedMonth : "";
    }
  }

  if (customerDatalist) {
    customerDatalist.replaceChildren();
    for (const name of customerNames) {
      const option = document.createElement("option");
      option.value = name;
      customerDatalist.append(option);
    }
  }

  if (productDatalist) {
    productDatalist.replaceChildren();
    for (const product of settings.products) {
      const option = document.createElement("option");
      option.value = String(product.name ?? "");
      productDatalist.append(option);
    }
  }
}

export function renderPurchaseHistoryPage() {
  syncPurchaseDatalistsAndFilter();
  const dateInput = document.querySelector("#purchase-date-input");
  if (dateInput && !dateInput.value) {
    dateInput.value = new Date().toISOString().slice(0, 10);
  }

  const customerFilter = document.querySelector("#history-customer-filter")?.value || "";
  const monthFilter = document.querySelector("#history-month-filter")?.value || "";
  const query = customerNameKey(document.querySelector("#history-search-input")?.value || "");
  const dateFrom = document.querySelector("#history-date-from")?.value || "";
  const dateTo = document.querySelector("#history-date-to")?.value || "";

  const filtered = purchaseHistory.filter((item) => {
    if (customerFilter && customerNameKey(item.customerName) !== customerNameKey(customerFilter)) {
      return false;
    }
    if (monthFilter && (!item.date || !item.date.startsWith(monthFilter))) return false;
    if (dateFrom && (!item.date || item.date < dateFrom)) return false;
    if (dateTo && (!item.date || item.date > dateTo)) return false;
    if (query) {
      const hay = customerNameKey(`${item.customerName} ${getPurchaseBarcode(item)} ${item.productName} ${item.note}`);
      if (!hay.includes(query)) return false;
    }
    return true;
  }).slice().sort((left, right) => String(right.date ?? "").localeCompare(String(left.date ?? "")));

  const uniqueCustomers = new Set(
    filtered.map((item) => customerNameKey(item.customerName)).filter(Boolean)
  );
  const totalQty = filtered.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);

  document.querySelector("#history-stat-count").textContent = filtered.length.toLocaleString("th-TH");
  document.querySelector("#history-stat-total-sub").textContent = `จากทั้งหมด ${purchaseHistory.length.toLocaleString("th-TH")} รายการ`;
  document.querySelector("#history-stat-customers").textContent = uniqueCustomers.size.toLocaleString("th-TH");
  document.querySelector("#history-stat-qty").textContent = formatNumberDisplay(totalQty, Number.isInteger(totalQty) ? 0 : 2);
  document.querySelector("#purchase-history-badge").textContent = `${filtered.length} รายการ`;

  const body = document.querySelector("#purchase-history-body");
  body.replaceChildren();
  if (filtered.length === 0) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.className = "empty-row";
    cell.colSpan = 7;
    cell.textContent = purchaseHistory.length === 0
      ? "ยังไม่มีประวัติการซื้อของลูกค้า (เพิ่มรายการด้านบน หรือนำเข้าจากเมนูนำเข้าไฟล์)"
      : "ไม่พบรายการตามตัวกรองที่เลือก";
    row.append(cell);
    body.append(row);
    return;
  }

  for (const item of filtered) {
    const row = document.createElement("tr");

    const dateCell = document.createElement("td");
    dateCell.textContent = formatDisplayDate(item.date);
    row.append(dateCell);

    const customerCell = document.createElement("td");
    customerCell.textContent = String(item.customerName || "—");
    row.append(customerCell);

    const barcodeCell = document.createElement("td");
    barcodeCell.textContent = getPurchaseBarcode(item) || "—";
    row.append(barcodeCell);

    const productCell = document.createElement("td");
    productCell.textContent = String(item.productName || "—");
    row.append(productCell);

    const qtyCell = document.createElement("td");
    qtyCell.className = "num";
    const qtyNum = Number(item.quantity);
    qtyCell.textContent = Number.isFinite(qtyNum)
      ? formatNumberDisplay(qtyNum, Number.isInteger(qtyNum) ? 0 : 2)
      : String(item.quantity ?? "—");
    row.append(qtyCell);

    const unitCell = document.createElement("td");
    unitCell.textContent = String(item.unit || "—");
    row.append(unitCell);

    const actionCell = document.createElement("td");
    const removeButton = document.createElement("button");
    removeButton.type = "button";
    removeButton.className = "remove-button";
    removeButton.dataset.removePurchaseId = item.id;
    removeButton.textContent = "ลบ";
    actionCell.append(removeButton);
    row.append(actionCell);

    body.append(row);
  }
}

document.querySelector("#purchase-history-form")?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const data = new FormData(form);
  const record = {
    id: `ph_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    date: String(data.get("date") ?? "").trim(),
    customerName: String(data.get("customerName") ?? "").trim(),
    barcode: String(data.get("barcode") ?? "").trim(),
    productName: String(data.get("productName") ?? "").trim(),
    quantity: parseNumberCell(data.get("quantity")),
    unit: String(data.get("unit") ?? "").trim(),
    amount: parseNumberCell(data.get("amount")),
    note: String(data.get("note") ?? "").trim(),
    source: "manual"
  };
  if (!record.customerName || !record.productName) {
    setGlobalStatus("กรุณากรอกชื่อลูกค้าและรายการสินค้า", true);
    return;
  }
  await loadPurchaseHistory(); // รอข้อมูลจาก Firestore โหลดเสร็จก่อน ไม่ให้แถวใหม่ถูกเขียนทับ
  purchaseHistory.unshift(record);
  if (await persistPurchaseHistory()) {
    setGlobalStatus("บันทึกประวัติการซื้อของลูกค้าแล้ว");
    form.reset();
    document.querySelector("#purchase-date-input").value = record.date || new Date().toISOString().slice(0, 10);
    renderPurchaseHistoryPage();
  } else {
    purchaseHistory.shift();
  }
});

document.querySelector("#purchase-history-body")?.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-remove-purchase-id]");
  if (!button) return;
  const targetId = button.dataset.removePurchaseId;
  const original = purchaseHistory;
  setPurchaseHistory(original.filter((item) => item.id !== targetId));
  if (await persistPurchaseHistory()) {
    setGlobalStatus("ลบรายการแล้ว");
    renderPurchaseHistoryPage();
  } else {
    setPurchaseHistory(original);
  }
});

for (const selector of [
  "#history-customer-filter",
  "#history-month-filter",
  "#history-search-input",
  "#history-date-from",
  "#history-date-to"
]) {
  const element = document.querySelector(selector);
  if (element) {
    element.addEventListener("input", renderPurchaseHistoryPage);
    element.addEventListener("change", renderPurchaseHistoryPage);
  }
}

document.querySelector("#history-filter-clear")?.addEventListener("click", () => {
  document.querySelector("#history-customer-filter").value = "";
  document.querySelector("#history-month-filter").value = "";
  document.querySelector("#history-search-input").value = "";
  document.querySelector("#history-date-from").value = "";
  document.querySelector("#history-date-to").value = "";
  renderPurchaseHistoryPage();
});
