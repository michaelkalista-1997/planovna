/* Progressive enhancement only. Plans remain visible without motion or this file. */
(() => {
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const view = document.querySelector("#view");
  if (!view) return;

  const progress = document.createElement("div");
  progress.className = "reading-progress";
  progress.setAttribute("aria-hidden", "true");
  const top = document.createElement("button");
  top.className = "to-top";
  top.type = "button";
  top.textContent = "↑";
  top.setAttribute("aria-label", "Zpět na začátek stránky");
  top.hidden = true;
  document.body.append(progress, top);
  top.addEventListener("click", () => {
    window.scrollTo({top: 0, behavior: reducedMotion.matches ? "auto" : "smooth"});
    // Keep keyboard focus in the document after the floating control disappears.
    const heading = view.querySelector("h1");
    if (heading) {
      heading.tabIndex = -1;
      heading.focus({preventScroll: true});
      heading.addEventListener("blur", () => heading.removeAttribute("tabindex"), {once: true});
    }
  });
  document.addEventListener("click", event => {
    const menu = document.querySelector(".account-menu[open]");
    if (menu && (!menu.contains(event.target) || event.target.closest("a"))) menu.open = false;
  });
  document.addEventListener("keydown", event => {
    const menu = document.querySelector(".account-menu[open]");
    if (event.key === "Escape" && menu) {
      menu.open = false;
      menu.querySelector("summary").focus();
    }
  });
  window.addEventListener("hashchange", () => {
    const menu = document.querySelector(".account-menu[open]");
    if (menu) menu.open = false;
  });
  let scrollFrame = 0;
  function updateScroll() {
    scrollFrame = 0;
    const range = document.documentElement.scrollHeight - window.innerHeight;
    progress.style.transform = `scaleX(${range > 0 ? Math.min(1, window.scrollY / range) : 0})`;
    top.hidden = window.scrollY < 600;
  }
  function scheduleScroll() {
    if (!scrollFrame) scrollFrame = requestAnimationFrame(updateScroll);
  }
  window.addEventListener("scroll", scheduleScroll, {passive: true});
  window.addEventListener("resize", scheduleScroll, {passive: true});

  function enhance() {
    view.querySelectorAll(".program-grid, #cards").forEach(grid => {
      [...grid.children].forEach((card, index) => {
        if (card.dataset.enhanced) return;
        card.dataset.enhanced = "true";
        if (!reducedMotion.matches) {
          card.style.setProperty("--enter-delay", `${Math.min(index, 5) * 45}ms`);
          card.classList.add("ui-enter");
          card.addEventListener("animationend", () => card.classList.remove("ui-enter"), {once: true});
        }
      });
    });
    document.querySelectorAll("#nav a").forEach(link => {
      if (link.classList.contains("active")) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
    scheduleScroll();
  }
  // Routes and search results replace DOM nodes. Only observe new content.
  new MutationObserver(enhance).observe(view, {childList: true, subtree: true});
  enhance();

  if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
    view.addEventListener("pointermove", event => {
      if (reducedMotion.matches) return;
      const card = event.target.closest(".program-card");
      if (!card) return;
      const rect = card.getBoundingClientRect();
      card.style.setProperty("--pointer-x", `${event.clientX - rect.left}px`);
      card.style.setProperty("--pointer-y", `${event.clientY - rect.top}px`);
      card.style.setProperty("--tilt-x", `${(0.5-(event.clientY-rect.top)/rect.height)*3}deg`);
      card.style.setProperty("--tilt-y", `${((event.clientX-rect.left)/rect.width-0.5)*3}deg`);
    }, {passive: true});
  }

  // User-supplied Czech translations; rotate without screen-reader interruptions.
  const quotes=[
    ['Nemůžeš projít!','Gandalf','Pán prstenů'],
    ['Můj milášku.','Glum','Pán prstenů'],
    ['I ten nejmenší může změnit běh budoucnosti.','Galadriel','Pán prstenů'],
    ['Na tomto světě je dobro, pane Frodo. A stojí za to za něj bojovat.','Sam','Pán prstenů'],
    ['Neunesu ho za vás. Ale vás unesu!','Sam','Pán prstenů'],
    ['Před nikým se neklaňte.','Aragorn','Pán prstenů'],
    ['Nikdo jen tak nevkráčí do Mordoru.','Boromir','Pán prstenů'],
    ['A co druhá snídaně?','Smíšek','Pán prstenů'],
    ['Šel bych s tebou až na konec.','Aragorn','Pán prstenů'],
    ['Nikdy mě nenapadlo, že zemřu po boku elfa.','Gimli','Pán prstenů'],
    ['Ať tě provází Síla.','Han Solo','Star Wars'],
    ['Dělej, nebo nedělej. Žádné zkoušení.','Yoda','Star Wars'],
    ['Ne. Já jsem tvůj otec.','Darth Vader','Star Wars'],
    ['Nikdy mi neříkej, jaké mám šance.','Han Solo','Star Wars'],
    ['Pomoz mi, Obi-Wane Kenobi. Jsi má jediná naděje.','Leia','Star Wars'],
    ['Tihle droidi nejsou ti, které hledáte.','Obi-Wan Kenobi','Star Wars'],
    ['Je to past!','admirál Ackbar','Star Wars'],
    ['Tvoje nedostatečná víra mě znepokojuje.','Darth Vader','Star Wars'],
    ['Já vím.','Han Solo, na Leiino „Miluju tě“','Star Wars'],
    ['Mám z toho špatný pocit.','Hláška, která se vrací napříč ságou','Star Wars'],
    ['Jsi čaroděj, Harry.','Hagrid','Harry Potter'],
    ['Vždycky.','Severus Snape','Harry Potter'],
    ['Slavnostně přísahám, že jsem připraven ke každé špatnosti.','Heslo Pobertova plánku','Harry Potter'],
    ['Neplecha ukončena.','Heslo Pobertova plánku','Harry Potter'],
    ['Je to Leviósa, ne Leviosá!','Hermiona','Harry Potter'],
    ['Dobby je svobodný skřítek!','Dobby','Harry Potter'],
    ['Není dobré utápět se ve snech a zapomínat žít.','Brumbál','Harry Potter'],
    ['I v těch nejtemnějších časech najdeš štěstí, když nezapomeneš rozsvítit.','Brumbál','Harry Potter'],
    ['Ti, kdo nás milují, nás doopravdy nikdy neopustí.','Sirius Black','Harry Potter'],
    ['Tohle kouzlo jsem vždycky chtěla použít.','profesorka McGonagallová','Harry Potter'],
    ['Jediné, o čem musíme rozhodnout, je, jak naložíme s časem, který nám byl dán.','Gandalf','Pán prstenů · Společenstvo Prstenu']
  ];
  const quote=document.querySelector('#footer-quote');
  if(quote){
    const author=document.querySelector('#footer-quote-author'),world=document.querySelector('#footer-quote-world');
    const pause=document.querySelector('#footer-quote-pause');
    let order=[],previous=-1,paused=false,timer;
    function advance(animate=true){
      if(!order.length){
        order=quotes.map((_,index)=>index);
        for(let i=order.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[order[i],order[j]]=[order[j],order[i]];}
        // A fresh cycle must not immediately repeat the previous cycle's end.
        if(order.length>1&&order[0]===previous){const j=1+Math.floor(Math.random()*(order.length-1));[order[0],order[j]]=[order[j],order[0]];}
      }
      const index=order.shift();previous=index;
      const [text,person,story]=quotes[index];
      quote.textContent=`„${text}“`;author.textContent=`— ${person}`;world.textContent=story;
      if(animate&&!reducedMotion.matches)quote.parentElement.animate([{opacity:.35,transform:'translateY(3px)'},{opacity:1,transform:'translateY(0)'}],{duration:280,easing:'ease-out'});
    }
    function schedule(){clearInterval(timer);if(!paused&&!document.hidden)timer=setInterval(advance,20000);}
    pause.addEventListener('click',()=>{
      paused=!paused;pause.setAttribute('aria-pressed',String(paused));
      const label=paused?'Pokračovat v citátech':'Pozastavit citáty';
      pause.setAttribute('aria-label',label);pause.title=label;pause.textContent=paused?'▶':'Ⅱ';schedule();
    });
    document.querySelector('#footer-quote-next').addEventListener('click',()=>{advance();schedule();});
    document.addEventListener('visibilitychange',schedule);advance(false);schedule();
  }

  // An optional, untimed puzzle. It never reads or modifies plans or accounts.
  const game=document.querySelector('#byte-break');
  if(game){
    const bits=[...game.querySelectorAll('[data-bit]')];
    const targetLabel=game.querySelector('#byte-target'),valueLabel=game.querySelector('#byte-value');
    const message=game.querySelector('#byte-message'),scoreLabel=game.querySelector('#byte-score');
    let target=null,score=0,solved=false;
    const value=()=>bits.reduce((sum,bit)=>sum+(bit.getAttribute('aria-pressed')==='true'?Number(bit.dataset.bit):0),0);
    function challenge(){
      const next=crypto.getRandomValues(new Uint8Array(1))[0];target=next===target?(next+1)%256:next;
      targetLabel.textContent=String(target);solved=false;message.textContent='';game.classList.remove('byte-solved');
      for(const bit of bits){bit.setAttribute('aria-pressed','false');bit.querySelector('span').textContent='0';}
      valueLabel.textContent='0';
    }
    game.addEventListener('toggle',()=>{if(game.open&&target===null)challenge();});
    for(const bit of bits)bit.addEventListener('click',()=>{
      const enabled=bit.getAttribute('aria-pressed')!=='true';bit.setAttribute('aria-pressed',String(enabled));
      bit.querySelector('span').textContent=enabled?'1':'0';valueLabel.textContent=String(value());
      message.textContent='';game.classList.remove('byte-solved');
    });
    game.querySelector('#byte-new').addEventListener('click',challenge);
    game.querySelector('#byte-check').addEventListener('click',()=>{
      if(value()===target){if(!solved){score++;scoreLabel.textContent=String(score);solved=true;}
        message.textContent='Byte sedí. Dobrá práce! Zkusíte další výzvu?';game.classList.add('byte-solved');
      }else message.textContent=`Ještě kousek. Váš součet je ${value()}, cílem je ${target}.`;
    });
  }
})();
