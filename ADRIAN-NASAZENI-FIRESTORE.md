# Adrianovi — nasazení učitelských úprav Plánovny

Postup navazuje na Firebase projekt `planovna-a6290` a Vercel projekt `planovna` v týmu CzechITAcademy. Cílem je zachovat heslové přihlášení a umožnit každému aktivnímu učiteli upravovat jen přiřazené předměty. Každý aktivní učitel uvidí všechny plány a může založit nový vlastní plán v IT, KB i GYM.

Připravená implementace je ve větvi `vercel-firebase-auth`, základní commit `bdbd5f5`. GitHub není propojený s Vercel projektem. Produkci aktualizuje ruční nasazení. Následující příkazy spouštěj z kořene repozitáře.

## 1. Připrav pracovní kopii a zálohu dat

Použij Node.js 22 nebo 24 a účet s přístupem do Firebase, Google Cloud IAM a Vercel týmu. V existující kopii nejprve ověř, že nemáš neuložené změny.

```sh
git status --short
git fetch origin
git switch vercel-firebase-auth
git pull --ff-only origin vercel-firebase-auth
npm ci
npm test
```

Očekávaný výsledek nynější sady je 11 úspěšných testů a jeden přeskočený test skutečného Firebase tokenu. Ten vyžaduje `PLANOVNA_ID_TOKEN`, který běžně nenastavuj a nevkládej do repozitáře.

V původní Plánovně se přihlas správcovským heslem a ve stejném prohlížeči otevři `https://planovna-it-ssps-mk.czech-it-aca-5742.chatgpt.site/api/plans`. Ulož odpověď jako JSON mimo repozitář. Je to výchozí záloha a vstup pro import. Export obsahuje pole záznamů `{program, revision, plan}`. Soubor `plans.json` ve větvi použij jen tehdy, když chcete převést právě publikovanou kopii místo posledních živých úprav.

## 2. Založ Firestore a publikuj pravidla

Ve Firebase konzoli otevři projekt `planovna-a6290`, **Build → Firestore Database → Create database**. Vytvoř databázi `(default)` v produkčním režimu a vyber EU umístění po dohodě s Michaelem. Umístění databáze později nelze změnit. Pokud konzole nabízí edice, zvol Standard.

