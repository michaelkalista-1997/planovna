import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {parseTeachingCsv, matchTeachingPlans, TEACHING_CSV_HEADERS} from './teaching-csv.js';

// Synthetic fixtures only. Never read or snapshot the private teacher roster.
const quote = value => '"' + String(value).replaceAll('"', '""') + '"';
function row(overrides = {}) {
  return {'Předmět': 'Programování', 'Ročník': '1', 'Kód v Bakalářích': 'PRG', 'Oblast': 'IT', 'Třídy': '1.A',
    'Učitelé a přímé vyučovací hodiny týdně': 'Alena Testová (2); Boris Fiktivní (1)', 'Hlavní učitel': 'Alena Testová', ...overrides};
}
function csv(rows = [row()], headers = TEACHING_CSV_HEADERS, newline = '\n') {
  return [headers.map(quote).join(';'), ...rows.map(r => headers.map(h => quote(r[h] ?? '')).join(';'))].join(newline);
}
const sha = value => createHash('sha256').update(value).digest('hex').slice(0, 24);
const teacherKey = name => 't_' + sha(name);
const plan = (id, name, grade = 1, program = 'it') => ({program, revision: 1, plan: {id, name, grade, year: '2026/2027'}});
const subject = (key, name, grade = 1, program = 'it') => ({key, name, grade, program});

