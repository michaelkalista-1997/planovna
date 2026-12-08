const hostedOrigin="https://planovna-it-ssps-mk.czech-it-aca-5742.chatgpt.site";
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
  if (!pagesSnapshot) return {records:await requestApi("plans"),copy:false};
  try {
    const records=await requestApi("plans",{signal:AbortSignal.timeout(4000)});
    if (Array.isArray(records)) return {records,copy:false};
  } catch { /* A private Site is accessible only to signed-in users. */ }
  const response=await fetch(pagesSnapshot,{cache:"no-cache",credentials:"omit"});
  if (!response.ok) throw new Error("Soubor plans.json s publikovanými plány se nepodařilo načíst.");
  const records=await response.json();
  if (!Array.isArray(records)) throw new Error("Soubor plans.json nemá formát exportu Plánovny.");
  return {records,copy:true};
}

function showAccessMode(copy) {
  const label=administrator ? "Správce" : "Pouze ke čtení";
  document.querySelector(".local").textContent=copy ? label+" · kopie z GitHub Pages" : label;
}

async function saveShared(program,plan) {
  const key=program+"/"+plan.id;
  const revision=sharedPlans.get(key)?.revision||0;
  const result=await requestApi("plans",{method:"PUT",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({program,plan,revision})});
  sharedPlans.set(key,{program,plan:structuredClone(plan),revision:result.revision});
}

async function startAccess() {
  const controls=document.querySelector("#access");
  try {
    const [session,{records,copy}]=await Promise.all([
      externalSite ? {signedIn:false,owner:false,active:false} : requestApi("session"),readPublishedPlans()
    ]);
    for (const record of records) sharedPlans.set(record.program+"/"+record.plan.id,record);
    administrator=session.active;
    const entry=new URLSearchParams(location.search).has("sprava");
    if(entry && session.owner && !administrator) {
      await requestApi("admin/enter",{method:"POST"});administrator=true;
    }
    if(entry && !externalSite && !session.signedIn) {
      window.open("/signin-with-chatgpt?return_to="+encodeURIComponent("/?sprava=1"),"_top");
      return;
    }
    if(entry) history.replaceState(null,"",location.pathname+location.hash);
    controls.replaceChildren();
    const link=document.createElement("a");
    if(administrator){
      link.textContent="Ukončit správu";link.href="#";
      link.onclick=async event=>{
        event.preventDefault();
        try {await requestApi("admin/leave",{method:"POST"});location.replace(location.pathname+"#obory");location.reload();}
        catch(error){window.alert(error.message);}
      };
    }else{
      link.textContent="Přihlášení správce";link.target="_top";
      link.href=serverOrigin+"/?sprava=1";
      if(session.signedIn && !session.owner){
        link.textContent="Přihlásit jiný účet";
        link.href="/signout-with-chatgpt?return_to="+encodeURIComponent("/?sprava=1");
      }
    }
    controls.append(link);
    document.body.classList.toggle("visitor",!administrator);
    showAccessMode(copy);
    loaded=true;route();
    if(entry && session.signedIn && !session.owner) window.alert("Tento účet má přístup pouze k prohlížení.");
  } catch(error) {
    view.innerHTML='<section class="panel"><h1>Plány se nepodařilo načíst</h1><p>'+escapeHTML(error.message)+'</p><button onclick="location.reload()">Načíst znovu</button></section>';
    controls.innerHTML='<a target="_top" href="'+escapeHTML(serverOrigin)+'/?sprava=1">Přihlášení správce</a>';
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
