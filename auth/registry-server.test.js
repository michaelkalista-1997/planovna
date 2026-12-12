import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {
  RegistryError, listRegistry, saveTeacher, saveSubject, inviteTeacher,
  previewTeachingImport, importTeachingCsv, backfillTeachingAssignments, setSubjectFlags, synchronizeSubjectCards
} from './registry-server.js';
import {writePlan} from '../api/plans.js';
import {canWork} from './drafts-server.js';
import {TEACHING_CSV_HEADERS} from './teaching-csv.js';
import {createTeachersHandler} from '../api/teachers.js';
import {sendPasswordSetupEmail} from './invitation-mail.js';

// Synthetic records only. No Firebase initialization, credentials, mail or network.
const admin = {uid: 'admin'};
const schoolYear = '2026/2027';
const copy = value => structuredClone(value);
const status = expected => error => error instanceof RegistryError && error.status === expected;
function teachingCsv(changes = {}) {
  const row = {
    'Předmět': 'Syntetický plán', 'Ročník': '1', 'Kód v Bakalářích': 'TEST',
    'Oblast': 'IT', 'Třídy': '1.A',
    'Učitelé a přímé vyučovací hodiny týdně': 'Testovací vyučující A (2); Testovací vyučující B (1)',
    'Hlavní učitel': 'Testovací vyučující A', ...changes
  };
  const quote = value => '"' + value.replaceAll('"', '""') + '"';
  return [TEACHING_CSV_HEADERS.map(quote).join(';'), TEACHING_CSV_HEADERS.map(key => quote(row[key])).join(';')].join('\n');
}

// Serialized, atomic transactions. A read after the first queued write fails,
// matching Firestore rather than accepting transaction patterns it would reject.
function memory() {
  const data = new Map(), commits = [], transactions = [];
  let queue = Promise.resolve(), beforeTransaction;
  const fieldValue = (value, field) => field.split('.').reduce((item, key) => item?.[key], value);
  const snapshot = path => ({
    id: path.split('/').at(-1), ref: db.doc(path), exists: data.has(path),
    data: () => copy(data.get(path)), get: field => copy(fieldValue(data.get(path), field))
  });
  const query = (name, filters = [], maximum = Infinity) => ({
    query: true, path: name,
    where: (field, op, value) => query(name, [...filters, [field, op, value]], maximum),
    limit: count => query(name, filters, count),
    orderBy: () => query(name, filters, maximum),
    get: async () => {
      const docs = [...data.keys()].filter(path => path.startsWith(name + '/') && path.split('/').length === name.split('/').length + 1)
        .filter(path => filters.every(([field, op, value]) => {
          const actual = fieldValue(data.get(path), field);
          if (op === '==') return actual === value;
          if (op === 'array-contains') return actual?.includes(value) === true;
          if (op === 'in') return value.includes(actual);
          throw new Error('Unsupported fixture query: ' + op);
        })).slice(0, maximum).map(snapshot);
      return {docs, size: docs.length, empty: !docs.length, forEach: fn => docs.forEach(fn)};
    }
  });
  const apply = (target, operation, ref, value, options) => {
    if (operation === 'create') assert(!target.has(ref.path), 'create must not overwrite an existing document');
    if (operation === 'update') assert(target.has(ref.path), 'update must target an existing document');
    if (operation === 'delete') { target.delete(ref.path); return; }
    const next = operation === 'update' || options?.merge ? {...copy(target.get(ref.path)), ...copy(value)} : copy(value);
    target.set(ref.path, next);
  };
  const db = {
    doc: path => ({
      path, id: path.split('/').at(-1), get: async () => snapshot(path),
      set: async (value, options) => { apply(data, 'set', {path}, value, options); commits.push(['set', path]); },
      update: async value => { apply(data, 'update', {path}, value); commits.push(['update', path]); },
      create: async value => { apply(data, 'create', {path}, value); commits.push(['create', path]); },
      delete: async () => { data.delete(path); commits.push(['delete', path]); }
    }),
    collection: name => ({...query(name), doc: (id = randomUUID()) => db.doc(name + '/' + id)}),
    getAll: async (...refs) => refs.map(ref => snapshot(ref.path)),
    runTransaction: callback => {
      const result = queue.then(async () => {
        if (beforeTransaction) await beforeTransaction();
        const writes = [], reads = [];
        transactions.push({reads, writes});
        const read = async ref => {
          assert.equal(writes.length, 0, 'Firestore transaction reads must precede all writes');
          reads.push(ref.path);
          return ref.query ? ref.get() : snapshot(ref.path);
        };
        const tx = {get: read, getAll: (...refs) => Promise.all(refs.map(read))};
        for (const operation of ['set', 'create', 'update', 'delete']) tx[operation] = (ref, value, options) => writes.push([operation, ref, copy(value), options]);
        const output = await callback(tx);
        const next = new Map([...data].map(([key, value]) => [key, copy(value)]));
        for (const args of writes) apply(next, ...args);
        data.clear(); for (const [key, value] of next) data.set(key, value);
        commits.push(...writes.map(([operation, ref]) => [operation, ref.path]));
        return output;
      });
      queue = result.catch(() => {});
      return result;
    }
  };
  return {db, data, commits, transactions, beforeTransaction: hook => { beforeTransaction = hook; }};
}

