import {subjectFlags} from './subject-flags.js';
import {topicStatusForPlan} from './topic-status.js';
import {subjectsTaughtBy,subjectTeachingTeachers} from './teaching-relations.js';
import {subjectState,subjectPlanOptions,subjectAssignmentPayload} from './subject-table.js';
const sessions = new WeakMap();
const liveSessions = new Set();
let posting = false;
let sequence = 0;
const INVITE_COOLDOWN = 60_000;
const programs = {it:'Informační technologie', kb:'Kybernetická bezpečnost', gym:'Gymnázium'};
const collator = new Intl.Collator('cs');
const fold = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('cs');
const schoolYear = () => {
  const now = new Date(), start = now.getFullYear() - (now.getMonth() < 8 ? 1 : 0);
  return `${start}/${start + 1}`;
};
function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
}
function button(text, action, className = 'ta-button') {
  const element = node('button', text, className);
  element.type = 'button';
  element.addEventListener('click', action);
  return element;
}
function hint(text) { return node('p', text, 'ta-hint'); }
function field(parent, title, {tag = 'input', type = 'text', value = '', required = false, ...attributes} = {}) {
  const label = node('label', title, 'ta-field');
  const input = node(tag);
  input.id = `ta-field-${++sequence}`;
  if (tag === 'input') input.type = type;
  input.required = required;
  for (const [key, val] of Object.entries(attributes)) input[key] = val;
  input.value = value;
  label.append(input);
  parent.append(label);
  return input;
}
function describe(input, text) {
  const note = node('span', text, 'ta-hint');
  note.id = `ta-note-${++sequence}`;
  input.setAttribute('aria-describedby', note.id);
  input.parentElement.append(note);
  return note;
}
function option(select, value, text, disabled = false) {
  const element = node('option', text);
  element.value = value;
  element.disabled = disabled;
  select.append(element);
  return element;
}
function dateText(value) {
  const date = new Date(value);
  return value && Number.isFinite(date.getTime()) ? date.toLocaleString('cs-CZ', {dateStyle:'medium', timeStyle:'short'}) : 'Čas není k dispozici';
}
function apiError(response, data) {
  const fallback = {401:'Přihlášení vypršelo. Přihlaste se znovu.', 403:'Tato správa je dostupná pouze správci.',
    409:'Záznam se mezitím změnil. Načtěte aktuální stav.', 422:'Zkontrolujte vyplněné údaje.',
    429:'Příliš mnoho požadavků. Zkuste to za chvíli.'};
  const detail = typeof data?.error === 'string' ? data.error : '';
  const error = new Error(`${fallback[response.status] || 'Požadavek se nepodařilo dokončit.'}${detail ? ' ' + detail.slice(0, 400) : ''} (HTTP ${response.status})`);
  error.status = response.status;
  error.data = data;
  return error;
}
async function request(payload, signal) {
  const response = await fetch('/api/teachers', {credentials:'same-origin', cache:'no-store',
    ...(payload ? {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload)} : {signal})});
  let data;
  try { data = await response.json(); } catch { /* Do not render an HTML error response. */ }
  if (!response.ok) throw apiError(response, data);
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Server vrátil neplatnou odpověď. Načtěte aktuální stav.');
  return data;
}
function ensureStyles() {
  if (document.head.querySelector('link[data-teachers-style]')) return;
  const link = node('link');
  link.rel = 'stylesheet';
  link.href = '/auth/teachers.css';
  link.dataset.teachersStyle = '';
  document.head.append(link);
}

