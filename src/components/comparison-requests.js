/**
 * @file เมนู Request: Guest เสนอคู่สินค้าใหม่ผ่านแบบฟอร์มและดูประวัติที่ส่งจากเครื่องนี้ · ล็อกอินแล้วเห็นเป็นรายการ กดรับทราบ → ต้องดำเนินการ → สำเร็จเองเมื่อจับคู่สินค้าแล้ว
 *
 * เก็บใน Firestore collection "comparisonRequests" (ต้องมี Rules ให้ Guest สร้างได้อย่างเดียว)
 */
import { customerDb, firebaseAuth, firebaseErrorDetails, authStateReady } from "../core/firebase.js";
import { renderCustomerMenu } from "../pages/compare-page.js";
import { openCompareForRequest } from "../pages/compare-product-dialog.js";
import { settings } from "../core/settings-store.js";
import { customerNameKey } from "../order/customers.js";
import { normalizeProductComparisons } from "../order/product-comparisons.js";
import { setGlobalStatus } from "./notifications.js";
import { setMenuDrawerOpen } from "./app-shell.js";

const button = document.querySelector("#request-button");
const badge = document.querySelector("#request-badge");
const list = document.querySelector("#request-list");
const empty = document.querySelector("#request-empty");
const pageSub = document.querySelector("#request-page-sub");
const listCard = document.querySelector("#request-list-card");
const formCard = document.querySelector("#request-form-card");
const form = document.querySelector("#request-form");
const formStatus = document.querySelector("#request-form-status");
const submitButton = form.querySelector('[type="submit"]');
const submenu = document.querySelector("#request-submenu");
const wrap = submenu.parentElement;
const customerInput = document.querySelector("#request-customer");
const customerMenu = document.querySelector("#request-customer-menu");
const historyCard = document.querySelector("#request-history-card");
const historyList = document.querySelector("#request-history-list");
const historyEmpty = document.querySelector("#request-history-empty");

const HISTORY_KEY = "ordertranslator.myRequests";
const statuses = new Map(); // id → "new" (ส่งแล้ว) | "ack" (รับทราบ) | "done" (ดำเนินการแล้ว)
let historyWatchers = [];

let requests = [];
let loadError = "";
let unsubscribe = null;

const isSignedIn = () => Boolean(firebaseAuth && firebaseAuth.currentUser);
const collection = () => customerDb.collection("comparisonRequests");

function setCustomerListOpen(isOpen) {
  customerMenu.hidden = !isOpen;
  customerInput.setAttribute("aria-expanded", String(isOpen));
  if (isOpen) renderCustomerMenu(customerInput, customerMenu);
}

function showFormStatus(message, isError = false) {
  formStatus.textContent = message;
  formStatus.classList.toggle("is-error", isError);
}

const formatTime = (date) => date.toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const pairText = (request) => `${request.customerProduct} → ${request.storeProduct || "(ไม่ได้ระบุสินค้าร้าน)"}`;

/** ใช้เป็นรหัสเอกสาร: คำขอเดียวกันได้รหัสเดิม Guest จึงส่งซ้ำไม่ได้แม้คนละเครื่อง (Rules ไม่ให้ Guest เขียนทับ) */
const requestKey = (request) => [request.customerName, request.customerProduct, request.storeProduct]
  .map(customerNameKey).join("|").replaceAll("/", "∕"); // รหัสเอกสารห้ามมี "/"

/** คำขอที่ส่งจากเครื่องนี้ ใหม่สุดอยู่บน */
function readHistory() {
  try {
    const saved = JSON.parse(localStorage.getItem(HISTORY_KEY));
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

function saveHistory(entry) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify([entry, ...readHistory()].slice(0, 50)));
  } catch {
    // เก็บประวัติไม่ได้ (พื้นที่เต็ม/ถูกปิด) คำขอยังส่งสำเร็จ
  }
}

function renderHistory() {
  const entries = readHistory();
  historyEmpty.hidden = entries.length > 0;
  historyList.replaceChildren(...entries.map((entry) => {
    const item = document.createElement("li");
    const title = document.createElement("strong");
    title.textContent = entry.customerName;
    const pair = document.createElement("span");
    pair.textContent = pairText(entry);
    const time = document.createElement("span");
    time.className = "notification-time";
    time.textContent = formatTime(new Date(entry.at));
    // อ่านสถานะไม่ได้ = ส่งคำขอเรียบร้อยแล้ว
    const [className, label] = {
      ack: ["request-state is-ack", "รอดำเนินการ"],
      done: ["request-state is-done", "สำเร็จ"]
    }[statuses.get(entry.id)] || ["request-state", "ส่งคำขอเรียบร้อยแล้ว"];
    const status = document.createElement("span");
    status.className = className;
    status.textContent = label;
    item.append(title, pair, time, status);
    return item;
  }));
}

