# Předávka pro Rodneyho McKaye: Plánovna na Vercelu s Firebase Authentication

## ŠVP IT v přehledu oboru

Karta oboru IT odkazuje na `documents/svp-it-odborne-predmety.docx` a rozbalitelný náhled `documents/svp-it-odborne-predmety.pdf`. DOCX je beze změny převzatý z původní přílohy „ŠVP IT - IT předměty.docx“ ve starší konverzaci; obsahuje úvodní pojetí a devět karet odborných předmětů. PDF (31 stran) vzniklo vykreslením této přílohy. Jde o podklad k nahlédnutí, nikoli nově schválenou verzi. Při aktualizaci nahraďte oba soubory současně a zkontrolujte náhled.

## Evidence učitelů a předmětů

Nová administrace, import školního CSV, jediný garant předmětu a pozvánky k vytvoření hesla jsou popsané v [TEACHERS.md](TEACHERS.md). Nahrazují původní formulář s více e-maily a ruční zakládání účtů ve Firebase konzoli.

## Aktuální veřejné čtení

Plánovna na Vercelu umožňuje veřejné prohlížení zveřejněných plánů bez přihlášení. GET /api/plans vrací návštěvníkům pouze program, plán, revizi a canEdit false. Firebase UID, seznamy vlastníků, návrhy a historie se veřejně nevydávají. Middleware propouští jen potřebné statické soubory a veřejný čtecí endpoint. Zápis, schválení návrhu, přiřazení učitelů a přístup MCP dál vyžadují své dosavadní ověření.

Odkaz Přihlášení učitele otevírá stávající Firebase přihlášení e-mailem a heslem. Po přihlášení se aktivnímu učiteli nabídnou jeho úpravy a správci všechny plány. Odhlášení vrací na veřejný přehled. Starší části předávky popisující neveřejný web již neodpovídají aktuálnímu nastavení.

> Stav 10. prosince 2026 večer: **nový kód je nasazený na produkci a Firestore je zapnutý.** Pracovní větev je `vercel-firebase-auth`. Starší části předávky níže popisují původní stav; aktuální je tento úvod, [FIRESTORE.md](FIRESTORE.md) a [postup nasazení](ADRIAN-NASAZENI-FIRESTORE.md).

## Nasazení Firestore 10. prosince 2026 (Adrian s Claude Code)

Co je hotové:

- **Firestore** `(default)` v `europe-west3`, pravidla z `firestore.rules` publikovaná, 51 plánů (import provedl Rodney).
- **Vercel, Production:** `FIREBASE_SERVICE_ACCOUNT` (Sensitive; nový klíč účtu `planovna-vercel@planovna-a6290.iam.gserviceaccount.com`, vygenerovaný rovnou do Vercelu, nikde jinde uložený není), `PLANOVNA_ORIGIN=https://planovna.vercel.app`, `FIRESTORE_PLANS_ENABLED=true`. `FIREBASE_API_KEY` beze změny.
- **Nasazení:** `planovna-hmk2z2vzb-czech-ita-cademy-a34e0ae3.vercel.app`, alias `https://planovna.vercel.app`. Obsah odpovídá commitu, který přidal tento odstavec.
- V projektu Google Cloud jsou nově zapnutá API `firestore`, `firebaserules` a `iam`.

Oprava, bez které `/api/plans` na Vercelu padalo (HTTP 500, `ERR_REQUIRE_ESM`): `firebase-admin` načítá `jwks-rsa` a ten volá `require('jose')`. `jose` 6 je jen ESM a běhové prostředí Vercel Functions takové `require` nepovolí (lokálně v Node 24 to projde, proto to testy nezachytily). V `package.json` je proto `overrides`, které dá knihovně `jwks-rsa` vlastní `jose` 5 (má i CommonJS). Middleware dál používá `jose` 6. **Ten blok `overrides` nemaž.** Lokálně jde chybu vyvolat takto:

```sh
node --no-experimental-require-module -e "require('firebase-admin/auth')"
```

Ověřeno na produkci se čtyřmi dočasnými účty (dva ověřené `@ssps.cz`, jeden neověřený `@ssps.cz`, jeden z cizí domény). Všechny účty, profily i zkušební plán jsou po zkoušce smazané; v databázi je zase 51 plánů, 0 profilů a v Authentication 0 účtů.

