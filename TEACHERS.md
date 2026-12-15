# Učitelé, předměty a pozvánky

Správce otevře **Správce → Učitelé a předměty**. Přístup k evidenci i všem změnám ověřuje server; návštěvníci ani běžní učitelé evidenci neuvidí.

## Běžná práce

Správce může učitelům hromadně rozeslat jediný odkaz **https://planovna.vercel.app/join.html**. Formulář přijímá pouze `@ssps.cz` a pošle na zadanou školní adresu odkaz pro nastavení hesla. Po ověření e-mailu se při prvním přihlášení účet propojí s existujícím kontaktem, pokud má správce v evidenci přesně stejnou adresu. Není-li adresa v evidenci, účet čeká bez oprávnění k úpravám, dokud správce e-mail nepřiřadí ke kontaktu učitele. Při shodě jména se nic automaticky nespojuje. Učitel nemůže převzít cizí předmět pouhým zadáním adresy do formuláře. Odkaz není tajný; rozhoduje přístup ke školní schránce a záznam v evidenci spravovaný školou.

Formulář má serverový limit 30 žádostí za hodinu a nejvýše jeden pokus na adresu za 10 minut. Odpověď neprozrazuje, zda účet už existuje. Přímé otevření `/api/join` metodou GET je zakázané. Při výpadku Firestore nebo doručování Firebase formulář oznámí chybu; nevyvolá přímý přístup k plánům.

1. V části **Učitelé** vyhledejte člověka a rozbalte **Upravit kontakt**. Doplňte potvrzený e-mail `@ssps.cz` a uložte jej. Adresy se neodvozují ze jmen.
2. Tlačítkem **Poslat pozvánku** vytvoříte nebo připojíte osobní účet a odešlete e-mail Firebase s odkazem pro nastavení hesla. Heslo si nastaví příjemce; správce jej nezná. Stávající heslo se nepřepisuje. U již existujícího účtu jde o odkaz pro obnovu hesla.
3. Učitel se přihlásí e-mailem a novým heslem. Pokud Firebase zatím nemá školní adresu ověřenou, přihlašovací stránka vyžádá její ověření e-mailem. Veřejná registrace a další přihlašovací metody zůstávají vypnuté.
4. V části **Předměty** vyberte právě jednoho odpovědného učitele a propojenou kartu plánu. Kartu lze otevřít také přímo a použít **Správa předmětu**.

Odpovědnost platí pro celý předmět v daném oboru, ročníku a školním roce. Kontakt lze přiřadit i bez e-mailu; přístup k úpravám vznikne až po připojení účtu. Nové učitele a předměty lze přidávat ručně. Jedna karta plánu může být propojená s jedním záznamem předmětu.

Změna garanta transakčně nahradí vlastníka karty. Původní učitel ztratí právo ukládat a navrhovat či schvalovat změny přes MCP. Správce nadále pracuje se všemi plány. Rozpracovaný návrh nepřepisuje zveřejněný plán a dál vyžaduje schválení ve webu.

## Výuka a odpovědnost

V detailu učitele jsou oddělené seznamy **Vyučuje dle rozpisu** a **Odpovídá za předměty**. Čísla ve sloupci **Výuka / garance** mají stejné pořadí. V detailu předmětu je seznam všech evidovaných vyučujících a samostatně jeho garant. Odkazy umožňují přejít mezi učitelem a předmětem.

Vazba `subject_catalog.teachingTeacherIds` vzniká pouze ze sloupce „Učitelé a přímé vyučovací hodiny týdně“. Samotné uvedení v „Hlavní učitel“ ani změna garanta tuto vazbu nevytvářejí. U záznamů bez odpovídajícího rozpisu je vazba neznámá (`null`) a rozhraní ji nepředstírá. Seznam neuděluje oprávnění k úpravám, ta dál určuje jediný odpovědný učitel.

Zdrojový rozpis některé třídy a obory sdružuje do jednoho řádku, ale neříká, který z uvedených učitelů učí kterou třídu. Rozhraní proto uvádí seznam dle společného rozpisu s tímto omezením. Neodvozuje konkrétní rozdělení učitelů mezi třídami a obory.

`backfillTeachingAssignments` doplní chybějící vazby do stávajících předmětů podle jednoznačné kombinace oboru, ročníku, školního roku a kódu. Nemění jména, garanty, karty, vlastníky plánů ani přístupové profily. Opakování již doplněné vazby nepřepisuje. Import nových předmětů vazby rovnou obsahuje a pozdější uložení předmětu je zachovává.

