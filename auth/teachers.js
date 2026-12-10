export async function showTeachers(view,records) {
 view.replaceChildren();
 const heading=document.createElement('h1');heading.textContent='Přiřazení předmětů učitelům';view.append(heading);
 const status=document.createElement('p');status.setAttribute('role','status');view.append(status);
 try {
  const response=await fetch('/api/teachers',{cache:'no-store'});const data=await response.json();if(!response.ok)throw Error(data.error);
  const users=new Map(data.teachers.map(t=>[t.uid,t.email]));
  const info=document.createElement('p');info.textContent='Zadejte školní e-maily oddělené čárkou. Účty musí existovat ve Firebase. Uložením se uvedení učitelé aktivují a nahradí celé přiřazení předmětu. Prázdné pole odebere přiřazení.';view.append(info);
  const back=document.createElement('a');back.href='#obory';back.textContent='Zpět na obory';view.append(back);
  for(const record of records) {
   const form=document.createElement('form');form.className='panel';
   const label=document.createElement('label');label.textContent=record.program.toUpperCase()+' · '+record.plan.grade+'. ročník · '+record.plan.name;
   const input=document.createElement('input');input.type='text';input.value=(record.ownerUids||[]).map(uid=>users.get(uid)||uid).join(', ');label.append(input);
   const button=document.createElement('button');button.textContent='Uložit přiřazení';button.type='submit';
   const message=document.createElement('p');message.setAttribute('role','status');form.append(label,button,message);view.append(form);
   form.onsubmit=async event=>{event.preventDefault();button.disabled=true;try{
    const response=await fetch('/api/teachers',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({program:record.program,id:record.plan.id,emails:input.value.split(',').map(s=>s.trim()).filter(Boolean),expectedOwnerUids:record.ownerUids||[]})});
    const result=await response.json();if(!response.ok)throw Error(result.error);
    record.ownerUids=result.ownerUids;message.textContent='Uloženo.';
   }catch(error){message.textContent=error.message;}finally{button.disabled=false;}};
  }
 }catch(error){status.textContent=error.message;}
}