function accounts(initial = []) {
  const users = new Map(initial.map(account => [account.uid, copy(account)])), calls = [];
  const missing = () => Object.assign(new Error('Synthetic missing account'), {code: 'auth/user-not-found'});
  const auth = {
    getUserByEmail: async email => {
      calls.push(['getUserByEmail', email]);
      const account = [...users.values()].find(user => user.email.toLowerCase() === email.toLowerCase());
      if (!account) throw missing();
      return copy(account);
    },
    getUser: async uid => {
      calls.push(['getUser', uid]);
      if (!users.has(uid)) throw missing();
      return copy(users.get(uid));
    },
    createUser: async args => {
      calls.push(['createUser', copy(args)]);
      assert.equal(args.emailVerified === true, false, 'Invitation must not bypass email verification');
      assert.equal(typeof args.password, 'string'); assert(args.password.length >= 16, 'Only synthetic random initial passwords');
      assert(![...users.values()].some(user => user.email.toLowerCase() === args.email.toLowerCase()));
      const account = {uid: 'created-' + users.size, ...copy(args), providerData: [{providerId: 'password'}]};
      users.set(account.uid, account); return copy(account);
    },
    updateUser: async (uid, args) => {
      calls.push(['updateUser', uid, copy(args)]);
      assert.equal(args.password, undefined, 'Existing account password must never change');
      assert.notEqual(args.emailVerified, true, 'Existing verification cannot be forged');
      if (!users.has(uid)) throw missing();
      const account = {...users.get(uid), ...copy(args)}; users.set(uid, account); return copy(account);
    },
    generatePasswordResetLink: async email => {
      calls.push(['generatePasswordResetLink', email]);
      return 'https://example.invalid/invite?oobCode=synthetic-test-only';
    },
    generateEmailVerificationLink: async email => {
      calls.push(['generateEmailVerificationLink', email]);
      return 'https://example.invalid/verify?oobCode=synthetic-test-only';
    }
  };
  return {auth, users, calls};
}
const account = (uid, email) => ({uid, email, emailVerified: false, disabled: false, providerData: [{providerId: 'password'}]});
function fixture(initial = []) {
  const store = memory(), identity = accounts(initial);
  store.data.set('teachers/admin', {active: true, role: 'admin'});
  store.data.set('teachers/alice', {active: true, role: 'teacher'});
  store.data.set('teachers/bob', {active: true, role: 'teacher'});
  return {...store, ...identity};
}
const records = (f, collection) => [...f.data].filter(([path]) => path.startsWith(collection + '/')).map(([path, value]) => ({...copy(value), id: path.split('/').at(-1)}));
const teacherArgs = (name = 'Testovací vyučující A', email = 'registry-a@ssps.cz') => ({name, email, revision: 0});
async function addTeacher(f, args = teacherArgs()) {
  await saveTeacher(f.db, f.auth, admin, args);
  const saved = records(f, 'teacher_directory').find(record => record.email === args.email.toLowerCase().trim());
  assert(saved, 'Teacher must be persisted in teacher_directory');
  return saved;
}
const subjectArgs = changes => ({name: 'Zkušební předmět', program: 'it', grade: 1, year: schoolYear, code: 'TEST', classes: ['TEST1'], responsibleTeacherId: null, planKey: null, revision: 0, ...changes});
const editSubject = (subject, changes = {}) => ({
  ...Object.fromEntries(['id', 'revision', 'name', 'program', 'grade', 'year', 'code', 'classes', 'responsibleTeacherId', 'planKey'].map(key => [key, subject[key]])),
  ...changes
});
function seedPlan(f, program = 'it', id = 0, owners = []) {
  const custom = program !== 'it' || typeof id === 'string';
  const plan = {id, custom, grade: 1, year: schoolYear, name: 'Syntetický plán', code: 'TEST', type: 'work', summary: '', link: '', approval: '', date: '', terms: ['První', 'Druhé'],
    rows: Array.from({length: custom ? 2 : 8}, (_, index) => ({...(custom ? {term: index} : {}), title: 'Téma ' + index, hours: 2, study: 0, activity: 'Ověření', skill: '[Učení]'}))};
  const key = program + '_' + id;
  f.data.set('plans/' + key, {program, plan, revision: 1, ownerUids: owners});
  return key;
}
async function addSubject(f, args) {
  const before = new Set(records(f, 'subject_catalog').map(row => row.id));
  await saveSubject(f.db, admin, subjectArgs(args));
  const saved = records(f, 'subject_catalog').find(row => args?.id ? row.id === args.id : !before.has(row.id));
  assert(saved, 'Subject must be persisted in subject_catalog');
  return saved;
}

test('registry reads offer 51 virtual plan subjects without materializing or mutating documents', async () => {
  const f = fixture();
  for (let index = 0; index < 9; index++) seedPlan(f, 'it', index);
  for (const program of ['kb', 'gym']) for (let index = 0; index < 21; index++) seedPlan(f, program, 'u' + randomUUID());
  const before = copy(f.data);
  const result = await listRegistry(f.db);
  assert.equal(result.subjects.length, 51);
  assert.equal(new Set(result.subjects.map(subject => subject.id)).size, 51);
  for (const subject of result.subjects) {
    assert.equal(subject.id, 'plan_' + subject.planKey);
    assert.equal(subject.revision, 0);
  }
  assert.equal(result.plans.length, 51);
  assert.deepEqual(f.data, before); assert.equal(f.commits.length, 0);
});

test('registry topic status reflects saved semester content after edits without persisting derived status',async()=>{
 const f=fixture(),key=seedPlan(f,'gym','u'+randomUUID());
 const read=async()=> (await listRegistry(f.db)).plans.find(p=>p.key===key).topicStatus.key;
 assert.equal(await read(),'complete');
 f.data.get('plans/'+key).plan.rows.pop();assert.equal(await read(),'partial');
 f.data.get('plans/'+key).plan.rows=[];assert.equal(await read(),'empty');
 assert.equal(f.data.get('plans/'+key).topicStatus,undefined);assert.equal(f.commits.length,0);
});

test('every service write requires a current active admin, not a forged user role', async () => {
  for (const operation of ['teacher', 'subject', 'invite', 'import']) for (const profile of [undefined, {active: true, role: 'teacher'}, {active: false, role: 'admin'}]) {
    const f = fixture();
    const target = await addTeacher(f);
    if (profile) f.data.set('teachers/admin', profile); else f.data.delete('teachers/admin');
    const before = copy(f.data), creates = f.calls.filter(([name]) => name === 'createUser').length;
    const forged = {uid: 'admin', role: 'admin', active: true};
    const calls = {
      teacher: () => saveTeacher(f.db, f.auth, forged, teacherArgs('Testovací vyučující B', 'registry-b@ssps.cz')),
      subject: () => saveSubject(f.db, forged, subjectArgs()),
      invite: () => inviteTeacher(f.db, f.auth, forged, {id: target.id, revision: target.revision}, async () => assert.fail('Unauthorized mail')),
      import: () => importTeachingCsv(f.db, forged, {csv: teachingCsv(), year: schoolYear})
    };
    await assert.rejects(calls[operation], status(403));
    assert.deepEqual(f.data, before, operation + ' must not mutate on forbidden');
    assert.equal(f.calls.filter(([name]) => name === 'createUser').length, creates);
  }
});

