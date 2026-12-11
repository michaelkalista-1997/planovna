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
    }, {passive: true});
  }
})();
