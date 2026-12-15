/**
 * @file การเข้าสู่ระบบ / ออกจากระบบ (Firebase Authentication แบบเดียวกับระบบบัญชี)
 *
 * หน้าโปรแกรมต้องมีผู้ใช้ที่ล็อกอินอยู่ ถ้าไม่มี จะถูกส่งไปหน้า pages/login/login.html
 *
 * วิธีเข้าสู่ระบบที่รองรับ
 * - อีเมล + รหัสผ่าน
 * - ชื่อผู้ใช้ + รหัสผ่าน: Firebase ต้องใช้อีเมล จึงแปลงชื่อผู้ใช้เป็นอีเมลภายใน "<ชื่อผู้ใช้>@ordertranslate.local"
 * - บัญชี Google (หน้าต่าง popup)
 */
import { firebaseAuth, authStateReady } from "./firebase.js";

/** URL หน้าเข้าสู่ระบบ และหน้าโปรแกรม (คำนวณจากตำแหน่งไฟล์นี้ จึงใช้ได้ทุกหน้า) */
export const LOGIN_PAGE_URL = new URL("../../pages/login/login.html", import.meta.url).href;
export const APP_PAGE_URL = new URL("../../ordertranslate.html", import.meta.url).href;

/** โดเมนของอีเมลภายในสำหรับผู้ใช้ที่เข้าระบบด้วยชื่อผู้ใช้ (ไม่ใช่อีเมลจริง ส่งอีเมลไม่ได้) */
const USERNAME_EMAIL_DOMAIN = "ordertranslate.local";

/** ชื่อผู้ใช้ที่อนุญาต: a-z 0-9 . _ - ยาว 3-32 ตัว */
const USERNAME_PATTERN = /^[a-z0-9._-]{3,32}$/;

/**
 * แปลงสิ่งที่ผู้ใช้กรอก (อีเมลหรือชื่อผู้ใช้) เป็นอีเมลสำหรับ Firebase
 * @param {string} identifier เช่น "somchai@gmail.com" หรือ "admin"
 * @returns {string}
 */
export function toLoginEmail(identifier) {
  const value = String(identifier || "").trim().toLowerCase();
  if (value.includes("@")) return value;
  if (!USERNAME_PATTERN.test(value)) {
    throw Object.assign(new Error("ชื่อผู้ใช้ใช้ได้เฉพาะ a-z, 0-9, จุด, ขีดล่าง หรือขีด ความยาว 3-32 ตัวอักษร"), { code: "app/invalid-username" });
  }
  return `${value}@${USERNAME_EMAIL_DOMAIN}`;
}

/**
 * ชื่อสำหรับแสดงผล: ผู้ใช้แบบชื่อผู้ใช้แสดงเฉพาะชื่อ ไม่แสดงโดเมนภายใน
 * @param {{ email?: string | null, displayName?: string | null } | null} user
 */
export function getUserDisplayName(user) {
  if (!user) return "";
  const email = user.email || "";
  if (email.endsWith(`@${USERNAME_EMAIL_DOMAIN}`)) return email.slice(0, -USERNAME_EMAIL_DOMAIN.length - 1);
  return email || user.displayName || "ผู้ใช้";
}

/** ตรวจว่า Firebase Auth พร้อม ก่อนเรียกใช้งาน */
function requireAuth() {
  if (!firebaseAuth) throw Object.assign(new Error("Firebase Authentication ยังไม่พร้อมใช้งาน"), { code: "app/auth-unavailable" });
  return firebaseAuth;
}

/** เข้าสู่ระบบด้วยอีเมลหรือชื่อผู้ใช้ และรหัสผ่าน */
export async function signIn(identifier, password) {
  const credential = await requireAuth().signInWithEmailAndPassword(toLoginEmail(identifier), password);
  return credential.user;
}

/** สร้างบัญชีผู้ใช้ใหม่ (อีเมลหรือชื่อผู้ใช้ รหัสผ่านอย่างน้อย 6 ตัว) แล้วเข้าสู่ระบบทันที */
export async function registerUser(identifier, password) {
  const credential = await requireAuth().createUserWithEmailAndPassword(toLoginEmail(identifier), password);
  return credential.user;
}

/** เข้าสู่ระบบด้วยบัญชี Google (เปิดหน้าต่าง popup) */
export async function signInWithGoogle() {
  const provider = new firebase.auth.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  const credential = await requireAuth().signInWithPopup(provider);
  return credential.user;
}

