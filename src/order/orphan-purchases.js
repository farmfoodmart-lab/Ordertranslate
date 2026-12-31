/**
 * @file จัดกลุ่มประวัติการซื้อที่ไม่มีบันทึกชื่อไฟล์ใน importHistory (ข้อมูลย้ายจากเครื่องเก่า / นำเข้าล้มกลางทาง)
 */
const NOTE_PREFIX = "นำเข้า: ";

/**
 * @param {Array<{id: string, note?: string}>} rows ประวัติการซื้อทั้งหมด
 * @param {Set<string>} linkedIds id ของแถวที่ผูกกับไฟล์ในประวัติไฟล์อยู่แล้ว
 * @param {Set<string>} listedNames ชื่อไฟล์ประวัติการซื้อที่อยู่ในประวัติไฟล์ แบบไม่มีรายการ id ผูกไว้
 * @returns {Array<{fileName: string, ids: string[]}>} fileName ว่าง = ไม่ทราบไฟล์ต้นทาง
 */
export function groupOrphanPurchases(rows, linkedIds, listedNames) {
  const groups = new Map();
  for (const row of rows) {
    if (!row || linkedIds.has(row.id)) continue;
    const note = String(row.note ?? "");
    const fileName = note.startsWith(NOTE_PREFIX) ? note.slice(NOTE_PREFIX.length) : "";
    if (fileName && listedNames.has(fileName)) continue;
    if (!groups.has(fileName)) groups.set(fileName, []);
    groups.get(fileName).push(row.id);
  }
  return [...groups].map(([fileName, ids]) => ({ fileName, ids }));
}
