const mounts = new WeakMap();

function node(doc, tag, text, className) {
  const element = doc.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function ensureStyles(doc) {
  if (doc.head.querySelector('link[href="/auth/plan-subject.css"]')) return;
  const link = node(doc, 'link');
  link.rel = 'stylesheet';
  link.href = '/auth/plan-subject.css';
  doc.head.append(link);
}

// The admin option controls presentation only; /api/teachers enforces authorization.
export function mountPlanSubject(view, record, {admin = false, onChange = () => {}} = {}) {
  mounts.get(view)?.();
  let info = record?.subjectInfo;
  const heading = view.querySelector('.heading');
  if (!info || !heading) return;
  // Never put metadata controls inside the plan's submit/input event boundary.
  if (heading.closest('form')) throw new Error('Subject metadata requires a heading outside a form.');

  const doc = view.ownerDocument, win = doc.defaultView;
  ensureStyles(doc);
  const route = win.location.href;
  const root = node(doc, 'section', undefined, 'plan-subject');
  root.setAttribute('aria-label', 'Předmět v evidenci');
  const metadata = node(doc, 'div', undefined, 'plan-subject-metadata');
  const teacher = node(doc, 'p');
  teacher.append(node(doc, 'span', 'Odpovědný učitel', 'plan-subject-label'),
    node(doc, 'span', info.responsibleTeacherName || 'Zatím nepřiřazen'));
  metadata.append(teacher);
  if (info.name && info.name !== record.plan?.name) {
    const name = node(doc, 'small');
    name.append(node(doc, 'span', 'Předmět v evidenci', 'plan-subject-label'), node(doc, 'span', info.name));
    metadata.append(name);
  }
  root.append(metadata);
  heading.after(root);

  let disposed = false, busy = false, reloadRequired = false;
  const active = () => !disposed && root.isConnected && view.contains(root) &&
    heading.nextElementSibling === root && win.location.href === route && mounts.get(view) === dispose;
  function dispose() {
    if (disposed) return;
    disposed = true;
    observer.disconnect();
    win.removeEventListener('hashchange', navigate);
    win.removeEventListener('popstate', navigate);
    win.removeEventListener('pagehide', dispose);
    root.remove();
    if (mounts.get(view) === dispose) mounts.delete(view);
  }
  const navigate = () => { if (win.location.href !== route) dispose(); };
  const observer = new win.MutationObserver(() => { if (!active()) dispose(); });
  mounts.set(view, dispose);
  observer.observe(doc.documentElement, {childList: true, subtree: true});
  win.addEventListener('hashchange', navigate);
  win.addEventListener('popstate', navigate);
  win.addEventListener('pagehide', dispose);

  const flags = node(doc, 'div', undefined, 'plan-subject-flags');
  flags.setAttribute('role', 'group');
  flags.setAttribute('aria-label', 'Typ předmětu');
  root.append(flags);
  if (!admin) {
    for (const [key, label] of [['seminar', 'Seminář'], ['mvop', 'MVOP']]) {
      const enabled = info.flags?.[key] === true;
      const chip = node(doc, 'span', label, `plan-subject-chip${enabled ? ' is-active' : ''}`);
      chip.setAttribute('aria-label', `${label}: ${enabled ? 'ano' : 'ne'}`);
      chip.append(node(doc, 'span', enabled ? ' · ano' : ' · ne', 'plan-subject-chip-value'));
      flags.append(chip);
    }
    return dispose;
  }

  const inputs = {};
  for (const [key, label] of [['seminar', 'Seminář'], ['mvop', 'MVOP']]) {
    const wrapper = node(doc, 'label', undefined, 'plan-subject-option');
    const input = node(doc, 'input');
    input.type = 'checkbox';
    input.checked = info.flags?.[key] === true;
    wrapper.append(input, node(doc, 'span', label));
    flags.append(wrapper);
    inputs[key] = input;
    input.addEventListener('change', () => {
      if (!active() || busy || reloadRequired) return;
      status.textContent = '';
      updateControls();
    });
  }
  const save = node(doc, 'button', 'Uložit typ předmětu', 'plan-subject-save');
  save.type = 'button';
  const status = node(doc, 'p', '', 'plan-subject-status');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  status.setAttribute('aria-atomic', 'true');
  flags.append(save);
  root.append(status);
  const dirty = () => Object.keys(inputs).some(key => inputs[key].checked !== (info.flags?.[key] === true));
  function updateControls() {
    for (const input of Object.values(inputs)) input.disabled = busy || reloadRequired;
    save.disabled = busy || reloadRequired || !dirty();
    root.setAttribute('aria-busy', String(busy));
  }
  updateControls();

  save.addEventListener('click', async () => {
    if (!active() || busy || reloadRequired || !dirty()) return;
    const previousInfo = info;
    const payload = {action: 'setSubjectFlags', id: info.id, revision: info.revision,
      seminar: inputs.seminar.checked, mvop: inputs.mvop.checked};
    busy = true;
    status.textContent = 'Ukládání…';
    updateControls();
    let newInfo;
    try {
      const response = await win.fetch('/api/teachers', {
        method: 'POST', credentials: 'same-origin', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(payload)
      });
      if (!active() || record.subjectInfo !== previousInfo) return;
      if (!response.ok) {
        reloadRequired = response.status === 403 || response.status === 409;
        // Use fixed messages, never server HTML, private details, or an unconfirmed revision.
        status.textContent = response.status === 403
          ? 'K úpravě typu předmětu nemáte oprávnění. Načtěte stránku znovu.'
          : response.status === 409
            ? 'Předmět se mezitím změnil. Před další úpravou načtěte stránku znovu.'
            : 'Typ předmětu se nepodařilo uložit. Načtěte stránku znovu.';
        return;
      }
      const data = await response.json();
      if (!active() || record.subjectInfo !== previousInfo) return;
      if (typeof data?.flags?.seminar !== 'boolean' || typeof data?.flags?.mvop !== 'boolean' ||
          !Number.isSafeInteger(data.revision) || data.revision < 0) throw new Error('Invalid response');
      newInfo = {...info, flags: {...info.flags, seminar: data.flags.seminar, mvop: data.flags.mvop}, revision: data.revision};
      record.subjectInfo = info = newInfo;
      inputs.seminar.checked = info.flags.seminar;
      inputs.mvop.checked = info.flags.mvop;
      status.textContent = 'Typ předmětu byl uložen.';
    } catch {
      if (!active() || record.subjectInfo !== previousInfo) return;
      reloadRequired = true;
      status.textContent = 'Uložení se nepodařilo potvrdit. Před další úpravou načtěte stránku znovu.';
    } finally {
      if (active()) {
        busy = false;
        updateControls();
      }
    }
    if (newInfo && active()) onChange(newInfo);
  });
  return dispose;
}