## Import CSV

Část **Import CSV** nejprve zobrazí náhled; zápis vyžaduje samostatné potvrzení. Import nic nerozesílá a nezakládá přihlašovací účty. Soubor ani seznam kontaktů se neukládají do veřejného repozitáře.

- Podporován je CSV s oddělovačem středník, uvozovkami a českými hlavičkami dodaného školního exportu.
- Obor se odvodí z konkrétních tříd: A/B/C → IT, K → KB, GA/GB/GC/GD → GYM. Oblast „IT“ nebo „Příbuzný“ není totožná s oborem vzdělání. Z jednoho řádku proto může vzniknout více oborových předmětů.
- Jediný uvedený hlavní učitel se předvyplní. Shodné kandidáty správce rozhodne ručně. Rozdělení vyučujících mezi třídami se neodhaduje.
- Karty se propojují konzervativně podle oboru, ročníku, roku a názvu, s normalizací prefixu VOPM a přípon I/II. Nejasné názvy a synonyma zůstanou k ručnímu propojení.
- Import aktualizované ruční kontakty a přiřazení nepřepisuje. Opakování téhož souboru je idempotentní. Již existující vlastník plánu se podle jména v souboru nemění.
- Předmět bez propojené karty je pouze v evidenci. Import nevytváří prázdné veřejné tematické plány.

První import dodaného souboru 11. 12. 2026 založil 63 kontaktů a 177 oborových předmětů, z toho 36 propojených s existujícími kartami. U 21 předmětů je shoda více kandidátů. Dalších 15 existujících karet zůstává nabízeno k ručnímu propojení. V přehledu se tak zobrazuje 192 položek předmětů. E-maily zůstaly prázdné a žádná pozvánka nebyla odeslána.

## Karty plánů a typ předmětu

Filtr **Stav témat** nabízí všechny předměty, chybějící témata, částečné vyplnění a kompletní plány. Kombinuje se s hledáním, oborem, ročníkem a stavem přiřazení. Při obnově dat zůstává vybraný; přímé otevření konkrétního předmětu z detailu učitele filtry zruší, aby předmět nezůstal skrytý.

Sloupec **Témata** ve stavové tabulce ukazuje uložený obsah propojené karty: zelená **Vyplněno** znamená témata s názvem a platnými hodinami v obou pololetích, oranžová **Částečně** neúplné údaje nebo témata jen v jednom pololetí, červená **Chybí** žádná pojmenovaná témata nebo nedostupnou kartu. Podrobnost se zobrazí po najetí myší. Stav se počítá při načtení evidence z aktuálních uložených plánů; rozpracované neuložené změny nezahrnuje. Jde o kontrolu vyplnění, nikoli schválení nebo posouzení souladu s ŠVP.

Ve správě předmětů tlačítko **Doplnit karty** vytvoří prázdné karty pro předměty, které žádnou nemají. Převezme název, obor, ročník a školní rok z evidence; témata a hodiny nechá prázdné. Stávající obsah plánů nepřepisuje. Vytvoří i evidenční záznamy pro dosavadní samostatné karty a ověří vzájemné vazby `subject_catalog.planKey`, `subject_plan_links` a `plans.subjectId`. Opakované spuštění neduplikuje karty. Při přerušení lze operaci zopakovat.

Odpovědný učitel se na kartě a v detailu načítá z evidence učitelů. Oprávnění `ownerUids` odpovídá účtu jediného garanta; předměty bez garanta nebo bez připojeného účtu nemají učitelského vlastníka. Operace neaktivuje účty ani nerozesílá pozvánky.

Příznaky `subject_catalog.flags.seminar` a `.mvop` se při prvním doplnění odvodí z názvu předmětu (VOPM i MVOP → MVOP). Správce je mění checkboxy v detailu plánu přes **Uložit typ předmětu**, případně ve formuláři evidence. Explicitní odebrání příznaku se při příští synchronizaci zachová. Filtr **Druh předmětu** je dostupný v přehledu každého oboru i ročníku. Veřejný API výstup obsahuje pouze název, jméno garanta a příznaky, žádné kontakty ani účty učitelů. Změny příznaků vyžadují správce a aktuální revizi; obsah plánu ani MCP je nemohou přepsat.