test('BOM, CRLF, escaped quotes, embedded semicolons and newlines are parsed without evaluating text', () => {
  const result = parseTeachingCsv('\ufeff' + csv([row({'Předmět': 'Kurz; "Vývoj"\r\nprojektu'})], TEACHING_CSV_HEADERS, '\r\n') + '\r\n');
  assert.equal(result.subjects[0].name, 'Kurz; "Vývoj" projektu');
  assert.equal(result.subjects[0].program, 'it');
  assert.equal(result.teachers.length, 2);
  assert.equal(result.subjects[0].responsibleTeacherKey, teacherKey('alena testová'));
  assert.deepEqual(result.warnings, []);
  assert.equal(parseTeachingCsv(csv([row({'Předmět': '=1+1'})])).subjects[0].name, '=1+1');
});
test('exact required Czech headers in any order, with optional informational export columns', () => {
  const required = [...TEACHING_CSV_HEADERS].reverse();
  const optional = ['Hodiny hlavního učitele týdně', 'Shoda na prvním místě', 'Samostudium týdně (nezapočítáno)'];
  assert.equal(parseTeachingCsv(csv([row()], [...required, ...optional])).subjects.length, 1);
  assert.equal(parseTeachingCsv(csv([], required)).subjects.length, 0);
  for (const headers of [required.slice(1), [...required, required[0]], required.map(h => h === 'Ročník' ? 'Rocnik' : h), [...required, 'Neznámý sloupec']])
    assert.throws(() => parseTeachingCsv(csv([row()], headers)), /hlavičky|sloupce/u);
  assert.throws(() => parseTeachingCsv(''), /hlavičky/u);
});
test('strict malformed CSV rejection and field counts; blank lines and horizontal whitespace after closing quotes accepted', () => {
  const header = TEACHING_CSV_HEADERS.map(quote).join(';');
  for (const body of ['"neuzavřeno', 'název"pole;1;X;IT;1.A;x;x', '"název"špatně;1;X;IT;1.A;x;x', 'málo;polí', ';'.repeat(33)])
    assert.throws(() => parseTeachingCsv(header + '\n' + body));
  const valid = csv().replace('"Programování";', '"Programování" \t;');
  assert.equal(parseTeachingCsv('\n' + valid + '\n\n').subjects.length, 1);
  assert.throws(() => parseTeachingCsv(csv().replace('Programování', 'Program\u0000ování')), /řídicí/u);
});
test('256 KiB UTF-8 bytes, 500 logical rows, field lengths and school year are bounded', () => {
  assert.throws(() => parseTeachingCsv('ž'.repeat(131073)), /256 KiB/u);
  assert.throws(() => parseTeachingCsv(csv(Array.from({length: 501}, () => row()))), /500/u);
  assert.equal(parseTeachingCsv(csv(Array.from({length: 500}, () => row()))).subjects.length, 1);
  for (const patch of [{'Předmět': 'x'.repeat(201)}, {'Kód v Bakalářích': 'x'.repeat(41)}, {'Třídy': 'x'.repeat(1025)},
    {'Hlavní učitel': 'x'.repeat(4097)}, {'Hlavní učitel': 'x'.repeat(161)}, {'Učitelé a přímé vyučovací hodiny týdně': Array(101).fill('Test (1)').join(';')}])
    assert.throws(() => parseTeachingCsv(csv([row(patch)])));
  for (const year of ['2026-27', '2026/2028', '', null]) assert.throws(() => parseTeachingCsv(csv(), {year}), /rok/u);
  assert.equal(parseTeachingCsv(csv(), {year: '2027/2028'}).subjects[0].year, '2027/2028');
});
test('all supported classes split each row per program and filter classes without inferring teachers', () => {
  const result = parseTeachingCsv(csv([row({'Třídy': '1.A, 1.B, 1.C, 1.K, 1.GA, 1.GB, 1.GC, 1.GD'})]));
  assert.equal(result.subjects.length, 3);
  const byProgram = Object.fromEntries(result.subjects.map(s => [s.program, s]));
  assert.deepEqual(byProgram.it.classes, ['1.A', '1.B', '1.C']);
  assert.deepEqual(byProgram.kb.classes, ['1.K']);
  assert.deepEqual(byProgram.gym.classes, ['1.GA', '1.GB', '1.GC', '1.GD']);
  for (const s of result.subjects) {
    assert.deepEqual(s.candidateTeacherKeys, byProgram.it.candidateTeacherKeys);
    assert.equal(s.responsibleTeacherKey, teacherKey('alena testová'));
  }
  assert.equal(new Set(result.subjects.map(s => s.key)).size, 3);
});
test('IT and Příbuzný are both included; unknown classes and grade mismatches are warned, never guessed', () => {
  const result = parseTeachingCsv(csv([row({'Předmět': 'Příbuzný kurz', 'Oblast': 'Příbuzný'}),
    row({'Předmět': 'Jiný kurz', 'Oblast': 'Jiné'}), row({'Třídy': '1.Z, 2.A, 1.K'})]));
  assert.equal(result.subjects.length, 2);
  assert.equal(result.subjects.filter(s => s.program === 'kb').length, 1);
  assert.equal(result.warnings.length, 3);
  assert.ok(result.warnings.every(w => typeof w === 'string'));
  const skipped = parseTeachingCsv(csv([row({'Třídy': '1.Z'})]));
  assert.equal(skipped.subjects.length, 0);
  assert.equal(skipped.teachers.length, 0);
  for (const patch of [{'Ročník': '5'}, {'Ročník': '1x'}, {'Předmět': ''}, {'Kód v Bakalářích': ''}, {'Třídy': ''}])
    assert.throws(() => parseTeachingCsv(csv([row(patch)])));
});
test('teacher keys use normalized names, deduplicate hours and allow main teachers outside direct list', () => {
  const result = parseTeachingCsv(csv([row({'Učitelé a přímé vyučovací hodiny týdně': '  ALENA   Testová (2,5); Alena Testová (1.5)',
    'Hlavní učitel': 'Cyril Ukázkový'})]));
  const s = result.subjects[0];
  assert.equal(result.teachers.length, 2);
  assert.equal(s.responsibleTeacherKey, teacherKey('cyril ukázkový'));
  assert.deepEqual(new Set(s.candidateTeacherKeys), new Set([teacherKey('alena testová'), teacherKey('cyril ukázkový')]));
  assert.equal(result.warnings.length, 0);
  assert.ok(result.teachers.every(t => /^t_[a-f0-9]{24}$/.test(t.key)));
  const decomposed = parseTeachingCsv(csv([row({'Hlavní učitel': 'Alena Testova\u0301'})]));
  assert.equal(decomposed.subjects[0].responsibleTeacherKey, teacherKey('alena testová'));
});
test('main-teacher ties remain null with known candidates, independently per subject/program/grade', () => {
  const result = parseTeachingCsv(csv([row({'Třídy': '1.A,1.K', 'Hlavní učitel': 'Alena Testová; Boris Fiktivní'}),
    row({'Ročník': '2', 'Třídy': '2.A', 'Hlavní učitel': 'Boris Fiktivní'})]));
  const tied = result.subjects.filter(s => s.grade === 1);
  assert.equal(tied.length, 2);
  for (const s of tied) { assert.equal(s.responsibleTeacherKey, null); assert.equal(s.candidateTeacherKeys.length, 2); }
  assert.equal(result.subjects.find(s => s.grade === 2).responsibleTeacherKey, teacherKey('boris fiktivní'));
  assert.equal(result.warnings.length, 2);
  assert.ok(result.warnings.every(w => !/Alena|Boris/u.test(w)));
  const missing = parseTeachingCsv(csv([row({'Hlavní učitel': ''})]));
  assert.equal(missing.subjects[0].responsibleTeacherKey, null);
  assert.equal(missing.subjects[0].candidateTeacherKeys.length, 2);
});
test('stable subject keys include year, program, grade, code and name; repeated rows merge conservatively', () => {
  const base = parseTeachingCsv(csv()).subjects[0];
  assert.equal(base.key, 's_' + sha(JSON.stringify(['2026/2027', 'it', 1, 'prg', 'programování'])));
  for (const patch of [{'Kód v Bakalářích': 'PRG2'}, {'Předmět': 'Jiný kurz'}, {'Třídy': '1.K'}, {'Ročník': '2', 'Třídy': '2.A'}])
    assert.notEqual(parseTeachingCsv(csv([row(patch)])).subjects[0].key, base.key);
  assert.notEqual(parseTeachingCsv(csv(), {year: '2027/2028'}).subjects[0].key, base.key);
  const a = row({'Třídy': '1.A'}), b = row({'Třídy': '1.B', 'Hlavní učitel': 'Boris Fiktivní'});
  const forward = parseTeachingCsv(csv([a, b])), reverse = parseTeachingCsv(csv([b, a]));
  assert.deepEqual(forward.subjects, reverse.subjects);
  assert.deepEqual(forward.teachers, reverse.teachers);
  assert.deepEqual(forward.subjects[0].classes, ['1.A', '1.B']);
  assert.equal(forward.subjects[0].responsibleTeacherKey, null);
  assert.equal(forward.warnings.length, 2);
  const missingDuplicate = parseTeachingCsv(csv([a, row({'Hlavní učitel': ''})]));
  assert.equal(missingDuplicate.subjects[0].responsibleTeacherKey, null);
});
test('matching returns Map subject key to actual program_id; program and grade are mandatory', () => {
  const subjects = [subject('s_a', 'Programování'), subject('s_b', 'Programování', 2), subject('s_c', 'Programování', 1, 'kb')];
  const records = [plan(0, 'Programování I.'), plan('u-test', 'PROGRAMOVANI II.', 2), plan('u-kb', 'Programování', 1, 'kb')];
  assert.deepEqual(matchTeachingPlans(subjects, records), new Map([['s_a', 'it_0'], ['s_b', 'it_u-test'], ['s_c', 'kb_u-kb']]));
  assert.deepEqual(matchTeachingPlans(subjects, [plan(0, 'Programování', 4)]), new Map());
});
test('generic placeholders prefer VOPM; seminar suffixes, other synonyms and Roman III remain distinct', () => {
  const subjects = [subject('s_v', 'VOPM – Robotika', 3), subject('s_g', 'Robotika', 3), subject('s_seminar', 'Robotika (seminář)', 3),
    subject('s_iii', 'Programování III.'), subject('s_tvorba', 'Audiovizuální technika')];
  assert.deepEqual(matchTeachingPlans(subjects, [plan('u-r', 'Robotika', 3)]), new Map([['s_v', 'it_u-r']]));
  assert.deepEqual(matchTeachingPlans(subjects, [plan('u-s', 'Robotika (seminář)', 3)]), new Map([['s_seminar', 'it_u-s']]));
  assert.deepEqual(matchTeachingPlans(subjects, [plan(0, 'Programování'), plan(1, 'Audiovizuální tvorba')]), new Map());
});
test('ambiguous subjects, duplicate plan cards, duplicate subject keys and many-to-many matches are never autolinked', () => {
  assert.deepEqual(matchTeachingPlans([subject('s_1', 'Robotika'), subject('s_2', 'Robotika')], [plan(0, 'Robotika')]), new Map());
  assert.deepEqual(matchTeachingPlans([subject('s_1', 'Robotika')], [plan(0, 'Robotika'), plan(1, 'Robotika')]), new Map());
  assert.deepEqual(matchTeachingPlans([subject('s_1', 'Robotika'), subject('s_1', 'Robotika')], [plan(0, 'Robotika')]), new Map());
  assert.deepEqual(matchTeachingPlans([subject('s_1', 'VOPM – Robotika'), subject('s_2', 'VOPM – Robotika')], [plan(0, 'Robotika')]), new Map());
  assert.deepEqual(matchTeachingPlans([subject('s_1', 'VOPM – Robotika')], [plan(0, 'Robotika'), plan(1, 'VOPM – Robotika')]), new Map());
});
test('matching ignores malformed records and leaves input untouched', () => {
  const subjects = [subject('s_1', 'Robotika')], records = [null, {}, plan('../bad', 'Robotika'), plan(0, 'Robotika', 0), plan(0, 'Robotika', 1, 'x'), plan(0, 'Robotika')];
  const before = structuredClone({subjects, records});
  assert.deepEqual(matchTeachingPlans(subjects, records), new Map([['s_1', 'it_0']]));
  assert.deepEqual({subjects, records}, before);
});


test('teaching links use only direct teaching roster, not a main teacher listed separately',()=>{
 const parsed=parseTeachingCsv(csv([row({'Učitelé a přímé vyučovací hodiny týdně':'Boris Fiktivní (2)','Hlavní učitel':'Alena Testová'})]));
 const names=new Map(parsed.teachers.map(t=>[t.key,t.name]));
 assert.deepEqual(parsed.subjects[0].teachingTeacherKeys.map(k=>names.get(k)),['Boris Fiktivní']);
 assert.equal(names.get(parsed.subjects[0].responsibleTeacherKey),'Alena Testová');
 assert.equal(parsed.subjects[0].candidateTeacherKeys.length,2);
});
