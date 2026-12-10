// Společný základ pro login.html (auth/login.js) a aplikaci (auth/app.js).
// Jediný způsob přihlášení je e-mail + heslo; žádný jiný poskytovatel se nenačítá.
import {initializeApp} from "https://www.gstatic.com/firebasejs/13.5.0/firebase-app.js";
import {getAuth, onAuthStateChanged, onIdTokenChanged, sendPasswordResetEmail, signInWithEmailAndPassword, signOut, sendEmailVerification}
  from "https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js";
import {firebaseConfig, loginPath, sessionCookie} from "./config.js";
// Tento modul není soubor v repu – generuje ho middleware.js z proměnné FIREBASE_API_KEY.
import {apiKey} from "./key.js";

export const auth = getAuth(initializeApp({...firebaseConfig, apiKey}));
auth.languageCode = "cs";

const secure = location.protocol === "https:" ? "; Secure" : "";

export function hasSessionCookie() {
  return document.cookie.split("; ").some(item => item.startsWith(sessionCookie + "="));
}

// ID token platí hodinu; cookie má stejnou životnost a server ji při každém požadavku ověřuje.
export function writeSessionCookie(token) {
  document.cookie = sessionCookie + "=" + token + "; Path=/; Max-Age=3600; SameSite=Lax" + secure;
}

export function clearSessionCookie() {
  document.cookie = sessionCookie + "=; Path=/; Max-Age=0; SameSite=Lax" + secure;
}

export async function leave() {
  try { await signOut(auth); } finally {
    clearSessionCookie();
    location.replace(loginPath);
  }
}

export {sendEmailVerification, loginPath, onAuthStateChanged, onIdTokenChanged, sendPasswordResetEmail, signInWithEmailAndPassword};