test('saveTeacher, saveSubject and invitation recheck admin inside their write transaction', async () => {
  for (const operation of ['teacher', 'subject', 'invite']) {
    const f = fixture(), teacher = await addTeacher(f);
    f.beforeTransaction(() => f.data.set('teachers/admin', {active: false, role: 'admin'}));
    const before = copy(f.data); before.set('teachers/admin', {active: false, role: 'admin'});
    const actions = {
      teacher: () => saveTeacher(f.db, f.auth, admin, teacherArgs('Testovací vyučující B', 'registry-b@ssps.cz')),
      subject: () => saveSubject(f.db, admin, subjectArgs()),
      invite: () => inviteTeacher(f.db, f.auth, admin, {id: teacher.id, revision: teacher.revision}, async () => assert.fail('Revoked admin must not send'))
    };
    await assert.rejects(actions[operation], status(403));
    assert.deepEqual(f.data, before);
    assert(!f.calls.some(([name]) => name === 'createUser'));
  }
});

test('teacher creation normalizes school email and leaves missing accounts uncreated until invitation', async () => {
  const f = fixture();
  const teacher = await addTeacher(f, teacherArgs('Testovací vyučující A', 'REGISTRY-A@SSPS.CZ'));
  assert.match(teacher.id, /^t_[0-9a-f]{24}$/);
  assert.equal(teacher.email, 'registry-a@ssps.cz');
  assert.equal(teacher.authUid, null); assert.equal(teacher.revision, 1);
  assert.equal(f.calls.filter(([name]) => name === 'createUser').length, 0);
  const reservation = [...f.data.keys()].filter(path => path.startsWith('teacher_email_keys/'));
  assert.equal(reservation.length, 1); assert.match(reservation[0], /^teacher_email_keys\/[0-9a-f]{24}$/);
  assert(!reservation[0].includes('@'));
});

test('teacher input rejects foreign domains, forged identity/roles, invalid revisions and path IDs without writes', async () => {
  const invalid = [
    ...['registry@example.invalid', 'registry@ssps.cz.evil.invalid', 'registry@sub.ssps.cz', 'registry@@ssps.cz', 'a b@ssps.cz', 'registry@ssps.cz\n.evil'].map(email => ({email})),
    {authUid: 'admin'}, {role: 'admin'}, {active: true}, {ownerUids: ['admin']},
    {name: ''}, {revision: -1}, {revision: 0.5}, {revision: '0'}, {id: '../admin'}, {id: 'teachers/admin'}
  ];
  for (const change of invalid) {
    const f = fixture(), before = copy(f.data);
    await assert.rejects(saveTeacher(f.db, f.auth, admin, {...teacherArgs(), ...change}), status(422));
    assert.deepEqual(f.data, before);
    assert(!f.calls.some(([name]) => name === 'createUser'));
  }
});

test('only missing-account errors are tolerated; disabled/non-password accounts never bind', async () => {
  for (const accountChange of [{disabled: true}, {providerData: [{providerId: 'google.com'}]}]) {
    const f = fixture([{...account('alice', 'registry-a@ssps.cz'), ...accountChange}]);
    await assert.rejects(saveTeacher(f.db, f.auth, admin, teacherArgs()));
    assert.equal(records(f, 'teacher_directory').length, 0);
    assert(!f.calls.some(([name]) => name === 'createUser'));
  }
  const f = fixture();
  f.auth.getUserByEmail = async () => { throw Object.assign(new Error('Synthetic auth outage'), {code: 'auth/internal-error'}); };
  await assert.rejects(saveTeacher(f.db, f.auth, admin, teacherArgs()));
  assert.equal(records(f, 'teacher_directory').length, 0);
});

test('email and UID reservations prevent duplicates, including simultaneous creates', async () => {
  const f = fixture();
  const results = await Promise.allSettled([
    saveTeacher(f.db, f.auth, admin, teacherArgs()),
    saveTeacher(f.db, f.auth, admin, teacherArgs('Testovací vyučující B', 'REGISTRY-A@SSPS.CZ'))
  ]);
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  const rejected = results.find(result => result.status === 'rejected'); assert(status(409)(rejected.reason));
  assert.equal(records(f, 'teacher_directory').length, 1);
  assert.equal(records(f, 'teacher_email_keys').length, 1);
  const bound = fixture();
  bound.auth.getUserByEmail = async email => account('shared-uid', email);
  await addTeacher(bound);
  const before = copy(bound.data);
  await assert.rejects(saveTeacher(bound.db, bound.auth, admin, teacherArgs('Testovací vyučující B', 'registry-b@ssps.cz')), status(409));
  assert.deepEqual(bound.data, before); assert.equal(records(bound, 'teacher_uid_links').length, 1);
});

test('bound email is immutable, teacher revision conflicts are atomic, admin profiles keep their role', async () => {
  const f = fixture([account('admin', 'registry-a@ssps.cz')]);
  const teacher = await addTeacher(f);
  assert.equal(teacher.authUid, 'admin'); assert.equal(f.data.get('teachers/admin').role, 'admin');
  const before = copy(f.data);
  await assert.rejects(saveTeacher(f.db, f.auth, admin, {...teacherArgs(), id: teacher.id, revision: teacher.revision, email: 'registry-b@ssps.cz'}));
  assert.deepEqual(f.data, before);
  await saveTeacher(f.db, f.auth, admin, {...teacherArgs('Upravené testovací jméno'), id: teacher.id, revision: teacher.revision});
  assert.equal(f.data.get('teacher_directory/' + teacher.id).revision, 2);
  assert.equal(f.data.get('teachers/admin').role, 'admin');
  const updated = copy(f.data);
  await assert.rejects(saveTeacher(f.db, f.auth, admin, {...teacherArgs(), id: teacher.id, revision: teacher.revision}), status(409));
  assert.deepEqual(f.data, updated);
});

