function planDetailLayout(content) {
  return '<div class="detail-layout"><details class="topic-timeline"><summary>Časová osa výuky</summary>' +
    '<div class="timeline-body"></div></details><div class="plan-content">' + content + '</div></div>';
}

// Approximate teaching weeks ending each month, counted within each semester.
const timelineMonths = {
  autumn: [["září",4],["říjen",8],["listopad",12],["prosinec",14],["leden",17]],
  spring: [["únor",3],["březen",7],["duben",10],["květen",14],["červen",17]],
  finalSpring: [["únor",4],["březen",8],["duben",13]]
};

function timelinePeriod(start, end, weekly, months) {
  if (!weekly) return {period:"", range:start===end ? start+". hodina" : start+".–"+end+". hodina"};
  const firstWeek=Math.ceil(start/weekly);
  const lastWeek=Math.ceil(end/weekly);
  const monthOf=week=>months.find(([,last])=>week<=last)?.[0];
  const firstMonth=monthOf(firstWeek), lastMonth=monthOf(lastWeek);
  let period=firstMonth;
  if (!firstMonth) period="Přesah pololetí";
  else if (!lastMonth) period=firstMonth+" · přesah pololetí";
  else if (firstMonth!==lastMonth) period=firstMonth+" – "+lastMonth;
  return {period, range:(firstWeek===lastWeek ? firstWeek : firstWeek+".–"+lastWeek)+". týden"};
}

function timelineContent(plan) {
  if (!plan.rows.length) return '<p class="timeline-note">Časová osa se zobrazí po doplnění témat.</p>';
  const weekly=plan.custom ? Number(plan.weekly) : 2;
  const hasWeekly=Number.isFinite(weekly) && weekly>=0.5 && Number.isInteger(weekly*2);
  let topicIndex=0;
  const terms=plan.terms.map((_,term)=>{
    const months=term===0 ? timelineMonths.autumn : plan.grade===4 ? timelineMonths.finalSpring : timelineMonths.spring;
    let hoursBefore=0;
    const items=termRows(plan,term).map(row=>{
      const hours=Number(row.hours);
      const valid=Number.isInteger(hours) && hours>0 && hours<=999;
      let period="", range="Čeká na doplnění hodin";
      if (valid && hoursBefore!==null) {
        ({period,range}=timelinePeriod(hoursBefore+1,hoursBefore+hours,hasWeekly && weekly,months));
        hoursBefore+=hours;
      } else hoursBefore=null;
      return '<li><button type="button" class="timeline-topic" data-topic-index="'+topicIndex+++'">'+
        (period ? '<span class="timeline-period">'+period+'</span>' : '')+
        '<span class="timeline-name">'+escapeHTML(row.title.trim() || "Téma bez názvu")+'</span>'+
        '<span class="timeline-range">'+range+(valid ? ' · '+hours+' h' : '')+'</span></button></li>';
    }).join("");
    return '<section><h3>'+(term+1)+'. pololetí</h3><ol>'+items+'</ol></section>';
  }).join("");
  const note=hasWeekly ? 'Odhad podle prezenční výuky ('+weekly.toLocaleString("cs-CZ")+' h týdně). Týdny počítáme od začátku každého pololetí.' :
    'Pořadí podle hodin v pololetí. Pro odhad měsíců a týdnů doplňte týdenní dotaci.';
  return '<p class="timeline-note">'+note+(hasWeekly && plan.grade===4 ? ' U 4. ročníku předpokládáme 13 týdnů ve 2. pololetí.' : '')+'</p>'+terms;
}

function bindTopicTimeline(plan) {
  const panel=view.querySelector(".topic-timeline");
  const body=panel.querySelector(".timeline-body");
  panel.open=window.matchMedia("(min-width: 62rem)").matches;
  body.addEventListener("click",event=>{
    const button=event.target.closest(".timeline-topic");
    if (!button) return;
    const target=view.querySelectorAll(".plan-content .block")[Number(button.dataset.topicIndex)];
    if (!target) return;
    target.tabIndex=-1;
    target.focus({preventScroll:true});
    target.scrollIntoView({block:"start"});
  });
  function refresh(record) { body.innerHTML=timelineContent(record); }
  refresh(plan);
  return refresh;
}
