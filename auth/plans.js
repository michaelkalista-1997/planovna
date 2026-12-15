export function validateRecord(record) {
  const fail=()=>{throw new Error('Plán obsahuje neplatné údaje.');};
  if(!record || !['it','kb','gym'].includes(record.program))fail();
  const p=structuredClone(record.plan);
  if(!p||!Number.isInteger(p.grade)||p.grade<1||p.grade>4)fail();
  if(p.custom===true ? typeof p.id!=='string'||!/^u[0-9a-f-]{36}$/.test(p.id) : record.program!=='it'||!Number.isInteger(p.id)||p.id<0||p.id>8)fail();
  if(!['code','net','chip','web','art','work'].includes(p.type))fail();
  for(const key of ['name','code','summary','link','year','date','approval'])if(typeof p[key]!=='string'||p[key].length>30000)fail();
  if(!p.name.trim()||!Array.isArray(p.terms)||p.terms.length!==2||!p.terms.every(t=>typeof t==='string'&&t.length<=30000))fail();
  if(!Array.isArray(p.rows)||p.rows.length>300)fail();
  // Original IT cards have eight implicit rows. Once a card is reorganized,
  // explicit semester markers allow any topic count while preserving its ID.
  const explicitTerms=p.rows.length>0&&p.rows.every(row=>row?.term===0||row?.term===1);
  if(!p.custom&&p.rows.length!==8&&!explicitTerms)fail();
  for(const row of p.rows) {
    for(const key of ['title','activity','skill'])if(typeof row?.[key]!=='string'||row[key].length>30000)fail();
    if(!Number.isInteger(row.hours)||row.hours<1||row.hours>999||!Number.isInteger(row.study)||row.study<0||row.study>999)fail();
    if((p.custom||explicitTerms)&&![0,1].includes(row.term))fail();
    if(!p.custom&&!explicitTerms&&row.term!==undefined)fail();
    if(row.courseIds!==undefined&&(!Array.isArray(row.courseIds)||row.courseIds.length>500||!row.courseIds.every(x=>typeof x==='string'&&/^[\w-]{1,128}$/.test(x))))fail();
  }
  if(!Number.isSafeInteger(record.revision)||record.revision<0)fail();
  if(JSON.stringify(p).length>350000)fail();
  return {...record,plan:p};
}
