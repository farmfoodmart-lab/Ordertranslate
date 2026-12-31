/**
 * @file แบ่งรายการเขียน Firestore เป็นชุดตามขนาดโดยประมาณ
 */

export const MAX_BATCH_ESTIMATED_BYTES = 2 * 1024 * 1024;

export function estimateTextBytes(text) {
  return String(text).length * 3 + 16;
}

export function estimateValueBytes(value) {
  if (Array.isArray(value)) {
    return value.reduce((sum, item) => sum + estimateValueBytes(item), 32);
  }
  if (typeof value === "string") {
    return estimateTextBytes(value);
  }
  if (value && typeof value === "object") {
    let total = 32;
    for (const [key, entry] of Object.entries(value)) {
      total += estimateTextBytes(key) + estimateValueBytes(entry);
    }
    return total;
  }
  return 16;
}

export function groupIntoBatches(items, estimateItemBytes) {
  const batches = [];
  let current = [];
  let currentBytes = 0;
  for (const item of items) {
    let itemBytes = 1024;
    try {
      itemBytes = estimateItemBytes(item);
    } catch {}
    if (current.length > 0 && (current.length >= 500 || currentBytes + itemBytes > MAX_BATCH_ESTIMATED_BYTES)) {
      batches.push(current);
      current = [];
      currentBytes = 0;
    }
    current.push(item);
    currentBytes += itemBytes;
  }
  if (current.length > 0) batches.push(current);
  return batches;
}

export function chunkPurchaseIds(ids) {
  const chunks = [];
  let current = [];
  let currentBytes = 0;
  for (const id of ids) {
    const text = String(id ?? "");
    const estimatedBytes = estimateTextBytes(text);
    if (current.length > 0 && (current.length >= 500 || currentBytes + estimatedBytes > 512 * 1024)) {
      chunks.push(current);
      current = [];
      currentBytes = 0;
    }
    current.push(text);
    currentBytes += estimatedBytes;
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}

/**
 * รันงานแบบ async พร้อมกันไม่เกิน limit งาน คืนผลตามลำดับของ items
 * ถ้างานใดล้มเหลว จะไม่เริ่มงานใหม่ และโยนข้อผิดพลาดแรกออกมาหลังงานที่กำลังรันเสร็จ
 */
export async function mapWithConcurrency(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  let failure = null;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (failure === null && next < items.length) {
      const index = next++;
      try {
        results[index] = await worker(items[index], index);
      } catch (error) {
        failure = { error };
      }
    }
  });
  await Promise.all(runners);
  if (failure) throw failure.error;
  return results;
}
