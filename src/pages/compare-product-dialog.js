/**
 * @file กล่องเทียบสินค้าลูกค้ากับสินค้าร้าน
 *
 * Guest (ไม่ได้ล็อกอิน) เพิ่มคำเทียบใหม่ได้ แต่คำเทียบที่มีอยู่แล้วแก้ไขหรือลบไม่ได้
 */
import { settings, persistSettings } from "../core/settings-store.js";
import { firebaseAuth } from "../core/firebase.js";
import { normalizeProductComparisons, addPurchasedProducts } from "../order/product-comparisons.js";
import { loadPurchaseHistory } from "../core/purchase-store.js";
import { customerNameKey } from "../order/customers.js";
import { updateAutomaticComparison, getSelectedCustomerForComparison, inputError } from "./compare-page.js";

export let activeCompareCustomerCode = "";
export let activeCompareGroups = [];
/** จำนวนกลุ่มแรกที่ล็อกไว้ (แก้ไข/ลบไม่ได้) — ใช้กับ Guest เท่านั้น */
let lockedGroupCount = 0;

/** กลุ่มที่มีข้อมูลจริง (ไม่ใช่แถวว่าง) */
const hasComparisonContent = (group) =>
  Boolean(group.customerProduct.trim() || group.storeProducts.some((value) => value.trim()));


export function openCompareProductDialog(customerCode) {
  const customer = settings.customers.find((item) => String(item.code) === String(customerCode));
  if (!customer) return;

  activeCompareCustomerCode = String(customerCode);
  document.querySelector("#pull-history-products-status").textContent = "";
  document.querySelector("#compare-product-dialog-title").textContent =
    `เทียบสินค้า — ${customer.name}`;
  activeCompareGroups = normalizeProductComparisons(customer.productComparisons, settings.products);
  lockedGroupCount = 0;
  const isGuest = !(firebaseAuth && firebaseAuth.currentUser);
  if (isGuest) {
    // Guest: ล็อกคำเทียบเดิมทั้งหมด แล้วเปิดแถวว่างไว้ให้เพิ่มคำใหม่
    activeCompareGroups = activeCompareGroups.filter(hasComparisonContent);
    lockedGroupCount = activeCompareGroups.length;
    activeCompareGroups.push({ customerProduct: "", storeProducts: [""] });
  }
  renderCompareProductTable();

  document.querySelector("#compare-product-dialog").showModal();
  // เปิดกล่องแล้วค่อยวางเคอร์เซอร์ที่แถวว่างของ Guest (showModal ย้ายโฟกัสไปปุ่มแรกเสมอ)
  if (isGuest) document.querySelector(`[data-compare-side="customerProduct"][data-group-index="${lockedGroupCount}"]`)?.focus();
}

export function createCompareActionButton(className, label, text, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.textContent = text;
  button.setAttribute("aria-label", label);
  button.title = label;
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    onClick();
  });
  return button;
}

export function addCustomerComparisonGroup() {
  const nextGroupIndex = activeCompareGroups.length;
  activeCompareGroups.push({
    customerProduct: "",
    storeProducts: [""]
  });
  renderCompareProductTable({
    side: "customerProduct",
    groupIndex: nextGroupIndex
  });
}

export function renderCompareProductTable(focusTarget = null) {
  const table = document.querySelector("#compare-product-table");
  table.querySelectorAll("tbody").forEach((tbody) => tbody.remove());

  activeCompareGroups.forEach((group, groupIndex) => {
    if (!Array.isArray(group.storeProducts) || group.storeProducts.length === 0) {
      group.storeProducts = [""];
    }

    const tbody = document.createElement("tbody");
    tbody.className = "compare-group";
    const isLocked = groupIndex < lockedGroupCount;

    group.storeProducts.forEach((storeValue, storeIndex) => {
      const row = document.createElement("tr");

      if (storeIndex === 0) {
        const customerCell = document.createElement("td");
        customerCell.className = "compare-customer-cell";
        customerCell.rowSpan = group.storeProducts.length;

        const customerBox = document.createElement("div");
        customerBox.className = "compare-product-box compare-customer-box";

        const customerInput = document.createElement("input");
        customerInput.autocomplete = "off";
        customerInput.placeholder = "สินค้าลูกค้า";
        customerInput.value = group.customerProduct;
        customerInput.dataset.compareSide = "customerProduct";
        customerInput.dataset.groupIndex = String(groupIndex);
        customerInput.readOnly = isLocked;
        customerInput.addEventListener("input", () => {
          group.customerProduct = customerInput.value;
        });

        const removeCustomerButton = createCompareActionButton(
          "compare-product-remove",
          "ลบสินค้าลูกค้า",
          "×",
          () => {
            if (activeCompareGroups.length > Math.max(1, lockedGroupCount)) {
              activeCompareGroups.splice(groupIndex, 1);
            } else {
              activeCompareGroups[0].customerProduct = "";
            }
            renderCompareProductTable({
              side: "customerProduct",
              groupIndex: Math.min(groupIndex, activeCompareGroups.length - 1)
            });
          }
        );

        customerBox.append(customerInput);
        if (!isLocked) customerBox.append(removeCustomerButton);
        customerCell.append(customerBox);
        row.append(customerCell);
      }

      const storeCell = document.createElement("td");
      storeCell.className = "compare-store-cell";

      const storeBox = document.createElement("div");
      storeBox.className = "compare-product-box compare-store-box";

      const storeInput = document.createElement("input");
      storeInput.autocomplete = "off";
      storeInput.placeholder = "สินค้าร้าน";
      storeInput.value = storeValue;
      storeInput.dataset.compareSide = "storeProduct";
      storeInput.dataset.groupIndex = String(groupIndex);
      storeInput.dataset.storeIndex = String(storeIndex);
      storeInput.readOnly = isLocked;
      storeInput.addEventListener("input", () => {
        group.storeProducts[storeIndex] = storeInput.value;
      });

      const removeStoreButton = createCompareActionButton(
        "compare-product-remove",
        "ลบสินค้าร้าน",
        "×",
        () => {
          if (group.storeProducts.length > 1) {
            group.storeProducts.splice(storeIndex, 1);
          } else {
            group.storeProducts[0] = "";
          }
          renderCompareProductTable({
            side: "storeProduct",
            groupIndex,
            storeIndex: Math.min(storeIndex, group.storeProducts.length - 1)
          });
        }
      );

      storeBox.append(storeInput);
      if (!isLocked) storeBox.append(removeStoreButton);
      storeCell.append(storeBox);

      if (!isLocked && storeIndex === group.storeProducts.length - 1) {
        const addStoreButton = createCompareActionButton(
          "compare-store-add",
          "เพิ่มสินค้าร้าน",
          "+ เพิ่มสินค้าร้าน",
          () => {
            const nextStoreIndex = group.storeProducts.length;
            group.storeProducts.push("");
            renderCompareProductTable({
              side: "storeProduct",
              groupIndex,
              storeIndex: nextStoreIndex
            });
          }
        );
        storeCell.append(addStoreButton);
      }

      row.append(storeCell);
      tbody.append(row);
    });

    table.append(tbody);
  });

  if (focusTarget) {
    const selector = focusTarget.side === "customerProduct"
      ? `[data-compare-side="customerProduct"][data-group-index="${focusTarget.groupIndex}"]`
      : `[data-compare-side="storeProduct"][data-group-index="${focusTarget.groupIndex}"][data-store-index="${focusTarget.storeIndex}"]`;
    const targetInput = table.querySelector(selector);
    if (targetInput) targetInput.focus();
  }
}

