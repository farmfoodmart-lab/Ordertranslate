/**
 * @file หน้าเปรียบเทียบคำ: เลือกลูกค้าแล้วแปลงชื่อสินค้าอัตโนมัติ
 */
import { settings } from "../core/settings-store.js";
import { getCustomerUsageCounts, recordCustomerUsage, customerNameKey } from "../order/customers.js";
import { translateText } from "../order/product-comparisons.js";

export function renderCustomerOptions() {
  const customerInput = document.querySelector("#customer-select");
  if (!customerInput.value && settings.customers.length === 0) {
    customerInput.placeholder = "ยังไม่มีรายชื่อลูกค้า";
  } else {
    customerInput.placeholder = "พิมพ์เพื่อค้นหาหรือเลือกลูกค้า";
  }
  renderCustomerMenu();
}

/** ใช้ร่วมกับช่องชื่อลูกค้าในหน้าส่งคำขอ: กรองตามที่พิมพ์ ลูกค้าที่ใช้บ่อยอยู่บน */
export function renderCustomerMenu(
  customerInput = document.querySelector("#customer-select"),
  menu = document.querySelector("#customer-options-menu")
) {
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
  firstInput.focus();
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
  return translateText(text, customer.productComparisons);
}

export function updateAutomaticComparison() {
  const firstText = firstInput.value;
  const translated = translateProductText(firstText);
  secondInput.value = translated;
  lockSearchUntilCustomer();
  // ช่องสินค้าว่าง: ยังไม่พิมพ์ = คำอธิบายช่อง · พิมพ์แล้วแปลงไม่ได้ = ไม่พบสินค้า
  secondInput.placeholder = !firstInput.disabled && firstText.trim()
    ? "ไม่พบสินค้า"
    : "แสดงคำที่แปลงอัตโนมัติ";
}

/** ช่องคำค้นหาใช้ได้เมื่อชื่อลูกค้าตรงกับรายชื่อแล้วเท่านั้น */
function lockSearchUntilCustomer() {
  firstInput.disabled = !getSelectedCustomerForComparison();
  firstInput.placeholder = firstInput.disabled ? "เลือกชื่อลูกค้าก่อน" : "พิมพ์ข้อความแรกที่นี่";
}

/** เข้าหน้านี้: ยังไม่มีลูกค้าให้โฟกัสช่องชื่อลูกค้า มีแล้วโฟกัสช่องคำค้นหา */
function focusCompareInput() {
  lockSearchUntilCustomer();
  (firstInput.disabled ? customerSelectInput : firstInput).focus();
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
  updateAutomaticComparison();
  inputError.hidden = true;
  focusCompareInput();
});

const comparePage = document.querySelector("#compare-page");
new MutationObserver(() => {
  if (!comparePage.hidden) focusCompareInput();
}).observe(comparePage, { attributes: true, attributeFilter: ["hidden"] });
focusCompareInput();
