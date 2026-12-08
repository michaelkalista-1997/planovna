const projects = [
  ["Z jednoduchého algoritmu k první aplikaci", "V PVA II tým rozšíří otestované funkce o rozhraní a společný repozitář.", [
    ["Algoritmus, vstup a výstup","Pseudokód výpůjčky a tabulka očekávaných výsledků.","Vývoj","Řešení problémů","Komunikace","Digitální"],
    ["Podmínky a cykly","Průchod seznamem výpůjček, ošetření prázdného vstupu.","Vývoj","Řešení problémů","Digitální"],
    ["Ladění a hraniční hodnoty","Krokování výpočtu termínu vrácení v debuggeru.","Vývoj","Řešení problémů","Učení","Digitální"],
    ["Funkce a čitelnost kódu","Rozdělení výpočtu do pojmenovaných funkcí, párová revize.","Vývoj","Komunikace","Spolupráce","Digitální"],
    ["Záznamy, seznamy a slovníky","Porovnání vyhledávání podle jména a identifikátoru.","Vývoj","Řešení problémů","Digitální"],
    ["Git a týmové změny","Implementace vrácení výpůjčky ve větvi, kontrola a sloučení změny.","Vývoj","Komunikace","Spolupráce","Digitální"],
    ["Testování návrhu od AI","Ověření upravené funkce na běžných a krajních vstupech.","Vývoj","Učení","Řešení problémů","Digitální"],
    ["Předvedení a přejímka aplikace","Zkouška platné a zamítnuté výpůjčky podle zadání.","Kvalita","Komunikace","Spolupráce","Řešení problémů"]
  ]],
  ["Od přenosu paketu k návrhu malé sítě", "Webové aplikace využijí model DNS, přenosu a odpovědi služby.", [
    ["Paket, IP adresa a přenos dat","Sledování cesty požadavku. Samostudium: schéma klient–server.","Správa sítí","Řešení problémů","Digitální","Komunikace"],
    ["Přepínač a směrovač","Propojení stanic v simulátoru. Samostudium: funkce síťových prvků.","Správa sítí","Řešení problémů","Digitální"],
    ["Vrstvy komunikace, adresy a porty","Rozbor požadavku HTTP. Samostudium: oprava schématu od AI podle dokumentace.","Správa sítí","Učení","Řešení problémů","Digitální"],
    ["IP adresa, maska a výchozí brána","Diagnostika chybné konfigurace stanice. Samostudium: výpočet rozsahu podsítě.","Správa sítí","Řešení problémů","Učení","Digitální"],
    ["Adresní plán a lokální webová služba","Ověření dostupnosti ze dvou stanic. Samostudium: adresní tabulka.","Správa sítí","Řešení problémů","Digitální","Komunikace"],
    ["Oddělení sítě hostů a správy","Ověření pravidel v simulaci. Samostudium: tabulka povolených spojení.","Správa sítí","Řešení problémů","Digitální","Občanství"],
    ["DNS a překlad názvů","Porovnání spojení přes jméno a IP adresu. Samostudium: rozbor záznamů DNS.","Správa sítí","Řešení problémů","Digitální","Učení"],
    ["Návrh sítě pro učebnu","Obhajoba topologie a zkouška dostupnosti služeb. Samostudium: síťový diagram.","Správa sítí","Kvalita","Komunikace","Řešení problémů","Podnikavost","Digitální"]
  ]],
  ["Jak spolupracují součásti počítače", "Hardware II využije naměřené údaje při návrhu sestavy podle požadavků.", [
    ["Procesor, základní deska a sběrnice","Určení komponent na desce a trasy dat mezi procesorem a pamětí.","Výběr HW","Učení","Řešení problémů"],
    ["Operační paměť a datová úložiště","Sledování obsazení RAM a čtení z SSD při zpracování obrazu.","Výběr HW","Řešení problémů","Digitální"],
    ["Výkon CPU a GPU","Opakované měření doby výpočtu při změně jednoho parametru.","Výběr HW","Řešení problémů","Učení","Digitální"],
    ["Napájení, chlazení a bezpečná montáž","Odpojení výukové sestavy, ochrana před statickou elektřinou, kontrola chladiče.","BOZP","Výběr HW","Spolupráce","Učení"],
    ["Integrovaná a samostatná grafika","Porovnání paměťových nároků a odezvy malého modelu AI.","Výběr HW","Řešení problémů","Digitální"],
    ["Návrh a kompatibilita sestavy","Kusovník stanice, kontrola patice, typu RAM a výkonu zdroje.","Výběr HW","Řešení problémů","Podnikavost","Digitální"],
    ["UEFI a diagnostika při startu","Kontrola rozpoznání paměti a disku, určení příčiny poruchy.","Výběr HW","Řešení problémů","Učení","Digitální"],
    ["Oprava nebo výměna součásti","Porovnání ceny, životnosti a výsledku zkoušky po opravě.","Výběr HW","Udržitelnost","Řešení problémů","Podnikavost","Občanství"]
  ]],
  ["Návrh, testování a týmový vývoj", "Navazuje na PVA I. Webový tým může použít datové rozhraní projektu.", [
    ["Požadavky na registrační systém","Přijímací kritéria pro registraci, plnou kapacitu a duplicitní zápis.","Kvalita","Řešení problémů","Komunikace","Podnikavost"],
    ["Moduly a datové rozhraní","Oddělení pravidel registrace od ukládání dat.","Vývoj","Řešení problémů","Digitální"],
    ["Refaktoring a revize kódu","Rozklad dlouhé funkce a kontrola zachování výsledků.","Vývoj","Komunikace","Spolupráce","Řešení problémů","Digitální"],
    ["Jednotkové testy a testovací data","Ověření testu navrženého AI na záměrně chybné implementaci.","Vývoj","Učení","Řešení problémů","Digitální"],
    ["Automatické testy v repozitáři","Sestavení aplikace a spuštění testů při změně kódu.","Vývoj","Řešení problémů","Digitální"],
    ["Týmová integrace modulů","Propojení rezervačního rozhraní s úložištěm podle společné specifikace.","Vývoj","Spolupráce","Komunikace","Digitální"],
    ["Změna datového modelu","Doplnění čekací listiny, regresní test platných rezervací.","Vývoj","Řešení problémů","Digitální"],
    ["Vydání a předání aplikace","Instalace podle návodu a přejímací test s druhým týmem.","Správa SW","Kvalita","Komunikace","Spolupráce","Digitální"]
  ]],
  ["Od návrhu služby k přístupnému webu", "Spojuje síťovou komunikaci, logiku PVA II a vizuální návrh z grafiky.", [
    ["HTTP, požadavek a odpověď","Rozbor stavového kódu, typu obsahu a doby načtení v prohlížeči.","Vývoj","Řešení problémů","Digitální"],
    ["Sémantické HTML a navigace","Struktura přehledu a detailu školního kroužku.","Vývoj","Komunikace","Digitální"],
    ["Přístupnost formuláře","Test ovládání klávesnicí, popisků a pořadí fokusu.","Vývoj","Občanství","Řešení problémů","Digitální"],
    ["Prototyp a uživatelská zkouška","Vyhledání volného termínu dvěma uživateli, úprava navigace.","Kvalita","Komunikace","Spolupráce","Učení"],
    ["Responzivní rozvržení v CSS","Kontrola přehledu a detailu při změně šířky a zvětšení písma.","Vývoj","Řešení problémů","Digitální"],
    ["Načtení dat z API","Zobrazení dat JSON, prázdné nabídky a chyby spojení.","Vývoj","Řešení problémů","Digitální"],
    ["Validace a chybové zprávy","Porovnání vlastní úpravy s návrhem AI na neplatném vstupu.","Vývoj","Učení","Řešení problémů","Komunikace","Digitální"],
    ["Nasazení a přejímka webu","Zveřejnění testovací verze, průchod přihlášením podle zadání.","Správa SW","Kvalita","Komunikace","Spolupráce","Digitální"]
  ]],
  ["Vizuální sdělení pro digitální rozhraní", "Grafické prvky a jejich exporty využije tým webové aplikace.", [
    ["Rastrová a vektorová grafika","Volba editoru a formátu pro značku školní akce.","Správa SW","Řešení problémů","Digitální","Podnikavost"],
    ["Typografie a informační hierarchie","Porovnání čitelnosti data a místa ve dvou sazbách programu.","Kvalita","Komunikace","Řešení problémů","Digitální"],
    ["Ikony, symboly a popisky","Uživatelská zkouška srozumitelnosti piktogramů.","Kvalita","Komunikace","Spolupráce","Učení"],
    ["Generovaný obraz a původ podkladů","Výběr grafického nástroje podle licence, citlivosti podkladů a vad výstupu.","Správa SW","Učení","Občanství","Digitální"],
    ["Barva, kontrast a kompozice","Návrh karty pro webový katalog a měření kontrastu textu.","Kvalita","Komunikace","Řešení problémů","Digitální"],
    ["Varianty rozvržení","Úprava karty podle zkoušky se zvětšeným písmem a dlouhým názvem.","Kvalita","Učení","Řešení problémů","Digitální"],
    ["SVG a rastrový export pro web","Vložení ikon do webové stránky, kontrola ostrosti a velikosti souborů.","Vývoj","Řešení problémů","Digitální"],
    ["Prezentace grafického návrhu","Porovnání výsledného rozhraní se zadáním a výsledky uživatelské zkoušky.","Kvalita","Komunikace","Učení","Podnikavost"]
  ]],
  ["Návrh sestavy podle měření a rozpočtu", "Vychází z diagnostiky v Hardware I a připravuje technický rozpočet pro IT v praxi.", [
    ["Parametry grafické pracovní stanice","Převod požadavků studia na kapacitu paměti a přípustnou dobu exportu.","Výběr HW","Komunikace","Řešení problémů","Podnikavost"],
    ["CPU, GPU a akcelerace výpočtu","Srovnávací měření na stejné úloze při shodném nastavení.","Výběr HW","Řešení problémů","Učení","Digitální"],
    ["Příkon a provozní náklady","Měření příkonu při zátěži a v klidu, výpočet roční spotřeby.","Udržitelnost","Řešení problémů","Občanství","Podnikavost"],
    ["Životní cyklus stanice a obnova dat","Porovnání výměny SSD s nákupem stanice. Zkušební obnova systému ze zálohy.","Udržitelnost","Správa OS","Řešení problémů","Digitální","Občanství"],
    ["Sestava pro lokální model AI","Dimenzování RAM a grafické paměti, ověření na vzorovém modelu.","Výběr HW","Řešení problémů","Digitální"],
    ["Optimalizace sestavy podle rozpočtu","Úprava kusovníku při snížení rozpočtu, přepočet ceny a výkonu.","Výběr HW","Udržitelnost","Podnikavost","Řešení problémů","Občanství"],
    ["Diagnostika disku, paměti a chlazení","Kontrola stavu SSD, test RAM a měření teplot při zátěži.","Výběr HW","Řešení problémů","Digitální"],
    ["Přejímací protokol stanice","Doložení ceny a naměřeného výkonu vůči požadavkům zákazníka.","Kvalita","Komunikace","Řešení problémů","Podnikavost"]
  ]],
  ["Týmový projekt od zadání po předání", "Propojuje PVA, sítě, hardware, web a grafiku. Ověřený prototyp lze rozvinout ve 4. ročníku.", [
    ["Zadání školního informačního panelu","Rozhovor se zadavatelem a zápis tří přejímacích scénářů.","Kvalita","Komunikace","Spolupráce","Řešení problémů"],
    ["Milníky vývoje prototypu","Rozpis práce na načtení dat, zobrazení a kontrole první verze.","Vývoj","Spolupráce","Podnikavost","Komunikace"],
    ["Týmová integrace panelu","Propojení datového zdroje, zobrazovací aplikace a zařízení.","Vývoj","Spolupráce","Řešení problémů","Digitální"],
    ["Kontrolní předvedení prototypu","Porovnání výsledku s kritérii zadavatele a změna pořadí úkolů.","Kvalita","Komunikace","Učení","Spolupráce"],
    ["Vlastní rozšíření panelu","Výběr funkce podle pozorování uživatelů, ověření na prototypu.","Vývoj","Podnikavost","Řešení problémů","Učení"],
    ["Režim bez připojení","Lokální kopie dat, test obnovy spojení a ověření návrhu AI.","Vývoj","Řešení problémů","Digitální","Učení"],
    ["Nasazení a předání panelu","Spuštění podle návodu druhým týmem, kontrola zobrazení aktuálních dat.","Správa SW","Komunikace","Spolupráce","Digitální"],
    ["Vyhodnocení projektu","Rozbor připomínek zadavatele, přijatých změn a příspěvků členů týmu.","Kvalita","Učení","Spolupráce","Komunikace"]
  ]],
  ["Samostatný projekt a odborná obhajoba", "Navazuje na týmový projekt 3. ročníku a poskytuje podklady k maturitní práci.", [
    ["Cíl maturitního projektu","Vymezení uživatele, rozsahu řešení a měřitelných kritérií převzetí.","Kvalita","Podnikavost","Komunikace","Řešení problémů"],
    ["Harmonogram a rozpočet","Odhad práce, nákladů na vybavení a rezervy pro kritický milník.","Udržitelnost","Podnikavost","Řešení problémů","Učení"],
    ["Architektura řešení","Srovnání dvou variant na prototypu podle výkonu a nákladů na provoz.","Vývoj","Udržitelnost","Řešení problémů","Podnikavost","Digitální"],
    ["Technická rizika a ověřovací zkoušky","Kontrola doporučení AI podle dokumentace a výsledku zkoušky.","Kvalita","Učení","Řešení problémů","Digitální"],
    ["Implementace a přejímací testy","Dokončení funkční verze, přiřazení výsledků testů k požadavkům.","Vývoj","Řešení problémů","Digitální"],
    ["Pilotní provoz a změnový požadavek","Oprava podle hlášení uživatele a opakování přejímacího testu.","Kvalita","Komunikace","Učení","Řešení problémů"],
    ["Obhajoba a předání řešení","Demonstrace výsledku, provozní dokumentace a protokol převzetí.","Kvalita","Komunikace","Podnikavost","Digitální"],
    ["Závěrečné vyhodnocení a portfolio","Porovnání cíle s měřením, výběr doložených technických rozhodnutí.","Kvalita","Učení","Podnikavost","Komunikace"]
  ]]
];