for (const program of ['it', 'kb', 'gym']) test(program + ' transfer of one responsible teacher revokes old access and detach clears owners', async () => {
  const f = fixture([account('alice', 'registry-a@ssps.cz'), account('bob', 'registry-b@ssps.cz')]);
  const alice = await addTeacher(f), bob = await addTeacher(f, teacherArgs('Testovací vyučující B', 'registry-b@ssps.cz'));
  const key = seedPlan(f, program, program === 'it' ? 0 : 'u' + randomUUID(), ['legacy']);
  const subject = await addSubject(f, {id: 'plan_' + key, program, planKey: key, responsibleTeacherId: alice.id});
  let published = f.data.get('plans/' + key);
  assert.equal(published.subjectId, subject.id); assert.equal(published.responsibleTeacherId, alice.id);
  assert.deepEqual(published.ownerUids, ['alice']);
  await saveSubject(f.db, admin, editSubject(subject, {responsibleTeacherId: bob.id}));
  published = f.data.get('plans/' + key);
  assert.equal(published.responsibleTeacherId, bob.id); assert.deepEqual(published.ownerUids, ['bob']);
  assert.equal(canWork(f.data.get('teachers/alice'), 'alice', published), false);
  assert.equal(canWork(f.data.get('teachers/bob'), 'bob', published), true);
  await assert.rejects(writePlan(f.db, {uid: 'alice'}, {program, plan: published.plan, revision: published.revision}), /forbidden/);
  assert.deepEqual(await writePlan(f.db, {uid: 'bob'}, {program, plan: published.plan, revision: published.revision}), {revision: published.revision + 1});
  const assigned = f.data.get('subject_catalog/' + subject.id);
  await saveSubject(f.db, admin, editSubject({...assigned, id: subject.id}, {planKey: null, responsibleTeacherId: null}));
  published = f.data.get('plans/' + key);
  assert.deepEqual(published.ownerUids, []); assert.equal(published.subjectId ?? null, null); assert.equal(published.responsibleTeacherId ?? null, null);
});

test('subject input rejects multi-owner/forged metadata and incompatible or absent plan links', async () => {
  const f = fixture(), teacher = await addTeacher(f);
  const key = seedPlan(f);
  for (const change of [
    {responsibleTeacherId: [teacher.id]}, {responsibleTeacherIds: [teacher.id]}, {candidateTeacherIds: [teacher.id]},
    {ownerUids: ['admin']}, {authUid: 'admin'}, {subjectId: 'forged'},
    {responsibleTeacherId: 't_' + 'f'.repeat(24)}, {classes: 'TEST1'}, {grade: '1'}, {grade: 5}, {program: 'unknown'},
    {id: '../admin'}, {revision: -1}, {revision: '0'}, {name: ''}, {planKey: 'it_missing'},
    {planKey: key, program: 'kb'}, {planKey: key, grade: 2}, {planKey: key, year: '2027/2028'}
  ]) {
    const before = copy(f.data);
    await assert.rejects(saveSubject(f.db, admin, subjectArgs(change)));
    assert.deepEqual(f.data, before, JSON.stringify(change));
  }
});

test('virtual subject materialization, single plan reservation and stale revisions cannot steal assignments', async () => {
  const f = fixture(), key = seedPlan(f);
  const first = await addSubject(f, {id: 'plan_' + key, planKey: key});
  assert.equal(first.revision, 1);
  assert.equal(records(f, 'subject_catalog').length, 1);
  const before = copy(f.data);
  await assert.rejects(saveSubject(f.db, admin, subjectArgs({name: 'Druhý předmět', planKey: key})), status(409));
  assert.deepEqual(f.data, before);
  await assert.rejects(saveSubject(f.db, admin, {...subjectArgs(), id: first.id, planKey: key, revision: 0}), status(409));
  assert.deepEqual(f.data, before);
  const listed = await listRegistry(f.db);
  assert.equal(listed.subjects.filter(subject => subject.planKey === key).length, 1);
});

test('CSV preview is read-only and import creates directory/catalog records without accounts or invitation', async () => {
  const f = fixture(), key = seedPlan(f);
  const input = {csv: teachingCsv(), year: schoolYear};
  const before = copy(f.data);
  const preview = await previewTeachingImport(f.db, admin, input);
  assert.equal(preview.teacherCount, 2); assert.equal(preview.subjectCount, 1); assert.equal(preview.matchedPlans, 1);
  assert.deepEqual(f.data, before); assert.equal(f.commits.length, 0); assert.equal(f.calls.length, 0);
  await importTeachingCsv(f.db, admin, input);
  const teachers = records(f, 'teacher_directory'), subjects = records(f, 'subject_catalog');
  assert.equal(teachers.length, 2);
  assert(teachers.every(teacher => teacher.authUid == null && !teacher.email));
  assert.equal(subjects.length, 1);
  assert.equal(subjects[0].candidateTeacherIds.length, 2);
  assert(teachers.some(teacher => teacher.id === subjects[0].responsibleTeacherId));
  assert.equal(subjects[0].planKey, key); assert.deepEqual(f.data.get('plans/' + key).ownerUids, []);
  assert.equal(f.calls.length, 0, 'CSV must not look up, create or mail auth accounts');
  await importTeachingCsv(f.db, admin, input);
  assert.equal(records(f, 'teacher_directory').length, 2); assert.equal(records(f, 'subject_catalog').length, 1);
  assert.equal(f.calls.length, 0);
});

test('invalid CSV rolls back registry mutations and revoked admin cannot import inside a transaction', async () => {
  const f = fixture();
  const before = copy(f.data);
  for (const csv of ['', teachingCsv({'Ročník': '5'}), 'x'.repeat(262145)]) {
    await assert.rejects(importTeachingCsv(f.db, admin, {csv, year: schoolYear}));
    assert.deepEqual(f.data, before); assert.equal(f.calls.length, 0);
  }
  f.beforeTransaction(() => f.data.set('teachers/admin', {active: false, role: 'admin'}));
  await assert.rejects(importTeachingCsv(f.db, admin, {csv: teachingCsv(), year: schoolYear}), status(403));
  assert.equal(records(f, 'teacher_directory').length, 0); assert.equal(records(f, 'subject_catalog').length, 0);
});

test('binding a directory teacher synchronizes every linked plan and preserves existing admin role', async () => {
  const f = fixture();
  const teacher = await addTeacher(f);
  const keys = [];
  for (const program of ['it', 'kb', 'gym']) {
    const key = seedPlan(f, program, program === 'it' ? 0 : 'u' + randomUUID(), ['legacy']); keys.push(key);
    await addSubject(f, {id: 'plan_' + key, program, planKey: key, responsibleTeacherId: teacher.id});
    assert.deepEqual(f.data.get('plans/' + key).ownerUids, []);
  }
  f.users.set('bound-admin', account('bound-admin', teacher.email));
  f.data.set('teachers/bound-admin', {active: true, role: 'admin', preserved: 'metadata'});
  await saveTeacher(f.db, f.auth, admin, {...teacherArgs(), id: teacher.id, revision: teacher.revision});
  assert.equal(f.data.get('teacher_directory/' + teacher.id).authUid, 'bound-admin');
  for (const key of keys) assert.deepEqual(f.data.get('plans/' + key).ownerUids, ['bound-admin']);
  assert.equal(f.data.get('teachers/bound-admin').role, 'admin'); assert.equal(f.data.get('teachers/bound-admin').preserved, 'metadata');
});

