// Review is deliberately self-contained: the router supplies the view for #navrhy[-id].
const rowFields = [
  ['title', 'Téma'], ['activity', 'Praktická činnost a ověření'],
  ['hours', 'Hodiny prezenčně'], ['study', 'Hodiny samostudia'],
  ['skill', 'Kompetence a dovednostní štítky'], ['courseIds', 'ID kurzů']
];
const planFields = [
  ['name', 'Název předmětu'], ['grade', 'Ročník'], ['year', 'Školní rok'],
  ['summary', 'Shrnutí'], ['link', 'Návaznost'], ['approval', 'Schválil/a'],
  ['date', 'V Praze dne'], ['code', 'Kód předmětu'], ['type', 'Typ plánu'],
  ['weekly', 'Týdenní dotace (hodiny)']
];

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
}
function link(text, href) {
  const element = node('a', text, 'back');
  element.href = href;
  return element;
}
function button(text, action) {
  const element = node('button', text);
  element.type = 'button';
  element.onclick = action;
  return element;
}
function display(value) {
  return Array.isArray(value) ? value.join(', ') || '—' : String(value ?? '') || '—';
}
function rowsFor(plan, term) {
  return (plan?.rows || []).filter((row, index) => hasTermRows(plan) ? row.term === term : Math.floor(index / 4) === term);
}
function hasTermRows(plan) {
  return plan?.custom === true || Array.isArray(plan?.rows) && plan.rows.length > 0 &&
    plan.rows.every(row => row?.term === 0 || row?.term === 1);
}
function total(rows) {
  return `${rows.reduce((sum, row) => sum + (Number(row.hours) || 0), 0)} h prezenčně · ${rows.reduce((sum, row) => sum + (Number(row.study) || 0), 0)} h samostudia`;
}
function definition(parent, label, value) {
  const line = node('p');
  line.append(node('strong', `${label}: `), node('span', display(value)));
  parent.append(line);
}

