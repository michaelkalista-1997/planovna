// Local vector artwork. A subject keeps the same visual across programs/grades.
const shapes={
 chip:'<rect x="18" y="18" width="28" height="28" rx="5"/><rect x="25" y="25" width="14" height="14" rx="2"/><path d="M24 10v8m8-8v8m8-8v8M24 46v8m8-8v8m8-8v8M10 24h8m-8 8h8m-8 8h8m28-16h8m-8 8h8m-8 8h8"/>',
 network:'<rect x="24" y="8" width="16" height="12" rx="3"/><rect x="6" y="44" width="16" height="12" rx="3"/><rect x="42" y="44" width="16" height="12" rx="3"/><path d="M32 20v12M14 44V32h36v12m-18-12v18"/><circle cx="32" cy="53" r="3"/>',
 code:'<rect x="7" y="12" width="50" height="40" rx="5"/><path d="M7 22h50M14 17h1m5 0h1m5 0h1M24 30l-7 7 7 7m16-14 7 7-7 7m-5-16-6 18"/>',
 browser:'<rect x="6" y="10" width="52" height="44" rx="5"/><path d="M6 22h52M13 16h1m5 0h1m5 0h1M14 30h14v16H14zm21 1h14m-14 7h14m-14 7h9"/>',
 server:'<rect x="10" y="8" width="44" height="13" rx="3"/><rect x="10" y="26" width="44" height="13" rx="3"/><rect x="10" y="44" width="44" height="13" rx="3"/><path d="M18 14h1m-1 18h1m-1 18h1M35 14h12M35 32h12M35 50h12"/>',
 palette:'<path d="M32 7C17 7 7 17 7 31s11 25 25 25c7 0 7-7 3-10-4-4-1-8 4-8h8c17 0 11-31-15-31Z"/><circle cx="19" cy="23" r="3"/><circle cx="32" cy="17" r="3"/><circle cx="45" cy="22" r="3"/><circle cx="17" cy="36" r="3"/>',
 camera:'<path d="M20 17l4-7h16l4 7h10a4 4 0 0 1 4 4v29a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4V21a4 4 0 0 1 4-4Z"/><circle cx="32" cy="35" r="12"/><circle cx="32" cy="35" r="6"/><path d="M48 24h3"/>',
 video:'<rect x="7" y="23" width="50" height="31" rx="4"/><path d="m7 23-1-9 49-7 2 10Zm9-11 7 8m6-10 7 8m6-10 7 8M27 32l13 7-13 7Z"/>',
 robot:'<rect x="13" y="18" width="38" height="32" rx="8"/><path d="M32 18v-7m-19 18H7v11h6m38-11h6v11h-6M24 42h16m-21 8v6m26-6v6"/><circle cx="32" cy="8" r="3"/><circle cx="24" cy="31" r="3"/><circle cx="40" cy="31" r="3"/>',
 printer:'<path d="M11 55V9h42v46ZM11 18h42M32 18v9m-6 0h12v7l-6 5-6-5ZM17 49h30l6 6H11Z"/><path d="m22 44 10-5 10 5-10 5Z"/>',
 cube:'<path d="m32 7 23 13v25L32 58 9 45V20Zm0 26 23-13M32 33 9 20m23 13v25M21 13l23 13v13M9 33l23 13 23-13"/>',
 phone:'<rect x="19" y="5" width="26" height="54" rx="6"/><path d="M27 11h10M27 52h10m-9-28-5 6 5 6m8-12 5 6-5 6"/>',
 game:'<path d="M20 21h24c9 0 13 15 13 24 0 10-9 10-16 0H23c-7 10-16 10-16 0 0-9 4-24 13-24Z"/><path d="M16 33h12m-6-6v12M32 21v-8h8"/><circle cx="43" cy="30" r="2"/><circle cx="49" cy="36" r="2"/>',
 vr:'<path d="M10 22h44l5 8-3 19H40l-8-10-8 10H8L5 30Z"/><rect x="13" y="29" width="13" height="10" rx="3"/><rect x="38" y="29" width="13" height="10" rx="3"/><path d="M18 22V12h28v10M5 31h-3m57 0h3"/>',
 shield:'<path d="m32 6 23 9v17c0 12-13 22-23 27C22 54 9 44 9 32V15Z"/><rect x="23" y="28" width="18" height="16" rx="3"/><path d="M27 28v-6a5 5 0 0 1 10 0v6m-5 7v3"/>',
 bug:'<rect x="22" y="21" width="20" height="30" rx="10"/><path d="M26 21v-5l-5-5m17 10v-5l5-5M22 30H12l-5-5m15 15H9m15 6-9 9m27-25h10l5-5M42 40h13M40 46l9 9M32 29v22"/><circle cx="30" cy="14" r="1"/><circle cx="35" cy="14" r="1"/>',
 exploit:'<rect x="7" y="10" width="50" height="44" rx="5"/><path d="M7 21h50m-43-6h1m5 0h1m5 0h1M15 30l7 6-7 6m13 1h9m8-13-6 8h9l-6 8"/>',
 cloud:'<path d="M17 44a12 12 0 1 1-1-24 17 17 0 0 1 33-1 13 13 0 0 1 0 25"/><path d="M32 32v24m-8-16 8-8 8 8M18 56h28"/>',
 os:'<rect x="6" y="8" width="52" height="37" rx="4"/><path d="M6 37h52M25 45l-3 11m17-11 3 11M17 56h30M16 19l7 6-7 6m13 0h13"/>',
 ai:'<path d="M32 9v46m0-42c-8-11-18-3-17 5-11 0-13 14-6 19-4 12 11 22 17 14m6-38c8-11 18-3 17 5 11 0 13 14 6 19 4 12-11 22-17 14M15 18l7 8m-13 11 13-3m27-16-7 8m13 11-13-3"/><circle cx="22" cy="28" r="3"/><circle cx="42" cy="28" r="3"/><circle cx="22" cy="41" r="3"/><circle cx="42" cy="41" r="3"/>',
 circuit:'<path d="M7 15h13l6 10h12l6-10h13M7 49h13l6-10h12l6 10h13M7 32h16m18 0h16"/><circle cx="32" cy="32" r="9"/><path d="m34 26-5 7h6l-5 6"/><circle cx="7" cy="15" r="2"/><circle cx="57" cy="15" r="2"/><circle cx="7" cy="49" r="2"/><circle cx="57" cy="49" r="2"/>',
 ruler:'<path d="M10 54V9l45 45Zm10-10V32l12 12ZM10 18h5m-5 9h5m-5 9h5m-5 9h5M29 9l26 26m-26 0L55 9m-9-1 10 10"/>',
 cnc:'<path d="M8 54V10h48v44ZM8 18h48M21 18v15h22V18M32 33v10m-5 0h10M15 49h34"/><circle cx="49" cy="14" r="1"/>',
 factory:'<path d="M7 55V28l16-10v13l16-10v13h9V8h9v47ZM15 42h8v6h-8Zm16 0h8v6h-8Z"/><path d="M48 8h9m-9 8h9"/>',
 social:'<circle cx="32" cy="32" r="8"/><circle cx="11" cy="12" r="5"/><circle cx="53" cy="12" r="5"/><circle cx="11" cy="52" r="5"/><circle cx="53" cy="52" r="5"/><path d="m15 16 11 10m12 0 11-10M15 48l11-10m12 0 11 10"/>',
 chess:'<path d="M17 56h33l-4-8H21Zm5-8V36L12 30l13-16 4-8 15 6 5 19-6 17M25 14l9 6m-12 16 12-4"/><circle cx="34" cy="18" r="1"/>',
 law:'<path d="M32 7v48m-13 0h26M12 19h40M17 19 7 37h20Zm30 0L37 37h20ZM7 37c0 11 20 11 20 0m10 0c0 11 20 11 20 0"/><circle cx="32" cy="14" r="4"/>',
 board:'<rect x="7" y="10" width="50" height="44" rx="4"/><path d="M7 21h50M24 21v33m16-33v33M13 28h5m-5 7h5m12-7h5m-5 7h5m-5 7h5m11-14h5"/>',
 graduate:'<path d="m4 23 28-14 28 14-28 14ZM15 29v16c8 9 26 9 34 0V29M58 25v22m-3 0h6M24 55h16"/>',
 tools:'<path d="M11 22h42a4 4 0 0 1 4 4v25H7V26a4 4 0 0 1 4-4Zm13 0v-9h16v9M7 34h50M27 30h10v9H27Z"/>',
 digital:'<rect x="8" y="13" width="48" height="40" rx="5"/><path d="m25 26-7 7 7 7m14-14 7 7-7 7M32 4v12m-6-6h12M4 33h8m40 0h8"/>',
 book:'<path d="M32 16c-7-7-17-8-25-5v39c9-3 18-1 25 6 7-7 16-9 25-6V11c-8-3-18-2-25 5Zm0 0v40M15 22l9 3m-9 7 9 3m16-10 9-3m-9 13 9-3"/>',
 document:'<path d="M15 6h23l12 12v40H15Zm23 0v13h12M23 29h19M23 38h19M23 47h12"/>'
};
const entries=[
 ['cloud','Cloud a infrastruktura','#95ccff',/cloud/],['camera','Fotografie','#ffc996',/fotograf/],
 ['vr','Virtuální realita','#c4b1ff',/\bvr\b|virtual/],['robot','Robotika','#84e3ce',/robot/],
 ['cube','3D prostředí','#b8a5ff',/3d prostredi/],['printer','Modelování a 3D tisk','#ffcc7c',/3d|modelov/],
 ['palette','Grafika a design','#f2a4d5',/grafik|grafick/],['ruler','Technické kreslení','#8fd8ed',/technicke kresleni/],
 ['cnc','CNC výroba','#a1d6e8',/cnc/],['factory','Výroba a technologie','#e2c99a',/vyroba/],
 ['bug','Analýza malwaru','#ff9d98',/malwar/],['exploit','Binary exploitation','#ffb18e',/binary|exploitation/],
 ['shield','Kybernetická bezpečnost','#aabaff',/kyber|bezpecnost/],['phone','Mobilní aplikace','#8ddfd4',/mobil/],
 ['server','Backend a servery','#93c5fc',/backend/],['social','Sociální sítě','#f4acdc',/social/],
 ['network','Počítačové sítě','#86dcca',/siti|site/],['browser','Webové technologie','#91d5f4',/web/],
 ['ai','Umělá inteligence','#e6b2ff',/\bai\b|umela inteligence/],['os','Operační systémy','#b3c5ff',/operacni/],
 ['circuit','Elektronika a spoje','#f3c572',/elektro|spoju/],['chip','Hardware','#ffe24a',/hardware/],
 ['law','IT právo','#e0c3ff',/pravo/],['board','Projektové řízení','#9cd8fd',/management/],
 ['graduate','Maturitní projekt','#ffe24a',/maturit/],['chess','Strategie a teorie her','#e6cd95',/strategick|teorie her/],
 ['game','Herní vývoj a gaming','#bcb0ff',/herni|vyvoj her|videoh|gaming/],
 ['video','Audiovizuální tvorba','#ffaab0',/audioviz|videotvorba|foodtube/],
 ['code','Programování','#ffe24a',/programov|\bpva\b/],['digital','Digitální projekty','#d2c3ff',/digitalni projekt/],
 ['tools','Projekty a praxe','#f2d578',/praxi|prakticka|studentsky projekt/],['book','Informatika','#9ccfee',/informatika/]
];
const fallback={code:'code',net:'network',chip:'chip',web:'browser',art:'palette',work:'document'};
export function subjectVisual(plan={}){
 const name=String(plan.name||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
 const entry=entries.find(([, , ,pattern])=>pattern.test(name));
 if(entry)return {key:entry[0],label:entry[1],color:entry[2]};
 return {key:fallback[plan.type]||'document',label:'Tematický plán',color:'#ffe24a'};
}
export function subjectIcon(plan){
 const visual=subjectVisual(plan);
 return `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${shapes[visual.key]}</svg>`;
}
export function subjectCover(plan){
 const visual=subjectVisual(plan);
 return `<div class="subject-art" style="--subject-color:${visual.color}" aria-hidden="true"><div class="subject-art-grid"></div><span class="subject-art-label">${visual.label}</span><div class="subject-art-icon">${subjectIcon(plan)}</div></div>`;
}