| Zkouška | Výsledek |
| --- | --- |
| Nepřihlášený: `/` → login, `/plans.json` a `/api/plans` | 302, 401, 401 |
| Cizí doména nebo neověřený školní e-mail | stránka 302, API 401 |
| Ověřený školní účet bez aktivního profilu | API 403 |
| Aktivní učitel načte plány | 200, 51 plánů, nic k úpravě |
| Učitel založí vlastní plán a uloží ho | 200, revize 1 → 2 |
| Uložení ze staré revize | 409 |
| Druhý učitel zapíše do cizího plánu | 403, obsah i revize beze změny |
| Zápis do importovaného plánu bez přiřazení | 403 |
| Zápis bez hlavičky `Origin` nebo z cizího původu | 403 |
| HTML v ročníku nebo v hodinách | 422 |
| Pokus poslat vlastní `ownerUids` | vlastníci v databázi se nezmění |
| Přímé čtení Firestore tokenem učitele | 403 |
| `assign` na druhého učitele | nový vlastník uloží, původní dostane 403 |
| `teacher … disable` | čtení i zápis 403 |
| Odvolání relací a zablokování účtu ve Firebase | API 401, přihlášení odmítnuto |
| Prohlížeč: přihlášení, vlastní plán v editoru, uložení | funguje, „Uloženo pro návštěvníky.“ |
| Prohlížeč: cizí plán (výchozí IT i vlastní GYM) | jen ke čtení, bez formuláře |

Neověřeno: doručení ověřovacího e-mailu skutečnému učiteli (zkušební účty měly ověření nastavené správcem) a export do DOCX.

## Zbývá

1. Ve Firebase založit osobní účty učitelů s adresou `@ssps.cz`. Učitel si adresu ověří odkazem z e-mailu, který mu přihlašovací stránka pošle při prvním přihlášení.
2. Aktivovat profily příkazem `teacher` a přiřadit předměty příkazem `assign` podle potvrzených adres v `PRIRAZENI-UCITELU.csv`. Dokud to není, nikdo se do aplikace nedostane: se zapnutým Firestore potřebuje i čtení aktivní profil.
3. Zopakovat kontrolu se dvěma skutečnými účty.
4. Sloučit PR #1 do `main`. Do té doby se nasazuje z větve `vercel-firebase-auth`.

## Automatické nasazení

Push do `main` nebo do `vercel-firebase-auth` spustí [.github/workflows/deploy.yml](.github/workflows/deploy.yml): testy, kontrola, že strom obsahuje přihlašovací bránu, `vercel deploy --prod` a nakonec ověření, že produkce bez přihlášení vrací 401. **Každý push do těchto větví tedy jde rovnou na produkci.**

V repu není žádný token ani secret. Job se Vercelu prokáže krátkodobým OIDC tokenem GitHubu a pravidlo `planovna-github-deploy` v týmu CzechITAcademy ho vymění za přístup, který umí jen nasadit projekt `planovna`. Pravidlo pouští jen repo `michaelkalista-1997/planovna` a tyto dvě větve; další větev musí povolit Adrian. Proměnné prostředí job číst ani měnit nemůže, ty dál spravuje Adrian ve Vercelu.

Až bude PR #1 sloučený, větev `vercel-firebase-auth` z workflow i z pravidla odeber, ať se nasazuje jen z `main`. Vercel s GitHubem propojený není (GitHub aplikace Vercelu k tomuhle repu nemá přístup), nasazení jde jen touhle cestou nebo ručně přes `npx vercel deploy --prod --yes`.

Pro případ návratu nastav `FIRESTORE_PLANS_ENABLED=false` a nasaď znovu; zobrazí se publikovaná kopie z `plans.json`.

Serverový účet má dva klíče: jeden vytvořený při importu (má ho Michael) a jeden ve Vercelu. Až nebude místní administrace potřeba, ten první je dobré v Google Cloud smazat.


