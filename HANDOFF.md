# Předávka pro Rodneyho McKaye: Plánovna na Vercelu s Firebase Authentication

Stav k 10. 12. 2026. Nasazení a přihlašování připravil Adrian (tým CzechITAcademy) s Claude Code.
Tenhle soubor popisuje, co je nastavené, jak to funguje a čím navázat.

## Co je hotové

- Plánovna běží na **https://planovna.vercel.app** (Vercel, tým CzechITAcademy, projekt `planovna`).
- Celý web je **neveřejný**: bez přihlášení server nevydá nic kromě přihlašovací stránky – ani `plans.json`, ani skripty aplikace.
- Přihlašuje se **jen e-mailem a heslem** přes Firebase Authentication (projekt `planovna-a6290`). Žádný Google ani jiný poskytovatel není zapnutý a v kódu se nenačítá.
- Účty zakládá jen správce. Veřejná registrace je ve Firebase vypnutá.
- Po přihlášení je aplikace **jen ke čtení** a ukazuje data z `plans.json` v repu – stejně jako GitHub Pages. Úpravy plánů se dál dělají v původní aplikaci na `chatgpt.site` (odkaz „Přihlášení správce“, vlastní heslo správce). Na Vercelu zatím žádný backend pro ukládání není – viz [Jak pokračovat](#jak-pokračovat).

Ověřeno na produkci: bez přihlášení `/` → přesměrování na login, `/plans.json` → 401; špatné heslo → chybová hláška; správné heslo → aplikace s plány; odhlášení; tiché obnovení relace po vypršení cookie; podvržený token → 401.

## Jak přihlášení funguje

```
prohlížeč ──GET /──▶ middleware.js ──(chybí platná cookie)──▶ 302 /login.html
login.html ──e-mail + heslo──▶ Firebase Auth ──ID token──▶ cookie planovna_session
prohlížeč ──GET / + cookie──▶ middleware.js ověří podpis tokenu ──▶ statické soubory
```

1. `middleware.js` (Vercel Routing Middleware, Node.js) běží před každým požadavkem včetně statických souborů. Z cookie `planovna_session` vezme Firebase ID token a ověří ho knihovnou `jose` proti veřejným klíčům Googlu: podpis RS256, `iss = https://securetoken.google.com/planovna-a6290`, `aud = planovna-a6290`, platnost a přihlášení heslem. Není k tomu potřeba žádný tajný klíč ani service account.
2. Bez platného tokenu: požadavek na stránku dostane `302` na `/login.html?next=…`, ostatní požadavky (data, skripty) `401` s JSON chybou.
3. Bez přihlášení jsou dostupné jen `/login.html`, `/auth/*`, `/style.css`, `/school.css` (seznam je ve funkci `open` v `middleware.js`).
   Adresa `/auth/key.js` není soubor: middleware na ní vydává Firebase API klíč z proměnné prostředí `FIREBASE_API_KEY` (viz [API klíč](#api-klíč)).
4. `login.html` + `auth/login.js`: přihlásí přes Firebase, uloží ID token do cookie a vrátí uživatele na původní adresu (včetně `#…` části). Tlačítko „Zapomenuté heslo“ pošle e-mail pro nastavení hesla.
5. `auth/app.js` se načítá z `index.html`: každých 30 minut obnoví token a cookie (token platí hodinu) a přidá do hlavičky odkaz „Odhlásit se“. Spustí se **jen když existuje cookie relace** – na GitHub Pages proto nedělá nic a Firebase se tam vůbec nestahuje.

### Soubory, které přibyly

| Soubor | K čemu je |
| --- | --- |
| `middleware.js` | Serverová brána na Vercelu. |
| `auth/config.js` | Firebase web config **bez API klíče**, název cookie, cesty. Čte ho prohlížeč i middleware. |
| `auth/session.js` | Inicializace Firebase Auth (SDK 13.5.0 z `gstatic.com`; klíč importuje z `/auth/key.js`), práce s cookie, odhlášení. |
| `auth/login.js`, `login.html` | Přihlašovací stránka. |
| `auth/app.js` | Obnova relace a odhlášení uvnitř aplikace. |
| `middleware.test.js` | Testy brány (`npm test`). |
| `package.json`, `package-lock.json` | Závislosti middleware: `jose`, `@vercel/functions`. Aplikace samotná se nebuildí. |
| `.vercelignore`, `.gitignore` | Na Vercel se nenahrává zip, tento soubor ani testy. |

### Změny v původních souborech – pozor při nahrání nového exportu

Repo se dosud plnilo nahráním exportu z ChatGPT. Nový export **přepíše tři řádky**, bez kterých Vercel verze nefunguje správně. Po každém nahrání je zkontroluj (nebo je rovnou zapracuj do zdroje exportu):

1. `index.html`, konec souboru – za `<script src="app.js"></script>` musí být
   `<script type="module" src="auth/app.js"></script>`.
   Bez něj chybí odhlášení a relace se neobnovuje (po hodině přijde chyba načtení plánů, dokud uživatel stránku neobnoví).
2. `access.js`, funkce `readPublishedPlans` – `fetch` na `plans.json` musí mít `credentials:"same-origin"` (původně `"omit"`).
   **Bez toho se na Vercelu nenačtou žádné plány**, protože se s požadavkem neodešle cookie a brána vrátí 401.
3. `access.js`, funkce `showAccessMode` – popisek „kopie z GitHub Pages“ se ukazuje jen na `*.github.io`, jinde „publikovaná kopie“. Jen kosmetika.

Na GitHub Pages se těmito změnami nic nemění.

## Nastavení Vercelu

- Tým: **CzechITAcademy** (`czech-ita-cademy-a34e0ae3`, `team_0gUOIU9jeB7BqnoovecakBNa`), projekt **`planovna`** (`prj_6YEZpV6NOapGTenVfdBVZNg0qRme`).
- Produkční doména: `planovna.vercel.app`. Framework: žádný („Other“), žádný build, soubory se servírují z kořene repa.
- Proměnné prostředí: **`FIREBASE_API_KEY`** (Production + Preview, typ Secret). Změna hodnoty se projeví až novým nasazením.
- Deployment Protection je ve výchozím stavu: náhledové (preview) URL vyžadují přihlášení do Vercelu, produkční doména je chráněná naší Firebase bránou.
- **Projekt není propojený s GitHubem.** Vercel GitHub App nemá přístup k repu `michaelkalista-1997/planovna`, takže push do repa nic nenasadí. Nasazuje se ručně z kořene repa:

  ```sh
  npx vercel link --yes --scope czech-ita-cademy-a34e0ae3 --project planovna   # jednou
  npx vercel deploy --prod --yes
  ```

  K tomu je potřeba účet s přístupem do týmu CzechITAcademy (má ho Adrian).

## Nastavení Firebase

- Projekt **`planovna-a6290`** (číslo `495435615352`), web app „Plánovna (Vercel)“, App ID `1:495435615352:web:f93884248de7b18685718d`. Config bez API klíče je v `auth/config.js`.
- Authentication → Sign-in method: zapnutý jen **Email/Password** (s heslem, bez přihlašování odkazem z e-mailu). Žádní další poskytovatelé.
- Authentication → Settings → User actions: **vytváření účtů (sign-up) je vypnuté** (`client.permissions.disabledUserSignup = true`). Ověřeno: veřejné API pro registraci vrací `ADMIN_ONLY_OPERATION`.
- Authorized domains: `localhost`, `planovna-a6290.firebaseapp.com`, `planovna-a6290.web.app`, `planovna.vercel.app`.
- Firestore, Storage, Hosting ani Functions nastavené nejsou.
- **Uživatelé: zatím žádní.** Během ověřování existoval dočasný testovací účet, po testu byl smazán.

### API klíč

- Klíč není v repu. Je ve Vercelu v proměnné `FIREBASE_API_KEY` a v Google Cloud konzoli (APIs & Services → Credentials) pod názvem „Plánovna web (Vercel) – 2026-12-10“ (UID `99e4b01c-2cd3-4a03-b1cf-e09a0550fc94`). Firebase web app je na něj přepojená.
- Původní automaticky vytvořený klíč („Browser key (auto created by Firebase)“) byl 10. 12. 2026 smazán, protože se dostal do commitu ve veřejném repu.
- **Klíč je pořád vidět v prohlížeči** – Firebase ho pro přihlášení potřebuje, takže si ho přečte každý, kdo otevře přihlašovací stránku (`/auth/key.js`). Před zneužitím ho proto nechrání utajení, ale omezení nastavená přímo na klíči:
  - funguje jen ze stránek `https://planovna.vercel.app/*`, `https://planovna-a6290.firebaseapp.com/*` a `https://planovna-a6290.web.app/*` (HTTP referrer);
  - smí volat jen `identitytoolkit.googleapis.com` a `securetoken.googleapis.com` (přihlášení a obnova tokenu).
- Důsledky omezení:
  - na náhledových (preview) URL Vercelu a na `localhost` přihlášení **nefunguje**, dokud se jejich adresa nepřidá mezi povolené referrery;
  - nová doména webu se musí přidat na klíč i do Firebase Authorized domains;
  - pro Firestore nebo jinou službu Firebase je potřeba přidat její API mezi povolená (např. `firestore.googleapis.com`);
  - middleware posílá `Referrer-Policy: strict-origin-when-cross-origin`. Přísnější hodnota (`same-origin`, `no-referrer`) by přihlášení rozbila, protože by Google nedostal adresu stránky.
- Výměna klíče: vytvořit nový klíč se stejnými omezeními (omezení na referrery nastavit **až po** přepojení web app, jinak ho Firebase odmítne s `INVALID_ARGUMENT`) → přepojit na něj Firebase web app (`apiKeyId`) → přepsat `FIREBASE_API_KEY` ve Vercelu (`vercel env add FIREBASE_API_KEY --environment production,preview --force`) → nasadit → ověřit přihlášení → starý klíč smazat.

### Jak přidat uživatele

Firebase konzole → projekt `planovna-a6290` → Authentication → Users → **Add user** (e-mail + libovolné dočasné heslo). Uživatel si pak na `planovna.vercel.app` klikne na „Zapomenuté heslo“ a nastaví si vlastní. Zablokování nebo smazání účtu se projeví nejpozději do hodiny (tak dlouho platí už vydaný token).

Přístup do Firebase konzole i do Vercel týmu spravuje Adrian.

## Co je potřeba vědět (omezení)

- **Repo je veřejné a GitHub Pages běží dál** na `michaelkalista-1997.github.io/planovna` ze stejné větve `main`. Obsah `plans.json` je tedy veřejně čitelný tam i na GitHubu. Vercel verze je neveřejná, ale data sama o sobě tajná nejsou, dokud tohle trvá. Jestli mají být plány opravdu neveřejné, je potřeba vypnout Pages a repo zneveřejnit (nebo data z repa přesunout – viz níže).
- Obsah na Vercelu se mění jen novým nasazením s aktualizovaným `plans.json`.
- Úpravy plánů dál žijí na `chatgpt.site` a nemají s Firebase účty nic společného.
- Ochrana stojí na `middleware.js`. Kdo ho smaže, rozšíří seznam `open` nebo přesune web jinam, zpřístupní aplikaci všem.

## Jak pokračovat

Seřazeno podle toho, co dává smysl udělat dřív.

1. **Založit účty** lidem, kteří mají Plánovnu vidět (postup výše).
2. **Rozhodnout, jak se bude nasazovat.** Možnosti:
   - nechat ruční `vercel deploy --prod` (nasazuje člen týmu CzechITAcademy);
   - vlastník repa nainstaluje Vercel GitHub App pro tohle repo a projekt se propojí (`vercel git connect`) – pak se nasazuje každým pushem do `main`;
   - přesunout repo pod organizaci `Czech-IT-Academy` na GitHubu, kde už Vercel App je.
3. **Rozhodnout o veřejné kopii** (GitHub Pages + veřejné repo) – viz omezení výše.
4. **Úpravy plánů přímo na Vercelu** (náhrada backendu z `chatgpt.site`). Doporučený směr je Cloud Firestore ve stejném Firebase projektu, protože přihlášení už tam je:
   - založit Firestore (EU lokace, např. `eur3`; lokaci nejde později změnit) a pravidla, která čtení i zápis povolí jen přihlášeným (`request.auth != null`);
   - v `access.js` jsou tři místa, přes která jdou všechna data: `readPublishedPlans()` (čtení), `saveShared()` (zápis s kontrolou `revision`) a `startAccess()` (rozhoduje, kdo je `administrator`). Stačí je přepojit na Firestore a přihlášeného uživatele brát jako správce – zbytek aplikace (editory v `app.js`, `custom.js`) už se správcem počítá;
   - záznamy mají tvar jako v `plans.json`: `{program, revision, plan}`, klíč `program + "/" + plan.id`; `plans.json` poslouží jako počáteční import;
   - Firebase Auth klient je připravený v `auth/session.js` (`auth`), Firestore SDK se přidá ze stejné verze na `gstatic.com`; na API klíči je potřeba povolit `firestore.googleapis.com`;
   - pokud mají existovat i uživatelé jen pro čtení, rozlišit role (např. custom claims nebo kolekce správců) a promítnout je do pravidel.
5. **Volitelně:** vlastní doména (přidat ji do Firebase → Authentication → Authorized domains i mezi referrery API klíče), favicon (teď vrací 404), česká šablona e-mailu pro obnovu hesla ve Firebase konzoli.

## Pravidla pro další práci

- Nepřidávat další způsoby přihlášení (Google, odkaz e-mailem, anonymní) a nezapínat zpět registraci – aplikace je záměrně jen na e-mail a heslo s účty od správce.
- Nedávat do repa žádné klíče ani tajemství (repo je veřejné). API klíč patří jen do Vercel proměnné `FIREBASE_API_KEY`.
- Nové soubory kolem přihlášení držet ve složce `auth/`, aby je nepřepsal export aplikace.
- Po každé změně brány spustit testy a zkontrolovat produkci:

  ```sh
  npm install && npm test
  curl -s -o /dev/null -w "%{http_code}\n" https://planovna.vercel.app/plans.json   # musí být 401
  curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" -H "Accept: text/html" https://planovna.vercel.app/   # 302 na /login.html
  ```
