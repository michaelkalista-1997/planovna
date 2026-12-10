// Firebase web config projektu planovna-a6290 (web app „Plánovna (Vercel)“).
// Soubor čte prohlížeč (auth/session.js) i server (middleware.js).
// API klíč tu záměrně není: je ve Vercelu v proměnné FIREBASE_API_KEY
// a prohlížeči ho vydává middleware.js na adrese /auth/key.js.
export const firebaseConfig = {
  authDomain: "planovna-a6290.firebaseapp.com",
  projectId: "planovna-a6290",
  storageBucket: "planovna-a6290.firebasestorage.app",
  messagingSenderId: "495435615352",
  appId: "1:495435615352:web:f93884248de7b18685718d"
};

// Cookie, ve které prohlížeč posílá Firebase ID token serveru (middleware.js).
export const sessionCookie = "planovna_session";
export const loginPath = "/login.html";
export const keyPath = "/auth/key.js";
