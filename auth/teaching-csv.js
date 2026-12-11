import {createHash} from 'node:crypto';

// Server-only, in-memory parser. No roster fixtures, I/O, network calls or writes.
export const TEACHING_CSV_HEADERS = Object.freeze([
  'Předmět', 'Ročník', 'Kód v Bakalářích', 'Oblast', 'Třídy',
  'Učitelé a přímé vyučovací hodiny týdně', 'Hlavní učitel',
]);
const OPTIONAL_HEADERS = ['Hodiny hlavního učitele týdně', 'Shoda na prvním místě', 'Samostudium týdně (nezapočítáno)'];
const MAX_BYTES = 256 * 1024, MAX_ROWS = 500, MAX_FIELD = 4096;
const limits = [200, 8, 40, 40, 1024, MAX_FIELD, MAX_FIELD];
const clean = value => value.normalize('NFC').trim().replace(/\s+/gu, ' ');
const teacherName = value => clean(value).toLowerCase();
const hash = value => createHash('sha256').update(value).digest('hex').slice(0, 24);
const keyForTeacher = name => 't_' + hash(teacherName(name));
const error = (message, row) => { throw new Error(`CSV${row ? `, řádek ${row}` : ''}: ${message}`); };
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;

// Strict RFC-style quoted fields with semicolons. Closing quotes may be followed
// by horizontal whitespace; embedded newlines/semicolons and doubled quotes work.
function csvRows(csv) {
  const rows = []; let row = [], field = '', mode = 'start', touched = false;
  const append = char => { field += char; if (field.length > MAX_FIELD) error('Příliš dlouhé pole.', rows.length + 1); };
  const finishField = () => {
    row.push(field); field = ''; mode = 'start';
    if (row.length > 32) error('Příliš mnoho sloupců.', rows.length + 1);
  };
  const finishRow = () => {
    finishField();
    if (row.some(value => value.trim() !== '')) rows.push(row);
    if (rows.length > MAX_ROWS + 1) error('Nejvýše 500 datových řádků.');
    row = []; touched = false;
  };
  for (let i = csv.charCodeAt(0) === 0xfeff ? 1 : 0; i < csv.length; i++) {
    const char = csv[i]; touched = true;
    if (mode === 'quoted') {
      if (char === '"') {
        if (csv[i + 1] === '"') { append('"'); i++; } else mode = 'closed';
      } else if (char === '\r') { append('\n'); if (csv[i + 1] === '\n') i++; }
      else append(char);
      continue;
    }
    if (char === ';') { finishField(); continue; }
    if (char === '\r' || char === '\n') { finishRow(); if (char === '\r' && csv[i + 1] === '\n') i++; continue; }
    if (mode === 'closed') {
      if (char !== ' ' && char !== '\t') error('Za uvozovkou smí být pouze oddělovač.', rows.length + 1);
      continue;
    }
    if (char === '"') {
      if (mode !== 'start') error('Uvozovka uvnitř neuzavřeného pole.', rows.length + 1);
      mode = 'quoted';
    } else { append(char); mode = 'plain'; }
  }
  if (mode === 'quoted') error('Neukončené uvozovky.', rows.length + 1);
  if (touched || row.length || field) finishRow();
  return rows;
}

/**
 * Seven exact required Czech headers; the three informational export columns
 * are optional. Header order is free, but duplicate/unknown headers are rejected.
 * Keys: t_ + SHA256(NFC/lowercase/whitespace-normalized name)[0:24];
 * s_ + SHA256(JSON.stringify([year, program, grade, normalized code, normalized name]))[0:24].
 * Warnings are Czech strings with row/subject context, never teacher names.
 */