Stav k 10. 12. 2026 (druhá verze: po výměně API klíče a bezpečnostní kontrole). Nasazení a přihlašování připravil Adrian (tým CzechITAcademy) s Claude Code.
Tenhle soubor popisuje, co je nastavené, jak to funguje, co ukázala bezpečnostní kontrola a čím navázat.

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

## Bezpečnostní kontrola (10. 12. 2026)

### Co se kontrolovalo

- **Klíče a tajemství:** všechny sledované soubory, všechny commity dosažitelné z větví na GitHubu (`main` i větev s touto změnou) a obsah `planovna-github-pages.zip`. Hledaly se známé formáty (Google, AWS, GitHub, OpenAI, Stripe, Slack a Vercel klíče, JWT, OAuth tokeny, privátní klíče, hesla v URL) a přiřazení typu `password=`, `token=`, `secret=`.
- **Kód aplikace:** všechna místa, kde se do stránky vkládá HTML, práce s `localStorage`, externí odkazy, cizí knihovny.
- **Přihlašovací brána:** co je dostupné bez přihlášení, přesměrování po přihlášení, cookie, hlavičky.
- **Nastavení:** Firebase Authentication, API klíč, projekt na Vercelu, repo na GitHubu, `npm audit`.

### Výsledek

- **V repu, v jeho historii na větvích ani v zipu žádný klíč, token ani heslo není.** `npm audit` hlásí 0 zranitelností.
- Brána drží: bez přihlášení jsou dostupné jen `login.html`, `/auth/*` a dva styly; parametr `next` vrací jen na stejnou doménu; podvržený token neprojde.
- Firebase: jen e-mail + heslo, registrace vypnutá, ochrana proti zjišťování existence e-mailů zapnutá.
- Vercel: `FIREBASE_API_KEY` je uložený jako Secret; náhledová nasazení jsou za přihlášením do Vercelu.

### Nálezy

| # | Závažnost | Nález | Co s tím |
| --- | --- | --- | --- |
| 1 | Střední | **Starý commit s původním API klíčem je na GitHubu pořád dohledatelný** přes své SHA (`3bb9e82…`), i když už není v žádné větvi. Klíč v něm je smazaný a nefunkční. | Úplné odstranění umí jen podpora GitHubu na žádost vlastníka repa. Není to nutné, klíč je mrtvý. |
| 2 | Střední | **Některá pole plánů se vkládají do stránky bez ošetření**: `grade`, `id`, `hours`, `study` (`access.js` → `reader`, `app.js` → `listCards`, `navigation`, `editor`; `sum()` v `export.js` čísla nepřevádí). Textová pole (název, témata, poznámky) ošetřená jsou. Kdo může zapsat data plánu, může tak vložit skript, který se spustí ostatním. | Dnes data pochází jen z `plans.json` v repu, takže to zneužije jen někdo se zápisem do repa. **Před zapnutím úprav přes Firestore to opravit**: při načtení převádět `grade`, `hours`, `study` na čísla, `id` kontrolovat proti vzoru a totéž vynutit v pravidlech Firestore. |
| 3 | Střední | **Repo i GitHub Pages jsou veřejné**, takže `plans.json` (včetně příjmení schvalujících učitelů) je veřejně čitelný mimo bránu. | Rozhodnutí vlastníka: vypnout Pages a zneveřejnit repo, nebo přesunout data mimo repo. |
| 4 | Nízká | **Firebase nemá nastavenou politiku hesel** (výchozí minimum je 6 znaků) a nemá druhý faktor. | V konzoli Authentication → Settings → Password policy nastavit delší minimum a vynucení. Ideálně ještě před založením prvních účtů. |
| 5 | Nízká | **Větev `main` není chráněná** a z ní se publikují GitHub Pages; push protection proti nahrání tajemství se nepodařilo ověřit (stav není přes API vidět). | Vlastník repa: zapnout Secret scanning + Push protection a případně ochranu `main`. |
| 6 | Nízká | **Cookie relace není `HttpOnly`** – zapisuje ji skript v prohlížeči. Skript vložený do stránky (viz nález 2) by z ní přečetl přihlašovací token. Token je ale stejně dostupný i z úložiště Firebase v prohlížeči. | Řeší se opravou nálezu 2; případně doplnit Content-Security-Policy (aplikace má tři inline `onclick`, které by se musely přepsat). |
| 7 | Nízká | **Zablokovaný nebo smazaný účet má přístup ještě až hodinu**, dokud nevyprší vydaný token. Middleware odvolání neověřuje. | Přijatelné pro tuhle aplikaci. Okamžité odvolání by vyžadovalo Firebase Admin SDK a service account na serveru. |
| 8 | Info | Firebase SDK se načítá z `gstatic.com` v pevné verzi 13.5.0 bez kontroly integrity; `fflate.js` je přibalená knihovna (MIT). | Bez akce; při aktualizaci SDK změnit verzi v `auth/session.js`. |
| 9 | Info | `planovna-github-pages.zip` obsahuje navíc `brand/vyuka.jpg` (fotka prázdné učebny, v metadatech sériové číslo fotoaparátu) a `brand/smichovska.svg`. Žádné osoby ani tajemství. | Bez akce; zip v repu není potřeba a jde smazat. |
| 10 | Info | Na Vercelu zůstala tři starší nasazení z 10. 12. 2026, která v souboru `auth/config.js` obsahují smazaný klíč. Jsou za přihlášením do Vercelu a přihlášení v nich nefunguje. | Smazat ve Vercelu (Deployments) – vyžaduje potvrzení člověka. |

