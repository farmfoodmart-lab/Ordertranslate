/**
 * @file แปลงและแสดงผลวันที่
 */

export function normalizeImportedDate(value) {
  if (typeof value === "number" && Number.isFinite(value) && value > 20000 && value < 90000) {
    const utcDays = Math.floor(value - 25569);
    const date = new Date(utcDays * 86400 * 1000);
    if (!Number.isNaN(date.getTime())) {
      return date.toISOString().slice(0, 10);
    }
  }
  const text = String(value ?? "").trim();
  if (!text) return "";
  const dmyMatch = text.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmyMatch) {
    let year = Number(dmyMatch[3]);
    if (year > 2400) year -= 543;
    return `${year}-${dmyMatch[2].padStart(2, "0")}-${dmyMatch[1].padStart(2, "0")}`;
  }
  const ymdMatch = text.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
  if (ymdMatch) {
    let year = Number(ymdMatch[1]);
    if (year > 2400) year -= 543;
    return `${year}-${ymdMatch[2].padStart(2, "0")}-${ymdMatch[3].padStart(2, "0")}`;
  }
  return text;
}

export function toDateOnly(value) {
  const normalized = normalizeImportedDate(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(normalized)) return normalized;
  const match = String(value ?? "").match(/\d{1,4}[-\/]\d{1,2}[-\/]\d{1,2}/);
  if (match) return normalizeImportedDate(match[0]);
  return normalized;
}

export function formatDateTimeForDisplay(value) {
  const text = String(value ?? "").trim();
  if (!text) return "";
  
  // Try to parse Excel date number (serial date)
  if (typeof value === "number" && Number.isFinite(value) && value > 20000 && value < 90000) {
    const utcDays = Math.floor(value - 25569);
    const msDay = (value - 25569 - utcDays) * 86400 * 1000;
    const date = new Date(utcDays * 86400 * 1000 + msDay);
    if (!Number.isNaN(date.getTime())) {
      const day = String(date.getDate()).padStart(2, "0");
      const month = String(date.getMonth() + 1).padStart(2, "0");
      const year = date.getFullYear();
      const hours = String(date.getHours()).padStart(2, "0");
      const minutes = String(date.getMinutes()).padStart(2, "0");
      return `${day}/${month}/${year} ${hours}:${minutes}`;
    }
  }
  
  // Try to parse datetime string (various formats)
  const datetimeMatch = text.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (datetimeMatch) {
    let year = Number(datetimeMatch[3]);
    if (year > 2400) year -= 543;
    const day = String(datetimeMatch[1]).padStart(2, "0");
    const month = String(datetimeMatch[2]).padStart(2, "0");
    const hours = String(datetimeMatch[4]).padStart(2, "0");
    const minutes = String(datetimeMatch[5]).padStart(2, "0");
    return `${day}/${month}/${year} ${hours}:${minutes}`;
  }
  
  // Try to parse date only (DD/MM/YYYY or YYYY-MM-DD)
  const dmyMatch = text.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmyMatch) {
    let year = Number(dmyMatch[3]);
    if (year > 2400) year -= 543;
    const day = String(dmyMatch[1]).padStart(2, "0");
    const month = String(dmyMatch[2]).padStart(2, "0");
    return `${day}/${month}/${year}`;
  }
  
  const ymdMatch = text.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
  if (ymdMatch) {
    let year = Number(ymdMatch[1]);
    if (year > 2400) year -= 543;
    const month = String(ymdMatch[2]).padStart(2, "0");
    const day = String(ymdMatch[3]).padStart(2, "0");
    return `${day}/${month}/${year}`;
  }
  
  return text;
}

export function formatDisplayDate(dateStr) {
  const text = String(dateStr ?? "").trim();
  if (!text) return "—";
  
  // Check for datetime format (YYYY-MM-DD HH:MM:SS or YYYY-MM-DDTHH:MM:SS)
  const datetimeMatch = text.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/);
  if (datetimeMatch) {
    const day = datetimeMatch[3];
    const month = datetimeMatch[2];
    const year = datetimeMatch[1];
    const hours = datetimeMatch[4];
    const minutes = datetimeMatch[5];
    return `${day}/${month}/${year} ${hours}:${minutes}`;
  }
  
  // Date only format (YYYY-MM-DD)
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) return `${match[3]}/${match[2]}/${match[1]}`;
  
  return text;
}

export const THAI_MONTHS = [
  "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
  "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"
];

export function formatThaiMonth(yyyymm) {
  const match = String(yyyymm ?? "").match(/^(\d{4})-(\d{2})$/);
  if (!match) return String(yyyymm);
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (!Number.isFinite(year) || month < 1 || month > 12) return String(yyyymm);
  return `${THAI_MONTHS[month - 1]} ${year}`;
}