export function parseTeachingCsv(csv, {year = '2026/2027'} = {}) {
  if (typeof csv !== 'string') error('Očekáván text.');
  if (Buffer.byteLength(csv, 'utf8') > MAX_BYTES) error('Soubor přesahuje 256 KiB.');
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(csv)) error('Nepovolené řídicí znaky.');
  if (typeof year !== 'string' || !/^\d{4}\/\d{4}$/.test(year) || Number(year.slice(5)) !== Number(year.slice(0, 4)) + 1) error('Neplatný školní rok.');
  const rows = csvRows(csv), headers = rows.shift();
  const allowed = new Set([...TEACHING_CSV_HEADERS, ...OPTIONAL_HEADERS]);
  if (!headers || new Set(headers).size !== headers.length || headers.some(h => !allowed.has(h)) ||
      TEACHING_CSV_HEADERS.some(h => !headers.includes(h))) error('Chybí přesné povinné české hlavičky nebo se sloupce opakují či nejsou podporované.');
  const teachers = new Map(), subjects = new Map(), warnings = [];
  function teacherList(value, row) {
    if (!value.trim()) return [];
    const result = [];
    const names = value.split(';');
    if (names.length > 100) error('Příliš mnoho učitelů v poli.', row);
    for (const raw of names) {
      const name = clean(raw.replace(/\s*\(\d+(?:[.,]\d+)?\)\s*$/u, ''));
      if (!name || name.length > 160) error('Neplatné nebo příliš dlouhé jméno učitele.', row);
      const key = keyForTeacher(name);
      // Canonical casing for a key is independent of CSV row order.
      if (!teachers.has(key) || compare(name, teachers.get(key).name) < 0) teachers.set(key, {key, name});
      result.push(key);
    }
    return [...new Set(result)].sort(compare);
  }
  for (const [index, values] of rows.entries()) {
    const rowNumber = index + 2;
    if (values.length !== headers.length) error('Počet polí neodpovídá hlavičkám.', rowNumber);
    const row = Object.fromEntries(headers.map((h, i) => [h, values[i]]));
    for (const [i, h] of TEACHING_CSV_HEADERS.entries()) if (row[h].length > limits[i]) error('Příliš dlouhé pole.', rowNumber);
    for (const h of OPTIONAL_HEADERS.slice(0, 2)) if ((row[h] || '').length > 128) error('Příliš dlouhé informační pole.', rowNumber);
    const name = clean(row['Předmět']), code = clean(row['Kód v Bakalářích']), area = clean(row['Oblast']);
    if (!['IT', 'Příbuzný'].includes(area)) { warnings.push(`Řádek ${rowNumber}: oblast mimo IT a Příbuzný byla vynechána.`); continue; }
    if (!name || !code || !/^[1-4]$/.test(row['Ročník'].trim())) error('Chybí předmět, kód nebo ročník 1–4.', rowNumber);
    const grade = Number(row['Ročník'].trim()), groups = new Map();
    const classes = row['Třídy'].split(/[,;\n]/u).map(clean).filter(Boolean);
    if (!classes.length) error('Chybí třídy.', rowNumber);
    for (const value of new Set(classes)) {
      const match = /^([1-4])\.\s*(GA|GB|GC|GD|K|A|B|C)$/i.exec(value);
      if (!match) { warnings.push(`Řádek ${rowNumber}: nerozpoznaná třída; nebyl odhadnut obor.`); continue; }
      if (Number(match[1]) !== grade) { warnings.push(`Řádek ${rowNumber}: třída neodpovídá ročníku a byla vynechána.`); continue; }
      const suffix = match[2].toUpperCase(), program = suffix.startsWith('G') ? 'gym' : suffix === 'K' ? 'kb' : 'it';
      if (!groups.has(program)) groups.set(program, new Set());
      groups.get(program).add(`${grade}.${suffix}`);
    }
    if (!groups.size) { warnings.push(`Řádek ${rowNumber}: žádná podporovaná třída, předmět nebyl importován.`); continue; }
    const candidates = teacherList(row['Učitelé a přímé vyučovací hodiny týdně'], rowNumber);
    const main = teacherList(row['Hlavní učitel'], rowNumber);
    for (const [program, classSet] of groups) {
      const key = 's_' + hash(JSON.stringify([year, program, grade, clean(code).toLowerCase(), teacherName(name)]));
      let subject = subjects.get(key);
      if (!subject) {
        subject = {key, name, code, program, grade, year, classes: new Set(), candidateTeacherKeys: new Set(), teachingTeacherKeys: new Set(), main: new Set(), missingMain: false};
        subjects.set(key, subject);
      } else warnings.push(`Řádek ${rowNumber}: opakovaný předmět ${key}; třídy a kandidáti byli sloučeni.`);
      for (const value of classSet) subject.classes.add(value);
      // A main teacher may legitimately be absent from the direct-hours list.
      for (const teacher of [...candidates, ...main]) subject.candidateTeacherKeys.add(teacher);
      for (const teacher of candidates) subject.teachingTeacherKeys.add(teacher);
      for (const teacher of main) subject.main.add(teacher);
      if (main.length !== 1) subject.missingMain = true;
    }
  }
  const output = [...subjects.values()].map(({main, missingMain, ...subject}) => {
    const responsibleTeacherKey = !missingMain && main.size === 1 ? [...main][0] : null;
    if (responsibleTeacherKey === null) warnings.push(`Předmět ${subject.key} (${subject.program}, ${subject.grade}. ročník): nejednoznačný nebo chybějící hlavní učitel (${main.size} kandidátů); odpovědnost nebyla přiřazena.`);
    return {...subject, classes: [...subject.classes].sort(compare), candidateTeacherKeys: [...subject.candidateTeacherKeys].sort(compare), teachingTeacherKeys: [...subject.teachingTeacherKeys].sort(compare), responsibleTeacherKey};
  }).sort((a, b) => compare(a.key, b.key));
  return {teachers: [...teachers.values()].sort((a, b) => compare(a.key, b.key)), subjects: output, warnings};
}

