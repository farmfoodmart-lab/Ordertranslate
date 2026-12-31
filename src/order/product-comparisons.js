/**
 * @file จัดรูปแบบข้อมูลเทียบสินค้าลูกค้ากับสินค้าร้าน
 */

export function normalizeProductComparisons(rawComparisons, fallbackProducts = []) {
  const groups = [];
  if (Array.isArray(rawComparisons)) {
    for (const item of rawComparisons) {
      if (!item || typeof item !== "object") continue;
      const customerProduct = String(item.customerProduct ?? "");
      if (Array.isArray(item.storeProducts)) {
        const stores = item.storeProducts.map((value) => String(value ?? ""));
        groups.push({
          customerProduct,
          storeProducts: stores.length > 0 ? stores : [""]
        });
      } else {
        const storeProduct = String(item.storeProduct ?? "");
        if (!customerProduct.trim() && groups.length > 0 && storeProduct.trim()) {
          const previous = groups[groups.length - 1];
          if (previous.storeProducts.length === 1 && !previous.storeProducts[0].trim()) {
            previous.storeProducts[0] = storeProduct;
          } else {
            previous.storeProducts.push(storeProduct);
          }
        } else {
          groups.push({
            customerProduct,
            storeProducts: [storeProduct]
          });
        }
      }
    }
  } else if (Array.isArray(fallbackProducts) && fallbackProducts.length > 0) {
    for (const product of fallbackProducts) {
      groups.push({
        customerProduct: "",
        storeProducts: [String(product.name ?? "")]
      });
    }
  }

  return groups.length > 0
    ? groups
    : [{ customerProduct: "", storeProducts: [""] }];
}

/**
 * ต่อท้ายคู่เทียบด้วยสินค้าร้านที่ลูกค้าเคยซื้อและยังไม่มีในคู่เทียบ เรียงจากซื้อบ่อยสุด (สินค้าลูกค้าเว้นว่างให้เติม)
 * @param {Array<{productName?: string}>} rows ประวัติการซื้อของลูกค้ารายเดียว
 */
export function addPurchasedProducts(groups, rows) {
  const filled = groups.filter((group) =>
    group.customerProduct.trim() || group.storeProducts.some((value) => value.trim()));
  const known = new Set(filled.flatMap((group) => group.storeProducts.map((value) => value.trim().normalize("NFC"))));
  const counts = new Map();
  for (const row of rows) {
    const name = String(row.productName ?? "").trim().normalize("NFC");
    if (!name || name === "—" || known.has(name)) continue;
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  const added = [...counts].sort((left, right) => right[1] - left[1])
    .map(([name]) => ({ customerProduct: "", storeProducts: [name] }));
  return { groups: [...filled, ...added], addedCount: added.length };
}
