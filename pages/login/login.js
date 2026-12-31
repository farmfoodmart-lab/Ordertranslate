/**
 * @file หน้าเข้าสู่ระบบ / สร้างบัญชีผู้ใช้ / ลืมรหัสผ่าน (แบบเดียวกับระบบบัญชี)
 *
 * เข้าสู่ระบบสำเร็จแล้วกลับไปหน้าโปรแกรม ordertranslate.html · ปุ่ม Guest เข้าหน้าโปรแกรมโดยไม่ล็อกอิน
 */
import { authStateReady } from "../../src/core/firebase.js";
import {
  APP_PAGE_URL,
  getAuthErrorMessage,
  registerUser,
  sendPasswordReset,
  signIn,
  signInWithGoogle,
} from "../../src/core/auth.js";

const loginForm = document.getElementById("login-form");
const emailInput = document.getElementById("login-email");
const passwordInput = document.getElementById("login-password");
const submitButton = document.getElementById("login-submit");
const googleButton = document.getElementById("login-google");
const errorElement = document.getElementById("login-error");
const helpBanner = document.getElementById("login-help");

/** true = กำลังอยู่ในโหมดสร้างบัญชีผู้ใช้ใหม่ */
let isRegisterMode = false;

/** รหัสข้อผิดพลาดที่หมายถึง "ยังไม่ได้เปิดใช้วิธีเข้าสู่ระบบนี้ใน Firebase Console" */
const PROVIDER_DISABLED_CODES = ["auth/operation-not-allowed", "auth/configuration-not-found"];

/**
 * แสดงข้อผิดพลาดใต้ฟอร์ม
 * @param {Error & { code?: string }} error
 * @param {"password" | "google"} [method="password"]
 */
function showAuthError(error, method = "password") {
  if (PROVIDER_DISABLED_CODES.includes(error && error.code)) {
    const providerName = method === "google" ? "Google" : "Email/Password";
    errorElement.textContent = `ยังไม่ได้เปิดใช้การเข้าสู่ระบบแบบ ${providerName} ใน Firebase`;
    helpBanner.hidden = false;
    helpBanner.textContent = `ผู้ดูแลระบบต้องเปิดใช้งานก่อน: Firebase Console → Authentication → Sign-in method → เปิด ${providerName}`;
    return;
  }
  errorElement.textContent = getAuthErrorMessage(error);
}

/** สลับระหว่างโหมด "เข้าสู่ระบบ" กับ "สร้างบัญชีผู้ใช้" */
function setRegisterMode(isEnabled) {
  isRegisterMode = isEnabled;
  document.getElementById("login-title").textContent = isEnabled ? "สร้างบัญชีผู้ใช้" : "เข้าสู่ระบบ";
  document.getElementById("login-sub").textContent = isEnabled
    ? "ใช้อีเมล หรือตั้งชื่อผู้ใช้ (a-z, 0-9) และรหัสผ่านอย่างน้อย 6 ตัวอักษร"
    : "ใช้อีเมลหรือชื่อผู้ใช้ และรหัสผ่านที่ลงทะเบียนไว้";
  submitButton.textContent = isEnabled ? "สร้างบัญชีและเข้าสู่ระบบ" : "เข้าสู่ระบบ";
  document.getElementById("login-toggle").textContent = isEnabled ? "มีบัญชีแล้ว? เข้าสู่ระบบ" : "ยังไม่มีบัญชี? สร้างบัญชีผู้ใช้";
  passwordInput.autocomplete = isEnabled ? "new-password" : "current-password";
  errorElement.textContent = "";
}

async function handlePasswordReset() {
  const identifier = emailInput.value.trim();
  if (!identifier) {
    errorElement.textContent = "กรอกอีเมลก่อน แล้วกด “ลืมรหัสผ่าน” อีกครั้ง";
    emailInput.focus();
    return;
  }
  try {
    await sendPasswordReset(identifier);
    errorElement.textContent = "";
    helpBanner.hidden = false;
    helpBanner.textContent = "ส่งลิงก์ตั้งรหัสผ่านใหม่ไปที่อีเมลแล้ว";
  } catch (error) {
    showAuthError(error);
  }
}

async function handleSubmit(event) {
  event.preventDefault();
  errorElement.textContent = "";
  submitButton.disabled = true;
  try {
    const identifier = emailInput.value.trim(); // อีเมลหรือชื่อผู้ใช้
    const password = passwordInput.value;
    if (isRegisterMode) await registerUser(identifier, password);
    else await signIn(identifier, password);
    location.replace(APP_PAGE_URL);
  } catch (error) {
    showAuthError(error);
  } finally {
    submitButton.disabled = false;
  }
}

async function handleGoogleSignIn() {
  googleButton.disabled = true;
  try {
    await signInWithGoogle();
    location.replace(APP_PAGE_URL);
  } catch (error) {
    showAuthError(error, "google");
  } finally {
    googleButton.disabled = false;
  }
}

document.getElementById("login-toggle").addEventListener("click", () => setRegisterMode(!isRegisterMode));
document.getElementById("login-reset").addEventListener("click", handlePasswordReset);
googleButton.addEventListener("click", handleGoogleSignIn);
document.getElementById("login-guest").addEventListener("click", () => location.replace(APP_PAGE_URL));
loginForm.addEventListener("submit", handleSubmit);

// เปิดหน้านี้ทั้งที่ล็อกอินอยู่แล้ว: ไปหน้าโปรแกรมทันที
const currentUser = await authStateReady;
if (currentUser) location.replace(APP_PAGE_URL);
else emailInput.focus();
