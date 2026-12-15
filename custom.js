const customPrefix = "planovna-custom-v1:";
const customKey = (program, id) => customPrefix + program + ":" + id;

function customPlans(program) {
  const records = Array.from(sharedPlans.values()).filter(item=>item.program===program && item.plan.custom).map(item=>structuredClone(item.plan));
  if(!administrator || firebasePlans) return records;
  try {
    const prefix = customKey(program, "");
    for (const key of Object.keys(localStorage).filter(key => key.startsWith(prefix))) {
      try {
        const record = JSON.parse(localStorage.getItem(key));
        if (record?.custom && key === customKey(program, record.id) && !sharedPlans.has(program+"/"+record.id)) records.push(record);
      } catch { continue; }
    }
  } catch { return records; }
  return records.sort((first, second) => first.grade - second.grade || first.name.localeCompare(second.name, "cs"));
}

function freshTopic(term) {
  return {term, title:"", hours:"", activity:"", skill:"", study:0};
}

function topicEditor(row, withStudy=false) {
  return '<div class="block topic"><div class="blockhead"><strong class="ordinal"></strong><button class="remove-topic" type="button">Odebrat téma</button></div>' +
    '<div class="rowfields"><label>Téma<input name="topic" required value="'+escapeHTML(row.title)+'"></label>' +
    '<label>Počet hodin<input name="hours" type="number" min="1" max="999" step="1" required value="'+escapeHTML(row.hours)+'"></label>' +
    (withStudy?'<label>Samostudium (h)<input name="study" type="number" min="0" max="999" step="1" required value="'+escapeHTML(row.study)+'"></label>':'')+'</div>' +
    '<details'+(row.activity || row.skill ? ' open' : '')+'><summary>Praktická činnost a kompetence</summary>' +
    '<label>Praktická činnost a ověření<textarea name="activity" rows="2">'+escapeHTML(row.activity)+'</textarea></label>' +
    '<label>Kompetence<input name="skill" value="'+escapeHTML(row.skill)+'"></label></details>'+coursePicker(row.courseIds)+'</div>';
}