function stopHistoryWatch() {
  historyWatchers.forEach((stop) => stop());
  historyWatchers = [];
}

/** อ่านสถานะทีละรายการด้วยรหัสของคำขอเอง · ถ้า Rules ยังไม่อนุญาต จะแสดงเป็น "ส่งแล้ว" */
function watchHistory() {
  stopHistoryWatch();
  if (!customerDb) return;
  historyWatchers = readHistory().map((entry) => collection().doc(entry.id).onSnapshot((snapshot) => {
    if (!snapshot.exists) return;
    statuses.set(entry.id, snapshot.data().status);
    renderHistory();
  }, () => {}));
}

const findCustomer = (name) => settings.customers.find((item) => customerNameKey(item.name) === customerNameKey(name));

/** มีสินค้าร้านจับคู่กับ "สินค้าลูกค้า" ของลูกค้ารายนี้แล้วหรือยัง */
function isPaired(request) {
  const customer = findCustomer(request.customerName);
  return Boolean(customer) && normalizeProductComparisons(customer.productComparisons).some((group) =>
    customerNameKey(group.customerProduct) === customerNameKey(request.customerProduct)
    && group.storeProducts.some((value) => value.trim()));
}

/** สินค้าร้านบนคลาวด์ที่จับคู่กับสินค้าลูกค้ารายการนี้แล้ว · คำขอที่เสนอสินค้าร้านตัวใหม่ไม่นับว่าซ้ำ */
function existingStoreProducts({ customerName, customerProduct, storeProduct }) {
  const customer = findCustomer(customerName);
  if (!customer?.comparisonsInCloud) return [];
  const stores = (customer.productComparisons || [])
    .filter((group) => customerNameKey(group.customerProduct) === customerNameKey(customerProduct))
    .flatMap((group) => group.storeProducts || [])
    .filter((value) => String(value).trim());
  const isNew = storeProduct && !stores.some((value) => customerNameKey(value) === customerNameKey(storeProduct));
  return isNew ? [] : stores;
}

function openPopup(title, name, detail, hint) {
  const popup = document.querySelector("#request-warning-dialog");
  popup.querySelector("h2").textContent = title;
  popup.querySelector("strong").textContent = name;
  popup.querySelector("#request-warning-detail span").textContent = detail;
  popup.querySelector(".hint-text").textContent = hint;
  popup.returnValue = "";
  popup.showModal();
  return popup;
}

function showWarning(request) {
  const popup = openPopup("กรุณาตรวจสอบ request", request.customerName, pairText(request), findCustomer(request.customerName)
    ? "ยังไม่ได้จับคู่สินค้าร้านกับสินค้าลูกค้ารายการนี้"
    : "ยังไม่มีลูกค้ารายนี้ในรายชื่อ กรุณาเพิ่มในเมนูตั้งค่าลูกค้า/สินค้าก่อน");
  // กด "ตกลง" = ไปกรอกสินค้าของลูกค้ารายนี้ · กด Esc = ปิดเฉย ๆ
  popup.addEventListener("close", () => {
    const customer = findCustomer(request.customerName);
    if (popup.returnValue === "ok" && customer) {
      openCompareForRequest(customer.code, request.customerProduct, request.storeProduct);
    }
  }, { once: true });
}

/** คำขอที่รับทราบแล้วและจับคู่สินค้าครบ = สำเร็จทันที ไม่ต้องกดทีละรายการ */
const completing = new Set(); // กันเขียนซ้ำระหว่างรอคลาวด์ตอบ
function completePairedRequests() {
  if (!isSignedIn()) return;
  requests
    .filter((request) => request.status === "ack" && !completing.has(request.id) && isPaired(request))
    .forEach(async (request) => {
      completing.add(request.id);
      try {
        await collection().doc(request.id).update({ status: "done" });
      } catch (error) {
        setGlobalStatus(`บันทึก "สำเร็จ" ไม่สำเร็จ: ${firebaseErrorDetails(error)}`, true);
      }
    });
}

