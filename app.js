const view = document.querySelector("#view");
const nav = document.querySelector("#nav");
const icons = {grid:"⊞", grade:"▤", info:"ⓘ", download:"⤓"};
let query = "";
let grade = 0;
let subjectKind = "all";
const planSubject = plan => sharedPlans.get(programId+"/"+plan.id)?.subjectInfo;
function subjectKindMatches(plan){const flags=planSubject(plan)?.flags||{};return subjectKind==="all"||subjectKind==="seminar"&&flags.seminar||subjectKind==="mvop"&&flags.mvop||subjectKind==="regular"&&!flags.seminar&&!flags.mvop;}
const escapeHTML = value => String(value).replace(/[&<>"']/g,char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
const programs = {
  it: {name:"Informační technologie", qualification:"18–20–M/01", plans:seed},
  kb: {name:"Kybernetická bezpečnost", plans:[]},
  gym: {name:"Gymnázium", plans:[]}
};
let programId = null;
const programPath = (section = "") => "#obor/" + programId + (section ? "/" + section : "");
const storageKey = (program,id) => "planovna-v1-" + (program === "it" ? "" : program + "-") + id;
function readPlan(program,original) {
  const shared=sharedPlans.get(program+"/"+original.id);
  let saved=shared?.plan;
  if(!saved && administrator && !firebasePlans) {
    try { saved=JSON.parse(localStorage.getItem(storageKey(program,original.id))); }
    catch { saved=null; }
  }
  if(!saved || saved.rows?.length!==original.rows.length) return structuredClone(original);
  return structuredClone(saved);
}
let plans = [];
function plansFor(program) {
  if (!programs[program]) return [];
  if(firebasePlans)return Array.from(sharedPlans.values()).filter(record=>record.program===program&&visibleToTeacher(record)).map(record=>normalizePlanSkills(program,structuredClone(record.plan)));
  const records=programs[program].plans.map(original => readPlan(program,original)).concat(customPlans(program));
  return records.filter(plan=>visibleToTeacher(sharedPlans.get(program+'/'+plan.id))).map(plan=>normalizePlanSkills(program,plan));
}
function directory(){
  const counts=Object.fromEntries(Object.keys(programs).map(id=>[id,plansFor(id).length]));
  const symbols={it:"&lt;/&gt;",kb:"[#]",gym:"{x}"};
  const cards = Object.entries(programs).map(([id, program]) => {
    const count=counts[id];
    return '<a class="program-card '+id+'" href="#obor/'+id+'"><div class="program-id"><span class="glyph" aria-hidden="true">'+symbols[id]+'</span><span class="program-code">'+id.toUpperCase()+'</span></div><h3>'+program.name+'</h3><div class="program-foot"><span>'+(count ? count+(count===1?' tematický plán':count<5?' tematické plány':' tematických plánů') : (teacherAccount()&&teacherScope==='mine'?'Žádné moje předměty':'Plány připravujeme'))+'</span><span class="card-action">'+(count?'Otevřít plány':'Detail oboru')+' <span aria-hidden="true">↗</span></span></div></a>';
  }).join("");
  view.innerHTML = '<section class="terminal-window"><div class="terminal-bar"><span class="window-lights" aria-hidden="true"></span><span>smichovska:~/planovna</span></div><div class="terminal-body"><div class="terminal-copy"><h1>IT tematické plány <span>na Smíchovské střední</span></h1><p>'+Object.keys(counts).length+' obory <i>/</i> '+Object.values(counts).reduce((total,count)=>total+count,0)+' plánů</p></div><canvas class="terminal-art" aria-hidden="true"></canvas></div></section><section class="programs" id="obory-vzdelani"><div class="catalog"><h2>Vyberte obor vzdělání</h2><a class="new-plan" href="#novy">+ Nový plán</a></div><div class="program-grid">'+cards+'</div></section>';
  drawTerminal(view.querySelector(".terminal-art"));
}
function emptyProgram(program){
  document.querySelector("#crumb").textContent="Přehled plánů";
  view.innerHTML='<div class="empty-program '+programId+'"><div class="program-code">'+programId.toUpperCase()+'</div><h1>'+program.name+'</h1><p>Založte první tematický plán pro tento obor.</p><a class="return-link" href="'+programPath('novy')+'">+ Nový plán</a></div>';
  if(teacherAccount()&&teacherScope==='mine')view.querySelector('p').textContent='V tomto oboru zatím nevyučujete ani negarantujete žádný předmět. Můžete založit nový plán nebo přepnout na všechny veřejné plány.';
}
function navigation() {
  if (!plans.length) { nav.replaceChildren(); return; }
  const grades = [...new Set(plans.map(plan => plan.grade))].sort((first,second)=>first-second);
  nav.innerHTML = '<a href="'+programPath()+'" class="'+(!grade?'active':'')+'">'+(teacherAccount()&&teacherScope==='mine'?'Všechny moje předměty':'Všechny plány')+'</a>' +
    grades.map(year => '<a href="'+programPath('rocnik-'+year)+'" class="'+(grade===year?'active':'')+'">'+year+'. ročník</a>').join("");
}
function metric(value,label,icon) { return '<div class="metric"><span>'+icon+'</span><div><b>'+value+'</b><small>'+label+'</small></div></div>'; }
function cover(canvas,plan) {
  const width=canvas.width=700, height=canvas.height=200;
  const ctx=canvas.getContext("2d");
  const colors={code:["#263c72","#a4d3ff"],net:["#164c49","#92e9ca"],chip:["#50406d","#dfbfff"],web:["#29576c","#9ce1fc"],art:["#70465e","#ffc8de"],work:["#4c4a31","#f1e7a5"]};
  const [base,line]=colors[plan.type];
  ctx.fillStyle=base;ctx.fillRect(0,0,width,height);
  ctx.strokeStyle=line;ctx.globalAlpha=.12;ctx.lineWidth=1;
  for(let col=0;col<width;col+=25){ctx.beginPath();ctx.moveTo(col,0);ctx.lineTo(col,height);ctx.stroke();}
  for(let row=0;row<height;row+=25){ctx.beginPath();ctx.moveTo(0,row);ctx.lineTo(width,row);ctx.stroke();}
  const project=(x,y,z)=>[445+(x-y)*2.6,112+(x+y)*.77-z*2.15];
  ctx.globalAlpha=.86;ctx.lineWidth=1.6;
  function path(points){ctx.beginPath();points.forEach((point,index)=>{const [px,py]=project(...point);if(index)ctx.lineTo(px,py);else ctx.moveTo(px,py)});ctx.stroke();}
  if(plan.type==="chip"){
    for(let depth=0;depth<=20;depth+=5)path([[-27,-27,depth],[27,-27,depth],[27,27,depth],[-27,27,depth],[-27,-27,depth]]);
    for(let pin=-22;pin<=22;pin+=5){for(let sign of [-1,1]){path([[pin,27*sign,5],[pin,37*sign,5],[pin,40*sign,0],[pin,46*sign,0]]);path([[27*sign,pin,5],[37*sign,pin,5],[40*sign,pin,0],[46*sign,pin,0]]);}}
    for(let inset=8;inset<=20;inset+=4)path([[-inset,-inset,21],[inset,-inset,21],[inset,inset,21],[-inset,inset,21],[-inset,-inset,21]]);
  }else if(plan.type==="net"){
    for(const [x,y] of [[-45,-16],[0,0],[32,-31],[29,34],[-32,30]]){path([[0,0,0],[x,0,0],[x,y,0]]);for(const h of [0,5,10])path([[x-8,y-8,h],[x+8,y-8,h],[x+8,y+8,h],[x-8,y+8,h],[x-8,y-8,h]]);}
  }else if(["web","work"].includes(plan.type)){
    for(let layer=0;layer<4;layer++){let z=layer*8-6;path([[-33,-21,z],[33,-21,z],[33,21,z],[-33,21,z],[-33,-21,z]]);}
    for(let row=-14;row<18;row+=6)path([[-24,row,19],[15+(row%4),row,19]]);
  }else{
    const surface=(x,y)=>[x,y,Math.sin(x/16+plan.id)*13+Math.cos(y/15)*11];
    for(let coord=-40;coord<=40;coord+=4){const a=[],b=[];for(let step=-40;step<=40;step+=2){a.push(surface(coord,step));b.push(surface(step,coord));}path(a);path(b);}
  }
}
function listCards(){
  const normalized=value=>value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
  const filtered=plans.filter(plan=>(!grade||plan.grade===grade)&&subjectKindMatches(plan)&&normalized(plan.name+" "+plan.code).includes(normalized(query)));
  const cards=document.querySelector("#cards");
  document.querySelector("#count").textContent=filtered.length+" / "+plans.length;
  cards.innerHTML=filtered.map(plan=>{
    const info=planSubject(plan);
    const badges=(info?.flags?.seminar?'<span class="course-kind course-kind-seminar">Seminář</span>':'')+(info?.flags?.mvop?'<span class="course-kind course-kind-mvop">MVOP</span>':'');
    const record=sharedPlans.get(programId+'/'+plan.id);
    const role=teacherAccount()?'<p class="card-permission '+(record?.canEdit?'can-edit':'')+'">'+(record?.canEdit?'Garant · můžete upravovat':record?.isTaught?'Vyučujete · pouze ke čtení':'Veřejný plán · pouze ke čtení')+'</p>':'';
    const responsible='<p class="card-responsible">Odpovědný učitel · '+escapeHTML(info?.responsibleTeacherName||'Zatím nepřiřazen')+'</p>'+role;
    const description=plan.summary || [plan.year,plan.approval].filter(Boolean).join(" · ");
    const hoursText=plan.rows.length ? "◷ &nbsp;"+planned(plan)+" h"+(plan.type==="net"?" + "+sum(plan.rows,"study")+" h sam.":"") : "Témata k doplnění";
    return '<a class="card'+(plan.rows.length?'':' is-placeholder')+'" href="'+programPath("plan-"+plan.id)+'"><div class="cover"><canvas aria-hidden="true"></canvas><span>'+escapeHTML(plan.code)+'</span></div><div class="cardbody"><small>'+plan.grade+'. ROČNÍK</small><h3>'+escapeHTML(plan.name)+'</h3><div class="course-kinds">'+badges+'</div><p>'+escapeHTML(description)+'</p>'+responsible+'<footer><span>'+hoursText+'</span><span class="card-open" aria-hidden="true">↗</span></footer></div></a>';
  }).join("")||'<div class="search-empty"><h3>Žádný plán nenalezen</h3><p>Zkuste jiný název předmětu nebo jiný ročník.</p></div>';
  cards.querySelectorAll("canvas").forEach((canvas,index)=>cover(canvas,filtered[index]));
}
function overview(){
  const subset=plans.filter(plan=>!grade||plan.grade===grade);
  document.querySelector("#crumb").textContent=grade?grade+". ročník":"Přehled plánů";
  view.innerHTML='<div class="kicker">ŠKOLNÍ VZDĚLÁVACÍ PROGRAM</div><div class="heading"><div><h1>'+(grade?grade+'. ročník':'Tematické plány')+'</h1><p>'+programs[programId].name+(programs[programId].qualification?' <span class="dot">/</span> '+programs[programId].qualification:"")+'</p></div><div class="plan-tools"><a class="new-plan" href="'+programPath(grade?'novy-'+grade:'novy')+'">+ Nový plán</a><button id="all">⤓ &nbsp; Souborný DOCX</button></div></div><div class="metrics">'+metric(subset.length,"Tematické plány","▤")+metric(subset.reduce((total,plan)=>total+planned(plan),0),"Hodin prezenčně","◷")+metric(subset.reduce((total,plan)=>total+sum(plan.rows,"study"),0),"Hodin samostudia","▧")+'</div><div class="catalog"><h2>Knihovna plánů <em id="count" role="status" aria-live="polite"></em></h2><div class="catalog-filters"><select id="plan-kind" aria-label="Druh předmětu"><option value="all">Všechny předměty</option><option value="regular">Běžné předměty</option><option value="seminar">Semináře</option><option value="mvop">MVOP</option></select><input id="search" type="search" aria-label="Hledat plán" placeholder="Hledat předmět…" value="'+escapeHTML(query)+'"></div></div><div id="cards" aria-label="Tematické plány"></div>';
  document.querySelector("#all").onclick=()=>downloadPlans(subset.filter(subjectKindMatches));
  document.querySelector("#plan-kind").value=subjectKind;
  document.querySelector("#plan-kind").onchange=event=>{subjectKind=event.target.value;listCards();};
  document.querySelector("#search").oninput=event=>{query=event.target.value;listCards()};
  listCards();
}
function field(label,key,value,multiline=false,numeric=false) {
  const attrs=' data-key="'+key+'"';
  return '<label>'+label+(multiline?'<textarea rows="3"'+attrs+'>'+escapeHTML(value)+'</textarea>':'<input '+(numeric?'type="number" min="1" max="999" step="1" required':'placeholder="K doplnění"')+attrs+' value="'+escapeHTML(value)+'">')+'</label>';
}
function editor(plan){
  document.querySelector("#crumb").textContent=plan.code+" · "+plan.grade+". ročník";
  view.innerHTML='<a class="back" href="'+programPath("rocnik-"+plan.grade)+'">‹ &nbsp; '+plan.grade+'. ročník</a><div class="heading"><div><h1>'+escapeHTML(plan.name)+'</h1><p>'+escapeHTML(plan.summary)+'</p></div><button id="export">⤓ &nbsp; Export DOCX</button></div><div class="status" role="status"></div>'+planDetailLayout('<form><section class="panel"><h2>Údaje plánu</h2><div class="fields">'+field("Školní rok","year",plan.year)+field("V Praze dne","date",plan.date)+field("Schválil/a","approval",plan.approval)+'</div>'+field("Návaznost","link",plan.link,true)+'</section>'+
  '<div class="course-overview">'+haxagonPanel(programId,plan)+'</div>'+(plan.grade===4?'<p class="notice">Plánovací předpoklad maturitního ročníku je 30 týdnů (17 + 13), celkem 60 hodin.</p>':'')+
  plan.terms.map((heading,term)=>'<section class="panel"><div class="kicker">'+(term+1)+'. POLOLETÍ · <span id="hours'+term+'"></span></div>'+field("Zaměření pololetí","terms."+term,heading)+plan.rows.slice(term*4,term*4+4).map((row,idx)=>{
    const prefix="rows."+(term*4+idx)+".";
    return '<div class="block" data-row="'+(term*4+idx)+'"><div class="blockhead"><strong>Blok '+(term*4+idx+1)+'</strong><span id="range'+(term*4+idx)+'"></span></div><div class="rowfields">'+field("Téma",prefix+"title",row.title)+field("Hodiny",prefix+"hours",row.hours,false,true)+(plan.type==="net"?field("Samostudium (h)",prefix+"study",row.study,false,true):"")+'</div>'+field("Praktická činnost a ověření",prefix+"activity",row.activity,true)+field("Kompetence",prefix+"skill",row.skill)+coursePicker(topicCourseIds(programId,plan,term*4+idx))+'</div>';
  }).join("")+'</section>').join("")+'</form>');
  const form=view.querySelector("form");
  const refreshTimeline=bindTopicTimeline(plan);
  bindSkillFields(form,programId);
  bindCoursePickers(form,plan.id,()=>programId,(picker,ids)=>{
    plan.rows[Number(picker.closest(".block").dataset.row)].courseIds=ids;
    form.querySelector(".course-overview").innerHTML=haxagonPanel(programId,plan);
    update("Změny čekají na uložení");
  });
  function update(message){
    let start=1;
    for(let index=0;index<8;index++){const end=start+plan.rows[index].hours-1;view.querySelector("#range"+index).textContent="Hodiny "+start+"–"+end;start=end+1;}
    plan.terms.forEach((_,term)=>{const rows=plan.rows.slice(term*4,term*4+4);view.querySelector("#hours"+term).textContent=sum(rows,"hours")+" h prezenčně"+(plan.type==="net"?" + "+sum(rows,"study")+" h samostudia":"");});
    const difference=planned(plan)-target(plan);
    view.querySelector(".status").textContent=message+" · Roční součet "+planned(plan)+" / "+target(plan)+" h"+(difference?" · Odchylka "+(difference>0?"+":"")+difference+" h":"")+(plan.type==="net"?" · Samostudium "+sum(plan.rows,"study")+" / 34 h":"");
  }
  form.onsubmit=event=>event.preventDefault();
  form.oninput=event=>{
    const el=event.target;
    if(!el.dataset.key) return;
    if (/^rows\.\d+\.(hours|title)$/.test(el.dataset.key)) {
      const rows=plan.rows.map((row,index)=>({...row,
        hours:form.querySelector('[data-key="rows.'+index+'.hours"]').value,
        title:form.querySelector('[data-key="rows.'+index+'.title"]').value
      }));
      refreshTimeline({...plan,rows});
    }
    if(!el.validity.valid){update("Zadejte celé hodiny od 1 do 999");return;}
    const keys=el.dataset.key.split(".");
    let obj=plan;
    for(const part of keys.slice(0,-1)) obj=obj[part];
    obj[keys.at(-1)]=el.type==="number"?Number(el.value):el.value;
    if(keys[0]==="rows" && keys[2]==="title") {
      for(const label of form.querySelectorAll('[data-course-topic="'+keys[1]+'"]')) label.textContent=el.value;
    }
    update("Změny čekají na uložení");
  };
  view.querySelector("#export").onclick=()=>{if(form.reportValidity())downloadPlans([plan]);};
  const saveButton=document.createElement("button");
  saveButton.textContent="Uložit plán";
  view.querySelector("#export").before(saveButton);
  saveButton.onclick=async ()=>{
    if(!form.reportValidity()) return;
    saveButton.disabled=true;
    const snapshot=structuredClone(plan);
    try {await saveShared(programId,snapshot);if(form.isConnected) update(JSON.stringify(snapshot)===JSON.stringify(plan)?"Uloženo pro návštěvníky":"Novější změny čekají na uložení");}
    catch(error){if(form.isConnected) update(error.message);}
    finally {saveButton.disabled=false;}
  };
  update("Uložením zpřístupníte tuto verzi návštěvníkům");
}
function route(){
  if(!loaded) return;
  renderTeacherScope();
  let hash=location.hash.slice(1);
  if(firebasePlans && (hash==="navrhy"||/^navrhy-[a-f0-9-]{36}$/.test(hash))){import("./auth/drafts.js").then(m=>m.showDrafts(view));return;}
  if(firebasePlans && hash==="mcp"){import("./auth/connections.js").then(m=>m.showConnections(view));return;}
  if(/^ucitele(?:\?plan=(?:it|kb|gym)_(?:[0-8]|u[0-9a-f-]{36}))?$/.test(hash)&&firebaseAdmin){
    document.body.classList.remove("directory");nav.replaceChildren();
    document.querySelector("#crumb").textContent="Učitelé a předměty";
    document.title="Učitelé a předměty · Plánovna";
    import("./auth/teachers.js").then(m=>{if(location.hash.slice(1)===hash)m.showTeachers(view,Array.from(sharedPlans.values()),hash.split("?plan=")[1]);});return;
  }
  if (/^(prehled|plan-[0-8]|rocnik-[1-4])$/.test(hash)) {
    hash="obor/it"+(hash==="prehled"?"":"/"+hash);
    history.replaceState(null,"","#"+hash);
  }
  const match=/^obor\/([a-z]+)(?:\/(rocnik-\d+|novy(?:-[1-4])?|plan-(?:\d+|u[0-9a-f-]{36})))?$/.exec(hash);
  programId=match && Object.hasOwn(programs,match[1]) ? match[1] : null;
  document.body.classList.toggle("directory",!programId);
  document.title=(programId ? programs[programId].name+" · " : "")+"Tematické plány · Smíchovská střední";
  plans=plansFor(programId);
  const section=match?.[2] || "";
  const selected=plans.find(plan=>section==="plan-"+plan.id);
  grade=selected?.grade || Number(/^rocnik-(\d+)$/.exec(section)?.[1]||0);
  navigation();
  if (!administrator && (hash==="novy" || section.startsWith("novy"))) {
    history.replaceState(null,"",programId?programPath():"#obory");
    route();return;
  }
  if (hash === 'novy') customEditor(null,1);
  else if (!programId) directory();
  else {
    const program=programs[programId];
    const link=document.querySelector("#program-link");
    link.textContent=programId.toUpperCase();link.href=programPath();
    if (/^novy(?:-[1-4])?$/.test(section)) customEditor(null,Number(section.split('-')[1]) || 1);
    else if (!plans.length) emptyProgram(program);
    else if (selected && (!administrator || (firebasePlans && !sharedPlans.get(programId+"/"+selected.id)?.canEdit))) reader(selected);
    else if (selected?.custom) customEditor(selected,selected.grade);
    else if(selected) editor(selected);
    else overview();
    if(!selected && !section.startsWith("novy") && !grade) {
      const catalog=view.querySelector(".catalog");
      if(catalog) catalog.insertAdjacentHTML("beforebegin",programSkills(programId));
      else view.insertAdjacentHTML("beforeend",programSkills(programId));
    }
  }
  if(selected&&firebasePlans){
    const record=sharedPlans.get(programId+"/"+selected.id),hashAtMount=location.hash;
    import("./auth/plan-subject.js").then(module=>{
      if(record&&location.hash===hashAtMount)module.mountPlanSubject(view,record,{admin:firebaseAdmin,onChange:info=>{
        const current=sharedPlans.get(record.program+"/"+record.plan.id);if(current)current.subjectInfo=info;
      }});
    });
  }
  if(selected&&firebaseAdmin){
    const link=document.createElement("a");link.className="subject-admin-link";
    link.href="#ucitele?plan="+programId+"_"+selected.id;link.textContent="Správa předmětu";
    view.querySelector(".heading")?.append(link);
  }
  if(!administrator){
    view.querySelectorAll(".new-plan,#all,.return-link[href*='novy']").forEach(node=>node.remove());
    const empty=view.querySelector(".empty-program p");
    if(empty) empty.textContent="Pro tento obor zatím nejsou uložené žádné tematické plány.";
  }
  window.scrollTo(0,0);
}
let refreshSequence=0;
async function navigate(){
  const sequence=++refreshSequence;
  query="";
  if(loaded){
    try {
      const {records,copy}=await readPublishedPlans();
      if(sequence!==refreshSequence) return;
      sharedPlans.clear();
      records.forEach(item=>sharedPlans.set(item.program+"/"+item.plan.id,item));
      showAccessMode(copy);
    }catch(error){
      view.innerHTML='<section class="panel"><h2>Plány se nepodařilo načíst</h2><p>'+escapeHTML(error.message)+'</p><button onclick="location.reload()">Načíst znovu</button></section>';
      return;
    }
  }
  route();
}
window.addEventListener("hashchange",navigate);
startAccess();
