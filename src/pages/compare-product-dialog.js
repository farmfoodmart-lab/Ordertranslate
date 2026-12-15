/**
 * @file กล่องเทียบสินค้าลูกค้ากับสินค้าร้าน
 */
import { settings, persistSettings } from "../core/settings-store.js";
import { normalizeProductComparisons } from "../order/product-comparisons.js";
import { updateAutomaticComparison } from "./compare-page.js";

export let activeCompareCustomerCode = "";
export let activeCompareGroups = [];


export function openCompareProductDialog(customerCode) {
  const customer = settings.customers.find((item) => String(item.code) === String(customerCode));
  if (!customer) return;

  activeCompareCustomerCode = String(customerCode);
  document.querySelector("#compare-product-dialog-title").textContent =
    `เทียบสินค้า — ${customer.name}`;
  activeCompareGroups = normalizeProductComparisons(customer.productComparisons, settings.products);
  renderCompareProductTable();

  document.querySelector("#compare-product-dialog").showModal();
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

        customerBox.append(customerInput, removeCustomerButton);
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

      storeBox.append(storeInput, removeStoreButton);
      storeCell.append(storeBox);

      if (storeIndex === group.storeProducts.length - 1) {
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

document.querySelector("#add-customer-compare-button").addEventListener("click", () => {
  addCustomerComparisonGroup();
});

document.querySelector("#compare-product-dialog-close").addEventListener("click", () => {
  saveCompareProductDialog();
  document.querySelector("#compare-product-dialog").close();
});

document.querySelector("#compare-product-dialog").addEventListener("close", () => {
  saveCompareProductDialog();
});
