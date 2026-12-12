const hostedOrigin="https://planovna-it-ssps-mk.czech-it-aca-5742.chatgpt.site";
const publicSite="https://michaelkalista-1997.github.io/planovna/";
const pagesSnapshot=document.documentElement.dataset.pagesSnapshot;
const externalSite=Boolean(pagesSnapshot) || location.hostname.endsWith(".github.io") || (window.PLANOVNA_API_ORIGIN && window.PLANOVNA_API_ORIGIN!==location.origin);
const serverOrigin=externalSite ? window.PLANOVNA_API_ORIGIN || hostedOrigin : location.origin;
const sharedPlans=new Map();
let subjectIcons;
let publishedDegraded=false,publishedMessage='',publicationMessage='';
const backupKey='planovna-public-backup-v1';
function safePublishedRecord(r){return {program:r.program,plan:r.plan,revision:r.revision,canEdit:false,
  subjectInfo:r.subjectInfo?{name:r.subjectInfo.name,responsibleTeacherName:r.subjectInfo.responsibleTeacherName,flags:r.subjectInfo.flags}:null};}
let firebasePlans=false;
let firebaseAdmin=false;
let teacherScope='mine';
const teacherAccount=()=>firebasePlans&&administrator&&!firebaseAdmin;
function visibleToTeacher(record){return !teacherAccount()||teacherScope==='all'||record?.isTaught===true||record?.isGuarantor===true;}
function renderTeacherScope(){
 let bar=document.querySelector('#teacher-scope');
 if(!teacherAccount()){bar?.remove();return;}
 if(!bar){bar=document.createElement('section');bar.id='teacher-scope';bar.className='teacher-scope';bar.setAttribute('aria-label','Rozsah přehledu předmětů');nav.before(bar);}
 bar.innerHTML='<div><strong>'+ (teacherScope==='mine'?'Moje předměty':'Všechny veřejné plány')+'</strong><p>'+(teacherScope==='mine'?'Předměty, které vyučujete nebo garantujete. Upravovat můžete pouze jako garant.':'Ostatní předměty jsou pouze ke čtení. Úpravy jsou dostupné jen garantovi a správci.')+'</p></div><div class="scope-buttons" role="group" aria-label="Zobrazené předměty"><button type="button" data-scope="mine" aria-pressed="'+(teacherScope==='mine')+'">Moje předměty</button><button type="button" data-scope="all" aria-pressed="'+(teacherScope==='all')+'">Všechny plány</button></div>';
 for(const button of bar.querySelectorAll('button'))button.onclick=()=>{teacherScope=button.dataset.scope;query='';subjectKind='all';route();};
}
const firebaseSite=location.hostname==="planovna.vercel.app" || location.hostname.endsWith(".vercel.app") || document.cookie.split(/;\s*/).some(item=>item.startsWith("planovna_session="));
let administrator=false;
let loaded=false;

async function requestApi(path,options={}) {
  const response=await fetch(serverOrigin+"/api/"+path,{
    credentials:externalSite?"omit":"same-origin",cache:"no-store",...options
  });
  let result;
  try {result=await response.json();} catch {throw new Error("Spojení se sdílenou Plánovnou není dostupné.");}
  if(!response.ok) throw new Error(result.error||"Požadavek se nepodařilo dokončit.");
  return result;
}

async function readPublishedPlans() {
  subjectIcons??=await import('./subject-icons.js');
  const validate=records=>Promise.all(records.map(async record=>(await import("./auth/plans.js")).validateRecord(record)));
  if(firebaseSite) {
    let data;
    try{
      const signedIn=document.cookie.split(/;\s*/).some(item=>item.startsWith('planovna_session='));
      const response=await fetch(signedIn?'/api/plans':'/api/catalog',{credentials:'same-origin',cache:signedIn?'no-store':'default'});
      data=await response.json();
      if(!response.ok)throw Error(data.error||'Databázi nelze načíst.');
    }catch{data={degraded:true,message:'Živá databáze je dočasně nedostupná. Zobrazuje se záložní publikovaná kopie bez možnosti úprav.'};}
    if(data.enabled!==false) {
      firebasePlans=true;publishedDegraded=data.degraded===true;publishedMessage=publishedDegraded?data.message||'Záložní režim pouze ke čtení.':'';
      administrator=!publishedDegraded&&['admin','teacher'].includes(data.role);firebaseAdmin=!publishedDegraded&&data.role==='admin';
      if(publishedDegraded){
        try{const saved=JSON.parse(localStorage.getItem(backupKey));if(Array.isArray(saved?.records)&&saved.records.length){
          return {records:(await validate(saved.records)).map(safePublishedRecord),copy:true};
        }}catch{}
      }
      if(Array.isArray(data.records)){
        const records=await validate(data.records);
        if(!publishedDegraded)try{localStorage.setItem(backupKey,JSON.stringify({records:records.map(safePublishedRecord)}));}catch{}
        return {records:publishedDegraded?records.map(safePublishedRecord):records,copy:publishedDegraded};
      }
      // No live response and no previously saved copy: use the bundled backup.
    }
    firebasePlans=true;administrator=false;firebaseAdmin=false;
  }
  if (!externalSite && !firebaseSite) return {records:await validate(await requestApi("plans")),copy:false};
  const response=await fetch(pagesSnapshot || "plans.json",{cache:"no-cache",credentials:"same-origin"});
  if (!response.ok) throw new Error("Soubor plans.json s publikovanými plány se nepodařilo načíst.");
  const records=await response.json();
  if (!Array.isArray(records)) throw new Error("Soubor plans.json nemá formát exportu Plánovny.");
  return {records:await validate(records),copy:true};
}