V záložce **Rules** nahraď celý obsah souborem `firestore.rules` z této větve a stiskni **Publish**. Výsledná pravidla zakazují přímé čtení i zápis klientským SDK. Data aplikaci zpřístupňuje serverové API s vlastní kontrolou učitele. Firebase Admin SDK bezpečnostní pravidla obchází, proto nelze jejich úpravou nahradit kontrolu vlastníků na serveru. [Dokumentace pravidel](https://firebase.google.com/docs/firestore/security/get-started)

## 3. Připrav samostatný serverový účet

V Google Cloud konzoli vyber stejný projekt. V **IAM & Admin → Service Accounts** vytvoř účet například `planovna-server`. Přiděl mu role **Cloud Datastore User** (`roles/datastore.user`) a **Firebase Authentication Viewer** (`roles/firebaseauth.viewer`). Databázový přístup používá pro plány a profily, přístup k Authentication pro dohledání uživatelů a kontrolu zablokování či odvolání tokenu.

V detailu účtu vytvoř JSON klíč přes **Keys → Add key → Create new key** a ulož jej mimo pracovní kopii repozitáře. Pokud organizace vytváření klíčů zakazuje, je potřeba nejprve vyřešit podporované serverové přihlašovací údaje. Současný kód očekává JSON service account. [Nastavení Admin SDK](https://firebase.google.com/docs/admin/setup)

Pro administrátorské příkazy načti klíč do prostředí terminálu. Následující příklad předpokládá soubor v soukromé složce pod domovským adresářem. Uprav cestu podle skutečného umístění.

```sh
export FIREBASE_SERVICE_ACCOUNT="$(cat "$HOME/.config/planovna/service-account.json")"
```

Celý JSON se předává jako hodnota, nikoli cesta k souboru. Příkaz nic nevypisuje. Nesdílej výpis prostředí ani hodnotu klíče v chatu.

## 4. Importuj plány a zjisti jejich identifikátory

```sh
node scripts/firestore-admin.js import /absolutni/cesta/aktualni-plany.json
```

Pokud jste zvolili publikovanou kopii, příkaz je následující.

```sh
node scripts/firestore-admin.js import plans.json
```

Import validuje data. Nové záznamy vytvoří s prázdným seznamem odpovědných učitelů. Existující dokumenty zachová. Probíhá postupně po plánech, takže při přerušení jej můžeš zopakovat. Při chybě během importu nejprve oprav příčinu a zkontroluj úplnost před zapnutím editace.

V konzoli Firestore se objeví kolekce `plans`. Identifikátor dokumentu má podobu `it_0` nebo `gym_u…`. Pro přiřazení potřebuješ dvě samostatné hodnoty z obsahu dokumentu, `program` a `plan.id`. Příjmení v `plan.approval` nemá vliv na oprávnění.

Pro přehled názvů, ročníků a ID publikované kopie použij tento příkaz. Pro aktuální import nahraď `plans.json` stejnou cestou jako při importu.

```sh
node --input-type=module -e 'import {readFile} from "node:fs/promises"; const rows=JSON.parse(await readFile(process.argv[1],"utf8")); console.table(rows.map(({program,plan})=>({obor:program,id:plan.id,rocnik:plan.grade,predmet:plan.name,schvalil:plan.approval})));' plans.json
```

## 5. Založ a aktivuj učitele a přiřaď předměty

Ve Firebase **Authentication → Users → Add user** založ každému učiteli účet s adresou přesně v doméně `ssps.cz` a dočasným heslem. Povoluj jen Email/Password a zachovej vypnutou veřejnou registraci. Učitel si může heslo změnit přes **Zapomenuté heslo** na přihlašovací stránce. Reset hesla nenahrazuje ověření e-mailu. Nová přihlašovací stránka neověřenému účtu zašle ověřovací zprávu. Učitel otevře odkaz a znovu načte přihlášení.

Adresy v následujících příkazech jsou příklady. Nahraď je skutečnými adresami. Nejprve aktivuj profil každého učitele.

```sh
node scripts/firestore-admin.js teacher ucitel.a@ssps.cz
node scripts/firestore-admin.js teacher ucitel.b@ssps.cz
```

Aktivace vytvoří dokument `teachers/<Firebase UID>` s `active: true`. Samotný účet v Authentication k práci s Firestore nestačí.

Přiřaď plán podle skutečného oboru a ID. Příklad přiřazuje původní IT plán s ID 0 učiteli A a plán s ID 1 učiteli B.

```sh
node scripts/firestore-admin.js assign it 0 ucitel.a@ssps.cz
node scripts/firestore-admin.js assign it 1 ucitel.b@ssps.cz
```

Pro KB a GYM použij stejný příkaz s `kb` či `gym` a skutečným `plan.id`. Společnou výuku nastav přidáním více adres do jednoho příkazu.

```sh
node scripts/firestore-admin.js assign it 0 ucitel.a@ssps.cz ucitel.b@ssps.cz
```

Každé spuštění `assign` **nahrazuje celý seznam vlastníků daného plánu**. Pro odebrání učitele spusť příkaz se seznamem těch, kteří mají zůstat. Bez adres předá prázdný seznam. Existující plán se převede jinému učiteli změnou přiřazení, nikoli založením nového účtu nebo úpravou textu schvalovatele. V konzoli zkontroluj, že `ownerUids` odpovídají UID z Authentication.

## 6. Nastav proměnné a nasaď Vercel

Ve Vercelu otevři tým **CzechITAcademy → planovna → Settings → Environment Variables**. Pro **Production** nastav následující hodnoty.

| Název | Hodnota |
| --- | --- |
| `FIREBASE_API_KEY` | Ponech současnou hodnotu a omezení klíče |
| `FIREBASE_SERVICE_ACCOUNT` | Celý JSON nového serverového účtu, typ Sensitive/Secret |
| `PLANOVNA_ORIGIN` | `https://planovna.vercel.app`, bez koncového lomítka |
| `FIRESTORE_PLANS_ENABLED` | `true`, až po dokončení importu a přiřazení |

Pro první kontrolní nasazení můžeš přepínač ponechat `false`. Zobrazí se publikovaná kopie a zápisy API vrátí 503. Přechod na `true` vyžaduje další nasazení. Náhledová prostředí mají podle předávky jiné omezení Firebase API klíče, ověřování proto prováděj na uvedené produkční doméně v domluveném čase.

Firestore klientský SDK tato implementace nenačítá. Stávající omezení prohlížečového API klíče na Identity Toolkit a Secure Token stačí zachovat. Server se přihlašuje samostatným service account.

Přihlas se do Vercel CLI účtem s přístupem do týmu a proveď ruční nasazení z kořene správné větve.

```sh
npm test
npx vercel login
npx vercel link --yes --scope czech-ita-cademy-a34e0ae3 --project planovna
npx vercel deploy --prod --yes
```

Při případné žádosti o nový projekt zastav postup a oprav přístup k existujícímu projektu. Po úspěchu ověř, že produkční alias ukazuje na nové nasazení. Změny prostředí se uplatní v novém deploymentu. [Vercel CLI](https://vercel.com/docs/cli/deploy)

## 7. Ověř funkčnost a oprávnění

Použij dva samostatné profily prohlížeče nebo různé prohlížeče pro učitele A a B. Přiřaď jim rozdílné testovací plány. Zkoušky úspěšného uložení prováděj na testovacích plánech, které mohou obsahovat dočasné změny.

| Zkouška | Očekávaný výsledek |
| --- | --- |
| Nepřihlášený otevře `/` | Přesměrování na login |
| Nepřihlášený otevře `/plans.json` nebo `/api/plans` | HTTP 401 |
| Přihlášení cizí doménou nebo neověřeným školním e-mailem | Obsah aplikace zůstane nepřístupný |
| Ověřený školní účet bez aktivního profilu | `/api/plans` vrátí 403 |
| A otevře svůj plán | Editor, úspěšné uložení a navýšení revize |
| A otevře plán patřící pouze B | Zobrazení ke čtení |
| B otevře svůj plán | Editor a úspěšné uložení |
| A vytvoří plán postupně v IT, KB i GYM | `ownerUids` nových dokumentů obsahuje pouze UID A |
| B otevře nové plány A | Zobrazení ke čtení |
| Stejný plán upraví dvě karty ze stejné revize | První uloží, druhá dostane 409 |
| A exportuje uložený vlastní plán do DOCX | Export odpovídá uloženým tématům, hodinám a kompetencím |

Následující test provede přímý pokus o zápis do cizího plánu. Spusť jej v konzoli prohlížeče přihlášeného jako A na produkční doméně, s existujícím plánem přiřazeným pouze B. Odešle stejný obsah. Test musí vrátit 403. Kdyby skončil 200, došlo by k zápisu a navýšení revize, což je chyba oprávnění a důvod vypnout editaci.

```js
const response = await fetch('/api/plans');
if (!response.ok) throw new Error('Nejdřív ověř přihlášení a aktivaci.');
const {records} = await response.json();
const foreign = records.find(record => record.canEdit === false);
if (!foreign) throw new Error('Připrav předmět patřící pouze druhému učiteli.');
const denied = await fetch('/api/plans', {
  method: 'PUT',
  headers: {'Content-Type': 'application/json'},
  body: JSON.stringify({program: foreign.program, plan: foreign.plan, revision: foreign.revision})
});
console.log('Zápis do cizího plánu, očekáváno 403', denied.status);
```

V kolekci `plans` ověř, že testovaný dokument zůstal obsahově i revizí stejný. Ověř také, že pravidla ve Firestore jsou publikovaná a všechny klientské požadavky v Rules Playground jsou zamítnuté i s přihlášeným uživatelem.

Nakonec deaktivuj profil A, zatímco má otevřený editor.

```sh
node scripts/firestore-admin.js teacher ucitel.a@ssps.cz disable
```

Pokus o uložení musí vrátit 403. Pro obnovení přístupu spusť stejný příkaz bez `disable`. Změna přiřazení vlastníků se při každém novém zápisu vyhodnotí z databáze, takže odebrané oprávnění nesmí fungovat ani ve staré kartě.

## 8. Předání a návrat při problému

Zapiš datum, nasazený commit, Vercel deployment, počet importovaných plánů a výsledky testů. Michaelovi pošli seznam přiřazení podle oboru a ročníku bez přihlašovacích údajů.

Pokud zápisy nefungují nebo je chyba oprávnění, nastav `FIRESTORE_PLANS_ENABLED=false` a znovu nasaď. Web přejde na publikovanou kopii. Data ve Firestore zůstanou uložená pro diagnostiku. Pro rychlý návrat celého webu lze vrátit předchozí Vercel deployment, ten ale může obsahovat původní méně přísnou kontrolu e-mailu. Proto preferuj přepínač editace.

Po místní administraci odstraň hodnotu z prostředí terminálu.

```sh
unset FIREBASE_SERVICE_ACCOUNT
```

Dosavadní backend na chatgpt.site a veřejná kopie na GitHub Pages používají vlastní data. Změny ve Firestore se tam automaticky nepřenášejí. Oprávnění a nasazení popsané v tomto dokumentu jsou připravené v kódu. Ověření s reálnými účty a službami provede tento postup.
