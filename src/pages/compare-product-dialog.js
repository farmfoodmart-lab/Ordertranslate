/**
 * @file กล่องเทียบสินค้าลูกค้ากับสินค้าร้าน
 *
 * Guest (ไม่ได้ล็อกอิน) อ่านได้อย่างเดียว เห็นการแก้จากเครื่องอื่นแบบเรียลไทม์
 */
import { settings, persistSettings } from "../core/settings-store.js";
import { customerDb, firebaseAuth, firebaseErrorDetails } from "../core/firebase.js";
import { setGlobalStatus } from "../components/notifications.js";
import { normalizeProductComparisons, addPurchasedProducts } from "../order/product-comparisons.js";
import { loadPurchaseHistory } from "../core/purchase-store.js";
import { customerNameKey } from "../order/customers.js";
import { updateAutomaticComparison, getSelectedCustomerForComparison, inputError } from "./compare-page.js";

export let activeCompareCustomerCode = "";
export let activeCompareGroups = [];
let activeCompareName = "";
/** คู่สินค้าตอนเปิดกล่อง: ไม่ได้แก้อะไร = ไม่เขียนทับของที่เครื่องอื่นอาจเพิ่งบันทึก */
let openedComparisons = "";

export function openCompareProductDialog(customerCode) {
  const customer = settings.customers.find((item) => String(item.code) === String(customerCode));
  if (!customer) return;

  activeCompareCustomerCode = String(customerCode);
  activeCompareName = customerNameKey(customer.name);
  document.querySelector("#compare-product-dialog-title").textContent =
    `เทียบสินค้า — ${customer.name}`;
  document.querySelector("#add-customer-compare-button").hidden = isReadOnly();
  document.querySelector("#pull-history-products-button").hidden = isReadOnly();
  showCustomerComparisons(customer);

  document.querySelector("#compare-product-dialog").showModal();
}

/** เปิดกล่องของลูกค้าตามคำขอ เติมคู่ที่ขอไว้ให้ แล้ววางเคอร์เซอร์ที่สินค้าร้าน · ปิดกล่อง = บันทึก */
export function openCompareForRequest(customerCode, customerProduct, storeProduct) {
  openCompareProductDialog(customerCode);
  if (isReadOnly()) return;
  const key = customerNameKey(customerProduct);
  const storeKey = customerNameKey(storeProduct);
  let group = activeCompareGroups.find((item) => customerNameKey(item.customerProduct) === key)
    // มีสินค้าร้านที่เสนอมาอยู่แล้วแต่ยังไม่มีคำลูกค้า: เติมในแถวเดิม ไม่สร้างซ้ำ
    || (storeKey && activeCompareGroups.find((item) => !item.customerProduct.trim()
      && item.storeProducts.some((value) => customerNameKey(value) === storeKey)));
  if (!group) {
    group = { customerProduct: "", storeProducts: [""] };
    activeCompareGroups.unshift(group);
  }
  group.customerProduct = customerProduct;
  if (storeProduct && !group.storeProducts.some((value) => value.trim())) group.storeProducts = [storeProduct];
  renderCompareProductTable({ side: "storeProduct", groupIndex: activeCompareGroups.indexOf(group), storeIndex: 0 });
}

/** Guest อ่านได้อย่างเดียว · ล็อกอินแล้ว (Google หรือบัญชีรหัสผ่าน) จึงแก้ได้ */
const isReadOnly = () => !(firebaseAuth && firebaseAuth.currentUser);

function groupsForCustomer(customer) {
  // Guest เห็นเฉพาะคู่สินค้าที่บันทึกบนคลาวด์ ไม่เติมสินค้าร้านให้เอง
  if (isReadOnly()) return customer.comparisonsInCloud ? cleanComparisons(customer.productComparisons || []) : [];
  return normalizeProductComparisons(customer.productComparisons, settings.products);
}

function showCustomerComparisons(customer) {
  activeCompareGroups = groupsForCustomer(customer);
  openedComparisons = JSON.stringify(cleanComparisons(activeCompareGroups));
  document.querySelector("#pull-history-products-status").textContent =
    isReadOnly() && activeCompareGroups.length === 0 ? "ยังไม่มีคู่เทียบสินค้าของลูกค้ารายนี้" : "";
  renderCompareProductTable();
}