function showAccessMode(copy) {
  const label=firebaseAdmin ? "Správce" : firebasePlans ? (administrator?"Učitel · úpravy pouze jako garant":"Pouze ke čtení") : administrator ? "Správce" : "Pouze ke čtení";
  document.querySelector(".local").textContent=copy ? label+(location.hostname.endsWith(".github.io") ? " · kopie z GitHub Pages" : " · publikovaná kopie") : label;
  let banner=document.querySelector('#data-availability');
  if(publishedDegraded||publicationMessage){
    if(!banner){banner=document.createElement('section');banner.id='data-availability';banner.className='data-availability';banner.setAttribute('role','status');view.before(banner);}
    banner.textContent=publishedDegraded?`Záložní režim · ${sharedPlans.size} plánů. ${publishedMessage}`:publicationMessage;
  }else banner?.remove();
}

async function saveShared(program,plan) {
  const key=program+"/"+plan.id;
  const revision=sharedPlans.get(key)?.revision||0;
  const result=firebasePlans ? await (async()=>{
    const response=await fetch("/api/plans",{method:"PUT",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({program,plan,revision})});
    const result=await response.json();if(!response.ok)throw new Error(result.error);return result;
  })() : await requestApi("plans",{method:"PUT",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({program,plan,revision})});
  sharedPlans.set(key,{...sharedPlans.get(key),program,plan:structuredClone(plan),revision:result.revision,canEdit:true,...(teacherAccount()?{isGuarantor:true}: {})});
  publicationMessage=result.published===false?'Změny jsou uložené v databázi, ale zveřejnění katalogu se nepodařilo. Zkuste obnovit stránku později.':'';
  if(firebasePlans)showAccessMode(false);
  return result;
}

function showPasswordLogin() {
  document.body.classList.add("directory","visitor");
  view.replaceChildren(document.querySelector("#admin-login-template").content.cloneNode(true));
  const form=view.querySelector("#admin-login");
  const password=form.elements.password;
  const submit=form.querySelector("[type=submit]");
  const message=form.querySelector(".login-error");
  form.querySelector(".back").href=publicSite+location.hash;
  document.querySelectorAll('a[href="#obory"]').forEach(link=>link.href=publicSite);
  document.title="Přihlášení správce · Plánovna";
  form.oninput=()=>{message.textContent="";};
  form.onsubmit=async event=>{
    event.preventDefault();
    submit.disabled=true;
    try {
      await requestApi("admin/enter",{method:"POST",redirect:"error",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({password:password.value})});
      form.reset();
      location.reload();
    } catch(error) {
      message.textContent=error.message;
      password.focus();
    } finally {submit.disabled=false;}
  };
  password.focus();
}