## Provoz a zabezpečení

Přihlášený učitel začíná v přehledu **Moje předměty**: obsahuje jeho výuku dle `teachingTeacherIds` i předměty, za které odpovídá. Přepínač **Všechny plány** zpřístupní veřejný katalog bez odhlášení. Rozšíření přehledu nemění oprávnění. Editovat lze pouze plán s jediným serverově přiřazeným vlastníkem (garantem), případně všechny plány s aktivní rolí správce. Samotná výuka, klientský filtr ani pozměněná data požadavku právo k editaci nepřidají.

Založení plánu přes web i schválení nového návrhu AI atomicky vytvoří kartu, evidenci předmětu a jedinečné propojení. Garantem a vyučujícím se stává zakladatel, u návrhu AI jeho autor, i když návrh schválí správce. Účet musí být aktivní a propojený s kontaktem učitele. Při chybě či konfliktu nevznikne částečná karta. Existující role a veřejný přístup se nemění.

`GET/POST /api/teachers` vyžaduje aktivní profil správce ve `teachers/<uid>`. Server kontroluje přesný původ POST, JSON, uzavřené schéma, revizi a oprávnění znovu uvnitř transakcí. Firestore klientům dál zakazuje přímé čtení i zápis. E-mail a účet lze spojit nejvýše s jedním kontaktem. E-mail již připojeného účtu nelze v evidenci přepsat.

Kolekce `teacher_directory` obsahuje kontakty, `subject_catalog` odpovědnost a propojení na karty, `teacher_email_keys`, `teacher_uid_links` a `subject_plan_links` zajišťují jedinečnost. `registry_history` zaznamenává administrátorské operace. Autorizační `teachers/<uid>` zůstává oddělený od kontaktu. `plans.ownerUids` je odvozené přiřazení s nejvýše jedním vlastníkem; neměňte jej přímo starým CLI, protože by se evidence rozešla s oprávněními.

Pozvánky používají existující serverový účet `planovna-vercel@planovna-a6290.iam.gserviceaccount.com` a serverové OAuth volání Firebase `accounts:sendOobCode`. API klíč omezený na webové domény se pro serverové odesílání nepoužívá. Není potřeba další poštovní služba ani SMTP heslo. Standardní šablonu pro obnovení hesla a název aplikace spravuje Firebase Console → Authentication → Templates. Text e-mailu a jeho doručení podléhají šabloně, limitům a filtrům Firebase a příjemce; stav „odesláno“ znamená přijetí požadavku Firebase, nikoli potvrzení doručení do schránky.

Serverový účet má navíc úzkou projektovou roli `projects/planovna-a6290/roles/planovnaTeacherInvites` s právy:

- `firebaseauth.users.create`
- `firebaseauth.users.sendEmail`

Dosavadní právo čtení účtů zůstává. Role pro pozvánky neobsahuje mazání účtů ani přímou změnu hesel. Nevzniká nový tajný klíč a proměnné Vercelu se nemění. Pro nové nasazení je nutné tuto roli vytvořit a přiřadit ke skutečnému serverovému účtu; konfigurace Firebase projektu zůstává `planovna-a6290`.

Odesílání je omezené na 30 pokusů za hodinu pro projekt a minimálně minutu mezi pozvánkami stejnému kontaktu. Stav odesílání má desetiminutovou rezervaci pro bezpečné opakování po výpadku. Selhání poskytovatele se uloží; kontakt, již založený účet a jeho přiřazení zůstávají zachované pro opakování. Akční odkazy a vygenerované počáteční heslo se neukládají do databáze, neposílají správci a nelogují.

## Ověření a nasazení

`npm test` ověřuje administrátorskou ochranu, jedinečnost kontaktů a karet, převod oprávnění pro IT/KB/GYM, konflikty revizí, souběžné pozvánky, selhání poskytovatele, chybné CSV a opakovaný import. Reálné doručení se ověří první pozvánkou na adresu, kterou správce skutečně doplní; testy ani import automaticky nekontaktují učitele.

Pracovní větev je `vercel-firebase-auth`. Push spouští testy a nasazení na `https://planovna.vercel.app`. Po nasazení ověřte veřejný přehled, odmítnutí nepřihlášeného `GET /api/teachers`, správcovský přehled, uložení kontaktu a přiřazení. Kód a kontaktní data se nasazují odděleně: návrat verze webu nemaže záznamy ve Firestore.