Backend na `chatgpt.site` (přihlášení správce heslem, ukládání plánů) v repu není, takže zkontrolovat nešel. Bez přihlášení vrací jeho `/api/plans` 401.

## Jak pokračovat

Seřazeno podle toho, co dává smysl udělat dřív.

1. **Nastavit politiku hesel** ve Firebase (nález 4) a **založit účty** lidem, kteří mají Plánovnu vidět (postup výše).
2. **Rozhodnout, jak se bude nasazovat.** Možnosti:
   - nechat ruční `vercel deploy --prod` (nasazuje člen týmu CzechITAcademy);
   - vlastník repa nainstaluje Vercel GitHub App pro tohle repo a projekt se propojí (`vercel git connect`) – pak se nasazuje každým pushem do `main`;
   - přesunout repo pod organizaci `Czech-IT-Academy` na GitHubu, kde už Vercel App je.
3. **Rozhodnout o veřejné kopii** (GitHub Pages + veřejné repo) – viz omezení výše.
4. **Úpravy plánů přímo na Vercelu** (náhrada backendu z `chatgpt.site`). Doporučený směr je Cloud Firestore ve stejném Firebase projektu, protože přihlášení už tam je:
   - **nejdřív opravit nález 2** z bezpečnostní kontroly (neošetřená pole plánů), jinak by přihlášený uživatel mohl ostatním podstrčit skript;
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


## Navazující změna připravená ve větvi

Implementace ověřeného školního e-mailu a Firestore je popsaná v [FIRESTORE.md](FIRESTORE.md). Nahrazuje doporučení považovat všechny přihlášené za správce. Přístup k úpravám je nyní založen na aktivním učitelském profilu a UID přiřazených ke konkrétnímu plánu. API kontroluje oprávnění při každém zápisu v transakci. Pole ze stávajících plánů validuje společný modul před vykreslením a na serveru před uložením.

Zapnutí vyžaduje Firestore, serverové přihlašovací údaje, pravidla, import a přiřazení vlastníků podle FIRESTORE.md. `FIRESTORE_PLANS_ENABLED` ovládá přechod na databázi. Po nasazení nové brány se může přihlásit pouze ověřená adresa s přesnou doménou ssps.cz a heslovým poskytovatelem.


## Firestore po importu 10. prosince 2026

Firebase CLI je připojené k projektu planovna-a6290. Pravidla firestore.rules byla úspěšně publikována. Databáze (default) v europe-west3 obsahuje 51 plánů, 23 IT, 14 KB a 14 GYM. Import použil 44 záznamů z publikovaného plans.json a sedm chybějících výchozích IT plánů z aplikace. Aktuálnější soukromý export původního backendu nebyl k dispozici.