function render() {
  const pending = requests.filter((request) => request.status === "new").length; // ตัวเลขนับเฉพาะที่ยังไม่รับทราบ
  badge.hidden = pending === 0;
  badge.textContent = pending > 99 ? "99+" : String(pending);
  empty.hidden = requests.length > 0;
  empty.textContent = loadError || "ยังไม่มีคำขอ";
  list.replaceChildren(...requests.map((request) => {
    const item = document.createElement("li");
    const title = document.createElement("strong");
    title.textContent = request.customerName;
    const pair = document.createElement("span");
    pair.textContent = pairText(request);
    const time = document.createElement("span");
    time.className = "notification-time";
    time.textContent = formatTime(request.at);
    if (request.status === "done") {
      const status = document.createElement("span");
      status.className = "request-state is-done";
      status.textContent = "สำเร็จ";
      item.append(title, pair, time, status);
      return item;
    }
    // รับทราบ = เห็นคำขอแล้ว · ต้องดำเนินการ = รอจับคู่สินค้า (กดเพื่อไปกรอก) จับคู่แล้วเป็นสำเร็จเอง
    const action = document.createElement("button");
    action.type = "button";
    if (request.status === "ack") {
      action.className = "request-state is-ack";
      action.textContent = "ต้องดำเนินการ";
      action.title = "กดเพื่อไปกรอกสินค้าของลูกค้า";
      action.addEventListener("click", () => showWarning(request));
    } else {
      action.className = "secondary";
      action.textContent = "รับทราบ";
      action.addEventListener("click", async () => {
        action.disabled = true;
        try {
          await collection().doc(request.id).update({ status: "ack" });
        } catch (error) {
          action.disabled = false;
          setGlobalStatus(`บันทึก "รับทราบ" ไม่สำเร็จ: ${firebaseErrorDetails(error)}`, true);
        }
      });
    }
    item.append(title, pair, time, action);
    return item;
  }));
}

/** ล็อกอินแล้วติดตาม 100 คำขอล่าสุดแบบเรียลไทม์ (ที่รับทราบ/สำเร็จแล้วยังอยู่ในรายการ) · Guest ไม่มีสิทธิ์อ่าน */
function watchRequests(user) {
  if (unsubscribe) unsubscribe();
  unsubscribe = null;
  requests = [];
  completing.clear();
  loadError = "";
  submenu.hidden = true;
  stopHistoryWatch();
  showView(user ? "list" : "form");
  if (user && customerDb) {
    unsubscribe = collection().orderBy("createdAt", "desc").limit(100).onSnapshot((snapshot) => {
      requests = snapshot.docs.map((document) => {
        const data = document.data();
        return {
          id: document.id,
          customerName: String(data.customerName ?? ""),
          customerProduct: String(data.customerProduct ?? ""),
          storeProduct: String(data.storeProduct ?? ""),
          status: String(data.status ?? "new"),
          at: data.createdAt?.toDate?.() ?? new Date()
        };
      });
      loadError = "";
      render();
      completePairedRequests();
    }, (error) => {
      loadError = `โหลดคำขอไม่สำเร็จ: ${firebaseErrorDetails(error)}`;
      render();
    });
  }
  render();
}

/** list = รายการคำขอ (ล็อกอินแล้ว) · form / history = ของ Guest */
function showView(view) {
  listCard.hidden = view !== "list";
  formCard.hidden = view !== "form";
  historyCard.hidden = view !== "history";
  pageSub.textContent = {
    list: "คำขอจับคู่ลูกค้ากับสินค้าที่ Guest เสนอเข้ามา",
    form: "เสนอจับคู่ลูกค้ากับสินค้าใหม่ แล้วรอผู้ดูแลรับทราบ",
    history: "คำขอที่เคยส่งจากเครื่องนี้"
  }[view];
}

/** แสดงในพื้นที่เนื้อหาหลัก เหมือนหน้าเมนูอื่น */
function showRequestPage(view) {
  showView(view);
  stopHistoryWatch();
  if (view === "history") {
    renderHistory();
    watchHistory();
  }
  document.querySelectorAll(".page").forEach((page) => {
    page.hidden = page.id !== "request-page";
  });
  document.querySelectorAll(".nav-button, .request-button").forEach((item) => item.removeAttribute("aria-current"));
  button.setAttribute("aria-current", "page");
  submenu.querySelector(`[data-request-view="${view}"]`)?.setAttribute("aria-current", "page");
  submenu.hidden = true;
  setMenuDrawerOpen(false);
}

