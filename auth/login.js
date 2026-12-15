import {sendEmailVerification, clearSessionCookie, auth, onAuthStateChanged, sendPasswordResetEmail, signInWithEmailAndPassword, writeSessionCookie} from "./session.js";

const form = document.querySelector("#login");
const message = form.querySelector(".login-error");
const note = form.querySelector(".login-note");
const submit = form.querySelector("[type=submit]");
const reset = form.querySelector("#reset");
const invitation = new URLSearchParams(location.search).get("invitation");
if(invitation==="1"||invitation==="join") form.querySelector(".lead").textContent="Vítejte v Plánovně. Přihlaste se školním e-mailem a nově nastaveným heslem. Při prvním přístupu případně potvrďte ověření školní adresy.";

const messages = {
  "auth/invalid-credential": "Nesprávný e-mail nebo heslo.",
  "auth/invalid-email": "Zadejte platnou e-mailovou adresu.",
  "auth/missing-email": "Zadejte e-mailovou adresu.",
  "auth/user-disabled": "Tento účet je zablokovaný. Obraťte se na správce Plánovny.",
  "auth/too-many-requests": "Příliš mnoho pokusů. Zkuste to prosím později.",
  "auth/network-request-failed": "Přihlášení se nepodařilo – zkontrolujte připojení k internetu."
};
const explain = error => messages[error.code] || "Přihlášení se nepodařilo. Zkuste to prosím znovu.";

// Vrací se jen na adresu ve stejném originu, aby parametr next nešel zneužít k přesměrování jinam.
function destination() {
  const next = new URLSearchParams(location.search).get("next") || "/";
  try {
    const target = new URL(next, location.origin);
    if (target.origin === location.origin && target.pathname !== location.pathname) {
      return target.pathname + target.search + (target.hash || location.hash);
    }
  } catch {}
  return "/" + location.hash;
}

// Pojistka proti smyčce: kdyby server platné přihlášení opakovaně odmítal
// (např. chybná konfigurace projektu), zastavíme se a ukážeme chybu.
function bouncing() {
  const now = Date.now();
  let recent = [];
  try { recent = JSON.parse(sessionStorage.getItem("planovna-login") || "[]").filter(time => now - time < 20000); } catch {}
  recent.push(now);
  try { sessionStorage.setItem("planovna-login", JSON.stringify(recent)); } catch {}
  return recent.length > 3;
}

// Spustí se po přihlášení i tehdy, když je uživatel přihlášený z dřívějška a vypršela jen cookie.
onAuthStateChanged(auth, async user => {
  if (!user) { form.hidden = false; form.elements.email.focus(); return; }
  try {
    if(!/^[^@\s]+@ssps\.cz$/i.test(user.email||"")) throw new Error("school-email");
    if(!user.emailVerified) {
      await sendEmailVerification(user);
      throw new Error("verify-email");
    }
    writeSessionCookie(await user.getIdToken(true));
    try {
      const response=await fetch('/api/activate',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin'});
      if(!response.ok&&invitation==='join')throw new Error('activate');
      if(response.ok){
        const status=await response.json();
        if(status.active===false&&invitation==='join'){
          clearSessionCookie();form.hidden=false;submit.disabled=false;
          note.textContent='Účet je založený. Správce vám přidělí učitelský přístup po přiřazení školní adresy v evidenci.';
          return;
        }
      }
    } catch (error) {if(invitation==='join')throw error;}
    if (bouncing()) throw new Error("server odmítá přihlášení");
    location.replace(destination());
  } catch (error) {
    clearSessionCookie();
    form.hidden = false;
    submit.disabled = false;
    message.textContent = error.message === "school-email" ? "Použijte školní adresu @ssps.cz." : error.message === "verify-email" ? "Ověřte školní e-mail pomocí zaslané zprávy a potom se znovu přihlaste." : error.message === 'activate' ? 'Účet se teď nepodařilo aktivovat. Zkuste to za chvíli znovu.' : error.code ? explain(error) : "Server přihlášení nepřijal. Zkuste to za chvíli znovu nebo kontaktujte správce Plánovny.";
  }
});

form.oninput = () => { message.textContent = ""; note.textContent = ""; };

form.onsubmit = async event => {
  event.preventDefault();
  submit.disabled = true;
  try {
    await signInWithEmailAndPassword(auth, form.elements.email.value.trim(), form.elements.password.value);
  } catch (error) {
    message.textContent = explain(error);
    form.elements.password.select();
    submit.disabled = false;
  }
};

reset.onclick = async () => {
  const email = form.elements.email.value.trim();
  if (!email) {
    message.textContent = "Nejdřív vyplňte e-mail, na který má odkaz přijít.";
    form.elements.email.focus();
    return;
  }
  reset.disabled = true;
  try {
    await sendPasswordResetEmail(auth, email);
    message.textContent = "";
    note.textContent = "Pokud k tomuto e-mailu existuje účet, poslali jsme na něj odkaz pro nastavení hesla.";
  } catch (error) {
    message.textContent = explain(error);
  } finally { reset.disabled = false; }
};
