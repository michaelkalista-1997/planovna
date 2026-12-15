import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {createMcpHandler} from './mcp.js';

const origin = 'https://planovna.example';
const customId = 'u12345678-1234-1234-1234-123456789abc';
function plan(id = customId) {
  return {id, custom:true, grade:1, type:'code', name:'Plan', code:'PVA', summary:'', link:'',
    year:'', date:'', approval:'', terms:['First', 'Second'],
    rows:[{title:'Topic', activity:'Work', skill:'[Vývoj]', hours:8, study:0, term:0}]};
}
function newDraft() {
  const p = plan();
  delete p.id;
  return {program:'kb', plan:p, baseRevision:0};
}
function fixture(overrides = {}) {
  const calls = [];
  const db = {name:'db'};
  const auth = {name:'auth'};
  const deps = {
    services:() => { calls.push(['services']); return {db, auth}; },
    mcpIdentity:async (req, actualDb, actualAuth, scope) => {
      assert.equal(actualDb, db);
      assert.equal(actualAuth, auth);
      assert.equal(req.headers.cookie, undefined);
      const uid = req.headers.authorization.slice(7);
      calls.push(['identity', uid, scope]);
      return {uid, email_verified:true, account:{active:true}};
    },
    work:async (actualDb, user) => {
      assert.equal(actualDb, db);
      calls.push(['work', user.uid]);
      return {plans:[{program:'it', plan:{...plan(), name:user.uid}, revision:3, ownerUids:[user.uid]}],
        drafts:[{id:user.uid + '-draft', program:'it', plan:plan(), baseRevision:3, revision:1, status:'draft', current:true, ownerUid:user.uid}]};
    },
    saveDraft:async (actualDb, user, args) => {
      assert.equal(actualDb, db);
      calls.push(['save', user.uid, structuredClone(args)]);
      return {id:'draft /?#č', revision:2, internal:'private'};
    },
    ...overrides
  };
  let loads = 0;
  const handler = createMcpHandler({origin, loadDependencies:async () => { loads++; return deps; }});
  async function request(method = 'tools/list', params, options = {}) {
    const body = {jsonrpc:'2.0', id:1, method, ...(params === undefined ? {} : {params})};
    const req = {method:'POST', body, ...options,
      headers:{authorization:'Bearer alice', 'content-type':'application/json',
        accept:'application/json, text/event-stream', ...options.headers}};
    const res = {headers:{}, status(code) { this.code = code; return this; },
      setHeader(key, value) { this.headers[key.toLowerCase()] = value; },
      json(value) { this.body = value; return this; }, end() { this.ended = true; return this; }};
    await handler(req, res);
    return res;
  }
  return {handler, request, calls, db, auth, loads:() => loads};
}
const toolData = response => response.body.result.structuredContent;

test('discovery exposes seven tools, closed schemas, and no approval or publishing tools', async () => {
  const f = fixture();
  const response = await f.request();
  assert.equal(response.code, 200);
  const tools = response.body.result.tools;
  assert.deepEqual(tools.map(t => t.name), ['list_my_plans', 'read_plan', 'list_drafts', 'read_draft', 'save_draft', 'read_reference', 'read_haxagon_courses']);
  for (const tool of tools) {
    assert.equal(tool.inputSchema.additionalProperties, false);
    assert.equal(tool.annotations.readOnlyHint, tool.name !== 'save_draft');
    assert.equal(tool.annotations.openWorldHint, false);
  }
  const save = tools.find(t => t.name === 'save_draft').inputSchema;
  assert.equal(save.properties.plan.additionalProperties, false);
  assert.equal(save.properties.plan.properties.rows.items.additionalProperties, false);
  assert.equal(response.headers['cache-control'], 'no-store');
  for (const name of ['approve_draft', 'publish_plan', 'delete_plan']) {
    const denied = await f.request('tools/call', {name, arguments:{}});
    assert.equal(denied.body.error.code, -32602);
  }
  assert.equal(f.calls.some(c => c[0] === 'save'), false);
});

