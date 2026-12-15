/**
 * @file เชื่อมต่อ Firebase Firestore (SDK แบบ compat โหลดจาก CDN ใน HTML)
 */

export let customerDb = null;
export let firebaseAuth = null;
export let firebaseInitError = null;
try {
  if (!window.firebase) throw new Error("โหลด Firebase SDK ไม่สำเร็จ");
  if (!firebase.apps.length) firebase.initializeApp(firebaseConfig);
  customerDb = firebase.firestore();
  firebaseAuth = firebase.auth();
} catch (error) {
  firebaseInitError = error;
}

/** รอให้ Firebase Auth กู้สถานะการเข้าสู่ระบบเดิมเสร็จ แล้วคืนผู้ใช้ปัจจุบัน (หรือ null) */
export const authStateReady = new Promise((resolve) => {
  if (!firebaseAuth) return resolve(null);
  const unsubscribe = firebaseAuth.onAuthStateChanged((user) => {
    unsubscribe();
    resolve(user);
  }, () => {
    unsubscribe();
    resolve(null);
  });
});

export function firebaseErrorDetails(error) {
  const message = error && error.message ? error.message : String(error);
  const code = error && error.code ? String(error.code) : "";
  const serverResponse = error && (
    error.serverResponse || (error.customData && error.customData.serverResponse)
  );
  const details = [message];
  if (code && !message.includes(code)) details.push(`รหัส: ${code}`);
  if (serverResponse) details.push(`ข้อมูลตอบกลับ: ${serverResponse}`);
  let result = details.join(" | ");
  return result;
}
