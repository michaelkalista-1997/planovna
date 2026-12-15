import {readFile} from 'node:fs/promises';
import {createContext, runInContext} from 'node:vm';

const VERSIONS = ['2025-11-25', '2025-06-18'];
const LIMIT = 1024 * 1024;
const RESOURCE = '/.well-known/oauth-protected-resource/api/mcp';
const own = (value, key) => Object.hasOwn(value, key);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const obj = (properties, required = []) => ({type:'object', properties, required, additionalProperties:false});
const text = {type:'string', maxLength:30000};
const revision = {type:'integer', minimum:0, maximum:Number.MAX_SAFE_INTEGER};
const program = {type:'string', enum:['it', 'kb', 'gym']};
const planId = {anyOf:[{type:'integer', minimum:0, maximum:8}, {type:'string', pattern:'^u[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'}]};
const draftId = {type:'string', minLength:1, maxLength:128, pattern:'^[A-Za-z0-9_-]+$'};
const courseId = {type:'string', pattern:'^[0-9a-f]{24}$'};
const search = {type:'string', minLength:1, maxLength:100};
const row = obj({
  title:text, activity:text, skill:text,
  hours:{type:'integer', minimum:1, maximum:999},
  study:{type:'integer', minimum:0, maximum:999},
  term:{type:'integer', enum:[0, 1]},
  courseIds:{type:'array', maxItems:500, items:{type:'string', pattern:'^[\\w-]{1,128}$'}}
}, ['title', 'activity', 'skill', 'hours', 'study']);
const plan = obj({
  id:planId, custom:{type:'boolean'}, allowEmptyTerms:{type:'boolean'},
  grade:{type:'integer', minimum:1, maximum:4},
  type:{type:'string', enum:['code', 'net', 'chip', 'web', 'art', 'work']},
  name:{...text, minLength:1}, code:text, summary:text, link:text, year:text, date:text, approval:text,
  weekly:text, contentRevision:revision, skillRevision:revision,
  terms:{type:'array', minItems:2, maxItems:2, items:text},
  rows:{type:'array', maxItems:300, items:row}
}, ['grade', 'type', 'name', 'code', 'summary', 'link', 'year', 'date', 'approval', 'terms', 'rows']);

const tools = [
  ['list_my_plans', 'List only plans assigned to the authenticated teacher.', obj({program})],
  ['read_plan', 'Read an assigned plan and its current revision.', obj({program, id:planId}, ['program', 'id'])],
  ['list_drafts', 'List only drafts visible to the authenticated teacher.', obj({program})],
  ['read_draft', 'Read one of the authenticated teacher’s drafts.', obj({id:draftId}, ['id'])],
  ['save_draft', 'Save a draft for review. Does not approve or publish a plan. Omit plan.id and use baseRevision 0 for a new plan. For an existing numbered IT card, keep its ID and use term 0/1 on every row to change the number of topics.',
    obj({id:draftId, revision:{...revision, minimum:1}, program, plan, baseRevision:revision}, ['program', 'plan', 'baseRevision'])],
  ['read_reference', 'Read trusted repository curricula, skills, courses and seed plans. No external URLs are loaded.', obj({program})],
  ['read_haxagon_courses', 'Search a reviewed HAXAGON course outline snapshot: course names, topic areas, source links and existing IT topic recommendations. Use it when drafting topics; confirm current content in HAXAGON.', obj({courseId, query:search})]
].map(([name, description, inputSchema]) => ({name, description, inputSchema,
  annotations:{readOnlyHint:name !== 'save_draft', destructiveHint:false, openWorldHint:false}
}));