test('bearer is mandatory even with a valid-looking cookie; cookies never reach identity', async () => {
  const f = fixture();
  for (const authorization of [undefined, '', 'Basic abc', 'Bearer', 'Bearer a b', 'Bearer token\n']) {
    const response = await f.request('tools/list', undefined, {headers:{authorization, cookie:'planovna_session=valid'}});
    assert.equal(response.code, 401);
    assert.match(response.headers['www-authenticate'], /resource_metadata="https:\/\/planovna\.example\/\.well-known\/oauth-protected-resource\/api\/mcp"/);
    assert.match(response.headers['www-authenticate'], /scope="plans:read"/);
  }
  assert.equal(f.loads(), 0);
  const response = await f.request('tools/list', undefined, {headers:{authorization:'Bearer bob', cookie:'planovna_session=alice'}});
  assert.equal(response.code, 200);
  assert.deepEqual(f.calls[1], ['identity', 'bob', 'plans:read']);
});

test('each call resolves its bearer identity and reads only that identity’s domain work', async () => {
  const f = fixture();
  for (const uid of ['alice', 'bob']) {
    const options = {headers:{authorization:'Bearer ' + uid}};
    const listed = toolData(await f.request('tools/call', {name:'list_my_plans', arguments:{}}, options));
    assert.equal(listed.plans[0].plan.name, uid);
    assert.deepEqual(Object.keys(listed.plans[0]), ['program', 'plan', 'revision']);
    const read = toolData(await f.request('tools/call', {name:'read_plan', arguments:{program:'it', id:customId}}, options));
    assert.equal(read.plan.name, uid);
    const drafts = toolData(await f.request('tools/call', {name:'list_drafts', arguments:{}}, options));
    assert.equal(drafts.drafts[0].id, uid + '-draft');
    assert.equal(drafts.drafts[0].ownerUid, undefined);
    const draft = toolData(await f.request('tools/call', {name:'read_draft', arguments:{id:uid + '-draft'}}, options));
    assert.equal(draft.id, uid + '-draft');
    const foreign = await f.request('tools/call', {name:'read_draft', arguments:{id:(uid === 'alice' ? 'bob' : 'alice') + '-draft'}}, options);
    assert.equal(foreign.body.result.isError, true);
    assert.equal(toolData(foreign).status, 404);
    const absent = await f.request('tools/call', {name:'read_plan', arguments:{program:'it', id:0}}, options);
    assert.equal(toolData(absent).status, 404); // No fallback to a public or foreign seed plan.
    assert.deepEqual(toolData(await f.request('tools/call', {name:'list_my_plans', arguments:{program:'gym'}}, options)), {plans:[]});
  }
  assert.equal(f.calls.filter(c => c[0] === 'identity').length, f.calls.filter(c => c[0] === 'work').length);
  assert.ok(f.calls.filter(c => c[0] === 'identity').every(c => c[2] === 'plans:read'));
});

test('saving uses plans:draft and the domain service, with encoded review URL and revision', async () => {
  const f = fixture();
  for (const program of ['it', 'kb', 'gym']) {
    const args = {...newDraft(), program};
    const response = await f.request('tools/call', {name:'save_draft', arguments:args});
    assert.equal(response.code, 200);
    assert.deepEqual(toolData(response), {id:'draft /?#č', revision:2, reviewUrl:'https://planovna.example/#navrhy-draft%20%2F%3F%23%C4%8D'});
    assert.deepEqual(f.calls.at(-2), ['identity', 'alice', 'plans:draft']);
    assert.deepEqual(f.calls.at(-1), ['save', 'alice', args]);
  }
  const existing = {id:'existing-draft', revision:5, program:'gym', plan:plan(), baseRevision:3};
  assert.equal((await f.request('tools/call', {name:'save_draft', arguments:existing})).body.result.isError, undefined);
  assert.equal((await f.request('tools/call', {name:'save_draft', arguments:{...existing, baseRevision:0}})).body.result.isError, undefined);
  const seed = {...plan(0), custom:false, rows:Array.from({length:8}, () => ({title:'Topic', activity:'', skill:'', hours:1, study:0}))};
  assert.equal((await f.request('tools/call', {name:'save_draft', arguments:{program:'it', plan:seed, baseRevision:2}})).body.result.isError, undefined);
  const revisedSeed = {...seed, id:7, grade:3, rows:Array.from({length:18}, (_, index) =>
    ({term:index<9?0:1, title:'Topic '+index, activity:'', skill:'', hours:4, study:0}))};
  assert.equal((await f.request('tools/call', {name:'save_draft', arguments:{program:'it', plan:revisedSeed, baseRevision:3}})).body.result.isError, undefined);
  const missingTerm = structuredClone(revisedSeed); delete missingTerm.rows[17].term;
  assert.equal((await f.request('tools/call', {name:'save_draft', arguments:{program:'it', plan:missingTerm, baseRevision:3}})).body.error.code, -32602);
  assert.equal(f.calls.some(c => c[0] === 'work'), false);
});

