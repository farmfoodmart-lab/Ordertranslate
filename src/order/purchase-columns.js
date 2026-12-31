/**
 * @file หาคอลัมน์และแปลงแถว Excel เป็นประวัติการซื้อ
 */
import { toDateOnly } from "../utils/date.js";
import { parseNumberCell, formatBarcodeCell } from "../utils/format.js";

export function columnIndexFromLetter(letter) {
  let index = 0;
  for (const character of String(letter).toUpperCase()) {
    index = index * 26 + (character.charCodeAt(0) - 64);
  }
  return index - 1;
}

export function parsePurchaseHistoryRows(rows, fileName) {
  const allRows = Array.isArray(rows) ? rows : [];
  const fixedColumns = {
    dateCol: columnIndexFromLetter("D"),
    customerCol: columnIndexFromLetter("AZ"),
    productCol: columnIndexFromLetter("T"),
    qtyCol: columnIndexFromLetter("W"),
    unitCol: columnIndexFromLetter("AX"),
    amountCol: columnIndexFromLetter("R")
  };

  function mappingForRow(row) {
    const headers = Array.isArray(row)
      ? row.map((cell) => String(cell ?? "").trim().toLowerCase())
      : [];
    const findColumn = (patterns) => headers.findIndex((header) =>
      patterns.some((pattern) => header.includes(pattern))
    );
    return {
      dateCol: findColumn(["วันที่", "date", "วัน"]),
      customerCol: findColumn(["ชื่อลูกค้า", "ลูกค้า", "customer", "บริษัท", "ผู้ซื้อ"]),
      productCol: findColumn(["สินค้า", "รายการ", "product", "item", "รายละเอียด"]),
      qtyCol: findColumn(["จำนวน", "qty", "quantity", "ปริมาณ"]),
      unitCol: findColumn(["หน่วย", "unit"]),
      amountCol: findColumn(["ยอด", "รวม", "ราคา", "amount", "total", "price", "บาท"]),
      noteCol: findColumn(["หมายเหตุ", "note", "remark", "เลขที่", "บิล", "อ้างอิง"])
    };
  }

  let mapping = null;
  let dataStartIndex = 1;
  let bestScore = -1;
  const headerScanLimit = Math.min(10, allRows.length);
  for (let rowIndex = 0; rowIndex < headerScanLimit; rowIndex += 1) {
    const candidate = mappingForRow(allRows[rowIndex]);
    const essentialColumns = [
      candidate.dateCol, candidate.customerCol, candidate.productCol,
      candidate.qtyCol, candidate.unitCol, candidate.amountCol
    ].filter((column) => column >= 0);
    const score = new Set(essentialColumns).size;
    if (candidate.customerCol >= 0 && candidate.productCol >= 0
      && candidate.customerCol !== candidate.productCol
      && score >= 3 && score > bestScore) {
      bestScore = score;
      mapping = candidate;
      dataStartIndex = rowIndex + 1;
    }
  }

  if (mapping) {
    const alignedWithFixedLayout = Object.keys(fixedColumns)
      .some((key) => mapping[key] === fixedColumns[key]);
    if (alignedWithFixedLayout) {
      for (const key of Object.keys(fixedColumns)) {
        if (mapping[key] === -1) mapping[key] = fixedColumns[key];
      }
    }
  } else {
    // ไฟล์ประวัติการซื้อขาย: วันที่และเวลา = คอลัมน์ D,
    // บาร์โค้ดสินค้า = คอลัมน์ R, ชื่อสินค้า = คอลัมน์ T,
    // จำนวน = คอลัมน์ W, หน่วย = คอลัมน์ AX, ชื่อลูกค้า = คอลัมน์ AZ
    mapping = { ...fixedColumns, noteCol: -1 };
    for (let rowIndex = 0; rowIndex < headerScanLimit; rowIndex += 1) {
      const row = allRows[rowIndex];
      if (!Array.isArray(row)) continue;
      const customerHeader = String(row[fixedColumns.customerCol] ?? "");
      const productHeader = String(row[fixedColumns.productCol] ?? "");
      if (customerHeader.includes("ลูกค้า") && /สินค้า|รายการ/.test(productHeader)) {
        dataStartIndex = rowIndex + 1;
        break;
      }
    }
  }

  const { dateCol, customerCol, productCol, qtyCol, unitCol, amountCol, noteCol } = mapping;
  const amountColumnIsBarcode = amountCol === fixedColumns.amountCol;
  const records = [];
  for (let rowIndex = dataStartIndex; rowIndex < allRows.length; rowIndex += 1) {
    const row = allRows[rowIndex];
    if (!Array.isArray(row) || row.every((cell) => String(cell ?? "").trim() === "")) continue;
    const customerName = customerCol >= 0 ? String(row[customerCol] ?? "").trim() : "";
    const productName = productCol >= 0
      ? String(row[productCol] ?? "").trim()
      : row.map((cell) => String(cell ?? "").trim()).filter(Boolean).join(" | ");
    if (!customerName && !productName) continue;

    const dateValue = dateCol >= 0 ? toDateOnly(row[dateCol]) : "";
    const amountCellValue = amountCol >= 0 ? row[amountCol] : "";
    records.push({
      // มีชื่อไฟล์ด้วย: ไฟล์คนละไฟล์ที่แถว/วันที่/สินค้าตรงกัน ต้องไม่ถูกมองเป็นแถวซ้ำแล้วข้ามไป
      id: `ph_${fileName}_${rowIndex}_${dateValue}|${productName}`,
      date: dateValue,
      customerName: customerName || "ไม่ระบุลูกค้า",
      productName: productName || "—",
      quantity: qtyCol >= 0 ? parseNumberCell(row[qtyCol]) : 1,
      unit: unitCol >= 0 ? String(row[unitCol] ?? "").trim() : "",
      barcode: amountColumnIsBarcode ? formatBarcodeCell(amountCellValue) : "",
      amount: amountColumnIsBarcode ? 0 : parseNumberCell(amountCellValue),
      note: noteCol >= 0 ? String(row[noteCol] ?? "").trim() : (fileName ? `นำเข้า: ${fileName}` : ""),
      source: "import"
    });
  }
  return records;
}