// Small, deliberately bounded JSON Schema subset shared by tool discovery and validation.
function matches(value, schema) {
  if (schema.anyOf) return schema.anyOf.some(s => matches(value, s));
  if (schema.enum && !schema.enum.includes(value)) return false;
  switch (schema.type) {
    case 'object':
      return object(value) && schema.required.every(k => own(value, k)) &&
        Object.keys(value).every(k => own(schema.properties, k) && matches(value[k], schema.properties[k]));
    case 'array':
      return Array.isArray(value) && value.length >= (schema.minItems || 0) &&
        value.length <= (schema.maxItems ?? Infinity) && value.every(v => matches(v, schema.items));
    case 'string':
      return typeof value === 'string' && value.length >= (schema.minLength || 0) &&
        value.length <= (schema.maxLength ?? Infinity) && (!schema.pattern || new RegExp(schema.pattern).test(value));
    case 'integer':
      return Number.isSafeInteger(value) && value >= (schema.minimum ?? -Infinity) && value <= (schema.maximum ?? Infinity);
    case 'boolean': return typeof value === 'boolean';
    default: return false;
  }
}

function validArguments(tool, args) {
  if (!matches(args, tool.inputSchema)) return false;
  if (tool.name === 'read_plan' && typeof args.id === 'number' && args.program !== 'it') return false;
  if (tool.name !== 'save_draft') return true;
  const p = args.plan;
  if (!p.name.trim() || Buffer.byteLength(JSON.stringify(p)) > 350000) return false;
  if (own(args, 'id') !== own(args, 'revision')) return false;
  if (own(args, 'id') && (args.revision < 1 || !own(p, 'id'))) return false;
  if (!own(args, 'id') && args.baseRevision === 0 && own(p, 'id')) return false;
  if (!own(p, 'id')) {
    if (args.baseRevision !== 0 || p.custom !== true) return false;
  } else if (p.custom === true) {
    if (typeof p.id !== 'string') return false;
  } else if (args.program !== 'it' || typeof p.id !== 'number') return false;
  if (p.custom === true) return p.rows.every(r => own(r, 'term'));
  const explicitTerms = p.rows.length > 0 && p.rows.every(r => own(r, 'term'));
  return explicitTerms || (p.rows.length === 8 && p.rows.every(r => !own(r, 'term')));
}

let referencePromise;
async function referenceData() {
  if (!referencePromise) referencePromise = (async () => {
    // These are fixed, trusted application scripts, never user-supplied code or paths.
    const files = ['source.js', 'skill-data.js', 'course-catalog.js', 'plans.js', 'haxagon.js'];
    const sources = await Promise.all([
      readFile(new URL('../source.js', import.meta.url), 'utf8'),
      readFile(new URL('../skill-data.js', import.meta.url), 'utf8'),
      readFile(new URL('../course-catalog.js', import.meta.url), 'utf8'),
      readFile(new URL('../plans.js', import.meta.url), 'utf8'),
      readFile(new URL('../haxagon.js', import.meta.url), 'utf8')
    ]);
    const context = createContext(Object.create(null), {codeGeneration:{strings:false, wasm:false}});
    for (let i = 0; i < files.length; i++) runInContext(sources[i], context, {filename:files[i], timeout:1000});
    return JSON.parse(runInContext('JSON.stringify({curricula:curriculum,skills:{programs:skillSources,key:keySkills},courses:courseNames,plans:seed,recommendations:haxagonIT})', context, {timeout:1000}));
  })().catch(error => { referencePromise = undefined; throw error; });
  return referencePromise;
}

let haxagonPromise;
async function haxagonData() {
  if (!haxagonPromise) haxagonPromise = readFile(new URL('../haxagon-topics.json', import.meta.url), 'utf8')
    .then(JSON.parse).catch(error => { haxagonPromise = undefined; throw error; });
  return haxagonPromise;
}

async function dependencies() {
  const [server, auth, drafts] = await Promise.all([
    import('../auth/server.js'), import('../auth/mcp-auth.js'), import('../auth/drafts-server.js')
  ]);
  return {services:server.services, mcpIdentity:auth.mcpIdentity, work:drafts.work, saveDraft:drafts.saveDraft};
}

