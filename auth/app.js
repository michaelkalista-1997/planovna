// Načítá se z index.html. Na webu bez přihlašovací brány (GitHub Pages) neexistuje
// cookie relace, takže se tu nic nespustí a Firebase se vůbec nestahuje.
import {sessionCookie} from "./config.js";

if (document.cookie.split("; ").some(item => item.startsWith(sessionCookie + "="))) {
  const {auth, clearSessionCookie, leave, loginPath, onIdTokenChanged, writeSessionCookie} = await import("./session.js");
  const refreshAfter = 30 * 60 * 1000;
  let written = 0;

  onIdTokenChanged(auth, async user => {
    if (!user || !user.emailVerified || !/^[^@\s]+@ssps\.cz$/i.test(user.email||"")) {
      clearSessionCookie();
      location.replace(loginPath + "?next=" + encodeURIComponent(location.pathname + location.search) + location.hash);
      return;
    }
    writeSessionCookie(await user.getIdToken());
    written = Date.now();
    showLogout(user);
  });

  // Firebase sám token předem neobnovuje; obnovujeme ho v půlce životnosti,
  // aby cookie nevypršela uprostřed práce (ani po probuzení počítače).
  const refresh = () => {
    if (auth.currentUser && written && Date.now() - written > refreshAfter) {
      auth.currentUser.getIdToken(true).catch(() => {});
    }
  };
  setInterval(refresh, 60 * 1000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
  window.addEventListener("focus", refresh);

  function showLogout(user) {
    const nav = document.querySelector(".mast nav");
    if (!nav || nav.querySelector("#logout")) return;
    const link = document.createElement("a");
    link.id = "logout";
    link.href = loginPath;
    link.textContent = "Odhlásit se";
    link.title = user.email || "";
    link.onclick = event => { event.preventDefault(); leave(); };
    nav.append(link);
  }
}