test('invitation claims durable sending state before account creation, syncs plans, and never exposes a secret', async () => {
  const f = fixture(), teacher = await addTeacher(f), key = seedPlan(f);
  await addSubject(f, {id: 'plan_' + key, planKey: key, responsibleTeacherId: teacher.id});
  const create = f.auth.createUser;
  f.auth.createUser = async args => {
    assert.equal(f.data.get('teacher_directory/' + teacher.id).invitationStatus, 'sending');
    return create(args);
  };
  const sent = [];
  const result = await inviteTeacher(f.db, f.auth, admin, {id: teacher.id, revision: teacher.revision}, async email => {
    const stored = f.data.get('teacher_directory/' + teacher.id);
    assert.equal(stored.invitationStatus, 'sending'); assert(stored.authUid);
    assert.deepEqual(f.data.get('plans/' + key).ownerUids, [stored.authUid]);
    sent.push(email);
  }, {now: () => 1800000000000});
  assert.deepEqual(sent, ['registry-a@ssps.cz']);
  assert.equal(f.calls.filter(([name]) => name === 'createUser').length, 1);
  const stored = f.data.get('teacher_directory/' + teacher.id);
  assert.equal(stored.invitationStatus, 'sent'); assert(stored.invitedAt);
  assert.equal(f.users.get(stored.authUid).emailVerified, false);
  assert.equal(f.data.get('teachers/' + stored.authUid).active, true);
  const publicAndStored = JSON.stringify([result, [...f.data]]);
  assert(!/oobCode|synthetic-test-only|https:\/\/example\.invalid/.test(publicAndStored));
  const initialPassword = f.calls.find(([name]) => name === 'createUser')[1].password;
  assert(!publicAndStored.includes(initialPassword));
});

test('invitation for an existing password account does not recreate it or change its password', async () => {
  const f = fixture([account('admin', 'registry-a@ssps.cz')]), teacher = await addTeacher(f);
  let delivered = 0;
  await inviteTeacher(f.db, f.auth, admin, {id: teacher.id, revision: teacher.revision}, async () => { delivered++; }, {now: () => 1800000000000});
  assert.equal(delivered, 1); assert(!f.calls.some(([name]) => ['createUser', 'updateUser'].includes(name)));
  assert.equal(f.data.get('teachers/admin').role, 'admin'); assert.equal(f.users.get('admin').emailVerified, false);
});

test('invitation persists sending lock and 60-second cooldown across requests, then allows a retry', async () => {
  const f = fixture([account('alice', 'registry-a@ssps.cz')]), teacher = await addTeacher(f);
  let clock = 1800000000000, release, started;
  const deliveryStarted = new Promise(resolve => { started = resolve; });
  const deliveryGate = new Promise(resolve => { release = resolve; });
  const first = inviteTeacher(f.db, f.auth, admin, {id: teacher.id, revision: teacher.revision}, async () => { started(); await deliveryGate; }, {now: () => clock});
  await deliveryStarted;
  const sending = copy(f.data);
  const revision = () => f.data.get('teacher_directory/' + teacher.id).revision;
  await assert.rejects(inviteTeacher(f.db, f.auth, admin, {id: teacher.id, revision: revision()}, async () => assert.fail('Concurrent invite must not send'), {now: () => clock}), status(429));
  assert.deepEqual(f.data, sending);
  release(); await first;
  clock += 59999;
  await assert.rejects(inviteTeacher(f.db, f.auth, admin, {id: teacher.id, revision: revision()}, async () => assert.fail('Cooldown must not send'), {now: () => clock}), status(429));
  clock++;
  let retried = 0;
  await inviteTeacher(f.db, f.auth, admin, {id: teacher.id, revision: revision()}, async () => { retried++; }, {now: () => clock});
  assert.equal(retried, 1);
});

test('failed invitation is durable and retry never recreates or resets the already-created account', async () => {
  const f = fixture(), teacher = await addTeacher(f);
  let clock = 1800000000000;
  await assert.rejects(inviteTeacher(f.db, f.auth, admin, {id: teacher.id, revision: teacher.revision}, async () => { throw new Error('Synthetic provider outage'); }, {now: () => clock}), status(503));
  const failed = f.data.get('teacher_directory/' + teacher.id);
  assert.equal(failed.invitationStatus, 'failed'); assert(failed.authUid);
  assert.equal(f.calls.filter(([name]) => name === 'createUser').length, 1);
  clock += 60000;
  await inviteTeacher(f.db, f.auth, admin, {id: teacher.id, revision: failed.revision}, async () => {}, {now: () => clock});
  assert.equal(f.calls.filter(([name]) => name === 'createUser').length, 1);
  assert(!f.calls.some(([name]) => name === 'updateUser'));
  assert.equal(f.data.get('teacher_directory/' + teacher.id).invitationStatus, 'sent');
  for (const transaction of f.transactions.filter(transaction => transaction.writes.length)) {
    assert(transaction.reads.includes('teachers/admin'), 'Failed invitation cleanup must also recheck the admin profile');
  }
});

test('every invitation write transaction, including completion, checks a current active admin', async () => {
  const f = fixture([account('alice', 'registry-a@ssps.cz')]), teacher = await addTeacher(f);
  await inviteTeacher(f.db, f.auth, admin, {id: teacher.id, revision: teacher.revision}, async () => {}, {now: () => 1800000000000});
  for (const transaction of f.transactions.filter(transaction => transaction.writes.length)) {
    assert(transaction.reads.includes('teachers/admin'), 'Every committing invitation transaction must recheck the admin profile');
  }
});

test('revoking admin while provider sends prevents unauthorized invitation finalization', async () => {
  const f = fixture([account('alice', 'registry-a@ssps.cz')]), teacher = await addTeacher(f);
  let afterRevocation;
  await assert.rejects(inviteTeacher(f.db, f.auth, admin, {id: teacher.id, revision: teacher.revision}, async () => {
    f.data.set('teachers/admin', {active: false, role: 'admin'}); afterRevocation = copy(f.data);
  }, {now: () => 1800000000000}), status(403));
  assert.deepEqual(f.data, afterRevocation, 'Revoked admin cannot write success/failure status or history');
});

test('detaching a materialized virtual subject never produces duplicate subject IDs in the registry', async () => {
  const f = fixture(), key = seedPlan(f);
  const subject = await addSubject(f, {id: 'plan_' + key, planKey: key});
  await saveSubject(f.db, admin, editSubject(subject, {planKey: null}));
  const registry = await listRegistry(f.db);
  assert.equal(new Set(registry.subjects.map(subject => subject.id)).size, registry.subjects.length);
  assert(registry.plans.some(plan => plan.key === key));
});

