// This describes saved topic coverage, not approval or compliance with the ŠVP.
export function topicStatusForPlan(plan){
 const rows=Array.isArray(plan?.rows)?plan.rows:[];
 const named=row=>typeof row?.title==='string'&&Boolean(row.title.trim());
 const explicitTerms=plan?.custom||rows.length>0&&rows.every(row=>row?.term===0||row?.term===1);
 const terms=[0,1].map(term=>explicitTerms?rows.filter(row=>row?.term===term):rows.slice(term*4,term*4+4));
 const counts=terms.map(term=>term.filter(named).length);
 const valid=row=>named(row)&&Number.isInteger(row.hours)&&row.hours>=1&&row.hours<=999;
 const complete=terms.every(term=>term.length>0&&term.every(valid))&&rows.every(valid)&&
  (explicitTerms?rows.every(row=>row.term===0||row.term===1):rows.length===8);
 const key=complete?'complete':rows.some(named)?'partial':'empty';
 const label={complete:'Vyplněno',partial:'Částečně',empty:'Chybí'}[key];
 const description=!plan?'Předmět nemá dostupnou propojenou kartu plánu.':
  key==='empty'?'V kartě nejsou vyplněná žádná témata.':
  `${complete?'Témata s názvem a hodinami v obou pololetích.':'Chybí témata v některém pololetí, název tématu nebo platný počet hodin.'} Témata: 1. pololetí ${counts[0]}, 2. pololetí ${counts[1]}.`;
 return {key,label,description};
}
