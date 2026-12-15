/**
 * @file แปลงตัวเลขและบาร์โค้ด
 */

export function parseNumberCell(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  const cleaned = String(value ?? "").replace(/,/g, "").trim();
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function formatBarcodeCell(value) {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return String(value ?? "").trim();
}

export function formatNumberDisplay(value, decimals = 2) {
  const num = Number(value);
  if (!Number.isFinite(num)) return "0";
  return num.toLocaleString("th-TH", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });
}
