const hostedOrigin="https://planovna-it-ssps-mk.czech-it-aca-5742.chatgpt.site";
const publicSite="https://michaelkalista-1997.github.io/planovna/";
const pagesSnapshot=document.documentElement.dataset.pagesSnapshot;
const externalSite=Boolean(pagesSnapshot) || location.hostname.endsWith(".github.io") || (window.PLANOVNA_API_ORIGIN && window.PLANOVNA_API_ORIGIN!==location.origin);
const serverOrigin=externalSite ? window.PLANOVNA_API_ORIGIN || hostedOrigin : location.origin;
const sharedPlans=new Map();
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
  if (!externalSite) return {records:await requestApi("plans"),copy:false};
  const response=await fetch(pagesSnapshot || "plans.json",{cache:"no-cache",credentials:"same-origin"});
  if (!response.ok) throw new Error("Soubor plans.json s publikovanými plány se nepodařilo načíst.");
  const records=await response.json();
  if (!Array.isArray(records)) throw new Error("Soubor plans.json nemá formát exportu Plánovny.");
  return {records,copy:true};
}

function showAccessMode(copy) {
  const label=administrator ? "Správce" : "Pouze ke čtení";
  document.querySelector(".local").textContent=copy ? label+(location.hostname.endsWith(".github.io") ? " · kopie z GitHub Pages" : " · publikovaná kopie") : label;
}

async function saveShared(program,plan) {
  const key=program+"/"+plan.id;
  const revision=sharedPlans.get(key)?.revision||0;
  const result=await requestApi("plans",{method:"PUT",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({program,plan,revision})});
  sharedPlans.set(key,{program,plan:structuredClone(plan),revision:result.revision});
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
    if(!externalSite) {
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
  view.innerHTML='<a class="back" href="'+programPath("rocnik-"+plan.grade)+'">‹ &nbsp; '+plan.grade+'. ročník</a><h1>'+text(plan.name)+'</h1><p>'+text(plan.summary)+'</p>'+
    planDetailLayout('<section class="panel"><dl class="facts">'+detail.map(([key,value])=>'<div><dt>'+key+'</dt><dd>'+text(value)+'</dd></div>').join("")+'</dl>'+
    (plan.link?'<p><b>Návaznost</b> · '+text(plan.link)+'</p>':'')+
    (!plan.custom&&plan.grade===4?'<p>Plánovací předpoklad maturitního ročníku je 30 týdnů (17 + 13).</p>':'')+'</section>'+haxagonPanel(programId,plan)+terms);
  bindTopicTimeline(plan);
}