test('closed schemas reject metadata, coercions, malformed IDs and incomplete plans before writes', async () => {
  const f = fixture();
  const invalid = [];
  for (const key of ['ownerUids', 'uid', 'metadata', 'status', 'approvedBy', '__proto__']) {
    const args = newDraft();
    Object.defineProperty(args, key, {value:['foreign'], enumerable:true});
    invalid.push(args);
    const nested = newDraft();
    Object.defineProperty(nested.plan, key, {value:['foreign'], enumerable:true});
    invalid.push(nested);
    const row = newDraft();
    Object.defineProperty(row.plan.rows[0], key, {value:['foreign'], enumerable:true});
    invalid.push(row);
  }
  for (const mutation of [
    a => { a.program = 'other'; }, a => { a.baseRevision = '0'; },
    a => { a.baseRevision = -1; }, a => { a.baseRevision = Number.MAX_SAFE_INTEGER + 1; },
    a => { a.baseRevision = 1; }, a => { a.id = 'draft'; }, a => { a.revision = 1; },
    a => { a.id = '../foreign'; a.revision = 1; }, a => { a.plan.id = 'u-not-a-uuid'; },
    a => { a.plan.id = customId; },
    a => { a.id = 'existing'; a.revision = 1; },
    a => { a.id = 'existing'; a.revision = 0; a.plan.id = customId; },
    a => { a.plan.id = 0; }, a => { a.plan.id = customId; a.plan.custom = false; },
    a => { a.plan.custom = false; }, a => { delete a.plan.grade; },
    a => { a.plan.grade = '1'; }, a => { a.plan.name = ' '; }, a => { a.plan.rows[0].hours = 0; },
    a => { a.plan.rows[0].study = -1; }, a => { a.plan.rows[0].hours = 1.5; },
    a => { delete a.plan.rows[0].term; }, a => { a.plan.rows[0].term = 2; },
    a => { a.plan.rows[0].courseIds = ['https://evil.example']; },
    a => { a.plan.terms = ['one']; }, a => { a.plan.summary = 'x'.repeat(30001); },
    a => { a.plan.rows = Array.from({length:301}, () => a.plan.rows[0]); }
  ]) {
    const args = newDraft(); mutation(args); invalid.push(args);
  }
  for (const args of invalid) {
    const response = await f.request('tools/call', {name:'save_draft', arguments:args});
    assert.equal(response.body.error?.code, -32602, JSON.stringify(args).slice(0, 200));
  }
  assert.equal(f.calls.some(c => c[0] === 'save'), false);
  for (const [name, args] of [
    ['read_plan', {program:'kb', id:0}], ['read_plan', {program:'it', id:9}],
    ['read_plan', {program:'it', id:'0'}], ['read_plan', {program:'it', id:customId + '-suffix'}],
    ['read_draft', {id:'../secret'}], ['list_my_plans', {uid:'bob'}],
    ['list_drafts', {ownerUids:['bob']}], ['read_reference', {url:'https://evil.example'}],
    ['read_haxagon_courses', {url:'https://evil.example'}], ['read_haxagon_courses', {courseId:'../secret'}]
  ]) assert.equal((await f.request('tools/call', {name, arguments:args})).body.error.code, -32602);
  for (const args of [null, [], 'arguments']) {
    assert.equal((await f.request('tools/call', {name:'list_my_plans', arguments:args})).body.error.code, -32602);
  }
});