const messages = {
  400:'Invalid request.', 401:'Bearer authentication required.', 403:'Access denied.',
  404:'Not found.', 409:'Revision conflict. Read the current revision and try again.',
  413:'Request exceeds 1 MiB.', 422:'Invalid plan or draft.', 429:'Too many requests.',
  500:'Unable to complete the request.', 503:'Service unavailable.'
};
function failure(status) { return Object.assign(new Error(messages[status]), {status}); }
function safeFailure(error) {
  const status = Number.isInteger(error?.status) && own(messages, error.status) ? error.status : 503;
  return {status, error:messages[status]};
}
function result(data, isError = false) {
  return {content:[{type:'text', text:JSON.stringify(data)}], structuredContent:data, ...(isError ? {isError:true} : {})};
}
function projectPlan(record) {
  return {program:record.program, plan:record.plan, revision:record.revision};
}
function projectDraft(record) {
  const {id, program, plan, baseRevision, revision, status, current} = record;
  return {id, program, plan, baseRevision, revision, status, current};
}

async function callTool(name, args, deps, db, user, origin) {
  if (name === 'read_haxagon_courses') {
    const [reference, outline] = await Promise.all([referenceData(), haxagonData()]);
    const courses = Object.entries(reference.courses).map(([id, name]) => ({
      id, name, url:`https://haxagon.xyz/course/${id}`,
      topics:outline.topics[id] || [],
      recommendedUse:Object.entries(reference.recommendations).flatMap(([subjectCode, entries]) =>
        entries.filter(([, course]) => course === id).map(([topicNumber, , note]) => ({subjectCode, topicNumber, note})))
    })).filter(course => (!args.courseId || course.id === args.courseId) &&
      (!args.query || [course.name, ...course.topics, ...course.recommendedUse.map(item => item.note)]
        .some(value => value.toLocaleLowerCase('cs').includes(args.query.toLocaleLowerCase('cs')))));
    return {checkedAt:outline.checkedAt, source:outline.source,
      recommendationsSource:'Vazby na témata původních IT plánů jsou doporučení Plánovny, nikoli součást osnov HAXAGONu.', courses};
  }
  if (name === 'read_reference') {
    const data = await referenceData();
    if (!args.program) return {curricula:data.curricula, skills:data.skills, courses:data.courses, plans:data.plans};
    return {curricula:args.program === 'it' ? data.curricula : [],
      skills:{vocational:data.skills.programs[args.program], key:data.skills.key},
      courses:data.courses, plans:args.program === 'it' ? data.plans : []};
  }
  if (name === 'save_draft') {
    const saved = await deps.saveDraft(db, user, args);
    return {id:saved.id, revision:saved.revision, reviewUrl:origin + '/#navrhy-' + encodeURIComponent(saved.id)};
  }
  // The domain service is the ownership boundary. Never enumerate Firestore directly,
  // or fall back to the public export for a plan absent from this user's work.
  const work = await deps.work(db, user);
  if (name === 'list_my_plans') return {plans:work.plans.filter(p => !args.program || p.program === args.program).map(projectPlan)};
  if (name === 'list_drafts') return {drafts:work.drafts.filter(d => !args.program || d.program === args.program).map(projectDraft)};
  if (name === 'read_plan') {
    const found = work.plans.find(p => p.program === args.program && p.plan.id === args.id);
    if (!found) throw failure(404);
    return projectPlan(found);
  }
  const found = work.drafts.find(d => d.id === args.id);
  if (!found) throw failure(404);
  return projectDraft(found);
}