async function startAccess() {
  const controls=document.querySelector("#access");
  const adminUrl=serverOrigin+"/?sprava=1";
  const entry=new URLSearchParams(location.search).has("sprava");
  try {
    if(externalSite && entry) {location.replace(adminUrl+location.hash);return;}
    if(!externalSite&&!firebaseSite) {
      administrator=(await requestApi("session")).active;
      if(!administrator) {
        if(entry) showPasswordLogin();
        else location.replace(publicSite+location.hash);
        return;
      }
    }
    const {records,copy}=await readPublishedPlans();
    for (const record of records) sharedPlans.set(record.program+"/"+record.plan.id,record);
    if(entry) history.replaceState(null,"",location.pathname+location.hash);
    if(firebasePlans && !administrator){const login=document.createElement("a");login.href="/login.html";login.textContent="Přihlášení učitele";controls.replaceChildren(login);document.body.classList.add("visitor");showAccessMode(copy);loaded=true;route();return;}
    if(firebasePlans){
      const menu=document.createElement("details");menu.className="account-menu";
      const summary=document.createElement("summary");summary.textContent=firebaseAdmin?"Správce":"Učitelský účet";
      const links=document.createElement("div");links.className="account-links";
      const label=document.createElement("span");label.className="account-role";
      label.textContent=firebaseAdmin?"Správa všech plánů":"Úpravy pouze jako garant předmětu";
      links.append(label);
      for(const [href,text] of [["#navrhy","Návrhy AI"],["#mcp","Připojení AI"],
        ...(firebaseAdmin?[["#ucitele","Učitelé a předměty"]]:[])]){
        const link=document.createElement("a");link.href=href;link.textContent=text;links.append(link);
      }
      const logout=document.querySelector(".mast nav #logout");
      if(logout) links.append(logout);
      menu.append(summary,links);controls.replaceChildren(menu);
      document.body.classList.remove("visitor");showAccessMode(false);loaded=true;route();return;
    }
    const link=document.createElement("a");
    if(administrator){
      link.textContent="Ukončit správu";link.href=publicSite;
      link.onclick=async event=>{
        event.preventDefault();
        try {await requestApi("admin/leave",{method:"POST"});location.replace(publicSite);}
        catch(error){window.alert(error.message);}
      };
    }else{
      link.textContent="Přihlášení správce";link.target="_top";link.href=adminUrl;
    }
    controls.replaceChildren(link);
    document.body.classList.toggle("visitor",!administrator);
    showAccessMode(copy);
    loaded=true;route();
  } catch(error) {
    view.innerHTML='<section class="panel"><h1>Plánovnu se nepodařilo načíst</h1><p>'+escapeHTML(error.message)+'</p><button onclick="location.reload()">Načíst znovu</button></section>';
    controls.innerHTML='<a target="_top" href="'+escapeHTML(adminUrl)+'">Přihlášení správce</a>';
  }
}

function reader(plan) {
  document.querySelector("#crumb").textContent=plan.name;
  const text=escapeHTML;
  const detail=[["Ročník",plan.grade+"."],["Školní rok",plan.year||"K doplnění"],["Týdenní dotace",plan.custom?plan.weekly||"K doplnění":(plan.type==="net"?"2 + 1 samostudium":"2")],
    ["Celkem",plan.rows.length ? planned(plan)+" h" : "K doplnění"],["Schválil/a",plan.approval||"K doplnění"],["V Praze dne",plan.date||"K doplnění"]];
  let next=1;
  const terms=plan.terms.map((heading,index)=>{
    const rows=termRows(plan,index);
    const blocks=rows.map(row=>{
      const start=next;next+=row.hours;
      return '<div class="block"><div class="blockhead"><h3>'+text(row.title)+'</h3><span>Hodiny '+start+'–'+(next-1)+' · '+row.hours+' h</span></div>'+
        (row.activity?'<p>'+text(row.activity)+'</p>':'')+(row.skill?'<p>Kompetence: '+renderSkillText(row.skill)+'</p>':'')+
        (row.study?'<p>Samostudium: '+row.study+' h</p>':'')+'</div>';
    }).join("");
    return '<section class="panel"><div class="kicker">'+(index+1)+'. POLOLETÍ'+(rows.length?' · '+sum(rows,"hours")+' h':'')+'</div>'+
      (heading?'<h2>'+text(heading)+'</h2>':'')+(blocks || '<p>Témata k doplnění.</p>')+'</section>';
  }).join("");
  view.innerHTML='<a class="back" href="'+programPath("rocnik-"+plan.grade)+'">‹ &nbsp; '+plan.grade+'. ročník</a><div class="heading"><div><h1>'+text(plan.name)+'</h1><p>'+text(plan.summary)+'</p></div><span class="readonly-label">Pouze ke čtení</span></div>'+
    planDetailLayout('<section class="panel"><dl class="facts">'+detail.map(([key,value])=>'<div><dt>'+key+'</dt><dd>'+text(value)+'</dd></div>').join("")+'</dl>'+
    (plan.link?'<p><b>Návaznost</b> · '+text(plan.link)+'</p>':'')+
    (!plan.custom&&plan.grade===4?'<p>Plánovací předpoklad maturitního ročníku je 30 týdnů (17 + 13).</p>':'')+'</section>'+haxagonPanel(programId,plan)+terms);
  bindTopicTimeline(plan);
}
