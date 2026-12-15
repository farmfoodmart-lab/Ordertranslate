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
