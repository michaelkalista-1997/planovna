const vocationalSkills=[
  ["BOZP","Při práci s technikou předchází úrazům, dodržuje pravidla ochrany zdraví a požární prevence, rozpozná nebezpečí a poskytne první pomoc.","Bezpečná práce"],
  ["Kvalita","Ověří výsledek podle požadavků zákazníka a standardů pracoviště. Vyhodnotí, jak kvalita práce ovlivňuje službu a pověst dodavatele.","Kvalita služby"],
  ["Udržitelnost","Při volbě řešení porovná náklady, přínosy, spotřebu zdrojů a dopady na lidi i prostředí. Odpovědně hospodaří s vybavením, energií a odpady.","Udržitelný provoz"],
  ["Výběr HW","Podle účelu vybere součásti, sestaví a udržuje zařízení. Vhodnými nástroji změří výkon a určí příčinu závady.","Návrh hardwaru"],
  ["Správa OS","Zvolí, nainstaluje a nastaví operační systém. Diagnostikuje potíže, podporuje uživatele, chrání data před ztrátou i zneužitím a respektuje licence.","Správa systémů"],
  ["Správa SW","Vybere, nainstaluje a spravuje aplikace podle potřeb uživatelů. Posoudí rizika pro informace i provoz systému a pomůže uživatelům s obsluhou.","Nasazení aplikací"],
  ["Správa sítí","Navrhne síť pro daný účel, nastaví prvky a zajistí provoz s ohledem na bezpečnost a soukromí. Vyhledá příčinu poruchy a navrhne opravu."],
  ["Vývoj","Převede úlohu na algoritmus, vytvoří aplikaci, web nebo databázi. Zohlední bezpečnost a otestuje funkčnost i uživatelské rozhraní.","Vývoj řešení"]
];
const gymSkills=[
  ["Networking","Využívá dostupné služby informačních sítí k vyhledávání informací, ke komunikaci, k vlastnímu vzdělávání a týmové spolupráci.","Síťová spolupráce"],
  ["Odborné zdroje","Využívá nabídku informačních a vzdělávacích portálů, encyklopedií, knihoven, databází a výukových programů.","Vzdělávací zdroje"],
  ["Kritické myšlení","Posuzuje tvůrčím způsobem aktuálnost, relevanci a věrohodnost informačních zdrojů a informací.","Hodnocení zdrojů"],
  ["Etiketa a legislativa","Využívá informační a komunikační služby v souladu s etickými, bezpečnostními a legislativními požadavky.","Odpovědné služby"],
  ["Práce s různými druhy ICT","Ovládá, propojuje a aplikuje dostupné prostředky ICT.","Propojení ICT"],
  ["HW a SW","Využívá teoretické i praktické poznatky o funkcích jednotlivých složek hardwaru a softwaru k tvůrčímu a efektivnímu řešení úloh.","Hardware a software"],
  ["Kyberbezpečnost","Organizuje účelně data a chrání je proti poškození či zneužití.","Ochrana dat"],
  ["ICT v praxi","Orientuje se v možnostech uplatnění ICT v různých oblastech společenského poznání a praxe."]
];
const skillSources={it:vocationalSkills,kb:vocationalSkills,gym:gymSkills};
const keySkills=[
  ["Učení","Plánuje a organizuje vlastní učení, volí účinné strategie, kriticky hodnotí zdroje informací a reflektuje svůj pokrok i zpětnou vazbu."],
  ["Řešení problémů","Rozpozná a rozčlení problém, navrhuje řešení a hypotézy, ověřuje postupy a kriticky interpretuje zjištěné poznatky."],
  ["Komunikace","Srozumitelně se vyjadřuje ústně i písemně, argumentuje, prezentuje, používá odborný jazyk a vhodně využívá digitální nástroje."],
  ["Spolupráce","Realisticky posuzuje své možnosti, stanovuje si cíle, spolupracuje v týmu a pečuje o své fyzické i duševní zdraví."],
  ["Občanství","Zvažuje veřejné zájmy, jedná s ohledem na udržitelnost, respektuje různorodost a hájí lidská a občanská práva."],
  ["Podnikavost","Rozhoduje se o svém dalším vzdělávání a kariéře, rozvíjí svůj potenciál, uplatňuje tvořivost a chápe principy podnikání."],
  ["Digitální","Ovládá digitální zařízení a služby, spravuje data, vytváří digitální obsah a dbá na bezpečnost a etiku v online prostředí."]
];
const keySkillNames=new Set(keySkills.map(([name])=>name));
const skillIndex=new Map([...vocationalSkills,...gymSkills,...keySkills]);
const skillLookups=Object.fromEntries(Object.entries(skillSources).map(([program,skills])=>{
  const lookup=new Map();
  for(const [name,,previous] of [...skills,...keySkills]) {
    lookup.set(name.toLocaleLowerCase("cs"),name);
    if(previous) lookup.set(previous.toLocaleLowerCase("cs"),name);
  }
  return [program,lookup];
}));

// Legacy records can contain both bracketed tags and comma-separated free text.
function assignedSkills(program,text) {
  const names=new Set();
  for(const match of (text || "").matchAll(/\[([^\[\]]+)\]|([^\[\],;\n]+)/g)) {
    const label=(match[1] ?? match[2]).trim().toLocaleLowerCase("cs");
    const name=skillLookups[program]?.get(label);
    if(name) names.add(name);
  }
  return [...names];
}
const skillTokens=names=>[...new Set(names)].map(name=>"["+name+"]").join(" ");