test('CSV matching cannot attach a plan from a different school year', async () => {
  const f = fixture(), key = seedPlan(f);
  const before = copy(f.data.get('plans/' + key));
  const input = {csv: teachingCsv(), year: '2027/2028'};
  const preview = await previewTeachingImport(f.db, admin, input);
  assert.equal(preview.matchedPlans, 0);
  await importTeachingCsv(f.db, admin, input);
  assert.equal(records(f, 'subject_catalog')[0].planKey, null);
  assert.deepEqual(f.data.get('plans/' + key), before);
});

function httpResponse() {
  return {headers: {}, statusCode: 0, body: undefined,
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }, end() { return this; }
  };
}
function httpFixture() {
  const f = fixture();
  f.auth.verifyIdToken = async (token, revoked) => {
    assert.equal(revoked, true, 'HTTP must check revocation');
    if (!['admin-session', 'teacher-session'].includes(token)) throw new Error('Synthetic invalid session');
    return {uid: token === 'admin-session' ? 'admin' : 'alice', email: 'registry-session@ssps.cz', email_verified: true, firebase: {sign_in_provider: 'password'}};
  };
  const sent = [];
  const handler = createTeachersHandler(() => ({db: f.db, auth: f.auth}), async (auth, email) => { assert.equal(auth, f.auth); sent.push(email); });
  const invoke = async ({method = 'POST', headers = {}, body, token = 'admin-session'} = {}) => {
    const response = httpResponse();
    await handler({method, headers: {...(token ? {cookie: 'planovna_session=' + token} : {}), ...headers}, body}, response);
    return response;
  };
  return {...f, invoke, sent};
}

test('teachers HTTP rejects unauthenticated, inactive and non-admin callers without writes or delivery', async () => {
  const previous = process.env.PLANOVNA_ORIGIN; process.env.PLANOVNA_ORIGIN = 'https://registry.example.invalid';
  try {
    const f = httpFixture(), headers = {origin: process.env.PLANOVNA_ORIGIN, 'content-type': 'application/json'};
    const body = {action: 'saveTeacher', ...teacherArgs()};
    for (const token of [null, 'invalid-session']) for (const method of ['GET', 'POST']) {
      const response = await f.invoke({token, method, headers, body});
      assert.equal(response.statusCode, 401); assert.equal(response.headers['Cache-Control'], 'no-store');
    }
    assert.equal((await f.invoke({token: 'teacher-session', headers, body})).statusCode, 403);
    f.data.set('teachers/admin', {active: false, role: 'admin'});
    assert.equal((await f.invoke({headers, body})).statusCode, 403);
    assert.equal(f.commits.length, 0); assert.equal(f.sent.length, 0); assert.equal(f.calls.length, 0);
  } finally { if (previous === undefined) delete process.env.PLANOVNA_ORIGIN; else process.env.PLANOVNA_ORIGIN = previous; }
});

test('teachers HTTP enforces origin, JSON, method, body limits and closed action payloads', async () => {
  const previous = process.env.PLANOVNA_ORIGIN; process.env.PLANOVNA_ORIGIN = 'https://registry.example.invalid';
  try {
    const f = httpFixture(), headers = {origin: process.env.PLANOVNA_ORIGIN, 'content-type': 'application/json'};
    const body = {action: 'saveTeacher', ...teacherArgs()};
    for (const origin of [undefined, 'null', 'https://evil.example.invalid', process.env.PLANOVNA_ORIGIN + '.evil.invalid']) {
      assert.equal((await f.invoke({headers: {...headers, origin}, body})).statusCode, 403);
    }
    for (const type of ['', 'text/plain', 'application/x-www-form-urlencoded']) {
      assert.equal((await f.invoke({headers: {...headers, 'content-type': type}, body})).statusCode, 415, type);
    }
    for (const method of ['PUT', 'DELETE', 'OPTIONS']) assert.equal((await f.invoke({method, headers, body})).statusCode, 405);
    assert.equal((await f.invoke({headers: {...headers, 'content-length': '400001'}, body})).statusCode, 413);
    assert.equal((await f.invoke({headers, body: {...body, name: 'x'.repeat(400001)}})).statusCode, 413);
    assert.equal((await f.invoke({headers, body: {...body, authUid: 'admin'}})).statusCode, 422);
    assert.equal((await f.invoke({headers, body: {...body, role: 'admin'}})).statusCode, 422);
    assert.equal((await f.invoke({headers, body: {action: 'unknown'}})).statusCode, 422);
    assert.equal(f.commits.length, 0); assert.equal(f.sent.length, 0);
    assert.equal((await f.invoke({headers: {...headers, 'content-type': 'application/jsonp'}, body})).statusCode, 415);
  } finally { if (previous === undefined) delete process.env.PLANOVNA_ORIGIN; else process.env.PLANOVNA_ORIGIN = previous; }
});

test('teachers HTTP GET is read-only and explicit invite action alone can trigger injected delivery', async () => {
  const previous = process.env.PLANOVNA_ORIGIN; process.env.PLANOVNA_ORIGIN = 'https://registry.example.invalid';
  try {
    const f = httpFixture(), headers = {origin: process.env.PLANOVNA_ORIGIN, 'content-type': 'application/json'};
    seedPlan(f);
    const before = copy(f.data), listed = await f.invoke({method: 'GET'});
    assert.equal(listed.statusCode, 200); assert.equal(listed.body.subjects.length, 1);
    // A cold read may build the derived catalog, never modify source records.
    assert.deepEqual(new Map([...f.data].filter(([key])=>key!=='server_cache/catalog')), before);
    const saved = await f.invoke({headers, body: {action: 'saveTeacher', ...teacherArgs()}});
    assert.equal(saved.statusCode, 200); assert.equal(f.sent.length, 0);
    const teacher = saved.body.teacher;
    const invited = await f.invoke({headers, body: {action: 'inviteTeacher', id: teacher.id, revision: teacher.revision}});
    assert.equal(invited.statusCode, 200); assert.deepEqual(f.sent, ['registry-a@ssps.cz']);
    assert(!/oobCode|synthetic-test-only/.test(JSON.stringify(invited.body)));
  } finally { if (previous === undefined) delete process.env.PLANOVNA_ORIGIN; else process.env.PLANOVNA_ORIGIN = previous; }
});