test('references load real repository curricula, skills, courses and seed plans without domain queries', async () => {
  const f = fixture({work:() => assert.fail('reference must not read teacher records')});
  const response = await f.request('tools/call', {name:'read_reference', arguments:{}});
  assert.equal(response.body.result.isError, undefined);
  const data = toolData(response);
  assert.equal(data.curricula.length, 9);
  assert.equal(data.plans.length, 9);
  assert.equal(data.plans[0].name, data.curricula[0].name);
  assert.ok(data.skills.programs.it.length > 0);
  assert.ok(data.skills.programs.gym.length > 0);
  assert.equal(data.courses['67cc866160f4f563cca807cb'], 'Programování');
  const gym = toolData(await f.request('tools/call', {name:'read_reference', arguments:{program:'gym'}}));
  assert.equal(gym.skills.vocational[0][0], 'Networking');
  assert.deepEqual(gym.curricula, []);
});

test('HAXAGON tool provides reviewed course topics and links, searchable without external fetch or plan access', async () => {
  const f = fixture({work:() => assert.fail('course reference must not read teacher records')});
  const all = toolData(await f.request('tools/call', {name:'read_haxagon_courses', arguments:{}}));
  assert.equal(all.courses.length, 28);
  assert.equal(all.checkedAt, '2026-12-14');
  assert.match(all.source, /HAXAGON/);
  const id = '67cc866160f4f563cca807cb';
  const one = toolData(await f.request('tools/call', {name:'read_haxagon_courses', arguments:{courseId:id}}));
  assert.deepEqual(one.courses.map(course => course.id), [id]);
  assert.equal(one.courses[0].name, 'Programování');
  assert.equal(one.courses[0].url, 'https://haxagon.xyz/course/' + id);
  assert.ok(one.courses[0].topics.includes('základy Pythonu'));
  assert.ok(one.courses[0].recommendedUse.some(use => use.subjectCode === 'PVA I'));
  const searched = toolData(await f.request('tools/call', {name:'read_haxagon_courses', arguments:{query:'docker'}}));
  assert.deepEqual(searched.courses.map(course => course.name), ['Docker']);
  assert.equal(f.calls.some(call => call[0] === 'work' || call[0] === 'save'), false);
});

test('stateless initialize negotiates both supported versions and ping needs no session', async () => {
  const f = fixture();
  for (const version of ['2025-11-25', '2025-06-18', 'unknown']) {
    const response = await f.request('initialize', {protocolVersion:version, capabilities:{}, clientInfo:{name:'test', version:'1'}});
    assert.equal(response.body.result.protocolVersion, version === 'unknown' ? '2025-11-25' : version);
    assert.deepEqual(response.body.result.capabilities, {tools:{}});
    assert.equal(response.headers['mcp-session-id'], undefined);
  }
  for (const version of ['2025-11-25', '2025-06-18']) {
    assert.deepEqual((await f.request('ping', {}, {headers:{'mcp-protocol-version':version}})).body.result, {});
  }
  assert.equal((await f.request('ping', {}, {headers:{'mcp-protocol-version':'old'}})).code, 400);
  assert.equal((await f.request('initialize', {})).body.error.code, -32602);
  assert.equal((await f.request('unknown')).body.error.code, -32601);
});

test('notifications return empty 202 and cannot cause draft mutations', async () => {
  const f = fixture();
  for (const [method, params] of [['notifications/initialized', {}], ['tools/call', {name:'save_draft', arguments:newDraft()}]]) {
    const response = await f.request(method, params, {body:{jsonrpc:'2.0', method, params}});
    assert.equal(response.code, 202);
    assert.equal(response.ended, true);
    assert.equal(response.body, undefined);
  }
  assert.equal(f.calls.some(c => ['save', 'work'].includes(c[0])), false);
});

test('only POST is supported; origin, content type and response negotiation are enforced', async () => {
  const f = fixture();
  for (const method of ['GET', 'PUT', 'DELETE', 'OPTIONS']) {
    const response = await f.request('ping', {}, {method});
    assert.equal(response.code, 405);
    assert.equal(response.headers.allow, 'POST');
  }
  for (const bad of ['null', origin + '.evil', origin + '/', 'https://foreign.example']) {
    assert.equal((await f.request('ping', {}, {headers:{origin:bad}})).code, 403);
  }
  assert.equal(f.loads(), 0);
  assert.equal((await f.request('ping', {}, {headers:{origin}})).code, 200);
  assert.equal((await f.request('ping')).code, 200);
  assert.equal((await f.request('ping', {}, {headers:{'content-type':'text/plain'}})).code, 415);
  assert.equal((await f.request('ping', {}, {headers:{'content-type':'application/json; charset=utf-8'}})).code, 200);
  assert.equal((await f.request('ping', {}, {headers:{accept:'text/event-stream'}})).code, 406);
  assert.equal((await f.request('ping', {}, {headers:{accept:'application/json;q=0'}})).code, 406);
});