async function request(options) {
  let response;
  try {
    response = await fetch('/api/drafts', {cache: 'no-store', credentials: 'same-origin', ...options});
  } catch {
    throw new Error('Spojení se serverem se přerušilo. Před dalším rozhodnutím načtěte aktuální stav.');
  }
  let data;
  try { data = await response.json(); } catch { /* An HTML error page must never reach the UI. */ }
  if (!response.ok) {
    const messages = {
      401: 'Přihlášení vypršelo. Přihlaste se znovu.',
      403: 'K této operaci nemáte oprávnění.',
      404: 'Návrh již není dostupný. Načtěte aktuální stav.',
      409: 'Návrh nebo zveřejněný plán se mezitím změnil. Před dalším rozhodnutím načtěte aktuální stav.',
      422: 'Zkontrolujte vyplněné údaje a číselné hodnoty plánu.'
    };
    // Read only a short plain-text API error. Never show HTML, control characters or a stack trace.
    const detail = typeof data?.error === 'string' ? data.error.trim() : '';
    const safeDetail = detail.length <= 240 && !/[<>\u0000-\u001f]|https?:|\bat\s+\S+\s*\(|stack|token|password|secret/i.test(detail) ? detail : '';
    const error = new Error(messages[response.status] || safeDetail || 'Server nyní není dostupný. Zkuste načíst aktuální stav.');
    error.status = response.status;
    throw error;
  }
  if (!data || typeof data !== 'object') throw new Error('Server vrátil neplatnou odpověď. Načtěte aktuální stav.');
  return data;
}

// Align stable IDs or unchanged titles first. Pair remaining gaps as edited topics,
// so inserting/removing a topic does not mark every following topic as changed.
function alignRows(before, after, fixed) {
  if (fixed) return Array.from({length: Math.max(before.length, after.length)}, (_, i) => [before[i], after[i]]);
  const same = (a, b) => a.id != null && b.id != null ? a.id === b.id : a.title === b.title;
  const lengths = Array.from({length: before.length + 1}, () => new Uint16Array(after.length + 1));
  for (let i = before.length - 1; i >= 0; i--) {
    for (let j = after.length - 1; j >= 0; j--) {
      lengths[i][j] = same(before[i], after[j]) ? 1 + lengths[i + 1][j + 1] : Math.max(lengths[i + 1][j], lengths[i][j + 1]);
    }
  }
  const result = [], removed = [], added = [];
  const flush = () => {
    for (let k = 0; k < Math.max(removed.length, added.length); k++) result.push([removed[k], added[k]]);
    removed.length = added.length = 0;
  };
  let i = 0, j = 0;
  while (i < before.length && j < after.length) {
    if (same(before[i], after[j])) {
      flush(); result.push([before[i++], after[j++]]);
    } else if (lengths[i + 1][j] >= lengths[i][j + 1]) removed.push(before[i++]);
    else added.push(after[j++]);
  }
  removed.push(...before.slice(i)); added.push(...after.slice(j)); flush();
  return result;
}

function renderCurrent(parent, plan) {
  parent.append(node('h2', 'Aktuálně zveřejněný plán'));
  if (!plan) { parent.append(node('p', 'Nový plán – dosud nebyl zveřejněn.', 'notice')); return; }
  for (const [key, label] of planFields) definition(parent, label, plan[key]);
  for (let term = 0; term < 2; term++) {
    const section = node('section', undefined, 'block');
    section.append(node('h3', `${term + 1}. pololetí`));
    definition(section, 'Zaměření', plan.terms[term]);
    const rows = rowsFor(plan, term);
    section.append(node('p', total(rows), 'status'));
    for (const [index, row] of rows.entries()) {
      const topic = node('div', undefined, 'block');
      topic.append(node('strong', `Téma ${index + 1}`));
      for (const [key, label] of rowFields) definition(topic, label, row[key]);
      section.append(topic);
    }
    if (!rows.length) section.append(node('p', 'Žádná témata.'));
    parent.append(section);
  }
  definition(parent, 'Celkem za školní rok', total(plan.rows));
}

function renderChanges(parent, current, proposed) {
  parent.replaceChildren(node('h2', 'Přehled změn oproti zveřejněnému plánu'));
  let count = 0;
  const change = (container, label, before, after) => {
    if (JSON.stringify(before) === JSON.stringify(after)) return;
    count++;
    const line = node('p');
    line.append(node('strong', `${label}: `), node('del', display(before)), node('span', ' → '), node('ins', display(after)));
    container.append(line);
  };
  for (const [key, label] of planFields) change(parent, label, current?.[key], proposed[key]);
  for (let term = 0; term < 2; term++) {
    const section = node('section', undefined, 'block');
    section.append(node('h3', `${term + 1}. pololetí`));
    change(section, 'Zaměření', current?.terms[term], proposed.terms[term]);
    const before = rowsFor(current, term), after = rowsFor(proposed, term);
    definition(section, 'Aktuální součet', total(before));
    definition(section, 'Navržený součet', total(after));
    for (const [oldRow, newRow] of alignRows(before, after, !hasTermRows(proposed))) {
      if (!oldRow || !newRow) {
        count++;
        const block = node('div', undefined, 'block');
        block.append(node('strong', `${oldRow ? 'Odebrané' : 'Přidané'} téma: ${display((oldRow || newRow).title)}`));
        for (const [key, label] of rowFields) definition(block, label, (oldRow || newRow)[key]);
        section.append(block);
      } else {
        const block = node('div', undefined, 'block');
        block.append(node('strong', display(newRow.title)));
        const previous = count;
        for (const [key, label] of rowFields) change(block, label, oldRow[key], newRow[key]);
        if (count !== previous) section.append(block);
      }
    }
    parent.append(section);
  }
  definition(parent, 'Aktuálně za školní rok', total(current?.rows || []));
  definition(parent, 'Navrženo za školní rok', total(proposed.rows));
  if (!count) parent.append(node('p', 'V porovnávaných údajích nejsou žádné změny.'));
}

export async function showDrafts(view) {
  const route = location.hash;
  const selectedId = route.startsWith('#navrhy-') ? route.slice('#navrhy-'.length) : '';
  const root = node('div');
  const back = link('‹ Zpět na obory', '#obory');
  const status = node('p', 'Načítání návrhů…', 'status');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  const content = node('div');
  root.append(back, node('h1', 'Návrhy ke schválení'), status, content);
  view.replaceChildren(root);
  const active = () => root.parentNode === view && location.hash === route;
  let loading = false;

  async function load(message = '') {
    if (loading || !active()) return;
    loading = true;
    content.replaceChildren();
    status.textContent = message ? `${message} Načítání aktuálního stavu…` : 'Načítání návrhů…';
    try {
      const data = await request();
      if (!active()) return;
      if (!Array.isArray(data.drafts) || !['admin', 'teacher'].includes(data.role)) throw new Error('Server vrátil neplatný seznam návrhů.');
      const pending = data.drafts.filter(draft => draft.status === 'pending');
      const drafts = selectedId ? pending.filter(draft => draft.id === selectedId) : pending;
      status.textContent = message || `Návrhy čekající na schválení: ${pending.length}.`;
      if (selectedId) content.append(link('Všechny čekající návrhy', '#navrhy'));
      if (!drafts.length) content.append(node('p', selectedId ? 'Tento návrh již nečeká na schválení nebo není dostupný.' : 'Žádné návrhy nyní nečekají na schválení.', 'panel'));
      // The API returns only drafts this authenticated role is permitted to review.
      for (const draft of drafts) renderDraft(draft, true);
    } catch (error) {
      if (!active()) return;
      status.textContent = `${message ? `${message} ` : ''}${error.message || 'Návrhy se nepodařilo načíst.'}`;
      content.replaceChildren(button('Načíst aktuální stav', () => load(message)));
    } finally { loading = false; }
  }

  function renderDraft(draft, canReview) {
    const article = node('article', undefined, 'panel');
    content.append(article);
    // Clone the entire plan, including unknown plan and row metadata.
    const proposed = structuredClone(draft.plan);
    const current = draft.current?.plan ?? draft.current;
    if (!proposed || !Array.isArray(proposed.rows) || proposed.terms?.length !== 2 ||
        (proposed.custom !== true && (draft.program !== 'it' || proposed.rows.length !== 8 && !hasTermRows(proposed)))) {
      article.append(node('h2', 'Návrh nelze zobrazit'), node('p', 'Návrh nemá platnou strukturu plánu. Načtěte aktuální stav.', 'notice'));
      article.append(button('Načíst aktuální stav', () => load()));
      return;
    }
    article.append(link(`${String(draft.program).toUpperCase()} · ${proposed.name}`, `#navrhy-${encodeURIComponent(draft.id)}`));
    definition(article, 'Revize návrhu', draft.revision);
    definition(article, 'Výchozí revize plánu', draft.baseRevision);
    const currentPanel = node('section', undefined, 'panel');
    renderCurrent(currentPanel, current);
    article.append(currentPanel);
    const form = node('form');
    // Enter in a field must never approve a draft. Approval has its own explicit button.
    form.onsubmit = event => event.preventDefault();
    const editor = node('fieldset');
    editor.disabled = !canReview;
    editor.append(node('legend', 'Navržený obsah'));
    form.append(editor);
    article.append(form);
    const changes = node('section', undefined, 'panel');
    article.append(changes);
    const refresh = () => renderChanges(changes, current, proposed);
    let busy = false, stale = false;

    function field(parent, label, object, key, kind = 'text', minimum = 0, maximum = 999) {
      const wrapper = node('label', label);
      const input = node(kind === 'textarea' ? 'textarea' : 'input');
      const weekly = key === 'weekly';
      if (kind !== 'textarea') input.type = kind === 'number' || weekly ? 'number' : 'text';
      else input.rows = 2;
      input.name = key;
      input.value = key === 'courseIds' ? (object[key] || []).join(', ') : object[key] ?? '';
      input.maxLength = key === 'courseIds' ? 65000 : 30000;
      if (key === 'name' || key === 'title' || kind === 'number') input.required = true;
      if (kind === 'number') {
        input.min = String(minimum); input.max = String(maximum); input.step = '1';
      }
      if (weekly) { input.min = '0.5'; input.max = '999'; input.step = '0.5'; }
      const validate = () => {
        input.setCustomValidity('');
        if (kind === 'number') {
          const number = input.valueAsNumber;
          if (!Number.isInteger(number) || number < minimum || number > maximum) input.setCustomValidity(`Zadejte celé číslo od ${minimum} do ${maximum}.`);
          object[key] = number;
        } else if (weekly) {
          const value = input.valueAsNumber;
          if (input.validity.badInput || (input.value !== '' && (!Number.isFinite(value) || value < 0.5 || value > 999 || !Number.isInteger(value * 2)))) input.setCustomValidity('Zadejte týdenní dotaci od 0,5 do 999 hodin v krocích po 0,5, nebo ponechte pole prázdné.');
          if (input.value !== String(object[key] ?? '')) object[key] = input.value;
        } else if (key === 'courseIds') {
          const ids = input.value.split(/[,\s]+/).filter(Boolean);
          if (ids.length > 500 || ids.some(id => !/^[\w-]{1,128}$/.test(id))) input.setCustomValidity('Zadejte nejvýše 500 ID kurzů oddělených čárkou. ID může obsahovat písmena bez diakritiky, číslice, podtržítko a pomlčku (nejvýše 128 znaků).');
          // Do not create an optional metadata field until the user actually edits it.
          if (input.value !== (object[key] || []).join(', ')) object[key] = ids;
        } else {
          object[key] = input.value;
          if ((key === 'name' || key === 'title') && !input.value.trim()) input.setCustomValidity('Vyplňte prosím název.');
        }
        if (input.value.length > input.maxLength) input.setCustomValidity(`Text může obsahovat nejvýše ${input.maxLength} znaků.`);
      };
      input.oninput = () => { validate(); update(); };
      wrapper.append(input); parent.append(wrapper);
      return {input, validate};
    }
    const validators = [];
    for (const [key, label] of planFields) {
      if (key === 'type') { definition(editor, label, proposed[key]); continue; }
      const kind = key === 'grade' ? 'number' : ['summary', 'link'].includes(key) ? 'textarea' : 'text';
      validators.push(field(editor, label, proposed, key, kind, 1, 4));
    }
    const semesters = [];
    function update() {
      for (let term = 0; term < 2; term++) semesters[term].textContent = total(rowsFor(proposed, term));
      refresh();
    }
    const topics = [];
    function renderTopics(term) {
      const container = topics[term];
      // Remove validators before replacing their subtree, including deleted rows.
      for (let index = validators.length - 1; index >= 0; index--) {
        if (container.contains(validators[index].input)) validators.splice(index, 1);
      }
      container.replaceChildren();
      for (const [index, row] of rowsFor(proposed, term).entries()) {
        const block = node('div', undefined, 'block');
        block.append(node('h3', `Téma ${index + 1}`));
        for (const [key, label] of rowFields) {
          const kind = ['hours', 'study'].includes(key) ? 'number' : ['activity', 'skill'].includes(key) ? 'textarea' : 'text';
          const validator = field(block, label + (key === 'courseIds' ? ' (oddělená čárkou)' : ''), row, key, kind, key === 'hours' ? 1 : 0);
          validators.push(validator);
        }
        if (hasTermRows(proposed) && canReview) block.append(button('Odebrat téma', () => {
          if (busy || stale) return;
          proposed.rows.splice(proposed.rows.indexOf(row), 1);
          renderTopics(term); update();
        }));
        container.append(block);
      }
    }
    for (let term = 0; term < 2; term++) {
      const section = node('section', undefined, 'panel');
      section.append(node('h2', `${term + 1}. pololetí`));
      validators.push(field(section, 'Zaměření pololetí', proposed.terms, term));
      semesters[term] = node('p', '', 'status'); section.append(semesters[term]);
      topics[term] = node('div'); section.append(topics[term]);
      if (hasTermRows(proposed) && canReview) section.append(button('Přidat téma', () => {
        if (busy || stale) return;
        if (proposed.rows.length >= 300) { message.textContent = 'Plán může obsahovat nejvýše 300 témat.'; return; }
        const row = {term, title: '', activity: '', hours: 1, study: 0, skill: '', courseIds: []};
        const last = proposed.rows.findLastIndex(item => item.term === term);
        proposed.rows.splice(last < 0 ? (term === 0 ? 0 : proposed.rows.length) : last + 1, 0, row);
        renderTopics(term); update();
        topics[term].lastElementChild.querySelector('input').focus();
      }));
      editor.append(section); renderTopics(term);
    }
    if (!hasTermRows(proposed)) editor.append(node('p', 'Původní IT plán má osm témat: první čtyři patří do 1. pololetí, poslední čtyři do 2. pololetí.'));
    const message = node('p', '', 'status');
    message.setAttribute('role', 'status'); message.setAttribute('aria-live', 'polite');
    article.append(message);
    const actions = node('div', undefined, 'plan-actions');
    const approve = button('Schválit a zveřejnit', () => decide('approve'));
    const discard = button('Zahodit návrh', () => decide('discard'));
    const reload = button('Načíst aktuální stav', () => load());
    if (canReview) actions.append(approve, discard);
    actions.append(reload, link('Zpět na obory', '#obory'));
    article.append(actions);
    update();

    async function decide(action) {
      if (busy || stale || !canReview || !active()) return;
      if (action === 'approve') {
        for (const {input, validate} of validators) if (input.isConnected && editor.contains(input)) validate();
        if (!form.reportValidity()) { message.textContent = 'Před schválením opravte označené údaje.'; return; }
        if (JSON.stringify(proposed).length > 350000) { message.textContent = 'Plán je příliš rozsáhlý. Zkraťte jeho obsah.'; return; }
      }
      busy = true;
      editor.disabled = approve.disabled = discard.disabled = reload.disabled = true;
      message.textContent = action === 'approve' ? 'Schvalování návrhu…' : 'Zahazování návrhu…';
      let succeeded = false;
      try {
        const payload = {action, id: draft.id, revision: draft.revision};
        if (action === 'approve') payload.plan = structuredClone(proposed);
        const result=await request({method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(payload)});
        succeeded = true;
        if (active()) await load(action === 'approve' ? result.published===false?'Návrh byl schválen a uložen, ale zveřejnění se nepodařilo. Zkuste obnovit přehled později.':'Návrh byl schválen a zveřejněn.' : 'Návrh byl zahozen.');
      } catch (error) {
        if (!active()) return;
        stale = !error.status || error.status >= 500 || [401, 403, 404, 409].includes(error.status);
        message.textContent = error.message || 'Operaci se nepodařilo dokončit. Načtěte aktuální stav.';
      } finally {
        busy = false;
        // A successful POST is never repeated if the follow-up GET fails.
        editor.disabled = approve.disabled = discard.disabled = stale || succeeded;
        reload.disabled = false;
      }
    }
  }
  await load();
}