test('teachers HTTP sanitizes unexpected provider errors instead of exposing internals', async () => {
  const previous = process.env.PLANOVNA_ORIGIN; process.env.PLANOVNA_ORIGIN = 'https://registry.example.invalid';
  try {
    const f = httpFixture();
    f.auth.getUserByEmail = async () => { throw new Error('SYNTHETIC_INTERNAL_DETAIL_DO_NOT_EXPOSE'); };
    const response = await f.invoke({headers: {origin: process.env.PLANOVNA_ORIGIN, 'content-type': 'application/json'}, body: {action: 'saveTeacher', ...teacherArgs()}});
    assert.equal(response.statusCode, 503); assert(!JSON.stringify(response.body).includes('SYNTHETIC_INTERNAL_DETAIL'));
    assert.equal(f.commits.length, 0); assert.equal(f.sent.length, 0);
  } finally { if (previous === undefined) delete process.env.PLANOVNA_ORIGIN; else process.env.PLANOVNA_ORIGIN = previous; }
});

test('password-setup wrapper sends only through injected HTTPS Firebase fetch, keeps token out of body and propagates failure', async () => {
  const calls = [];
  const auth = {app: {options: {credential: {getAccessToken: async () => ({access_token: 'synthetic-not-a-real-token'})}}}};
  const fetcher = async (url, options) => { calls.push({url, options}); return {ok: true}; };
  assert.equal(await sendPasswordSetupEmail(auth, 'registry-a@ssps.cz', 'https://registry.example.invalid', fetcher), undefined);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode');
  assert.equal(calls[0].options.method, 'POST');
  assert.equal(calls[0].options.headers.Authorization, 'Bearer synthetic-not-a-real-token');
  const body = JSON.parse(calls[0].options.body);
  assert.equal(body.requestType, 'PASSWORD_RESET'); assert.equal(body.email, 'registry-a@ssps.cz');
  assert.equal(body.continueUrl, 'https://registry.example.invalid/login.html?invitation=1');
  assert(!calls[0].options.body.includes('synthetic-not-a-real-token'));
  for (const origin of ['http://registry.example.invalid', 'https://registry.example.invalid/path', 'https://registry.example.invalid/']) {
    await assert.rejects(sendPasswordSetupEmail(auth, 'registry-a@ssps.cz', origin, fetcher));
  }
  assert.equal(calls.length, 1);
  await assert.rejects(sendPasswordSetupEmail(auth, 'registry-a@ssps.cz', 'https://registry.example.invalid', async () => ({ok: false})), /delivery rejected/);
});

test('invitation rejects missing email, stale revision and forged request fields before creating or sending', async () => {
  const f = fixture(), teacher = await addTeacher(f);
  const before = copy(f.data);
  await assert.rejects(inviteTeacher(f.db, f.auth, admin, {id: teacher.id, revision: 0}, async () => assert.fail('Stale request cannot send')), status(409));
  for (const extra of [{email: 'registry-b@ssps.cz'}, {authUid: 'admin'}, {role: 'admin'}, {password: 'synthetic-request-only'}]) {
    await assert.rejects(inviteTeacher(f.db, f.auth, admin, {id: teacher.id, revision: teacher.revision, ...extra}, async () => assert.fail('Forged request cannot send')), status(422));
  }
  assert.deepEqual(f.data, before);
  const withoutEmail = await addTeacher(f, teacherArgs('Testovací vyučující bez adresy', ''));
  const beforeMissing = copy(f.data);
  await assert.rejects(inviteTeacher(f.db, f.auth, admin, {id: withoutEmail.id, revision: withoutEmail.revision}, async () => assert.fail('Missing email cannot send')), status(422));
  assert.deepEqual(f.data, beforeMissing); assert(!f.calls.some(([name]) => name === 'createUser'));
});

test('CSV import accepts exactly 450 transaction writes and rejects larger imports atomically', async () => {
  for (const count of [149, 150]) {
    const f = fixture(), csvRows = [];
    for (let index = 0; index < count; index++) {
      const key = seedPlan(f, 'it', 'u' + randomUUID());
      const name = 'Syntetický předmět ' + index;
      f.data.get('plans/' + key).plan.name = name;
      const lines = teachingCsv({'Předmět': name}).split('\n');
      if (!csvRows.length) csvRows.push(lines[0]);
      csvRows.push(lines[1]);
    }
    const before = copy(f.data), input = {csv: csvRows.join('\n'), year: schoolYear};
    assert.equal((await previewTeachingImport(f.db, admin, input)).matchedPlans, count);
    if (count === 149) {
      await importTeachingCsv(f.db, admin, input);
      // 149 subjects × (catalog + link + plan) + 2 teachers + 1 audit = 450.
      assert.equal(f.commits.length, 450);
      assert.equal(records(f, 'subject_catalog').length, 149);
    } else {
      await assert.rejects(importTeachingCsv(f.db, admin, input), status(422));
      assert.deepEqual(f.data, before); assert.equal(f.commits.length, 0);
    }
    assert.equal(f.calls.length, 0);
  }
});


test('backfill adds real teaching links, preserves guarantors and never changes owners or activates accounts',async()=>{
 const f=fixture(),key=seedPlan(f);
 const args={csv:teachingCsv(),year:schoolYear};
 await importTeachingCsv(f.db,admin,args);
 const stored=records(f,'subject_catalog')[0],ref='subject_catalog/'+stored.id;
 const teaching=[...stored.teachingTeacherIds];assert.equal(teaching.length,2);
 const old=f.data.get(ref);delete old.teachingTeacherIds;delete old.teachingSource;
 const planBefore=copy(f.data.get('plans/'+key)),profilesBefore=records(f,'teachers');
 const result=await backfillTeachingAssignments(f.db,admin,args);
 assert.equal(result.updated,1);assert.deepEqual(f.data.get(ref).teachingTeacherIds,teaching);
 assert.equal(f.data.get(ref).responsibleTeacherId,stored.responsibleTeacherId);
 assert.deepEqual(f.data.get('plans/'+key),planBefore);assert.deepEqual(records(f,'teachers'),profilesBefore);
 assert.equal((await backfillTeachingAssignments(f.db,admin,args)).updated,0);
 const current=records(f,'subject_catalog')[0];
 await saveSubject(f.db,admin,editSubject(current,{name:'Upravený název'}));
 assert.deepEqual(f.data.get(ref).teachingTeacherIds,teaching);
 const before=copy(f.data);f.data.set('teachers/admin',{active:true,role:'teacher'});
 await assert.rejects(backfillTeachingAssignments(f.db,admin,args),status(403));
 assert.deepEqual(f.data,new Map([...before].map(([k,v])=>[k,k==='teachers/admin'?{active:true,role:'teacher'}:v])));
});
test('teaching roster is server-owned; caller cannot grant edit permission through teaching metadata',async()=>{
 const f=fixture(),key=seedPlan(f);await importTeachingCsv(f.db,admin,{csv:teachingCsv(),year:schoolYear});
 const subject=records(f,'subject_catalog')[0],before=copy(f.data.get('plans/'+key));
 await assert.rejects(saveSubject(f.db,admin,{...editSubject(subject),teachingTeacherIds:['admin']}),status(422));
 assert.deepEqual(f.data.get('plans/'+key),before);
 const listed=await listRegistry(f.db);assert.equal(listed.subjects[0].teachingTeacherIds.length,2);
});