test('JSON-RPC envelopes and parse failures do not reach the domain services', async () => {
  const f = fixture();
  for (const body of [[], null, {}, {jsonrpc:'1.0', id:1, method:'ping'},
    {jsonrpc:'2.0', id:null, method:'ping'}, {jsonrpc:'2.0', id:1, method:'ping', params:[]},
    {jsonrpc:'2.0', id:1, method:'ping', ownerUids:['bob']}]) {
    const response = await f.request('ping', {}, {body});
    assert.equal(response.code, 400);
    assert.equal(response.body.error.code, -32600);
  }
  for (const body of ['{broken', Buffer.from('{broken')]) {
    const response = await f.request('ping', {}, {body});
    assert.equal(response.code, 400);
    assert.equal(response.body.error.code, -32700);
  }
  assert.equal(f.loads(), 0);
});

test('1 MiB cap covers parsed bodies, strings, buffers, content length and streamed bytes', async () => {
  const f = fixture();
  const huge = 'č'.repeat(524289);
  for (const options of [{body:huge}, {body:Buffer.from(huge)}, {body:{huge}},
    {headers:{'content-length':String(1024 * 1024 + 1)}}]) {
    assert.equal((await f.request('ping', {}, options)).code, 413);
  }
  const json = JSON.stringify({jsonrpc:'2.0', id:7, method:'ping'});
  const padded = json + ' '.repeat(1024 * 1024 - Buffer.byteLength(json));
  assert.equal((await f.request('ping', {}, {body:padded})).code, 200);
  for (const [chunks, expected] of [[[Buffer.from(json)], 200],
    [[Buffer.from(padded), Buffer.from(' ')], 413], [[huge], 413]]) {
    const req = Readable.from(chunks);
    req.method = 'POST';
    req.headers = {authorization:'Bearer alice', 'content-type':'application/json'};
    const res = {setHeader() {}, status(code) { this.code = code; return this; }, json(value) { this.body = value; return this; }};
    await f.handler(req, res);
    assert.equal(res.code, expected);
  }
});

test('identity enforces activation and scopes; failures are sanitized and challenge the resource', async () => {
  for (const status of [401, 403]) {
    const f = fixture({mcpIdentity:async (_req, _db, _auth, scope) => {
      assert.equal(scope, 'plans:draft');
      throw Object.assign(new Error('secret token, account, database internals'), {status});
    }});
    const response = await f.request('tools/call', {name:'save_draft', arguments:newDraft()});
    assert.equal(response.code, status);
    assert.match(response.headers['www-authenticate'], /scope="plans:draft"/);
    assert.equal(JSON.stringify(response.body).includes('secret'), false);
    assert.equal(f.calls.some(c => ['work', 'save'].includes(c[0])), false);
  }
  const invalid = fixture({mcpIdentity:async () => ({uid:''})});
  assert.equal((await invalid.request()).code, 401);
});

test('known domain statuses are safe tool errors; unexpected errors never leak internals', async () => {
  for (const status of [400, 403, 404, 409, 422, 429, 503, undefined, '409', 999]) {
    const f = fixture({saveDraft:async () => { throw Object.assign(new Error('secret document path and token'), {status}); }});
    const response = await f.request('tools/call', {name:'save_draft', arguments:newDraft()});
    assert.equal(response.code, 200);
    assert.equal(response.body.result.isError, true);
    assert.equal(toolData(response).status, Number.isInteger(status) && status !== 999 ? status : 503);
    assert.equal(JSON.stringify(response.body).includes('secret'), false);
  }
  const f = fixture({services:() => { throw new Error('private service account'); }});
  const response = await f.request();
  assert.equal(response.code, 503);
  assert.equal(JSON.stringify(response.body).includes('private'), false);
});
