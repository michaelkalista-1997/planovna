# Učitelské úpravy přes Firebase

Pracovní větev je `vercel-firebase-auth`. Firebase přihlášení vyžaduje heslo, ověřený e-mail a přesnou doménu `ssps.cz`. Neověřenému účtu přihlašovací stránka odešle ověřovací e-mail. Účty dál zakládá správce ve Firebase konzoli.

## Příprava provozu

1. V projektu `planovna-a6290` založte Firestore v EU a nasaďte pravidla ze souboru `firestore.rules`. Pravidla zakazují přímý přístup klientského SDK. Čtení i zápis aplikace procházejí serverovým `/api/plans`, který kontroluje UID a přiřazení. Firebase Admin SDK pravidla obchází, proto jsou oprávnění vynucena serverovou transakcí.
2. Pro server vytvořte service account s oprávněním k databázi a ověřování Firebase uživatelů. Jeho JSON vložte pouze do tajné proměnné `FIREBASE_SERVICE_ACCOUNT` ve Vercelu. Při místní administraci jej předejte v prostředí. Soubor s klíčem uchovávejte mimo repozitář.
3. Nastavte `PLANOVNA_ORIGIN=https://planovna.vercel.app`. `FIREBASE_API_KEY` zůstává nastavený jako dosud. Ukládání zapněte pomocí `FIRESTORE_PLANS_ENABLED=true` až po importu, přiřazení a ověření pravidel. Před zapnutím aplikace zobrazuje publikovanou kopii.
4. Spusťte `npm ci`. Pro import současných plánů spusťte `node scripts/firestore-admin.js import plans.json`. Pro aktuální živá data použijte soukromý export z původního backendu. Existující dokumenty import nepřepisuje.
5. Učitele aktivujte příkazem `node scripts/firestore-admin.js teacher ucitel@ssps.cz`. Konkrétní předmět mu přidělíte například `node scripts/firestore-admin.js assign it 0 ucitel@ssps.cz`. Pro společnou výuku přidejte další adresy do stejného příkazu. Příkaz nahrazuje celé přiřazení. UID se získávají z existujících účtů Firebase.
6. Účet deaktivujete příkazem `node scripts/firestore-admin.js teacher ucitel@ssps.cz disable`. Server kontroluje aktivaci při čtení i při zápisu. Žádné příjmení z textového pole Schválil/a samo o sobě nezakládá oprávnění.
7. Spusťte `npm test` a nasaďte přes stávající ruční Vercel postup popsaný v HANDOFF.md. Push do GitHubu sám produkci neaktualizuje.

## Chování aplikace

Aktivní učitel vidí všechny plány a může upravovat pouze ty, v jejichž `ownerUids` je jeho Firebase UID. Může založit nový vlastní plán v IT, KB i GYM. Odpovědné osoby může měnit administrátor pomocí uvedeného příkazu. Zápis z prohlížeče nemůže změnit `ownerUids`. Editor cizího předmětu zůstává v režimu čtení a přímý pokus o zápis server odmítne.

Každý zápis používá transakci a očekávanou revizi. Při souběžné úpravě server vrátí 409 a vyžádá obnovení. Změny v databázi se projeví po navigaci nebo načtení stránky. GitHub Pages dál používá svou publikovanou kopii.

Před spuštěním vyzkoušejte dva ověřené školní účty, přiřazený i cizí plán, nový předmět, souběžné uložení a deaktivaci učitele. Ověřte také neověřenou školní adresu, cizí doménu a přímý zápis klientského SDK, který musí skončit odmítnutím. Produkční konfigurace a skutečná databáze vyžadují přístup týmu CzechITAcademy.