// เครื่องอื่นบันทึกขณะกล่องเปิดอยู่: แสดงของใหม่ทันที ยกเว้นกำลังแก้ค้างไว้
document.addEventListener("customers-updated", () => {
  if (!document.querySelector("#compare-product-dialog").open) return;
  const customer = settings.customers.find((item) => customerNameKey(item.name) === activeCompareName);
  if (!customer) return;
  if (JSON.stringify(cleanComparisons(activeCompareGroups)) !== openedComparisons) return;
  if (JSON.stringify(cleanComparisons(groupsForCustomer(customer))) === openedComparisons) return;
  activeCompareCustomerCode = String(customer.code);
  showCustomerComparisons(customer);
});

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
    const isLocked = isReadOnly();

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
            if (activeCompareGroups.length > 1) {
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
  if (!activeCompareCustomerCode || isReadOnly()) return;
  // หาด้วยชื่อ: รหัสอาจเปลี่ยนเมื่อเครื่องอื่นอัปเดตรายชื่อระหว่างเปิดกล่อง
  const customer = settings.customers.find((item) => customerNameKey(item.name) === activeCompareName);
  if (!customer) return;

  const comparisons = cleanComparisons(activeCompareGroups);
  const serialized = JSON.stringify(comparisons);
  const changed = serialized !== openedComparisons;
  if (changed) {
    openedComparisons = serialized;
    customer.productComparisons = comparisons;
    persistSettings();
    updateAutomaticComparison();
  }
  // ไม่ได้แก้และคลาวด์มีอยู่แล้ว ไม่ต้องเขียนซ้ำ · ยังไม่มีบนคลาวด์ = ส่งของในเครื่องนี้ขึ้นไป
  if (changed || !customer.comparisonsInCloud) uploadComparisons(customer);
}

function cleanComparisons(groups) {
  return groups
    .map((group) => ({
      customerProduct: String(group.customerProduct ?? "").trim(),
      storeProducts: (Array.isArray(group.storeProducts) ? group.storeProducts : [])
        .map((value) => String(value ?? "").trim())
        .filter(Boolean)
    }))
    .filter((group) => group.customerProduct || group.storeProducts.length > 0);
}

/** ส่งคู่สินค้าขึ้น Firestore ให้เครื่องอื่นเห็น */
async function uploadComparisons(customer) {
  if (!customerDb || isReadOnly()) return;
  if (!Array.isArray(customer.productComparisons)) return;
  customer.comparisonsInCloud = true; // กันส่งซ้ำระหว่างรอคลาวด์ตอบ
  try {
    const collection = customerDb.collection("customers");
    const data = { productComparisons: customer.productComparisons };
    if (customer.id) {
      await collection.doc(customer.id).update(data);
    } else {
      const reference = collection.doc();
      customer.id = reference.id;
      await reference.set({ ...data, code: Number(customer.code) || customer.code, name: customer.name, phone: customer.phone || "" });
    }
    setGlobalStatus(`บันทึกคู่สินค้าของ ${customer.name} ให้ทุกเครื่องแล้ว`);
  } catch (error) {
    customer.comparisonsInCloud = false; // ปิดกล่องครั้งหน้าจะส่งใหม่
    setGlobalStatus(`ส่งคู่สินค้าขึ้น Firebase ไม่สำเร็จ: ${firebaseErrorDetails(error)}`, true);
  }
}

// ส่งคู่สินค้าที่ยังอยู่แค่ในเครื่องนี้ขึ้นคลาวด์เอง · เติมเฉพาะลูกค้าที่คลาวด์ยังไม่มี จึงไม่ทับของใคร
let cloudCustomersLoaded = false; // ก่อนโหลดเสร็จยังไม่รู้ว่าคลาวด์มีอะไร ห้ามส่ง
/** ลองส่งรายละครั้งต่อการล็อกอิน: ถ้า Rules ปฏิเสธจะไม่วนส่งซ้ำ */
const autoUploadTried = new Set();

async function uploadLocalComparisons() {
  if (!cloudCustomersLoaded || !customerDb || isReadOnly()) return;
  const pending = settings.customers.filter((customer) =>
    customer.id && !customer.comparisonsInCloud && !autoUploadTried.has(customer.id)
    && Array.isArray(customer.productComparisons) && cleanComparisons(customer.productComparisons).length > 0);
  if (pending.length === 0) return;
  pending.forEach((customer) => autoUploadTried.add(customer.id));
  setGlobalStatus(`กำลังส่งคู่สินค้าขึ้นคลาวด์ ${pending.length} ราย...`);
  try {
    for (const customer of pending) {
      await customerDb.collection("customers").doc(customer.id)
        .update({ productComparisons: cleanComparisons(customer.productComparisons) });
    }
    setGlobalStatus(`ส่งคู่สินค้าขึ้นคลาวด์แล้ว ${pending.length} ราย ทุกเครื่องเห็นได้`);
  } catch (error) {
    setGlobalStatus(`ส่งคู่สินค้าขึ้น Firebase ไม่สำเร็จ: ${firebaseErrorDetails(error)}`, true);
  }
}

document.addEventListener("customers-updated", () => {
  cloudCustomersLoaded = true;
  uploadLocalComparisons();
});
if (firebaseAuth) {
  firebaseAuth.onAuthStateChanged(() => {
    autoUploadTried.clear();
    uploadLocalComparisons();
  });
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
  document.querySelector("#compare-product-dialog").close(); // อีเวนต์ close เป็นตัวบันทึก
});

document.querySelector("#compare-product-dialog").addEventListener("close", () => {
  saveCompareProductDialog();
});
