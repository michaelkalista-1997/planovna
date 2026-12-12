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
