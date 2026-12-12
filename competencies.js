const skillButton=(name,selected=false)=>'<button type="button" class="skill-tag'+(keySkillNames.has(name)?' key-skill':'')+
  (selected?' selected-skill':'')+'" data-skill="'+escapeHTML(name)+'">'+escapeHTML(name)+'</button>';
function skillGroups(program,selected=[]) {
  if(!skillSources[program]) return "";
  const group=(label,skills)=>'<div class="skill-group"><h3>'+label+'</h3><div class="skill-tags">'+
    skills.map(([name])=>skillButton(name,selected.includes(name))).join("")+'</div></div>';
  return group("Odborné kompetence dle RVP",skillSources[program])+group("Klíčové kompetence",keySkills);
}
function programSkills(program){
  return '<details class="panel skill-catalog"><summary><span>Kompetence ve vztahu k IT</span><span class="skill-catalog-hint">Štítky a jejich přiřazení</span></summary><div class="skill-catalog-content">'+skillGroups(program)+'</div></details>';
}
function skillAssignments(name, programPlans) {
  const token="["+name+"]";
  const grades=new Map();
  const ordered=[...programPlans].sort((a,b)=>a.grade-b.grade || a.name.localeCompare(b.name,"cs"));
  for(const plan of ordered) {
    const terms=plan.terms.map((_,term)=>{
      const topics=termRows(plan,term).filter(row=>row.skill.includes(token));
      if(!topics.length) return "";
      return '<div class="usage-term"><span>'+(term+1)+'. pololetí</span><ul>'+
        topics.map(row=>'<li>'+escapeHTML(row.title)+'</li>').join("")+'</ul></div>';
    }).join("");
    if(!terms) continue;
    if(!grades.has(plan.grade)) grades.set(plan.grade,[]);
    grades.get(plan.grade).push('<div class="usage-subject"><h5><a href="'+programPath("plan-"+encodeURIComponent(plan.id))+'">'+
      escapeHTML(plan.name)+'</a></h5>'+terms+'</div>');
  }
  if(!grades.size) return '<p>V tomto oboru zatím není štítek přiřazen k žádnému tématu.</p>';
  return Array.from(grades,([grade,subjects])=>
    '<section class="usage-grade"><h4>'+grade+'. ročník</h4>'+subjects.join("")+'</section>'
  ).join("");
}
function renderSkillText(value) {
  return assignedSkills(programId,value).map(name=>skillButton(name)).join(" ");
}
function docSkillText(value,described){
  const names=assignedSkills(programId,value);
  const vocational=names.filter(name=>!keySkillNames.has(name));
  const key=names.filter(name=>keySkillNames.has(name));
  const labels=vocational.map(name=>{
    if(described.has(name)) return name;
    described.add(name);
    return name+" – "+skillIndex.get(name);
  });
  return [labels.length ? "Odborné kompetence: "+labels.join(" · ") : "",
    key.length ? "Klíčové kompetence: "+key.join(", ")+".":""].filter(Boolean).join(" ");
}
function bindSkillFields(root,program){
  root.querySelectorAll('input[name="skill"],input[data-key$=".skill"]').forEach(input=>{
    const label=input.closest("label");
    let tags=label.nextElementSibling;
    if(!tags?.classList.contains("field-tags")){
      tags=document.createElement("div");tags.className="field-tags";label.after(tags);
    }
    input.readOnly=true;
    input.placeholder=program?"Vyberte štítky níže":"Nejprve vyberte obor";
    const selected=assignedSkills(program,input.value);
    input.value=skillTokens(selected);
    tags.dataset.program=program;
    tags.innerHTML=skillGroups(program,selected);
  });
}
document.addEventListener("click",event=>{
  const chip=event.target.closest(".skill-tag");
  if(!chip) return;
  const name=chip.dataset.skill;
  const field=chip.closest(".field-tags")?.previousElementSibling?.querySelector("input");
  const dialog=document.querySelector("#skill-detail");
  dialog.querySelector("#skill-kind").textContent=keySkillNames.has(name)?"Klíčová kompetence":"Odborná kompetence";
  dialog.querySelector("h2").textContent=name;
  dialog.querySelector("#skill-description").textContent=skillIndex.get(name);
  const catalog=Boolean(chip.closest(".skill-catalog"));
  const usage=dialog.querySelector("#skill-usage");
  dialog.classList.toggle("with-usage",catalog);
  usage.hidden=!catalog;
  usage.querySelector(".usage-list").innerHTML=catalog ? skillAssignments(name,plans) : "";
  if(catalog) usage.querySelector("h3").textContent="Přiřazení v oboru "+programId.toUpperCase();
  const action=dialog.querySelector(".assign");
  action.hidden=!field || !administrator;
  if(field && administrator){
    const selected=assignedSkills(chip.closest(".field-tags").dataset.program,field.value);
    const assigned=selected.includes(name);
    action.textContent=assigned?"Odebrat z kompetencí":"Přidat do kompetencí";
    action.onclick=()=>{
      field.value=skillTokens(assigned?selected.filter(label=>label!==name):[...selected,name]);
      chip.classList.toggle("selected-skill",!assigned);
      field.dispatchEvent(new Event("input",{bubbles:true}));
      dialog.close();
    };
  }
  dialog.showModal();
  if(catalog) dialog.querySelector("#skill-title").focus();
});
window.addEventListener("hashchange",()=>{
  const dialog=document.querySelector("#skill-detail");
  if(dialog.open) dialog.close();
});