export function saveCompareProductDialog() {
  if (!activeCompareCustomerCode) return;
  const customer = settings.customers.find(
    (item) => String(item.code) === activeCompareCustomerCode
  );
  if (!customer) return;

  customer.productComparisons = activeCompareGroups
    .map((group) => ({
      customerProduct: String(group.customerProduct ?? "").trim(),
      storeProducts: (Array.isArray(group.storeProducts) ? group.storeProducts : [])
        .map((value) => String(value ?? "").trim())
        .filter(Boolean)
    }))
    .filter((group) => group.customerProduct || group.storeProducts.length > 0);

  persistSettings();
  updateAutomaticComparison();
}

// ปุ่ม "เทียบสินค้า" ในหน้าเปรียบเทียบคำ: เปิดกล่องเทียบสินค้าของลูกค้าที่เลือกอยู่
document.querySelector("#open-compare-product-button").addEventListener("click", () => {
  const customer = getSelectedCustomerForComparison();
  if (!customer) {
    inputError.textContent = "เลือกลูกค้าก่อน แล้วกด “เทียบสินค้า” อีกครั้ง";
    inputError.hidden = false;
    return;
  }
  inputError.hidden = true;
  openCompareProductDialog(customer.code);
});

document.querySelector("#add-customer-compare-button").addEventListener("click", () => {
  addCustomerComparisonGroup();
});

document.querySelector("#pull-history-products-button").addEventListener("click", async (event) => {
  const button = event.currentTarget;
  const status = document.querySelector("#pull-history-products-status");
  const code = activeCompareCustomerCode;
  const customer = settings.customers.find((item) => String(item.code) === code);
  if (!customer) return;
  button.disabled = true;
  status.textContent = "กำลังโหลดประวัติการซื้อ...";
  const history = await loadPurchaseHistory();
  button.disabled = false;
  // ปิดกล่องหรือเปลี่ยนลูกค้าระหว่างรอโหลด = ยกเลิก
  if (!document.querySelector("#compare-product-dialog").open || activeCompareCustomerCode !== code) return;
  const key = customerNameKey(customer.name);
  const rows = history.filter((row) => row && customerNameKey(row.customerName) === key);
  // ลูกค้าที่ยังไม่เคยบันทึกคู่เทียบ กล่องจะมีสินค้าร้านทั้งหมดเติมไว้ ให้ทิ้งแถวเติมอัตโนมัตินั้น เหลือเฉพาะแถวที่กรอกคำลูกค้า
  const base = Array.isArray(customer.productComparisons)
    ? activeCompareGroups
    : activeCompareGroups.filter((group) => group.customerProduct.trim());
  const result = addPurchasedProducts(base, rows);
  if (result.addedCount === 0) {
    status.textContent = rows.length === 0 ? "ไม่พบประวัติการซื้อของลูกค้ารายนี้" : "สินค้าที่เคยซื้อมีในรายการครบแล้ว";
    return;
  }
  activeCompareGroups = result.groups;
  renderCompareProductTable();
  status.textContent = `เพิ่มสินค้า ${result.addedCount.toLocaleString("th-TH")} รายการ`;
});

document.querySelector("#compare-product-dialog-close").addEventListener("click", () => {
  saveCompareProductDialog();
  document.querySelector("#compare-product-dialog").close();
});

document.querySelector("#compare-product-dialog").addEventListener("close", () => {
  saveCompareProductDialog();
});