const codes = ["PVA I", "PS", "HW I", "PVA II", "WEB", "GRA", "HW II", "ITP I", "ITP II"];
const types = ["code", "net", "chip", "code", "web", "art", "chip", "work", "work"];
const seed = curriculum.map((subject, index) => {
  const grade = [1,1,1,2,2,2,2,3,4][index];
  return {
    contentRevision:1, skillRevision:1, id:index, grade, code:codes[index], type:types[index], name:subject.name,
    summary:projects[index][0], link:projects[index][1], year:"", approval:"", date:"",
    terms:subject.terms, rows:projects[index][2].map(([title, activity, ...tags], position) => ({
      title, activity, skill:skillTokens(tags),
      hours:(grade === 4 && position >= 4 ? [6,6,8,6] : [8,8,10,8])[position % 4],
      study:index === 1 ? [4,4,5,4][position % 4] : 0
    }))
  };
});

function normalizePlanSkills(program,plan) {
  const original=program==="it" && !plan.custom ? seed[plan.id] : null;
  const oldContent=original && (plan.contentRevision || 0)<original.contentRevision;
  const addKeyDefaults=original && (plan.skillRevision || 0)<original.skillRevision;
  plan.rows.forEach((row,index)=>{
    const names=assignedSkills(program,row.skill);
    const topic=original?.rows[index];
    if(topic && oldContent) {
      row.title=topic.title;
      row.activity=topic.activity;
      names.push(...assignedSkills(program,topic.skill));
    } else if(topic && addKeyDefaults && row.title===topic.title) {
      names.push(...assignedSkills(program,topic.skill).filter(name=>keySkillNames.has(name)));
    }
    row.skill=skillTokens(names);
  });
  if(oldContent) plan.contentRevision=original.contentRevision;
  plan.skillRevision=1;
  return plan;
}
