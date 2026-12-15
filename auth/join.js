const form=document.querySelector('#join'),submit=form.querySelector('[type=submit]'),error=form.querySelector('.error'),note=form.querySelector('.note');
form.oninput=()=>{error.textContent='';note.textContent='';};
form.onsubmit=async event=>{
 event.preventDefault();error.textContent='';note.textContent='';submit.disabled=true;
 try{
  const response=await fetch('/api/join',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:form.elements.email.value.trim()})});
  const data=await response.json();
  if(!response.ok)throw Error(data.error||'Odkaz se nepodařilo odeslat.');
  note.textContent=data.message;
 }catch(e){error.textContent=e.message||'Odkaz se nepodařilo odeslat. Zkuste to později.';}
 finally{submit.disabled=false;}
};