async function bodyOf(req) {
  const length = req.headers?.['content-length'];
  if (length !== undefined && (!/^\d+$/.test(String(length)) || Number(length) > LIMIT)) throw failure(413);
  if (req.body !== undefined) {
    const raw = Buffer.isBuffer(req.body) ? req.body : typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
    if (Buffer.byteLength(raw) > LIMIT) throw failure(413);
    return JSON.parse(Buffer.isBuffer(raw) ? raw.toString('utf8') : raw);
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += bytes.length;
    if (size > LIMIT) throw failure(413);
    chunks.push(bytes);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

/** Injectable services keep transport tests independent of Firebase and live accounts. */
export function createMcpHandler({loadDependencies = dependencies, origin = process.env.PLANOVNA_ORIGIN || 'https://planovna.vercel.app'} = {}) {
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Vary', 'Origin');
    const reply = (status, data) => res.status(status).json(data);
    const rpcError = (status, id, code, message) => reply(status, {jsonrpc:'2.0', id, error:{code, message}});
    if (req.headers?.origin !== undefined && req.headers.origin !== origin) return reply(403, {error:messages[403]});
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return reply(405, {error:'Method not allowed.'});
    }
    let id = null;
    let scope = 'plans:read';
    const challenge = status => {
      if (status === 401 || status === 403) res.setHeader('WWW-Authenticate',
        `Bearer resource_metadata="${new URL(RESOURCE, origin).href}", scope="${scope}"${status === 403 ? ', error="insufficient_scope"' : ''}`);
    };
    try {
      // Check the header before loading services; session cookies are never credentials.
      if (typeof req.headers?.authorization !== 'string' || !/^Bearer [A-Za-z0-9\-._~+/]+=*$/i.test(req.headers.authorization)) throw failure(401);
      if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) return reply(415, {error:'Content-Type must be application/json.'});
      const accept = req.headers.accept;
      if (accept && !accept.split(',').some(t => /^(application\/json|\*\/\*)(?:\s*;|$)/i.test(t.trim()) && !/;\s*q=0(?:\.0*)?(?:\s*;|$)/i.test(t))) return reply(406, {error:'Accept must include application/json.'});
      const version = req.headers['mcp-protocol-version'];
      if (version !== undefined && !VERSIONS.includes(version)) return rpcError(400, null, -32600, 'Unsupported MCP protocol version.');
      let request;
      try { request = await bodyOf(req); }
      catch (error) {
        if (error.status === 413) throw error;
        return rpcError(400, null, -32700, 'Parse error.');
      }
      if (!object(request) || request.jsonrpc !== '2.0' || typeof request.method !== 'string' ||
          (own(request, 'id') && !(typeof request.id === 'string' || Number.isSafeInteger(request.id))) ||
          (own(request, 'params') && !object(request.params)) ||
          Object.keys(request).some(k => !['jsonrpc', 'id', 'method', 'params'].includes(k))) return rpcError(400, null, -32600, 'Invalid Request.');
      id = request.id ?? null;
      const params = request.params || {};
      if (request.method === 'tools/call' && params.name === 'save_draft') scope = 'plans:draft';
      const deps = await loadDependencies();
      const {db, auth} = await deps.services();
      const bearerRequest = Object.create(req);
      bearerRequest.headers = {...req.headers};
      delete bearerRequest.headers.cookie;
      const user = await deps.mcpIdentity(bearerRequest, db, auth, scope);
      if (typeof user?.uid !== 'string' || !user.uid) throw failure(401);
      if (!own(request, 'id')) return res.status(202).end();
      const send = data => reply(200, {jsonrpc:'2.0', id, result:data});
      if (request.method === 'initialize') {
        if (typeof params.protocolVersion !== 'string' || !object(params.capabilities) ||
            !object(params.clientInfo) || typeof params.clientInfo.name !== 'string' || typeof params.clientInfo.version !== 'string') return rpcError(200, id, -32602, 'Invalid params.');
        return send({protocolVersion:VERSIONS.includes(params.protocolVersion) ? params.protocolVersion : VERSIONS[0],
          capabilities:{tools:{}}, serverInfo:{name:'planovna', version:'1.0.0'}});
      }
      if (request.method === 'ping') return send({});
      if (request.method === 'tools/list') return send({tools:structuredClone(tools)});
      if (request.method !== 'tools/call') return rpcError(200, id, -32601, 'Method not found.');
      const tool = tools.find(t => t.name === params.name);
      const args = own(params, 'arguments') ? params.arguments : {};
      if (!tool || Object.keys(params).some(k => !['name', 'arguments', '_meta'].includes(k)) || !validArguments(tool, args)) return rpcError(200, id, -32602, 'Unknown tool or invalid arguments.');
      try { return send(result(await callTool(tool.name, args, deps, db, user, origin))); }
      catch (error) { return send(result(safeFailure(error), true)); }
    } catch (error) {
      const safe = safeFailure(error);
      challenge(safe.status);
      return rpcError(safe.status, id, -32000, safe.error);
    }
  };
}

export default createMcpHandler();
