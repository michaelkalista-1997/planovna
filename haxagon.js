// Default recommendations for topics in the original IT plans.
const haxagonIT = {
  "PVA I": [
    [1, "67cc866160f4f563cca807cb", "Od vývojového diagramu k podmínkám, cyklům a ladění programu v Pythonu."],
    [6, "67cc866060f4f563cca80751", "Vlastní větev pro změnu výpůjčky, kontrola historie a sloučení změn."]
  ],
  "PS": [
    [1, "69b55cb81d23ea04cdd095ee", "Cesta paketu lokální sítí, role přepínače a směrovače, adresy a masky."],
    [3, "67cc866060f4f563cca80718", "Čtení záznamu vlastní komunikace ve Wiresharku a rozpoznání adres, portů a protokolů."],
    [7, "67cc866060f4f563cca8070d", "Nastavení služeb DHCP a DNS a ověření, že stanice dosáhne na službu podle jména."],
    [8, "6a7078911350d7d3f9e3a9de", "Volba pásma a umístění přístupového bodu podle překážek a rušení v učebně."]
  ],
  "HW I": [
    [1, "692d5c33d423a0cc15a8c532", "Souvislost mezi procesorem, deskou, pamětí, zdrojem a chlazením konkrétní sestavy."],
    [2, "67cc866160f4f563cca807e6", "Anatomie počítače a role operačního systému při práci s pamětí a diskem."]
  ],
  "PVA II": [
    [1, "67cc866160f4f563cca8085b", "Stavy registrace a povolené přechody jako podklad pro přijímací kritéria."],
    [7, "67cc866160f4f563cca80814", "Návrh tabulek, klíčů a vazeb pro rozšíření registrací o čekací listinu."]
  ],
  "WEB": [
    [1, "68f8af38492de66214cb05c0", "Čtení požadavku a odpovědi v prohlížeči podle hlaviček a stavového kódu."],
    [2, "699c7af1db2d73609c1f31ce", "Sémantická kostra stránky, popsané vstupy formuláře a přístupná navigace."],
    [8, "68f8ae41445fad2ce971a0c7", "Vztah mezi doménou, adresou URL a zveřejněnou stránkou při přejímce webu."]
  ],
  "GRA": [
    [4, "68a80da1c517b49ded2492f8", "Obraz jako vstup neuronové sítě a vliv trénovacích dat na výsledek."],
    [4, "69b6d07e424b5c207e984db2", "Volba licence pro převzatý obrazový podklad a doložení původu vlastní i AI tvorby."],
    [7, "67cc866160f4f563cca80800", "Kódování obrazu a komprese jako vysvětlení rozdílů ve velikosti rastrových exportů."]
  ],
  "HW II": [
    [1, "6978e1d6445ec9d74352d3d4", "Volba monitoru a obrazového konektoru podle požadavků grafického pracoviště."],
    [6, "67cc866160f4f563cca80845", "Přepočet ceny variant sestavy a porovnání jejich naměřeného výkonu v grafu."]
  ],
  "ITP I": [
    [3, "67cc865f60f4f563cca806b8", "Umístění dat a nastavení oprávnění pro zobrazovací aplikaci na zařízení s Linuxem."],
    [7, "67db09475a359c9dbce94abf", "Zabalení aplikace panelu do kontejneru a opakovatelné spuštění na zařízení druhého týmu."]
  ],
  "ITP II": [
    [4, "68a80d45ee219c4f4bfe6892", "U projektu s účty uživatelů pomůže určit rizika přihlášení a navrhnout ochranu účtů."],
    [6, "6a87177c02ffa0f8a07d0025", "U pilotu s osobními údaji pomůže vymezit odpovědnost za data a postup při incidentu."]
  ]
};

function defaultCourses(program, plan, index) {
  if (program !== "it" || plan.custom || plan.rows.length !== 8 || plan.rows.some(row=>row.term!==undefined)) return [];
  return (haxagonIT[codes[plan.id]] || []).filter(([topic]) => topic === index + 1);
}

function topicCourseIds(program, plan, index) {
  return plan.rows[index].courseIds ?? defaultCourses(program, plan, index).map(([,id]) => id);
}

function haxagonCourses(program, plan) {
  return plan.rows.flatMap((row, index) => {
    const defaults = defaultCourses(program, plan, index);
    return topicCourseIds(program, plan, index).filter(id => Object.hasOwn(courseNames,id)).map(id => ({
      id, row, topic:index + 1, term:row.term===0||row.term===1 ? row.term : Math.floor(index / 4),
      name:courseNames[id], url:"https://haxagon.xyz/course/" + id,
      note:defaults.find(entry => entry[1] === id)?.[2] || ""
    }));
  });
}