/** ส่งอีเมลลิงก์ตั้งรหัสผ่านใหม่ (ใช้ได้เฉพาะผู้ใช้ที่ลงทะเบียนด้วยอีเมลจริง) */
export async function sendPasswordReset(identifier) {
  const email = toLoginEmail(identifier);
  if (email.endsWith(`@${USERNAME_EMAIL_DOMAIN}`)) {
    throw Object.assign(new Error("บัญชีแบบชื่อผู้ใช้ไม่มีอีเมลสำหรับรีเซ็ตรหัสผ่าน — ติดต่อผู้ดูแลระบบให้ตั้งรหัสผ่านใหม่ใน Firebase Console"), { code: "app/username-reset" });
  }
  await requireAuth().sendPasswordResetEmail(email);
}

/**
 * ตรวจชื่อผู้ใช้ (หรืออีเมล) และรหัสผ่านของผู้ใช้ที่เข้าสู่ระบบอยู่ กับ Firebase (ไม่เปลี่ยนผู้ใช้)
 * ใช้ยืนยันตัวตนซ้ำก่อนทำงานสำคัญ เช่น ลบไฟล์ที่นำเข้า
 */
export async function verifyCredentials(identifier, password) {
  const user = requireAuth().currentUser;
  if (!user) throw Object.assign(new Error("ยังไม่ได้เข้าสู่ระบบ"), { code: "app/not-signed-in" });
  const email = toLoginEmail(identifier);
  if (email !== String(user.email || "").toLowerCase()) {
    throw Object.assign(new Error("ต้องใช้ชื่อผู้ใช้ของบัญชีที่เข้าสู่ระบบอยู่"), { code: "app/user-mismatch" });
  }
  await user.reauthenticateWithCredential(firebase.auth.EmailAuthProvider.credential(email, password));
}

/** ข้อความภาษาไทยของรหัสข้อผิดพลาดจาก Firebase Auth */
const AUTH_ERROR_MESSAGES = {
  "auth/invalid-credential": "อีเมล/ชื่อผู้ใช้ หรือรหัสผ่านไม่ถูกต้อง",
  "auth/wrong-password": "อีเมล/ชื่อผู้ใช้ หรือรหัสผ่านไม่ถูกต้อง",
  "auth/user-not-found": "ไม่พบผู้ใช้นี้ — กด “สร้างบัญชีผู้ใช้” หากยังไม่เคยลงทะเบียน",
  "auth/invalid-email": "รูปแบบอีเมลไม่ถูกต้อง",
  "auth/email-already-in-use": "อีเมล/ชื่อผู้ใช้นี้ลงทะเบียนแล้ว — กลับไปเข้าสู่ระบบ",
  "auth/popup-closed-by-user": "ปิดหน้าต่าง Google ก่อนเข้าสู่ระบบเสร็จ",
  "auth/popup-blocked": "เบราว์เซอร์บล็อกหน้าต่าง popup — อนุญาต popup แล้วลองอีกครั้ง",
  "auth/unauthorized-domain": "โดเมนนี้ยังไม่ได้รับอนุญาตให้ใช้ Google — เพิ่มใน Firebase Console → Authentication → Settings → Authorized domains",
  "auth/weak-password": "รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร",
  "auth/too-many-requests": "ลองผิดหลายครั้งเกินไป กรุณารอสักครู่แล้วลองใหม่",
  "auth/network-request-failed": "เชื่อมต่ออินเทอร์เน็ตไม่ได้",
};

/** แปลงข้อผิดพลาดการเข้าสู่ระบบเป็นข้อความภาษาไทย */
export function getAuthErrorMessage(error) {
  const code = String((error && error.code) || "");
  if (AUTH_ERROR_MESSAGES[code]) return AUTH_ERROR_MESSAGES[code];
  if (code.startsWith("app/")) return error.message; // ข้อผิดพลาดที่ระบบสร้างเอง มีข้อความภาษาไทยอยู่แล้ว
  return `เข้าสู่ระบบไม่สำเร็จ: ${(error && error.message) || error}`;
}

/** ออกจากระบบ แล้วกลับไปหน้าเข้าสู่ระบบ */
export async function logOut() {
  try {
    if (firebaseAuth) await firebaseAuth.signOut();
  } finally {
    location.replace(LOGIN_PAGE_URL);
  }
}

/**
 * ใช้ในหน้าโปรแกรม: แสดงชื่อผู้ใช้ที่มุมล่างของเมนู และพาไปหน้าเข้าสู่ระบบเมื่อไม่มีผู้ใช้
 * (รวมถึงกรณีออกจากระบบจากอีกแท็บ)
 */
export function protectPage() {
  if (!firebaseAuth) return; // โหลด Firebase ไม่ได้ (ออฟไลน์): ให้ใช้ข้อมูลในเครื่องต่อได้
  authStateReady.then(() => {
    firebaseAuth.onAuthStateChanged((user) => {
      const userNameElement = document.querySelector(".user-name");
      if (userNameElement) userNameElement.textContent = getUserDisplayName(user);
      if (!user) location.replace(LOGIN_PAGE_URL);
    });
  });
}