export function detectPurchaseHistoryColumns(rows) {
  const fixedColumns = {
    dateCol: columnIndexFromLetter("D"),
    customerCol: columnIndexFromLetter("AZ"),
    productCol: columnIndexFromLetter("T"),
    qtyCol: columnIndexFromLetter("W"),
    unitCol: columnIndexFromLetter("AX"),
    amountCol: columnIndexFromLetter("R")
  };

  function mappingForRow(row) {
    const headers = Array.isArray(row)
      ? row.map((cell) => String(cell ?? "").trim().toLowerCase())
      : [];
    const findColumn = (patterns) => headers.findIndex((header) =>
      patterns.some((pattern) => header.includes(pattern))
    );
    return {
      dateCol: findColumn(["วันที่", "date", "วัน", "เวลา", "datetime"]),
      customerCol: findColumn(["ชื่อลูกค้า", "ลูกค้า", "customer", "บริษัท", "ผู้ซื้อ"]),
      productCol: findColumn(["สินค้า", "รายการ", "product", "item", "รายละเอียด", "ชื่อสินค้า"]),
      qtyCol: findColumn(["จำนวน", "qty", "quantity", "ปริมาณ"]),
      unitCol: findColumn(["หน่วย", "unit"]),
      amountCol: findColumn(["ยอด", "รวม", "ราคา", "amount", "total", "price", "บาท"]),
      noteCol: findColumn(["หมายเหตุ", "note", "remark", "เลขที่", "บิล", "อ้างอิง"])
    };
  }

  let mapping = null;
  let dataStartIndex = 1;
  let bestScore = -1;
  const headerScanLimit = Math.min(10, rows.length);
  for (let rowIndex = 0; rowIndex < headerScanLimit; rowIndex += 1) {
    const candidate = mappingForRow(rows[rowIndex]);
    const essentialColumns = [
      candidate.dateCol, candidate.customerCol, candidate.productCol,
      candidate.qtyCol, candidate.unitCol, candidate.amountCol
    ].filter((column) => column >= 0);
    const score = new Set(essentialColumns).size;
    if (candidate.customerCol >= 0 && candidate.productCol >= 0
      && candidate.customerCol !== candidate.productCol
      && score >= 3 && score > bestScore) {
      bestScore = score;
      mapping = candidate;
      dataStartIndex = rowIndex + 1;
    }
  }

  if (mapping) {
    const alignedWithFixedLayout = Object.keys(fixedColumns)
      .some((key) => mapping[key] === fixedColumns[key]);
    if (alignedWithFixedLayout) {
      for (const key of Object.keys(fixedColumns)) {
        if (mapping[key] === -1) mapping[key] = fixedColumns[key];
      }
    }
  } else {
    mapping = { ...fixedColumns, noteCol: -1 };
    for (let rowIndex = 0; rowIndex < headerScanLimit; rowIndex += 1) {
      const row = rows[rowIndex];
      if (!Array.isArray(row)) continue;
      const customerHeader = String(row[fixedColumns.customerCol] ?? "");
      const productHeader = String(row[fixedColumns.productCol] ?? "");
      if (customerHeader.includes("ลูกค้า") && /สินค้า|รายการ/.test(productHeader)) {
        dataStartIndex = rowIndex + 1;
        break;
      }
    }
  }

  return { mapping, dataStartIndex };
}
