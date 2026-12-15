/**
 * @file กฎเกี่ยวกับลูกค้า: คีย์ชื่อ เรียงรหัส และสถิติการเลือกใช้
 */

export const customerUsageStorageKey = "order-translator-customer-usage-v1";

export function getCustomerUsageCounts() {
  try {
    const parsed = JSON.parse(localStorage.getItem(customerUsageStorageKey) || "{}");
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch (error) {
    return {};
  }
}

export function recordCustomerUsage(customerName) {
  const usage = getCustomerUsageCounts();
  const key = customerNameKey(customerName);
  usage[key] = (Number(usage[key]) || 0) + 1;
  localStorage.setItem(customerUsageStorageKey, JSON.stringify(usage));
}

export function customerNameKey(name) {
  return String(name ?? "").trim().normalize("NFC").toLocaleLowerCase();
}

export function compareCustomerCodes(left, right) {
  const leftCode = Number(left.code);
  const rightCode = Number(right.code);
  const leftIsNumeric = Number.isSafeInteger(leftCode) && leftCode > 0;
  const rightIsNumeric = Number.isSafeInteger(rightCode) && rightCode > 0;
  if (leftIsNumeric && rightIsNumeric) return leftCode - rightCode;
  if (leftIsNumeric) return -1;
  if (rightIsNumeric) return 1;
  return String(left.code).localeCompare(String(right.code));
}