function haxagonPanel(program, plan) {
  const courses = haxagonCourses(program, plan);
  if (!courses.length) return "";
  const terms = plan.terms.map((_, term) => {
    const items = courses.filter(course => course.term === term);
    if (!items.length) return "";
    return '<div><h3>' + (term + 1) + '. pololetí</h3><ul>' + items.map(course =>
      '<li><a href="' + course.url + '" target="_blank" rel="noopener noreferrer">' +
      escapeHTML(course.name) + '</a><small data-course-topic="' + (course.topic - 1) + '">' +
      escapeHTML(course.row.title) + '</small>' + (course.note ? '<p>' + escapeHTML(course.note) + '</p>' : '') + '</li>'
    ).join("") + '</ul></div>';
  }).join("");
  return '<section class="panel haxagon-panel"><h2>Doporučené kurzy Haxagonu</h2>' +
    '<div class="course-terms">' + terms + '</div></section>';
}

const courseOptions = Object.entries(courseNames).sort((a,b) => a[1].localeCompare(b[1], "cs"));

function coursePicker(ids = []) {
  return '<fieldset class="course-picker" data-course-ids="' + escapeHTML(ids.join(" ")) + '">' +
    '<legend>Kurzy Haxagonu</legend><ul class="assigned-courses"></ul><div class="course-controls">' +
    '<label>Výběr kurzu<select class="course-select"></select></label>' +
    '<button type="button" class="course-add">Přidat kurz</button></div>' +
    '<div class="course-usage" role="status"></div></fieldset>';
}

function pickerIds(picker) {
  return picker.dataset.courseIds.split(" ").filter(Boolean);
}

function bindCoursePickers(form, planId, getProgram, onChange) {
  let uses = new Map();
  function usageText(id) {
    const places = uses.get(id);
    return places ? "Použito jinde v oboru: " + places.join(" • ") : "";
  }
  function selection(picker) {
    const id = picker.querySelector("select").value;
    picker.querySelector(".course-add").disabled = !id;
    picker.querySelector(".course-usage").textContent = usageText(id);
  }
  function render(picker) {
    const ids = pickerIds(picker);
    const select = picker.querySelector("select");
    const previous = select.value;
    select.replaceChildren(new Option(getProgram() ? "Vyberte kurz" : "Nejprve vyberte obor", ""));
    select.disabled = !getProgram();
    for (const [id,name] of courseOptions) {
      if (ids.includes(id)) continue;
      const location = uses.get(id);
      select.add(new Option(name + (location ? " · použito: " + location[0] : ""), id));
    }
    select.value = (!ids.includes(previous) && previous) || "";
    picker.querySelector(".assigned-courses").innerHTML = ids.map(id =>
      '<li><span>' + escapeHTML(courseNames[id]) + '</span><button type="button" data-remove-course="' +
      escapeHTML(id) + '" aria-label="Odebrat kurz ' + escapeHTML(courseNames[id]) + '">Odebrat</button>' +
      (uses.has(id) ? '<small>' + escapeHTML(usageText(id)) + '</small>' : '') + '</li>'
    ).join("");
    selection(picker);
  }
  function refresh() {
    const program = getProgram();
    uses = new Map();
    for (const other of plansFor(program)) {
      if (other.id === planId) continue;
      for (const course of haxagonCourses(program, other)) {
        const place = other.name + ", " + other.grade + ". ročník, " +
          (course.term + 1) + ". pololetí · " + course.row.title;
        if (!uses.has(course.id)) uses.set(course.id, []);
        uses.get(course.id).push(place);
      }
    }
    form.querySelectorAll(".course-picker").forEach(render);
  }
  form.addEventListener("change", event => {
    if (event.target.matches(".course-select")) selection(event.target.closest(".course-picker"));
  });
  form.addEventListener("click", event => {
    const button = event.target.closest(".course-add, [data-remove-course]");
    if (!button) return;
    const picker = button.closest(".course-picker");
    const selected = picker.querySelector("select");
    const previous = pickerIds(picker);
    const id = button.dataset.removeCourse;
    const ids = id ? previous.filter(item => item !== id) : [...new Set([...previous,selected.value])];
    picker.dataset.courseIds = ids.join(" ");
    render(picker);
    onChange(picker, ids);
    selected.focus();
  });
  refresh();
  return {refresh, render};
}