// Guest ชี้เมาส์ (หรือแตะ) แล้วเมนูย่อยโผล่ · ล็อกอินแล้วกดเปิดรายการเลย
const openSubmenu = () => { submenu.hidden = isSignedIn(); };
const closeSubmenu = () => { submenu.hidden = true; };
wrap.addEventListener("mouseenter", openSubmenu);
wrap.addEventListener("mouseleave", closeSubmenu);
wrap.addEventListener("focusout", (event) => { if (!wrap.contains(event.relatedTarget)) closeSubmenu(); });
document.addEventListener("click", (event) => { if (!wrap.contains(event.target)) closeSubmenu(); });
button.addEventListener("click", () => {
  if (isSignedIn()) showRequestPage("list");
  else openSubmenu();
});
submenu.querySelectorAll("[data-request-view]").forEach((item) => {
  item.addEventListener("click", () => showRequestPage(item.dataset.requestView));
});
document.querySelectorAll(".nav-button").forEach((item) => {
  item.addEventListener("click", stopHistoryWatch);
});
form.addEventListener("reset", () => {
  showFormStatus("");
  setCustomerListOpen(false);
});
["focus", "click", "input"].forEach((type) => customerInput.addEventListener(type, () => setCustomerListOpen(true)));
customerInput.addEventListener("blur", () => setCustomerListOpen(false));
customerInput.addEventListener("keydown", (event) => { if (event.key === "Escape") setCustomerListOpen(false); });
// mousedown + preventDefault: ช่องกรอกไม่เสียโฟกัสก่อนเลือกเสร็จ · คลิกแถบเลื่อนของรายการก็ไม่ปิด
customerMenu.addEventListener("mousedown", (event) => {
  event.preventDefault();
  const option = event.target.closest("[data-customer-name]");
  if (!option) return;
  customerInput.value = option.dataset.customerName;
  setCustomerListOpen(false);
  form.elements.customerProduct.focus();
});

// ข้อมูลคู่สินค้าเปลี่ยน (เครื่องนี้ปิดกล่องเทียบสินค้า หรือเครื่องอื่นบันทึก) = ตรวจคำขออีกรอบ
document.addEventListener("customers-updated", completePairedRequests);
document.querySelector("#compare-product-dialog").addEventListener("close", completePairedRequests);

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const values = Object.fromEntries(
    Array.from(new FormData(form), ([key, value]) => [key, String(value).trim()])
  );
  if (!values.customerName || !values.customerProduct) {
    showFormStatus("กรุณากรอกชื่อลูกค้าและสินค้าลูกค้า", true);
    return;
  }
  if (!customerDb) {
    showFormStatus("ส่งไม่ได้: ไม่ได้เชื่อมต่อ Firebase", true);
    return;
  }
  const existing = existingStoreProducts(values);
  if (existing.length > 0) {
    const detail = `${values.customerProduct} → ${existing.join(", ")}`;
    showFormStatus(`มีสินค้าอยู่แล้ว: ${detail}`, true);
    openPopup("มีสินค้าอยู่แล้ว", values.customerName, detail,
      "ถ้าต้องการเสนอสินค้าร้านตัวอื่นเพิ่ม ให้กรอกในช่องสินค้าร้านแล้วส่งอีกครั้ง");
    return;
  }
  submitButton.disabled = true;
  showFormStatus("กำลังส่ง...");
  try {
    const key = requestKey(values);
    const reference = collection().doc(key);
    // ประวัติในเครื่องครอบคลุมคำขอเก่าที่ยังใช้รหัสสุ่ม
    if (readHistory().some((entry) => requestKey(entry) === key) || (await reference.get()).exists) {
      submitButton.disabled = false;
      showFormStatus("มีคำขอนี้อยู่แล้ว ไม่ต้องส่งซ้ำ", true);
      return;
    }
    await reference.set({
      ...values,
      status: "new",
      createdAt: window.firebase.firestore.FieldValue.serverTimestamp()
    });
    saveHistory({ id: key, ...values, at: Date.now() });
    form.reset();
    submitButton.disabled = false;
    showFormStatus("ส่งคำขอจับคู่สินค้าแล้ว");
    setGlobalStatus("ส่งคำขอจับคู่สินค้าแล้ว");
  } catch (error) {
    submitButton.disabled = false;
    showFormStatus(`ส่งคำขอไม่สำเร็จ: ${firebaseErrorDetails(error)}`, true);
  }
});

if (firebaseAuth) authStateReady.then(() => firebaseAuth.onAuthStateChanged(watchRequests));