function customEditor(existing, initialGrade) {
  const plan = existing || {
    custom:true, id:"u"+crypto.randomUUID(), grade:initialGrade || 1, name:"", summary:"",
    type:"work", link:"", year:"", approval:"", date:"", weekly:"", terms:["",""],
    rows:[freshTopic(0),freshTopic(1)]
  };
  const initialProgram = programId || "";
  const selectOptions = Object.entries(programs).map(([id, program]) =>
    '<option value="'+id+'" '+(id===initialProgram?'selected':'')+'>'+id.toUpperCase()+' · '+program.name+'</option>').join("");
  const grades = [1,2,3,4].map(year=>'<option value="'+year+'" '+(year===plan.grade?'selected':'')+'>'+year+'. ročník</option>').join("");
  const title = existing ? plan.name : "Nový tematický plán";
  document.querySelector("#crumb").textContent=title;
  const semesterPanels=plan.terms.map((heading,term)=>
    '<section class="panel semester" data-term="'+term+'"><div class="blockhead"><h2>'+(term+1)+'. pololetí</h2><strong class="subtotal"></strong></div>' +
    '<label>Zaměření pololetí <small>(volitelné)</small><input name="heading" value="'+escapeHTML(heading)+'"></label>' +
    '<div class="topics">'+termRows(plan,term).map(row=>topicEditor(row,plan.type==="net")).join("")+'</div><button type="button" class="add-topic">+ Přidat téma</button></section>'
  ).join("");
  view.innerHTML='<a class="back" href="'+(initialProgram?programPath():'#obory')+'">‹ &nbsp; Zpět na přehled</a>' +
    '<div class="heading"><h1>'+escapeHTML(title)+'</h1></div>'+planDetailLayout('<form id="custom-plan"><section class="panel"><h2>Údaje plánu</h2>' +
    '<div class="fields"><label>Obor<select name="program" aria-label="Obor" required '+(existing?'disabled':'')+'><option value="">Vyberte obor</option>'+selectOptions+'</select></label>' +
    '<label>Ročník<select name="grade" aria-label="Ročník">'+grades+'</select></label></div>' +
    '<label>Název předmětu<input name="subject" required value="'+escapeHTML(plan.name)+'"></label>' +
    '<div class="fields"><label>Školní rok<input name="year" value="'+escapeHTML(plan.year)+'"></label>' +
    '<label>Týdenní dotace <small>(volitelné)</small><input type="number" name="weekly" min="0.5" step="0.5" value="'+escapeHTML(plan.weekly||'')+'"></label></div>' +
    '<label>Návaznost<textarea name="link" rows="2">'+escapeHTML(plan.link)+'</textarea></label>' +
    '<div class="fields"><label>V Praze dne<input name="date" value="'+escapeHTML(plan.date)+'"></label>' +
    '<label>Schválil/a<input name="approval" value="'+escapeHTML(plan.approval)+'"></label></div></section>'+semesterPanels+
    '<div class="plan-actions"><div><strong id="annual"></strong><div role="status" class="status"></div></div>' +
    (existing?'<button type="button" class="download">Export DOCX</button>':'')+'<button type="submit">Uložit plán</button></div></form>');
  const refreshTimeline=bindTopicTimeline(plan);
  const form=view.querySelector("#custom-plan");
  const status=form.querySelector(".status");
  const semesters=Array.from(form.querySelectorAll(".semester"));
  const syncTags=()=>bindSkillFields(form,form.elements.program.value);
  syncTags();
  form.elements.program.addEventListener("change",syncTags);
  const courseFields=bindCoursePickers(form,plan.id,()=>form.elements.program.value,changed);
  form.elements.program.addEventListener("change",courseFields.refresh);
  const inputValue=(container,name)=>container.querySelector('[name="'+name+'"]').value.trim();

  function collect() {
    const rows=[];
    const terms=[];
    for (const section of semesters) {
      const term=Number(section.dataset.term);
      const blocks=Array.from(section.querySelectorAll(".topic"));
      terms.push(inputValue(section,"heading"));
      for (const [index,block] of blocks.entries()) {
        const title=inputValue(block,"topic");
        block.querySelector('[name="topic"]').setCustomValidity(title ? "" : "Zadejte název tématu.");
        block.querySelector(".ordinal").textContent="Téma "+(index+1);
        block.querySelector(".remove-topic").disabled=!plan.allowEmptyTerms && blocks.length===1;
        rows.push({term,title,hours:Number(inputValue(block,"hours")),activity:inputValue(block,"activity"),skill:inputValue(block,"skill"),study:plan.type==="net"?Number(inputValue(block,"study")):0,courseIds:pickerIds(block.querySelector(".course-picker"))});
      }
      section.querySelector(".subtotal").textContent=blocks.length ? sum(rows.filter(row=>row.term===term),"hours")+" h" : "";
    }
    const name=inputValue(form,"subject");
    form.elements.subject.setCustomValidity(name ? "" : "Zadejte název předmětu.");
    form.querySelector("#annual").textContent=rows.length ? "Celkem za školní rok · "+sum(rows,"hours")+" h" : "";
    return {...plan,name,grade:Number(inputValue(form,"grade")),code:existing?plan.code:inputValue(form,"program").toUpperCase(),
      year:inputValue(form,"year"),weekly:inputValue(form,"weekly"),date:inputValue(form,"date"),
      approval:inputValue(form,"approval"),link:inputValue(form,"link"),terms,rows};
  }
  async function persist(record) {
    const id=inputValue(form,"program");
    try {
      const saved=await saveShared(id,record);
      if(!form.isConnected) return false;
      status.textContent=JSON.stringify(collect())===JSON.stringify(record)?saved.published===false?"Uloženo v databázi, zveřejnění čeká na obnovu služby.":"Uloženo pro návštěvníky.":"Novější změny čekají na uložení.";
      if(existing){
        view.querySelector("h1").textContent=record.name;
        decorateSubjectTitle(record);
        document.querySelector("#crumb").textContent=record.name;
        plans=plans.map(item=>item.id===record.id?record:item);
        grade=record.grade;
        navigation();
      }
      return true;
    } catch(error) {
      status.textContent=error.message;
      return false;
    }
  }
  function changed(refreshSchedule=false) {
    const record=collect();
    if (refreshSchedule===true) refreshTimeline(record);
    if (!existing) return;
    if(form.checkValidity()) status.textContent="Změny čekají na uložení.";
    else status.textContent="Rozpracované změny čekají na doplnění povinných údajů.";
  }
  form.oninput=event=>{if(!event.target.matches(".course-select")) changed(["topic","hours","grade","weekly"].includes(event.target.name));};
  form.onclick=event=>{
    const section=event.target.closest(".semester");
    if (!section) return;
    if(event.target.matches(".add-topic")){
      const topics=section.querySelector(".topics");
      topics.insertAdjacentHTML("beforeend",topicEditor(freshTopic(Number(section.dataset.term)),plan.type==="net"));
      bindSkillFields(topics.lastElementChild,form.elements.program.value);
      courseFields.render(topics.lastElementChild.querySelector(".course-picker"));
      topics.lastElementChild.querySelector("input").focus();
    } else if(event.target.matches(".remove-topic")) {
      event.target.closest(".topic").remove();
    } else return;
    changed(true);
  };
  if(existing) form.querySelector(".download").onclick=()=>{if(form.reportValidity()) downloadPlans([collect()]);};
  form.onsubmit=async event=>{
    event.preventDefault();
    const record=collect();
    if (!form.reportValidity()) return;
    const submit=form.querySelector("[type=submit]");
    submit.disabled=true;
    const chosenProgram=inputValue(form,"program");
    try {if(await persist(record) && !existing) location.hash="obor/"+chosenProgram+"/plan-"+record.id;}
    finally {submit.disabled=false;}
  };
  collect();
  status.textContent=existing?"Uložením zpřístupníte tuto verzi návštěvníkům.":"Vyplňte předmět a alespoň jedno téma s hodinami v každém pololetí. Uložením se stanete garantem i vyučujícím nového předmětu.";
}