test('card synchronization creates a valid empty linked plan with one actual owner, preserving it on repeats',async()=>{
 const f=fixture([account('alice','registry-a@ssps.cz')]),teacher=await addTeacher(f);
 const subject=await addSubject(f,{name:'VOPM – Testovací oblast',responsibleTeacherId:teacher.id});
 const preview=await synchronizeSubjectCards(f.db,admin,{dryRun:true});assert.equal(preview.createdPlans,1);assert.equal(records(f,'plans').length,0);
 const result=await synchronizeSubjectCards(f.db,admin);assert.equal(result.createdPlans,1);
 const saved=f.data.get('subject_catalog/'+subject.id),plan=f.data.get('plans/'+saved.planKey);
 assert.equal(plan.subjectId,subject.id);assert.deepEqual(plan.ownerUids,['alice']);assert.deepEqual(plan.plan.rows,[]);assert.equal(plan.plan.allowEmptyTerms,true);
 assert.equal(plan.plan.name,'VOPM – Testovací oblast');assert.deepEqual(saved.flags,{seminar:false,mvop:true});
 const before=copy(plan);assert.equal((await synchronizeSubjectCards(f.db,admin)).createdPlans,0);assert.deepEqual(f.data.get('plans/'+saved.planKey),before);
});

for(const program of ['it','kb','gym'])test(program+' creation registers the creator as sole guarantor and teacher in the same transaction',async()=>{
 const f=fixture([account('alice','registry-a@ssps.cz')]),teacher=await addTeacher(f);
 const plan={custom:true,id:'u'+randomUUID(),grade:2,name:'Nový předmět',code:'TEST',type:'work',summary:'',link:'',year:'2026/2027',date:'',approval:'',terms:['',''],rows:[]};
 await writePlan(f.db,{uid:'alice'},{program,plan,revision:0,ownerUids:['other']});
 const key=program+'_'+plan.id,saved=f.data.get('plans/'+key),subject=f.data.get('subject_catalog/'+saved.subjectId);
 assert.deepEqual(saved.ownerUids,['alice']);assert.equal(saved.responsibleTeacherId,teacher.id);
 assert.equal(subject.responsibleTeacherId,teacher.id);assert.deepEqual(subject.teachingTeacherIds,[teacher.id]);assert.equal(subject.planKey,key);
 assert.equal(f.data.get('subject_plan_links/'+key).subjectId,saved.subjectId);
 assert(canWork(f.data.get('teachers/alice'),'alice',saved));assert(!canWork({active:true},'other',saved));
 const before=copy(f.data);const next={...plan,id:'u'+randomUUID()};f.data.get('teachers/alice').directoryId='missing';
 await assert.rejects(writePlan(f.db,{uid:'alice'},{program,plan:next,revision:0}),/unlinked-teacher/);
 assert.equal(records(f,'plans').length,1);assert.equal(records(f,'subject_catalog').length,1);
 f.data.set('teachers/alice',before.get('teachers/alice'));
 const collision={...plan,id:'u'+randomUUID()};f.data.set('subject_plan_links/'+program+'_'+collision.id,{subjectId:'reserved'});
 await assert.rejects(writePlan(f.db,{uid:'alice'},{program,plan:collision,revision:0}),/conflict/);
 assert.equal(records(f,'plans').length,1);assert.equal(records(f,'subject_catalog').length,1);
});
test('card synchronization materializes virtual plans without losing contents and resolves a linked guarantor',async()=>{
 const f=fixture([account('alice','registry-a@ssps.cz')]),teacher=await addTeacher(f),key=seedPlan(f,'it',0,['alice']);
 const before=copy(f.data.get('plans/'+key));const result=await synchronizeSubjectCards(f.db,admin);
 assert.equal(result.createdPlans,0);assert.equal(result.linkedSubjects,1);
 assert.deepEqual(f.data.get('plans/'+key).plan,before.plan);assert.equal(f.data.get('plans/'+key).revision,before.revision);
 assert.equal(f.data.get('subject_catalog/plan_'+key).responsibleTeacherId,teacher.id);
});
test('only an active admin can set strict boolean flags; metadata saves and synchronization preserve manual removal',async()=>{
 const f=fixture();const subject=await addSubject(f,{name:'Seminář ukázky'});
 assert.equal(subject.flags.seminar,true);
 f.data.set('teachers/reader',{active:true,role:'teacher'});
 await assert.rejects(setSubjectFlags(f.db,{uid:'reader'},{id:subject.id,revision:1,seminar:false,mvop:true}),status(403));
 await assert.rejects(setSubjectFlags(f.db,admin,{id:subject.id,revision:1,seminar:'false',mvop:false}),status(422));
 const result=await setSubjectFlags(f.db,admin,{id:subject.id,revision:1,seminar:false,mvop:false});assert.equal(result.revision,2);
 await assert.rejects(setSubjectFlags(f.db,admin,{id:subject.id,revision:1,seminar:true,mvop:false}),status(409));
 const saved=records(f,'subject_catalog')[0];await saveSubject(f.db,admin,editSubject(saved,{name:'Seminář přejmenovaný'}));
 await synchronizeSubjectCards(f.db,admin);assert.deepEqual(f.data.get('subject_catalog/'+subject.id).flags,{seminar:false,mvop:false});
 const before=copy(f.data);f.data.set('teachers/admin',{active:false,role:'admin'});
 await assert.rejects(synchronizeSubjectCards(f.db,admin),status(403));assert.equal(records(f,'plans').length,[...before.keys()].filter(k=>k.startsWith('plans/')).length);
});