function normalizedPlanName(value) {
  return clean(value).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/^vopm(?:\s*[-–—:]\s*|\s+)/u, '')
    .replace(/\s+(?:ii|i)\.?$/u, '').replace(/\s+/gu, ' ').trim();
}
const isVopm = value => /^vopm(?:\s|[-–—:])/iu.test(clean(value));

/**
 * Returns Map<subject.key, planKey>, planKey = program + '_' + record.plan.id.
 * Only mutual unique suggestions are included; callers must approve persistence.
 * Names normalize accents/case/spacing, a VOPM prefix and trailing Roman I/II.
 * No fuzzy synonyms, seminar suffix removal or classes-to-teachers inference.
 * Generic cards prefer a VOPM subject over other otherwise identical names.
 */
export function matchTeachingPlans(subjects, records) {
  if (!Array.isArray(subjects) || !Array.isArray(records)) throw new TypeError('Očekávány seznamy předmětů a plánů.');
  const proposals = new Map(), subjectUse = new Map();
  const duplicateKeys = new Set(), seen = new Set();
  for (const s of subjects) { if (seen.has(s?.key)) duplicateKeys.add(s?.key); seen.add(s?.key); }
  for (const record of records) {
    const p = record?.plan;
    if (!p || !['it', 'kb', 'gym'].includes(record.program) || !Number.isInteger(p.grade) || p.grade < 1 || p.grade > 4 ||
        typeof p.name !== 'string' || !p.name.trim() || !['string', 'number'].includes(typeof p.id) || !/^[\w-]{1,128}$/.test(String(p.id))) continue;
    const name = normalizedPlanName(p.name), planKey = `${record.program}_${p.id}`;
    let candidates = subjects.filter(s => s && !duplicateKeys.has(s.key) && typeof s.key === 'string' && typeof s.name === 'string' &&
      s.program === record.program && s.grade === p.grade && normalizedPlanName(s.name) === name);
    if (isVopm(p.name)) candidates = candidates.filter(s => isVopm(s.name));
    else if (candidates.some(s => isVopm(s.name))) candidates = candidates.filter(s => isVopm(s.name));
    if (!proposals.has(planKey)) proposals.set(planKey, new Set());
    for (const s of candidates) proposals.get(planKey).add(s.key);
  }
  for (const [planKey, candidates] of proposals) {
    // Count all alternatives, including ambiguous cards, to avoid picking the
    // apparently unique half of a many-to-many match.
    for (const key of candidates) {
      if (!subjectUse.has(key)) subjectUse.set(key, new Set());
      subjectUse.get(key).add(planKey);
    }
  }
  const matches = new Map();
  for (const [planKey, candidates] of proposals) {
    if (candidates.size !== 1) continue;
    const key = [...candidates][0];
    if (subjectUse.get(key).size === 1) matches.set(key, planKey);
  }
  return matches;
}
