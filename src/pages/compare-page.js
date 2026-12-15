/**
 * @file หน้าเปรียบเทียบคำ: เลือกลูกค้าแล้วแปลงชื่อสินค้าอัตโนมัติ
 */
import { settings } from "../core/settings-store.js";
import { getCustomerUsageCounts, recordCustomerUsage, customerNameKey } from "../order/customers.js";
import { normalizeProductComparisons } from "../order/product-comparisons.js";

export function renderCustomerOptions() {
  const customerInput = document.querySelector("#customer-select");
  if (!customerInput.value && settings.customers.length === 0) {
    customerInput.placeholder = "ยังไม่มีรายชื่อลูกค้า";
  } else {
    customerInput.placeholder = "พิมพ์เพื่อค้นหาหรือเลือกลูกค้า";
  }
  renderCustomerMenu();
}

export function renderCustomerMenu() {
  const customerInput = document.querySelector("#customer-select");
  const menu = document.querySelector("#customer-options-menu");
  const query = customerNameKey(customerInput.value);
  const usage = getCustomerUsageCounts();
  const matches = settings.customers.filter((customer) =>
    customerNameKey(customer.name).includes(query)
  ).sort((left, right) =>
    (usage[customerNameKey(right.name)] || 0) - (usage[customerNameKey(left.name)] || 0)
    || String(left.name).localeCompare(String(right.name), "th")
  );
  menu.replaceChildren();

  if (matches.length === 0) {
    const empty = document.createElement("p");
    empty.className = "customer-options-empty";
    empty.textContent = settings.customers.length
      ? "ไม่พบชื่อลูกค้าที่ค้นหา"
      : "ยังไม่มีรายชื่อลูกค้า";
    menu.append(empty);
  } else {
    for (const customer of matches) {
      const option = document.createElement("button");
      option.type = "button";
      option.className = "customer-option";
      option.dataset.customerName = customer.name;
      option.textContent = customer.name;
      option.setAttribute("role", "option");
      menu.append(option);
    }
  }
}

export function setCustomerMenuOpen(isOpen) {
  const menu = document.querySelector("#customer-options-menu");
  const input = document.querySelector("#customer-select");
  menu.hidden = !isOpen;
  input.setAttribute("aria-expanded", String(isOpen));
  if (isOpen) renderCustomerMenu();
}

export const customerSelectInput = document.querySelector("#customer-select");
customerSelectInput.addEventListener("input", () => {
  setCustomerMenuOpen(true);
});
customerSelectInput.addEventListener("focus", () => {
  setCustomerMenuOpen(true);
});
document.querySelector("#customer-options-menu").addEventListener("mousedown", (event) => {
  const option = event.target.closest("[data-customer-name]");
  if (!option) return;
  event.preventDefault();
  customerSelectInput.value = option.dataset.customerName;
  recordCustomerUsage(option.dataset.customerName);
  setCustomerMenuOpen(false);
  updateAutomaticComparison();
});
document.addEventListener("pointerdown", (event) => {
  if (!event.target.closest(".combobox")) {
    setCustomerMenuOpen(false);
  }
});

export const firstInput = document.querySelector("#first-word");
export const secondInput = document.querySelector("#second-word");
export const inputError = document.querySelector("#input-error");

export function getSelectedCustomerForComparison() {
  const name = customerNameKey(document.querySelector("#customer-select").value);
  if (!name) return null;
  return settings.customers.find(
    (customer) => customerNameKey(customer.name) === name
  ) || null;
}

export function translateProductText(text) {
  const customer = getSelectedCustomerForComparison();
  if (!customer || !Array.isArray(customer.productComparisons)) return "";

  const groups = normalizeProductComparisons(customer.productComparisons, []);
  const replacements = new Map();
  for (const group of groups) {
    const customerName = group.customerProduct.trim();
    const storeNames = group.storeProducts.map((value) => value.trim()).filter(Boolean);
    if (!customerName || storeNames.length === 0) continue;

    replacements.set(customerName.normalize("NFC"), storeNames.join(", "));
    for (const storeName of storeNames) {
      replacements.set(storeName.normalize("NFC"), customerName);
    }
  }

  const sources = Array.from(replacements.keys())
    .sort((left, right) => right.length - left.length)
    .map((source) => source.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (sources.length === 0) return "";

  const normalizedText = text.normalize("NFC");
  const pattern = new RegExp(sources.join("|"), "g");
  const translated = normalizedText.replace(pattern, (match) => {
    return replacements.get(match.normalize("NFC")) ?? match;
  });
  return translated === normalizedText ? "" : translated;
}

export function updateAutomaticComparison() {
  const firstText = firstInput.value;
  const translated = translateProductText(firstText);
  secondInput.value = translated;
}

firstInput.addEventListener("input", updateAutomaticComparison);
customerSelectInput.addEventListener("input", updateAutomaticComparison);
customerSelectInput.addEventListener("change", () => {
  const exactCustomer = settings.customers.find(
    (customer) => customerNameKey(customer.name) === customerNameKey(customerSelectInput.value)
  );
  if (exactCustomer) recordCustomerUsage(exactCustomer.name);
});

document.querySelector("#clear-button").addEventListener("click", () => {
  firstInput.value = "";
  secondInput.value = "";
  inputError.hidden = true;
  firstInput.focus();
});