Ve Firebase Authentication při kontrole nebyly žádné účty. Všechny importované plány mají prázdné ownerUids. Soubor PRIRAZENI-UCITELU.csv obsahuje obor, ročník, předmět, ID, text schvalovatele a prázdný sloupec pro potvrzené e-maily učitelů. Až budou účty založené a adresy potvrzené, lze použít příkazy teacher a assign podle ADRIAN-NASAZENI-FIRESTORE.md. Neodvozovat adresy jen z příjmení.

Vercel tímto krokem nebyl znovu nasazen ani nebyly nastavované jeho serverové přihlašovací údaje.

## Správce a přiřazení ve webu

Role správce se uchovává v serverovém dokumentu `teachers/<uid>` jako `role: "admin"` s `active: true`. Klient ji nemůže nastavit. Správce může upravit všechny plány a otevřít odkaz Přiřazení učitelů. Server `/api/teachers` ověřuje administrátorskou roli při každé změně. Přiřazení nahradí seznam vlastníků a aktivuje uvedené existující školní účty, jejichž ověření e-mailu se dál vyžaduje při přihlášení. Založení účtů zůstává ve Firebase konzoli. Změny přiřazení mají kontrolu souběžné editace.

## MCP a návrhy plánů

MCP používá endpoint `/api/mcp` a OAuth discovery s PKCE. Podrobný postup připojení i provozní informace jsou v MCP.md. Ve webu přibyly odkazy Návrhy AI a Připojení AI. Stávající Firebase přihlášení e-mailem a heslem zůstává způsobem ověření učitelů.

AI může číst dostupné podklady a vytvářet návrhy nových plánů nebo změn vlastních předmětů. Správce pracuje se všemi plány. Schválení přes `/api/drafts` je přístupné pouze s Firebase relací webu a kontroluje aktuální přiřazení a revizi. OAuth MCP token sám ke schválení nestačí. Historie schválení se ukládá do plan_history.
# Obnova dostupnosti 12. 12. 2026

Firestore vrátil `RESOURCE_EXHAUSTED: Quota exceeded`. Před opravou načítal každý přechod ve webu celé kolekce `plans`, `subject_catalog` a `teacher_directory` (447 dokumentů při tehdejších 192 plánech).

`auth/catalog.js` udržuje komprimovaný serverový katalog v `server_cache/catalog`. Běžný GET čte jeden dokument místo tří celých kolekcí; aktivní učitel navíc vždy ověřuje aktuální přístupový profil. Přímé zápisy i schvalování stále kontrolují skutečnou odpovědnost v transakci. Kontakty a e-maily se do katalogu nekopírují. Veřejný `/api/catalog` vrací výhradně veřejná data a může být cachován CDN; `/api/plans` pro přihlášené zůstává `no-store`.

Uložení plánu aktualizuje katalog jednotlivě. Schválení návrhu AI publikuje schválenou kartu; běžné změny garanta, učitele a příznaků aktualizují jen dotčené záznamy. Celý katalog se přestavuje po importu nebo hromadném doplnění karet. Správcovský přehled čte předměty a plány z katalogu, soukromé kontakty vždy přímo z adresáře. Pokud následná publikace selže, uložený obsah zůstane v databázi, rozhraní oznámí chybu zveřejnění a katalog se označí k přestavění.

Při nedostupnosti databáze se zobrazí jednoznačně označená starší záloha z `plans.json` (44 plánů), případně poslední veřejná kopie uložená v daném prohlížeči. Záloha nemá oprávnění k úpravám, UID ani kontakty. Záložní režim se jednou za minutu pokouší obnovit živé čtení, aniž ruší aktuální prohlížení. Po obnově kvóty se katalog vytvoří automaticky při prvním čtení. Živou databázi ani původní plány oprava nemaže a nenahrazuje zálohou.

Čtení pro veřejný katalog a načítání plánů mají třísekundový limit a po chybě kvóty krátkou prodlevu proti opakovaným pokusům. Dlouhé automatické retry Firestore SDK tak nezablokují HTTP odpověď. Uživatelské zápisy se tímto limitem neobalují, aby se neoznamovalo neúspěšné uložení u stále běžící transakce.

Ruční změny plánů či přiřazení přes staré CLI obcházejí publikační cestu; po takové změně spusťte `refreshCatalog(db)` se serverovým oprávněním. Placený tarif ani fakturace se touto opravou nezapínají.