// records remains in the public signature for callers using the original route.
export async function showTeachers(view, records, initialPlanKey) {
  void records;
  sessions.get(view)?.dispose();
  ensureStyles();
  const route = location.hash;
  const focusedKey = initialPlanKey || new URLSearchParams(route.split('?')[1] || '').get('plan');
  const root = node('section', undefined, 'teachers-admin');
  const controller = new AbortController();
  const state = {data:{teachers:[], subjects:[], plans:[]}, tab:focusedKey ? 'subjects' : 'teachers',
    query:{teachers:'', subjects:''}, busy:false, stale:false, loaded:false, csv:'', preview:null, fileEpoch:0};
  let disposed = false, focusInitial = true, observer;
  const active = () => !disposed && root.parentNode === view && location.hash === route && sessions.get(view) === session;
  const session = {lock, resume() { if (active() && !state.loaded && !state.busy && !state.stale) load(); }, dispose() {
    if (disposed) return;
    disposed = true;
    controller.abort(); // POSTs finish in the background; their results never replace another route.
    observer?.disconnect();
    window.removeEventListener('hashchange', onNavigate);
    clearInterval(ticker);
    liveSessions.delete(session);
  }};
  const onNavigate = () => { if (location.hash !== route) session.dispose(); };
  sessions.set(view, session);
  view.replaceChildren(root);
  window.addEventListener('hashchange', onNavigate);
  observer = new MutationObserver(() => { if (root.parentNode !== view) session.dispose(); });
  observer.observe(view, {childList:true});
  liveSessions.add(session);
  const ticker = setInterval(() => { if (active()) lock(); else session.dispose(); }, 1000);

  const back = node('a', '‹ Zpět na obory', 'back');
  back.href = '#obory';
  const heading = node('div', undefined, 'ta-heading');
  const intro = node('div');
  intro.append(node('p', 'SPRÁVA / ŠKOLNÍ DATABÁZE', 'ta-kicker'), node('h1', 'Učitelé a předměty'),
    node('p', 'Kontakty, odpovědnost za výuku a propojení s plány na jednom místě.', 'ta-lead'));
  heading.append(intro, node('span', 'Pouze správci', 'ta-admin-badge'));
  const metrics = node('div', undefined, 'ta-metrics');
  const notice = node('p', '', 'ta-notice');
  notice.setAttribute('role', 'status');
  notice.setAttribute('aria-live', 'polite');
  notice.setAttribute('aria-atomic', 'true');
  const reload = button('Obnovit', () => { if (active() && !state.busy) load(); }, 'ta-button ta-secondary');
  reload.setAttribute('aria-label', 'Načíst aktuální stav');
  const noticeRow = node('div', undefined, 'ta-notice-row');
  noticeRow.append(notice);
  const toolbar = node('div', undefined, 'ta-toolbar');
  const tabs = node('div', undefined, 'ta-tabs');
  tabs.setAttribute('role', 'group'); tabs.setAttribute('aria-label', 'Část správy');
  const tabButtons = new Map(), panels = new Map();
  for (const [key, title] of [['teachers','Učitelé'], ['subjects','Předměty'], ['import','Import CSV']]) {
    const tab = button(title, () => { if (active()) selectTab(key); }, 'ta-tab');
    tab.setAttribute('aria-pressed', String(state.tab === key));
    tabs.append(tab); tabButtons.set(key, tab);
  }
  const search = field(toolbar, 'Hledat v databázi', {type:'search', placeholder:'Jméno, e-mail nebo předmět…', maxLength:200});
  search.parentElement.classList.add('ta-search');
  const teacherStatus = field(toolbar, 'Stav učitele', {tag:'select'});
  teacherStatus.parentElement.classList.add('ta-status-filter');
  for (const [value, label] of [['all','Všichni učitelé'], ['missing-email','Chybí e-mail'], ['connected','Účet připojen'], ['unassigned','Bez garance'], ['not-invited','Pozvánka neodeslána'], ['failed','Pozvánka selhala']]) option(teacherStatus, value, label);
  teacherStatus.addEventListener('change', filter);
  const subjectFilters = node('div', undefined, 'ta-subject-filters');
  const subjectProgram = field(subjectFilters, 'Obor předmětu', {tag:'select'});
  for (const [value, label] of [['all','Všechny obory'], ['it','IT'], ['kb','KB'], ['gym','GYM']]) option(subjectProgram, value, label);
  const subjectGrade = field(subjectFilters, 'Ročník předmětu', {tag:'select'});
  option(subjectGrade, 'all', 'Všechny ročníky');
  for(let grade=1;grade<=4;grade++) option(subjectGrade, String(grade), `${grade}. ročník`);
  const subjectStatus = field(subjectFilters, 'Stav předmětu', {tag:'select'});
  for (const [value, label] of [['all','Všechny stavy'], ['missing-teacher','Chybí učitel'], ['missing-plan','Chybí karta'], ['waiting-account','Čeká na účet'], ['ready','Připraveno']]) option(subjectStatus, value, label);
  const topicStatus = field(subjectFilters, 'Stav témat', {tag:'select'});
  for(const [value,label] of [['all','Všechny'],['empty','Chybí'],['partial','Částečně'],['complete','Kompletní']]) option(topicStatus,value,label);
  for(const control of [subjectProgram,subjectGrade,subjectStatus,topicStatus]) control.addEventListener('change', filter);
  toolbar.append(subjectFilters);
  toolbar.prepend(tabs);
  toolbar.append(reload);
  const content = node('div', undefined, 'ta-content');
  heading.replaceChildren(intro, metrics);
  root.append(heading, toolbar, noticeRow, content);
  let searchable = [], resultLabels = new Map(), subjectCards = new Map(), teacherCards = new Map();
  let importFile, importYear, previewButton, importButton, previewArea;

  function notify(message, error = false) {
    if (!active()) return;
    notice.textContent = message;
    noticeRow.hidden = message === 'Databáze je aktuální.';
    notice.dataset.tone = error ? 'error' : 'normal';
    notice.setAttribute('role', error ? 'alert' : 'status');
  }
  function lock() {
    if (!active()) return;
    const blocked = state.busy || state.stale || posting;
    root.setAttribute('aria-busy', String(state.busy || posting));
    root.querySelectorAll('fieldset').forEach(element => { element.disabled = blocked; });
    reload.disabled = state.busy || posting;
    root.querySelectorAll('[data-invite]').forEach(element => {
      const remaining = Math.max(0, Math.ceil((Number(element.dataset.until) - Date.now()) / 1000));
      if (element.dataset.sending === 'true' && Number(element.dataset.sendingUntil) <= Date.now()) {
        element.dataset.sending = 'false';
        const status = element.parentElement.querySelector('.ta-invite-status');
        if (status) status.textContent = 'Odeslání nebylo potvrzeno. Pozvánku můžete poslat znovu.';
      }
      element.disabled = blocked || element.dataset.sending === 'true' || element.dataset.noEmail === 'true' || remaining > 0;
      element.textContent = remaining > 0 ? `${element.dataset.label} (${remaining} s)` : element.dataset.label;
    });
    if (previewButton) previewButton.disabled = blocked || !state.csv;
    if (importButton) importButton.disabled = blocked || !previewMatches();
  }
  function selectTab(key) {
    state.tab = key;
    for (const [name, element] of panels) element.hidden = name !== key;
    for (const [name, element] of tabButtons) element.setAttribute('aria-pressed', String(name === key));
    search.parentElement.hidden = key === 'import';
    teacherStatus.parentElement.hidden = key !== 'teachers';
    subjectFilters.hidden = key !== 'subjects';
    search.value = state.query[key] || '';
    search.placeholder = key === 'subjects' ? 'Předmět, třída nebo učitel…' : 'Jméno, e-mail nebo předmět…';
    filter();
  }
  function filter() {
    const query = fold(search.value.trim());
    for (const item of searchable) if (item.tab === state.tab) {
      const mismatchedSubject = item.tab === 'subjects' && (
        subjectProgram.value !== 'all' && subjectProgram.value !== item.subject.program ||
        subjectGrade.value !== 'all' && Number(subjectGrade.value) !== item.subject.grade ||
        subjectStatus.value !== 'all' && !item.statuses.includes(subjectStatus.value) ||
        topicStatus.value !== 'all' && topicStatus.value !== item.topicsKey);
      item.element.hidden = !item.text.includes(query) || mismatchedSubject || (item.tab === 'teachers' && teacherStatus.value !== 'all' && !item.statuses.includes(teacherStatus.value));
    }
    const items = searchable.filter(item => item.tab === state.tab);
    const count = items.filter(item => !item.element.hidden).length;
    const label = resultLabels.get(state.tab);
    if (label) label.textContent = `${count} z ${items.length} ${state.tab === 'teachers' ? 'učitelů' : 'předmětů'}`;
    const empty = panels.get(state.tab)?.querySelector('[data-empty]');
    if (empty) empty.hidden = count > 0;
  }
  search.addEventListener('input', () => {
    if (!active()) return;
    state.query[state.tab] = search.value; filter();
  });
  function focusCard(kind, id) {
    if (!active()) return;
    selectTab(kind);
    search.value = ''; state.query[kind] = '';
    if(kind === 'subjects'){subjectProgram.value='all';subjectGrade.value='all';subjectStatus.value='all';topicStatus.value='all';}
    else teacherStatus.value='all';
    filter();
    const card = (kind === 'subjects' ? subjectCards : teacherCards).get(id);
    if (card) { card.focus({preventScroll:true}); card.scrollIntoView({block:'start'}); }
  }
  function openSubjectDetail(id){
    focusCard('subjects',id);
    const group=subjectCards.get(id);
    if(group?.querySelector('.ta-subject-detail')?.hidden)group.querySelector('[data-subject-details]')?.click();
  }
  function openTeacherDetail(id){
    focusCard('teachers',id);
    const group=teacherCards.get(id);
    if(group?.querySelector('.ta-teacher-detail')?.hidden)group.querySelector('th button')?.click();
  }
  function validateYear(input) {
    const parts = input.value.trim().split('/');
    const valid = /^\d{4}\/\d{4}$/.test(input.value.trim()) && Number(parts[1]) === Number(parts[0]) + 1;
    input.setCustomValidity(valid ? '' : 'Zadejte školní rok například 2026/2027.');
    return valid;
  }
  function formShell(title, fresh = false) {
    const details = node('details', undefined, fresh ? 'ta-create' : 'ta-editor');
    details.append(node('summary', title));
    const form = node('form');
    const fields = node('fieldset');
    fields.append(node('legend', fresh ? title : 'Úprava záznamu', 'ta-sr-only'));
    const grid = node('div', undefined, 'ta-form-grid');
    fields.append(grid); form.append(fields); details.append(form);
    return {details, form, fields, grid};
  }
  function submitButton(fields, title) {
    const actions = node('div', undefined, 'ta-form-actions');
    const submit = node('button', title, 'ta-button'); submit.type = 'submit';
    actions.append(submit); fields.append(actions);
    return submit;
  }
  function teacherForm(teacher) {
    const fresh = !teacher;
    const shell = formShell(fresh ? '+ Přidat učitele' : 'Upravit kontakt', fresh);
    const name = field(shell.grid, 'Jméno a příjmení', {required:true, value:teacher?.name || '', maxLength:160, autoComplete:'name'});
    const email = field(shell.grid, 'Školní e-mail (nepovinný)', {type:'email', value:teacher?.email || '', maxLength:254, autoComplete:'email', readOnly:!!teacher?.authUid});
    describe(email, teacher?.authUid ? 'E-mail je svázaný s přihlašovacím účtem a zde jej nelze změnit.' : 'Bez e-mailu lze učitele přiřadit k předmětu. Pozvánku odešlete až po doplnění e-mailu.');
    submitButton(shell.fields, fresh ? 'Přidat učitele' : 'Uložit kontakt');
    shell.form.addEventListener('submit', event => {
      event.preventDefault();
      name.setCustomValidity(name.value.trim() ? '' : 'Vyplňte jméno učitele.');
      if (!shell.form.reportValidity()) return;
      post({action:'saveTeacher', ...(teacher ? {id:teacher.id} : {}), name:name.value.trim(),
        email:email.value.trim(), revision:teacher?.revision ?? 0}, {message:fresh ? 'Učitel byl přidán. Pozvánka nebyla odeslána.' : 'Kontakt byl uložen.',
        focus:data => ['teachers', data.teacher?.id || teacher?.id]});
    });
    name.addEventListener('input', () => name.setCustomValidity(''));
    return shell.details;
  }
  function teacherCard(teacher) {
    const assigned = state.data.subjects.filter(s => s.responsibleTeacherId === teacher.id);
    const taught = subjectsTaughtBy(state.data.subjects,teacher.id);
    const group = node('tbody', undefined, 'ta-teacher-group'); group.tabIndex = -1;
    teacherCards.set(teacher.id, group);
    const row = node('tr', undefined, 'ta-teacher-row');
    const detail = node('tr', undefined, 'ta-teacher-detail'); detail.hidden = true;
    detail.id = `ta-teacher-detail-${++sequence}`;
    const detailCell = node('td'); detailCell.colSpan = 6;
    const content = node('div', undefined, 'ta-teacher-detail-content');
    const editor = teacherForm(teacher);
    const assignments = node('section', undefined, 'ta-row-subjects');
    assignments.append(node('h4', `Odpovídá za předměty · ${assigned.length}`));
    if (!assigned.length) assignments.append(hint('Zatím bez přiřazeného předmětu.'));
    for (const subject of assigned) assignments.append(button(`${subject.name} · ${String(subject.program).toUpperCase()} · ${subject.grade}. ročník`, () => focusCard('subjects', subject.id), 'ta-subject-link'));
    const teaching = node('section',undefined,'ta-row-subjects ta-teaching-subjects');
    teaching.append(node('h4',`Vyučuje dle rozpisu · ${taught.length}`));
    if(!taught.length)teaching.append(hint('V dodaném rozpisu zatím nemá evidovanou výuku.'));
    for(const subject of taught)teaching.append(button(`${subject.name} · ${subject.program.toUpperCase()} · ${subject.grade}. ročník · ${subject.year||'Rok neuveden'}`,()=>openSubjectDetail(subject.id),'ta-subject-link'));
    teaching.append(hint('Rozpis nerozlišuje rozdělení vyučujících mezi jednotlivé třídy a obory.'));
    const relationships=node('div',undefined,'ta-teaching-relations');relationships.append(teaching,assignments);
    content.append(editor, relationships); detailCell.append(content); detail.append(detailCell);
    const toggles = [];
    function toggle(edit = false) {
      const open = detail.hidden || edit;
      detail.hidden = !open;
      for (const control of toggles) control.setAttribute('aria-expanded', String(open));
      if (edit) { editor.open = true; editor.querySelector('input')?.focus(); }
    }
    function disclosure(label, edit = false, className = 'ta-row-link') {
      const control = button(label, () => toggle(edit), className);
      control.setAttribute('aria-expanded', 'false'); control.setAttribute('aria-controls', detail.id);
      toggles.push(control); return control;
    }
    const nameCell = node('th'); nameCell.scope = 'row';
    nameCell.append(disclosure(teacher.name || 'Učitel bez jména'));
    const email = node('td', teacher.email || 'Doplnit e-mail', teacher.email ? 'ta-table-email' : 'ta-table-muted');
    const subjects = node('td');
    const count = disclosure(`${taught.length} / ${assigned.length}`, false, 'ta-count-button');
    count.title=`Vyučuje ${taught.length} · odpovídá za ${assigned.length}`;
    count.setAttribute('aria-label', `${teacher.name}: vyučuje ${taught.length}, odpovídá za ${assigned.length}`); subjects.append(count);
    const access = node('td');
    access.append(node('span', teacher.authUid ? (teacher.active ? 'Připojen' : 'Neaktivní') : 'Bez účtu', `ta-badge ${teacher.authUid && teacher.active ? 'ta-badge-good' : ''}`));
    const attemptAt = teacher.invitationAttemptAt || teacher.invitedAt;
    const attemptStamp = new Date(teacher.invitationAttemptAt).getTime();
    const sending = teacher.invitationStatus === 'sending' && Number.isFinite(attemptStamp) && Date.now() - attemptStamp < 600_000;
    const last = teacher.invitationStatus === 'sent' ? 'Odeslána' : teacher.invitationStatus === 'failed' ? 'Selhala' : teacher.invitationStatus === 'sending' ? (sending ? 'Odesílání…' : 'Nepotvrzena') : 'Neodeslána';
    const invitation = node('td');
    const status = node('span', last, `ta-invite-indicator ta-invite-${teacher.invitationStatus || 'none'}`);
    status.title = attemptAt ? `Poslední pokus: ${dateText(attemptAt)}` : 'Pozvánka zatím nebyla odeslána';
    invitation.append(status);
    if (attemptAt) invitation.append(node('small', dateText(attemptAt), 'ta-invite-date'));
    const actions = node('td');
    const actionGroup = node('div', undefined, 'ta-row-actions');
    const edit = disclosure('Upravit', true, 'ta-button ta-secondary');
    edit.setAttribute('aria-label', `Upravit kontakt: ${teacher.name}`);
    const invite = button(teacher.invitationStatus || teacher.invitedAt ? 'Poslat znovu' : 'Pozvat', () => {
      if (invite.disabled) return;
      post({action:'inviteTeacher', id:teacher.id, revision:teacher.revision}, {message:'Pozvánka byla odeslána.', focus:() => ['teachers', teacher.id]});
    });
    invite.title = teacher.email ? `Poslat pozvánku pro ${teacher.name} na ${teacher.email}` : 'Nejprve doplňte a uložte školní e-mail';
    invite.dataset.invite = teacher.id;
    invite.dataset.label = invite.textContent;
    invite.dataset.noEmail = String(!teacher.email);
    invite.dataset.sending = String(sending);
    invite.dataset.sendingUntil = String(Number.isFinite(attemptStamp) ? attemptStamp + 600_000 : 0);
    const time = new Date(attemptAt).getTime();
    invite.dataset.until = String(attemptAt && Number.isFinite(time) ? time + INVITE_COOLDOWN : 0);
    actionGroup.append(edit, invite); actions.append(actionGroup);
    row.append(nameCell, email, subjects, access, invitation, actions);
    group.append(row, detail);
    searchable.push({tab:'teachers', element:group, text:fold([teacher.name, teacher.email, ...assigned.map(s => s.name),...taught.map(s=>s.name)].join(' ')),
      statuses:[!teacher.email && 'missing-email', teacher.authUid && 'connected', !assigned.length && 'unassigned', !teacher.invitationStatus && 'not-invited', teacher.invitationStatus === 'failed' && 'failed'].filter(Boolean)});
    return group;
  }
  function subjectForm(subject, prefill) {
    const fresh = !subject;
    const current = subject || prefill || {};
    const shell = formShell(fresh ? '+ Přidat předmět' : 'Upravit předmět a přiřazení', fresh);
    const name = field(shell.grid, 'Název předmětu', {required:true, value:current.name || '', maxLength:160});
    const program = field(shell.grid, 'Obor', {tag:'select'});
    for (const [id, title] of Object.entries(programs)) option(program, id, `${id.toUpperCase()} · ${title}`);
    program.value = current.program || 'it';
    const grade = field(shell.grid, 'Ročník', {tag:'select'});
    for (let i = 1; i <= 4; i++) option(grade, String(i), `${i}. ročník`);
    grade.value = String(current.grade || 1);
    const year = field(shell.grid, 'Školní rok', {required:true, value:current.year || schoolYear(), placeholder:'2026/2027', maxLength:9});
    const code = field(shell.grid, 'Zkratka předmětu', {value:current.code || '', maxLength:40});
    const classes = field(shell.grid, 'Třídy (oddělené čárkou)', {value:(current.classes || []).join(', '), placeholder:'1.A, 1.B', maxLength:2000});
    const types=node('div',undefined,'ta-subject-types');
    const flags=subjectFlags(current);
    const seminar=field(types,'Seminář',{type:'checkbox'});seminar.checked=flags.seminar;
    const mvop=field(types,'MVOP',{type:'checkbox'});mvop.checked=flags.mvop;shell.fields.append(types);
    const teacher = field(shell.grid, 'Odpovědný učitel', {tag:'select'});
    option(teacher, '', 'Zatím bez odpovědného učitele');
    const candidates = new Set(current.candidateTeacherIds || []);
    const ordered = [...state.data.teachers].sort((a, b) => Number(candidates.has(b.id)) - Number(candidates.has(a.id)) || collator.compare(a.name, b.name));
    for (const person of ordered) option(teacher, person.id, `${person.name}${candidates.has(person.id) ? ' · doporučeno' : ''}${!person.email ? ' · bez e-mailu' : ''}`);
    if (current.responsibleTeacherId && !ordered.some(t => t.id === current.responsibleTeacherId)) option(teacher, current.responsibleTeacherId, 'Aktuálně přiřazený učitel (kontakt není dostupný)');
    teacher.value = current.responsibleTeacherId || '';
    const accessNote = describe(teacher, '');
    const teacherNote = () => {
      const person = state.data.teachers.find(t => t.id === teacher.value);
      accessNote.textContent = !person ? 'Předmět může zatím zůstat bez odpovědného učitele.' : !person.email ? 'Odpovědnost lze uložit bez e-mailu. Přístup k úpravám získá učitel až po pozvání.' : !person.authUid ? 'Uložení odpovědnosti neodesílá pozvánku. Pozvat učitele můžete v záložce Učitelé.' : 'Odpovědný učitel bude přiřazen k propojené kartě plánu.';
    };
    teacher.addEventListener('change', teacherNote); teacherNote();
    if (candidates.size) shell.fields.append(hint(`Doporučení z importu: ${ordered.filter(t => candidates.has(t.id)).map(t => t.name).join(', ') || 'kontakt není dostupný'}. ${candidates.size > 1 ? 'Vyberte jednoho učitele; při shodě více kandidátů zůstává odpovědnost nevyplněná.' : 'Doporučení můžete změnit.'}`));
    const plan = field(shell.grid, 'Karta plánu', {tag:'select'});
    const planNote = describe(plan, 'Nabídka odpovídá oboru a ročníku. Jedna karta může patřit jen jednomu předmětu.');
    function planOptions(selected, changed = false) {
      plan.replaceChildren(); plan.setCustomValidity('');
      option(plan, '', '(kartu přiřadím později)');
      const available = state.data.plans.filter(p => p.program === program.value && Number(p.grade) === Number(grade.value));
      for (const p of available) {
        const linked = state.data.subjects.find(s => s.revision > 0 && s.planKey === p.key && s.id !== subject?.id);
        option(plan, p.key, `${p.name}${p.year ? ' · ' + p.year : ''}${linked ? ' · již přiřazena: ' + linked.name : ''}`, !!linked);
      }
      if (selected && !available.some(p => p.key === selected) && !changed) {
        option(plan, selected, 'Aktuální karta neodpovídá oboru či ročníku — vyberte jinou', true);
        plan.setCustomValidity('Vyberte odpovídající kartu, nebo možnost přiřazení později.');
      }
      plan.value = [...plan.options].some(o => o.value === selected && (!changed || !o.disabled)) ? selected : '';
      if (changed) planNote.textContent = 'Obor nebo ročník se změnil. Zkontrolujte propojení karty plánu.';
    }
    planOptions(current.planKey || '');
    for (const control of [program, grade]) control.addEventListener('change', () => planOptions(plan.value, true));
    plan.addEventListener('change', () => plan.setCustomValidity(''));
    year.addEventListener('input', () => year.setCustomValidity(''));
    name.addEventListener('input', () => name.setCustomValidity(''));
    submitButton(shell.fields, fresh ? 'Přidat předmět' : 'Uložit předmět');
    shell.form.addEventListener('submit', event => {
      event.preventDefault();
      name.setCustomValidity(name.value.trim() ? '' : 'Vyplňte název předmětu.'); validateYear(year);
      const linked = state.data.subjects.find(s => s.revision > 0 && plan.value && s.planKey === plan.value && s.id !== subject?.id);
      if (linked) plan.setCustomValidity('Tato karta už patří jinému předmětu. Vyberte jinou nebo přiřazení později.');
      if (!shell.form.reportValidity()) return;
      post({action:'saveSubject', ...(subject ? {id:subject.id} : {}), revision:subject?.revision ?? 0,
        name:name.value.trim(), program:program.value, grade:Number(grade.value), year:year.value.trim(), code:code.value.trim(),
        classes:[...new Set(classes.value.split(/[,;\n]+/).map(s => s.trim()).filter(Boolean))],
        responsibleTeacherId:teacher.value || null, planKey:plan.value || null,flags:{seminar:seminar.checked,mvop:mvop.checked}},
      {message:fresh ? 'Předmět byl přidán.' : 'Předmět byl uložen.', focus:data => ['subjects', data.subject?.id || subject?.id]});
    });
    return shell.details;
  }
  function subjectCard(subject) {
    const group = node('tbody', undefined, 'ta-subject-group'); group.tabIndex = -1;group.dataset.subjectId=subject.id;
    subjectCards.set(subject.id, group);
    const row = node('tr', undefined, 'ta-subject-row');
    const detail = node('tr', undefined, 'ta-subject-detail'); detail.hidden = true;
    detail.id = `ta-subject-detail-${++sequence}`;
    const detailCell = node('td'); detailCell.colSpan = 8; detail.append(detailCell);
    const responsible = state.data.teachers.find(t => t.id === subject.responsibleTeacherId);
    const linked = state.data.plans.find(p => p.key === subject.planKey);
    const status = subjectState(subject,responsible);
    const flags=subjectFlags(subject);
    const nameCell = node('th'); nameCell.scope = 'row';
    const name = button(subject.name, () => {
      if(root.querySelector('.ta-subject-group.ta-editing')){notify('Nejdřív uložte nebo zrušte rozpracované přiřazení.',true);return;}
      detail.hidden = !detail.hidden;
      name.setAttribute('aria-expanded', String(!detail.hidden));
      if(!detail.hidden && !detailCell.firstChild){
        const editor=subjectForm(subject);editor.open=true;
        const content=node('div',undefined,'ta-subject-detail-content');
        const teaching=node('section',undefined,'ta-subject-teaching');
        const people=subjectTeachingTeachers(subject,state.data.teachers);
        teaching.append(node('h3',`Vyučující dle rozpisu · ${people.length}`));
        if(!people.length)teaching.append(hint('Vyučující zatím nejsou evidováni. Odpovědnost za plán je samostatná vazba.'));
        for(const person of people){
          const personButton=button(person.name,()=>openTeacherDetail(person.id),'ta-person-link');
          personButton.disabled=!!person.missing;teaching.append(personButton);
        }
        if(people.length)teaching.append(hint('Společný seznam z rozpisu neuvádí rozdělení vyučujících mezi jednotlivé třídy a obory.'));
        const guarantee=node('p',undefined,'ta-teaching-guarantor');
        guarantee.append(node('strong','Odpovědný za plán: '),document.createTextNode(responsible?.name||'Zatím nepřiřazen'));
        teaching.append(guarantee);content.append(teaching,editor);detailCell.append(content);
        editor.addEventListener('input',()=>{detailCell.dataset.dirty='true';});
      }
    }, 'ta-row-link');
    name.dataset.subjectDetails='';name.title=subject.name;
    name.setAttribute('aria-expanded','false');name.setAttribute('aria-controls',detail.id);
    nameCell.append(name,node('small',[subject.code,subject.year,flags.seminar?'Seminář':'',flags.mvop?'MVOP':''].filter(Boolean).join(' · '),'ta-subject-meta'));
    const program = node('td');program.append(node('span',subject.program.toUpperCase(),`ta-badge ta-program-${subject.program}`));
    const grade = node('td', `${subject.grade}.`);
    const teacherCell = node('td'), planCell = node('td');
    const teacherText = node('span', responsible?.name || 'Nepřiřazen', responsible ? '' : 'ta-table-muted');
    let planText;
    if(linked){
      planText=node('a',linked.name,'ta-plan-link');planText.href=`#obor/${linked.program}/plan-${encodeURIComponent(linked.id)}`;planText.title=linked.name;
    } else planText=node('span',subject.planKey?'Karta není dostupná':'Nepřiřazena','ta-table-muted');
    teacherCell.append(teacherText);planCell.append(planText);
    const topicsCell=node('td'),topics=linked?.topicStatus||topicStatusForPlan(null);
    const topicsBadge=node('span',undefined,`ta-topic-status ta-topics-${topics.key}`);
    topicsBadge.title=topics.description;topicsBadge.setAttribute('aria-label',`Témata: ${topics.label}. ${topics.description}`);
    const light=node('span',undefined,'ta-topic-light');light.setAttribute('aria-hidden','true');
    topicsBadge.append(light,document.createTextNode(topics.label));topicsCell.append(topicsBadge);
    const stateCell = node('td');
    const badge=node('span',status.label,`ta-subject-state ta-state-${status.key}`);stateCell.append(badge);
    const actions = node('td'), actionsField=node('fieldset',undefined,'ta-row-actions');
    const edit = button('Přiřazení',startEdit,'ta-button ta-secondary');
    edit.setAttribute('aria-label',`Upravit přiřazení: ${subject.name} · ${subject.program.toUpperCase()} · ${subject.grade}. ročník`);
    const save = button('Uložit', () => {
      if(!teacherSelect.reportValidity()||!planSelect.reportValidity())return;
      const selected=choices.find(p=>p.key===planSelect.value);
      if(planSelect.value&&(!selected||selected.claimedBy)){planSelect.setCustomValidity('Vyberte odpovídající kartu, kterou nemá přiřazený jiný předmět.');planSelect.reportValidity();return;}
      post(subjectAssignmentPayload(subject,teacherSelect.value,planSelect.value),{message:'Přiřazení bylo uloženo.',focus:()=>['subjects',subject.id]});
    });
    const cancel=button('Zrušit',cancelEdit,'ta-button ta-secondary');
    save.hidden=true;cancel.hidden=true;save.disabled=true;
    actionsField.append(edit,save,cancel);actions.append(actionsField);
    let teacherSelect,planSelect,teacherFields,planFields,choices;
    function updateDirty(){
      const dirty=teacherSelect.value!==(subject.responsibleTeacherId||'')||planSelect.value!==(subject.planKey||'');
      save.disabled=!dirty;badge.textContent=dirty?'Neuloženo':status.label;
      badge.className=dirty?'ta-subject-state ta-state-dirty':`ta-subject-state ta-state-${status.key}`;
    }
    function startEdit(){
      if(state.busy||state.stale||posting)return;
      const other=root.querySelector('.ta-subject-group.ta-editing');
      if(other&&other!==group){notify('Nejdřív uložte nebo zrušte aktuální přiřazení.',true);focusCard('subjects',other.dataset.subjectId);return;}
      if(detailCell.dataset.dirty==='true'){notify('Nejdřív uložte rozpracované údaje předmětu v detailu.',true);return;}
      detail.hidden=true;name.setAttribute('aria-expanded','false');
      if(!teacherFields){
        teacherFields=node('fieldset',undefined,'ta-inline-fields');planFields=node('fieldset',undefined,'ta-inline-fields');
        teacherSelect=node('select');teacherSelect.setAttribute('aria-label',`Odpovědný učitel: ${subject.name} · ${subject.program.toUpperCase()} · ${subject.grade}. ročník`);
        option(teacherSelect,'','Bez odpovědného učitele');
        const candidates=new Set(subject.candidateTeacherIds||[]);
        for(const t of [...state.data.teachers].sort((a,b)=>Number(candidates.has(b.id))-Number(candidates.has(a.id))||collator.compare(a.name,b.name)))option(teacherSelect,t.id,`${t.name}${candidates.has(t.id)?' · doporučeno':''}${!t.email?' · bez e-mailu':''}`,t.active===false&&t.id!==subject.responsibleTeacherId);
        if(subject.responsibleTeacherId&&!state.data.teachers.some(t=>t.id===subject.responsibleTeacherId))option(teacherSelect,subject.responsibleTeacherId,'Aktuální učitel (kontakt není dostupný)');
        planSelect=node('select');planSelect.setAttribute('aria-label',`Karta plánu: ${subject.name} · ${subject.program.toUpperCase()} · ${subject.grade}. ročník`);
        option(planSelect,'','Bez propojené karty');choices=subjectPlanOptions(subject,state.data.subjects,state.data.plans);
        for(const p of choices)option(planSelect,p.key,`${p.name}${p.claimedBy?' · již přiřazena: '+p.claimedBy:''}`,!!p.claimedBy);
        if(subject.planKey&&!choices.some(p=>p.key===subject.planKey))option(planSelect,subject.planKey,'Aktuální karta neodpovídá předmětu',true);
        teacherFields.append(teacherSelect);planFields.append(planSelect);teacherCell.append(teacherFields);planCell.append(planFields);
        for(const control of [teacherSelect,planSelect])control.addEventListener('change',()=>{planSelect.setCustomValidity('');updateDirty();});
      }
      teacherSelect.value=subject.responsibleTeacherId||'';planSelect.value=subject.planKey||'';
      teacherFields.hidden=false;planFields.hidden=false;teacherText.hidden=true;planText.hidden=true;
      edit.hidden=true;save.hidden=false;cancel.hidden=false;group.classList.add('ta-editing');updateDirty();teacherSelect.focus();
    }
    function cancelEdit(){
      teacherFields.hidden=true;planFields.hidden=true;teacherText.hidden=false;planText.hidden=false;
      edit.hidden=false;save.hidden=true;cancel.hidden=true;group.classList.remove('ta-editing');
      badge.textContent=status.label;badge.className=`ta-subject-state ta-state-${status.key}`;edit.focus();
    }
    row.append(nameCell,program,grade,teacherCell,planCell,topicsCell,stateCell,actions);group.append(row,detail);
    searchable.push({tab:'subjects',element:group,subject,topicsKey:topics.key,statuses:[!subject.responsibleTeacherId&&'missing-teacher',!subject.planKey&&'missing-plan',status.key].filter(Boolean),text:fold([subject.name,subject.program,subject.grade,subject.year,subject.code,...(subject.classes||[]),responsible?.name,linked?.name,...subjectTeachingTeachers(subject,state.data.teachers).map(t=>t.name)].join(' '))});
    return group;
  }
  function listPanel(key, title, create) {
    const panel = node('section', undefined, 'ta-panel');
    panel.id = `ta-panel-${key}-${++sequence}`;
    panels.set(key, panel); tabButtons.get(key).setAttribute('aria-controls', panel.id);
    const top = node('div', undefined, 'ta-section-heading');
    const label = node('p', '', 'ta-result-count'); label.setAttribute('role', 'status');
    top.append(node('h2', title), label); resultLabels.set(key, label);
    const grid = node('div', undefined, 'ta-card-grid');
    const empty = node('div', undefined, 'ta-empty'); empty.dataset.empty = '';
    empty.append(node('h3', 'Žádné odpovídající záznamy'), hint('Zkuste jiné hledání nebo přidejte nový záznam.'));
    if (key === 'teachers' || key === 'subjects') {
      const wrapper = node('div', undefined, 'ta-table-scroll');
      wrapper.tabIndex = 0;
      wrapper.setAttribute('role', 'region'); wrapper.setAttribute('aria-label', key === 'teachers' ? 'Stavová tabulka učitelů' : 'Stavová tabulka předmětů');
      const table = node('table', undefined, key === 'teachers' ? 'ta-teacher-table' : 'ta-subject-table');
      table.append(node('caption', key === 'teachers' ? 'Kontakty, předměty, účty a pozvánky učitelů' : 'Předměty, obory, ročníky, odpovědní učitelé a propojené plány', 'ta-sr-only'));
      const head = node('thead'), row = node('tr');
      for (const title of (key === 'teachers' ? ['Učitel', 'Školní e-mail', 'Výuka / garance', 'Účet', 'Pozvánka', 'Akce'] : ['Předmět', 'Obor', 'Ročník', 'Odpovědný učitel', 'Karta plánu', 'Témata', 'Stav', 'Akce'])) {
        const cell = node('th', title); cell.scope = 'col'; row.append(cell);
      }
      head.append(row); table.append(head); wrapper.append(table);
      top.append(create);
      if(key==='subjects'){const sync=button('Doplnit karty',()=>post({action:'syncSubjectCards'},{message:'Karty byly propojeny.'}),'ta-button ta-secondary');sync.title='Založit prázdné karty pro dosud nepropojené předměty';top.append(sync);}
      panel.append(top, wrapper, empty); content.append(panel);
      return table;
    }
    panel.append(create, top, grid, empty);
    content.append(panel);
    return grid;
  }
  function previewMatches() {
    return !!state.preview && state.preview.csv === state.csv && state.preview.year === importYear?.value.trim();
  }
  function invalidatePreview() {
    state.preview = null;
    previewArea?.replaceChildren(); lock();
  }
  function renderPreview(data) {
    previewArea.replaceChildren();
    const overview = node('div', undefined, 'ta-preview-overview');
    overview.append(node('h3', 'Náhled je připravený'), hint('Zkontrolujte výsledek. Záznamy uložíte až tlačítkem Importovat zkontrolované CSV.'));
    const counts = node('div', undefined, 'ta-preview-counts');
    const matched = Array.isArray(data.matchedPlans) ? data.matchedPlans.length : data.matchedPlans;
    for (const [value, label] of [[data.teacherCount, 'učitelů'], [data.subjectCount, 'předmětů'], [matched, 'propojených karet']]) {
      const item = node('div'); item.append(node('strong', String(value ?? 0)), node('span', label)); counts.append(item);
    }
    overview.append(counts); previewArea.append(overview);
    for (const [title, items, render] of [
      ['Nejednoznačné přiřazení', data.ambiguous || [], item => `${item.name} · ${String(item.program).toUpperCase()} · ${item.grade}. ročník — kandidáti: ${(item.candidates || []).join(', ')}`],
      ['Bez propojené karty', data.unlinked || [], item => `${item.name} · ${String(item.program).toUpperCase()} · ${item.grade}. ročník`],
      ['Upozornění', data.warnings || [], item => typeof item === 'string' ? item : JSON.stringify(item)]
    ]) {
      const section = node('section', undefined, 'ta-preview-section');
      section.append(node('h4', `${title} · ${items.length}`));
      if (items.length) {
        const list = node('ul'); for (const item of items) list.append(node('li', render(item))); section.append(list);
      } else section.append(hint('Bez položek.'));
      previewArea.append(section);
    }
    previewArea.append(hint('Jediný jednoznačný hlavní učitel se doplní automaticky. Při shodě více kandidátů zůstane odpovědnost prázdná. Import neodesílá pozvánky.'));
  }
  function importPanel() {
    const panel = node('section', undefined, 'ta-panel ta-import');
    panel.id = `ta-panel-import-${++sequence}`; panels.set('import', panel); tabButtons.get('import').setAttribute('aria-controls', panel.id);
    panel.append(node('p', '01 / SOUBOR → 02 / NÁHLED → 03 / IMPORT', 'ta-kicker'), node('h2', 'Import školní databáze'),
      hint('CSV propojí učitele a předměty pro vybraný školní rok. Pozvánky posíláte jednotlivě v záložce Učitelé.'));
    const form = node('form'), fields = node('fieldset'), grid = node('div', undefined, 'ta-import-fields');
    fields.append(node('legend', 'Soubor CSV a školní rok', 'ta-sr-only'));
    importFile = field(grid, 'Soubor CSV', {type:'file', accept:'.csv,text/csv'});
    describe(importFile, 'Soubor se čte v tomto prohlížeči. Serveru se odešle až při spuštění náhledu.');
    importYear = field(grid, 'Školní rok importu', {value:schoolYear(), required:true, maxLength:9, placeholder:'2026/2027'});
    const fileStatus = hint('Zatím nebyl vybrán soubor.'); fileStatus.setAttribute('role', 'status');
    previewArea = node('div', undefined, 'ta-preview'); previewArea.setAttribute('aria-live', 'polite');
    fields.append(grid, fileStatus);
    previewButton = submitButton(fields, 'Zobrazit náhled');
    importButton = button('Importovat zkontrolované CSV', () => {
      if (!active() || !previewMatches() || !form.reportValidity()) return;
      post({action:'importCsv', csv:state.preview.csv, year:state.preview.year}, {message:'Import byl dokončen. Pozvánky nebyly odeslány.'});
    });
    const importActions = node('div', undefined, 'ta-import-actions');
    importActions.append(importButton, hint('Tlačítko se zpřístupní po náhledu aktuálního souboru a školního roku.'));
    fields.append(previewArea, importActions); form.append(fields); panel.append(form); content.append(panel);
    importFile.addEventListener('change', async () => {
      const epoch = ++state.fileEpoch, file = importFile.files?.[0];
      state.csv = ''; invalidatePreview();
      if (!file) { fileStatus.textContent = 'Zatím nebyl vybrán soubor.'; return; }
      fileStatus.textContent = 'Čtení souboru…';
      try {
        const csv = await file.text();
        if (!active() || epoch !== state.fileEpoch) return;
        state.csv = csv;
        fileStatus.textContent = `${file.name} · ${new Intl.NumberFormat('cs-CZ').format(file.size)} B${csv.trim() ? ' · připraveno k náhledu' : ' · soubor je prázdný'}`;
        if (!csv.trim()) state.csv = '';
      } catch { if (active() && epoch === state.fileEpoch) fileStatus.textContent = 'Soubor nelze přečíst. Vyberte jej znovu.'; }
      finally { if (active() && epoch === state.fileEpoch) lock(); }
    });
    importYear.addEventListener('input', () => { importYear.setCustomValidity(''); invalidatePreview(); });
    form.addEventListener('submit', event => {
      event.preventDefault(); validateYear(importYear);
      if (!state.csv || !form.reportValidity()) return;
      const snapshot = {csv:state.csv, year:importYear.value.trim()};
      invalidatePreview();
      post({action:'previewImport', ...snapshot}, {preview:true, onSuccess:data => {
        if (![data.teacherCount, data.subjectCount].every(value => Number.isSafeInteger(value) && value >= 0) ||
            ![data.ambiguous, data.unlinked, data.warnings].every(Array.isArray) ||
            !(Array.isArray(data.matchedPlans) || (Number.isSafeInteger(data.matchedPlans) && data.matchedPlans >= 0)) ||
            data.ambiguous.some(item => !item || !Array.isArray(item.candidates)) || data.unlinked.some(item => !item)) {
          throw new Error('Náhled nemá platný formát. Import nebyl zpřístupněn. Zkuste náhled znovu.');
        }
        renderPreview(data); state.preview = {...snapshot, data};
        notify('Náhled je připravený. Zkontrolujte přiřazení a potvrďte import.');
      }});
    });
  }
  function render() {
    content.replaceChildren(); metrics.replaceChildren(); panels.clear();
    searchable = []; resultLabels = new Map(); subjectCards = new Map(); teacherCards = new Map();
    previewButton = null; importButton = null; state.csv = ''; state.preview = null; ++state.fileEpoch;
    const unassigned = state.data.subjects.filter(s => !s.responsibleTeacherId).length;
    for (const [value, label] of [[state.data.teachers.length,'Učitelé v databázi'], [state.data.subjects.length,'Předměty'], [unassigned,'Čeká na přiřazení učitele']]) {
      const metric = node('div', undefined, 'ta-metric'); metric.append(node('strong', String(value)), node('span', label)); metrics.append(metric);
    }
    const teachers = listPanel('teachers', 'Kontakty a přístup', teacherForm());
    for (const teacher of [...state.data.teachers].sort((a,b) => collator.compare(a.name,b.name))) teachers.append(teacherCard(teacher));
    const initialSubject = state.data.subjects.find(s => s.planKey === focusedKey);
    const prefill = !initialSubject && focusedKey ? state.data.plans.find(p => p.key === focusedKey) : undefined;
    const createSubject = subjectForm(null, prefill ? {...prefill, planKey:prefill.key} : undefined);
    const subjects = listPanel('subjects', 'Předměty a odpovědnost', createSubject);
    for (const subject of [...state.data.subjects].sort((a,b) => collator.compare(a.name,b.name))) subjects.append(subjectCard(subject));
    importPanel(); selectTab(state.tab);
    if (focusInitial && focusedKey) {
      focusInitial = false;
      queueMicrotask(() => {
        if (!active()) return;
        if (initialSubject) {
          focusCard('subjects', initialSubject.id);
          subjectCards.get(initialSubject.id)?.querySelector('[data-subject-details]')?.click();
        } else if (prefill) {
          selectTab('subjects'); createSubject.open = true;
          createSubject.querySelector('input')?.focus();
          notify('Karta zatím nemá předmět. Doplňte údaje a potvrďte jeho přidání.');
        } else notify('Karta plánu není v aktuální databázi dostupná.', true);
      });
    }
  }
  async function readData() {
    const data = await request(undefined, controller.signal);
    if (!Array.isArray(data.teachers) || !Array.isArray(data.subjects) || !Array.isArray(data.plans)) throw new Error('Server vrátil neúplnou databázi. Zkuste načíst aktuální stav.');
    if (!active()) return false;
    state.data = data; state.loaded = true; state.stale = false; render(); return true;
  }
  async function load() {
    if (!active() || state.busy) return;
    if (posting) { notify('Dokončuje se předchozí požadavek. Databáze se poté načte automaticky.'); lock(); return; }
    state.busy = true; lock(); notify('Načítání školní databáze…');
    try { if (await readData()) notify('Databáze je aktuální.'); }
    catch (error) {
      if (active()) { state.stale = true; notify(error.message || 'Databázi nelze načíst. Zkuste to znovu.', true); }
    } finally { state.busy = false; lock(); }
  }
  async function post(payload, {preview = false, message = '', onSuccess, focus} = {}) {
    if (!active() || state.busy || state.stale || posting) return;
    state.busy = true; posting = true;
    for (const live of liveSessions) live.lock();
    notify(preview ? 'Připravuji náhled CSV…' : payload.action === 'inviteTeacher' ? 'Odesílání pozvánky…' : 'Ukládání změn…');
    let committed = false;
    try {
      const data = await request(payload);
      committed = !preview;
      if (!active()) return;
      if (preview) { onSuccess?.(data); return; }
      let success = typeof data.message === 'string' ? data.message : message;
      if(data.publicationWarning)success+=' '+data.publicationWarning;
      if (payload.action === 'importCsv') {
        const counts = [['teacherCount','učitelů'], ['subjectCount','předmětů']]
          .filter(([key]) => Number.isSafeInteger(data[key]) && data[key] >= 0)
          .map(([key, title]) => `${data[key]} ${title}`);
        if (counts.length) success += ` (${counts.join(', ')})`;
      }
      notify(success + ' Načítání aktuálního stavu…');
      if (await readData()) {
        notify(success);
        const target = focus?.(data);
        if (target?.[1]) focusCard(...target);
      }
    } catch (error) {
      if (!active()) return;
      // The provider may fail after the server has advanced the teacher revision.
      if (payload.action === 'inviteTeacher' && !committed) {
        state.stale = true;
        try {
          if (await readData()) {
            notify(error.message || 'Pozvánku se nepodařilo odeslat.', true);
            focusCard('teachers', payload.id);
          }
        } catch {
          notify(`${error.message || 'Pozvánku se nepodařilo odeslat.'} Aktuální stav nelze načíst. Před dalším pokusem použijte „Načíst aktuální stav“.`, true);
        }
        return;
      }
      if ([401,403].includes(error.status) || (!preview && (committed || !error.status || error.status === 409 || error.status >= 500))) state.stale = true;
      notify(committed ? 'Změna byla provedena, ale aktuální stav se nepodařilo načíst. Před další úpravou použijte „Načíst aktuální stav“.' : error.message || 'Požadavek se nepodařilo dokončit. Načtěte aktuální stav.', true);
    } finally {
      state.busy = false; posting = false;
      for (const live of liveSessions) { live.lock(); live.resume(); }
    }
  }
  selectTab(state.tab);
  await load();
}
