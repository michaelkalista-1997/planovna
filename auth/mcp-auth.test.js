import test from 'node:test';
import assert from 'node:assert/strict';
import {createOAuthService, digest, mcpIdentity, validRedirect, ACCESS_SECONDS} from './mcp-auth.js';
import {oauthMetadata} from './oauth-meta.js';
import {createOAuthHandler, readBody} from '../api/oauth.js';

const origin = 'https://planovna.example', resource = origin + '/api/mcp';
process.env.PLANOVNA_ORIGIN = origin;
const verifier = 'x'.repeat(43), otherVerifier = 'y'.repeat(43);
// Atomic, serialized transactions with rollback on error, so replay tests use real state transitions.
function database() {
  const data = new Map(); let queue = Promise.resolve();
  const snapshot = path => ({id: path.split('/').at(-1), exists: data.has(path), data: () => structuredClone(data.get(path))});
  const db = {
    data,
    doc: path => ({path, get: async () => snapshot(path), set: async value => { data.set(path, structuredClone(value)); }}),
    collection: name => ({where: (field, op, value) => ({get: async () => ({docs: [...data.keys()].filter(path => path.startsWith(name + '/') && data.get(path)[field] === value).map(snapshot)})})}),
    runTransaction: callback => {
      const result = queue.then(async () => {
        const writes = [];
        const tx = {get: async ref => snapshot(ref.path), set: (ref, value) => writes.push([ref.path, value]),
          update: (ref, value) => writes.push([ref.path, {...data.get(ref.path), ...value}])};
        const output = await callback(tx);
        for (const [path, value] of writes) data.set(path, structuredClone(value));
        return output;
      });
      queue = result.catch(() => {});
      return result;
    },
  };
  return db;
}
function fixture() {
  const db = database(); let timestamp = Date.now(), counter = 0;
  const account = {uid: 'teacher1', email: 'teacher@ssps.cz', emailVerified: true, disabled: false, providerData: [{providerId: 'password'}]};
  db.data.set('teachers/teacher1', {active: true, role: 'teacher'});
  const auth = {getUser: async uid => { if (uid !== account.uid) throw Error('missing'); return structuredClone(account); }};
  const identity = async req => { if (!req.headers?.cookie) throw Error('missing'); return {uid: req.uid || account.uid}; };
  const req = {headers: {cookie: 'session', origin}, uid: 'teacher1'};
  const service = createOAuthService({db, auth, identity, origin, now: () => timestamp, random: () => digest(String(++counter))});
  return {db, auth, account, identity, req, service, advance: ms => { timestamp += ms; }};
}
async function pending(f, changes = {}) {
  const client = await f.service.register({client_name: '<img src=x onerror=alert(1)>', redirect_uris: ['https://client.example/cb?keep=1']});
  const params = {client_id: client.client_id, redirect_uri: client.redirect_uris[0], response_type: 'code', resource,
    scope: 'plans:read plans:draft', code_challenge_method: 'S256', code_challenge: digest(verifier), state: 'opaque state', ...changes};
  const path = await f.service.authorize(f.req, params);
  const requestId = new URL(path, origin).searchParams.get('mcp_request');
  return {client, params, requestId};
}
async function authorized(f) {
  const p = await pending(f);
  const response = await f.service.consent(f.req, {request_id: p.requestId, decision: 'allow'});
  const url = new URL(response.redirect_url), code = url.searchParams.get('code');
  return {...p, url, code, exchange: {grant_type: 'authorization_code', client_id: p.client.client_id,
    redirect_uri: p.params.redirect_uri, resource, code, code_verifier: verifier}};
}
const rejects = (fn, error) => assert.rejects(fn, e => e.message === error);
function response() {
  return {headers: {}, statusCode: 0, body: undefined, setHeader(key, value) { this.headers[key] = value; },
    status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; }, end() { return this; }};
}

test('edge-safe metadata uses actual op endpoints, exact resource, S256 and no refresh/revocation promise', () => {
  const metadata = oauthMetadata(origin);
  assert.equal(metadata.protectedResource.resource, resource);
  assert.equal(metadata.authorizationServer.authorization_endpoint, origin + '/api/oauth?op=authorize');
  assert.equal(metadata.authorizationServer.token_endpoint, origin + '/api/oauth?op=token');
  assert.deepEqual(metadata.authorizationServer.grant_types_supported, ['authorization_code']);
  assert.deepEqual(metadata.authorizationServer.code_challenge_methods_supported, ['S256']);
  assert.equal(metadata.authorizationServer.revocation_endpoint, undefined);
  for (const invalid of [origin + '/', 'http://example.com', origin + '/path', origin + '?q=1']) assert.throws(() => oauthMetadata(invalid));
});
test('registration validates exact HTTPS/loopback URI lists; arbitrary metadata URLs are never fetched', async () => {
  const f = fixture();
  for (const uri of ['https://client.example/cb?q=1', 'http://127.0.0.1/callback', 'http://127.0.0.1:8080/cb', 'http://127.0.0.1:49152/callback', 'http://[::1]:8080/cb', 'http://localhost:3000/cb']) assert.equal(validRedirect(uri), true);
  for (const uri of ['http://client.example/cb', 'https://user:pass@client.example', 'https://client.example/#fragment', 'https://client.example/#', 'javascript:alert(1)', 'http://127.0.0.1.evil/cb', 'https://client.example/\\evil']) assert.equal(validRedirect(uri), false);
  for (const body of [{redirect_uris: []}, {redirect_uris: ['http://evil/cb']}, {redirect_uris: Array(11).fill('https://ok/cb')}]) await rejects(() => f.service.register(body), 'invalid_request');
  const client = await f.service.register({redirect_uris: ['https://client.example/exact'], client_uri: 'http://169.254.169.254/'});
  assert.equal(client.client_uri, undefined);
  const params = {client_id: client.client_id, redirect_uri: 'https://client.example/exact/', response_type: 'code', resource,
    scope: 'plans:read', code_challenge_method: 'S256', code_challenge: digest(verifier)};
  await rejects(() => f.service.authorize(f.req, params), 'invalid_client');
});
test('HTTP registration accepts Claude Code grants and loopback callback, normalizes unsupported metadata', async () => {
  const f = fixture(), handler = createOAuthHandler({getServices: () => f, verifyIdentity: f.identity, origin: () => origin});
  const redirect = 'http://127.0.0.1:49152/callback';
  const result = response();
  await handler({method: 'POST', url: '/api/oauth?op=register', headers: {'content-type': 'application/json'},
    body: {redirect_uris: [redirect], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code', 'token'],
      token_endpoint_auth_method: 'client_secret_basic', client_name: 'Claude Code', unknown_extension: {extra: true}}}, result);
  assert.equal(result.statusCode, 201);
  assert.equal(result.body.redirect_uris[0], redirect);
  assert.deepEqual(result.body.grant_types, ['authorization_code']);
  assert.deepEqual(result.body.response_types, ['code']);
  assert.equal(result.body.token_endpoint_auth_method, 'none');
  assert.equal(result.body.unknown_extension, undefined);
  assert.equal(result.body.client_name, 'Claude Code');
  assert.ok(f.db.data.has('oauthClients/' + result.body.client_id));
  const invalid = response();
  await handler({method: 'POST', url: '/api/oauth?op=register', headers: {'content-type': 'application/json'},
    body: {redirect_uris: ['http://127.0.0.1.evil/callback'], grant_types: ['authorization_code', 'refresh_token']}}, invalid);
  assert.equal(invalid.statusCode, 400);
});
test('complete explicit consent flow, hashed storage and bound MCP identity', async () => {
  const f = fixture(), p = await pending(f);
  const listed = await f.service.connections(f.req, p.requestId);
  assert.deepEqual(listed.pending.scopes, ['plans:read', 'plans:draft']);
  assert.equal(listed.pending.redirect_uri, p.params.redirect_uri);
  assert.equal(JSON.stringify(listed).includes('challenge'), false);
  const result = await f.service.consent(f.req, {request_id: p.requestId, decision: 'allow'});
  const url = new URL(result.redirect_url), code = url.searchParams.get('code');
  assert.equal(url.origin, 'https://client.example'); assert.equal(url.searchParams.get('keep'), '1');
  assert.equal(url.searchParams.get('state'), 'opaque state'); assert.equal(url.searchParams.get('iss'), origin);
  const token = await f.service.token({grant_type: 'authorization_code', client_id: p.client.client_id, redirect_uri: p.params.redirect_uri, resource, code, code_verifier: verifier});
  assert.equal(token.expires_in, ACCESS_SECONDS); assert.equal(token.refresh_token, undefined);
  assert.ok(f.db.data.has('oauthTokens/' + digest(token.access_token)));
  assert.equal(JSON.stringify([...f.db.data]).includes(token.access_token), false);
  assert.equal(JSON.stringify([...f.db.data]).includes(code), false);
  assert.deepEqual(await mcpIdentity({headers: {authorization: 'Bearer ' + token.access_token}}, f.db, f.auth, 'plans:draft'), {uid: 'teacher1', email: 'teacher@ssps.cz'});
});
test('single-use consent and deny never creates a grant/code; CSRF and other-user requests fail', async () => {
  const f = fixture(), p = await pending(f);
  await rejects(() => f.service.consent({...f.req, headers: {...f.req.headers, origin: 'https://evil.example'}}, {request_id: p.requestId, decision: 'allow'}), 'access_denied');
  f.db.data.set('teachers/teacher2', {active: true});
  const originalGetUser = f.auth.getUser;
  f.auth.getUser = async uid => ({...await originalGetUser('teacher1'), uid});
  await rejects(() => f.service.consent({...f.req, uid: 'teacher2'}, {request_id: p.requestId, decision: 'allow'}), 'access_denied');
  const result = await f.service.consent(f.req, {request_id: p.requestId, decision: 'deny'});
  assert.equal(new URL(result.redirect_url).searchParams.get('error'), 'access_denied');
  assert.equal([...f.db.data.keys()].some(k => k.startsWith('oauthCodes/') || k.startsWith('oauthGrants/')), false);
  await rejects(() => f.service.consent(f.req, {request_id: p.requestId, decision: 'allow'}), 'access_denied');
});
test('token rejects wrong PKCE/client/redirect/resource then permits correct exchange', async () => {
  const f = fixture(), p = await authorized(f);
  for (const patch of [{code_verifier: otherVerifier}, {client_id: digest('wrong')}, {redirect_uri: 'https://client.example/cb'}, {resource: resource + '/'}, {code_verifier: 'short'}])
    await rejects(() => f.service.token({...p.exchange, ...patch}), 'invalid_grant');
  const token = await f.service.token(p.exchange);
  assert.ok(token.access_token);
});
test('concurrent code exchange issues one token and replay revokes its grant', async () => {
  const f = fixture(), p = await authorized(f);
  const result = await Promise.allSettled([f.service.token(p.exchange), f.service.token(p.exchange)]);
  assert.equal(result.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal([...f.db.data.keys()].filter(k => k.startsWith('oauthTokens/')).length, 1);
  const token = result.find(r => r.status === 'fulfilled').value;
  await rejects(() => mcpIdentity({headers: {authorization: 'Bearer ' + token.access_token}}, f.db, f.auth, 'plans:read'), 'invalid_token');
});
test('pending and code strict expiry bounds', async () => {
  const f = fixture(), p = await pending(f);
  f.advance(10 * 60_000);
  await rejects(() => f.service.consent(f.req, {request_id: p.requestId, decision: 'allow'}), 'access_denied');
  const g = fixture(), code = await authorized(g);
  g.advance(5 * 60_000);
  await rejects(() => g.service.token(code.exchange), 'invalid_grant');
});
test('revocation is user-owned and invalidates previously issued bearer immediately', async () => {
  const f = fixture(), p = await authorized(f), token = await f.service.token(p.exchange);
  const listed = await f.service.connections(f.req);
  assert.equal(listed.connections.length, 1);
  assert.equal(listed.connections[0].client_id, undefined);
  await rejects(() => f.service.revoke(f.req, {grant_id: digest('another-user')}), 'access_denied');
  const foreignId = digest('foreign-grant');
  f.db.data.set('oauthGrants/' + foreignId, {...f.db.data.get('oauthGrants/' + listed.connections[0].id), uid: 'teacher2'});
  await rejects(() => f.service.revoke(f.req, {grant_id: foreignId}), 'access_denied');
  assert.equal(f.db.data.get('oauthGrants/' + foreignId).revokedAt, null);
  await f.service.revoke(f.req, {grant_id: listed.connections[0].id});
  assert.equal((await f.service.connections(f.req)).connections.length, 0);
  await rejects(() => mcpIdentity({headers: {authorization: 'Bearer ' + token.access_token}}, f.db, f.auth, 'plans:read'), 'invalid_token');
});
test('bearers require current account/password provider, active teacher, exact audience and scopes', async () => {
  const f = fixture(), p = await authorized(f), token = await f.service.token(p.exchange);
  const req = {headers: {authorization: 'Bearer ' + token.access_token}};
  for (const patch of [{disabled: true}, {emailVerified: false}, {email: 'teacher@evil.example'}, {providerData: [{providerId: 'google.com'}]}]) {
    const before = structuredClone(f.account); Object.assign(f.account, patch);
    await rejects(() => mcpIdentity(req, f.db, f.auth, 'plans:read'), 'invalid_token'); Object.assign(f.account, before);
  }
  f.db.data.set('teachers/teacher1', {active: false, role: 'teacher'});
  await rejects(() => mcpIdentity(req, f.db, f.auth, 'plans:read'), 'invalid_token');
  f.db.data.set('teachers/teacher1', {active: true});
  const stored = f.db.data.get('oauthTokens/' + digest(token.access_token));
  stored.scopes = ['plans:read'];
  await rejects(() => mcpIdentity(req, f.db, f.auth, 'plans:draft'), 'insufficient_scope');
  await rejects(() => mcpIdentity(req, f.db, f.auth, 'plans:approve'), 'insufficient_scope');
  stored.resource = resource + '/';
  await rejects(() => mcpIdentity(req, f.db, f.auth, 'plans:read'), 'invalid_token'); stored.resource = resource;
  stored.expiresAt = Date.now();
  await rejects(() => mcpIdentity(req, f.db, f.auth, 'plans:read'), 'invalid_token');
  await rejects(() => mcpIdentity({headers: {cookie: 'session'}}, f.db, f.auth, 'plans:read'), 'invalid_token');
});
test('public limits persist across instances and reset only at window boundary', async () => {
  const f = fixture();
  for (let i = 0; i < 10; i++) await f.service.rateLimit('register', 'ip');
  const second = createOAuthService({db: f.db, auth: f.auth, identity: f.identity, origin});
  await rejects(() => second.rateLimit('register', 'ip'), 'slow_down');
  f.advance(60_000); await f.service.rateLimit('register', 'ip');
  for (let i = 0; i < 60; i++) await f.service.rateLimit('token', 'ip');
  await rejects(() => f.service.rateLimit('token', 'ip'), 'slow_down');
});
test('HTTP body limits reject oversized parsed and streaming payloads, duplicate form params and unsupported types', async () => {
  for (const req of [{headers: {'content-type': 'application/json'}, body: {x: 'a'.repeat(16384)}},
    {headers: {'content-type': 'application/json', 'content-length': '20000'}, body: {}},
    {headers: {'content-type': 'application/x-www-form-urlencoded'}, body: 'code=a&code=b'},
    {headers: {'content-type': 'text/plain'}, body: '{}'},
    {headers: {'content-type': 'application/json'}, body: '{invalid'},
    {headers: {'content-type': 'application/json'}, async *[Symbol.asyncIterator]() { yield Buffer.alloc(16385); }}])
    await assert.rejects(() => readBody(req));
  assert.deepEqual({...await readBody({headers: {'content-type': 'application/x-www-form-urlencoded'}, body: 'code=a&client_id=b'})}, {code: 'a', client_id: 'b'});
});
test('HTTP authorize login redirects only after validation; token uses no cookie; safe errors/no-store', async () => {
  const f = fixture(), p = await pending(f);
  const handler = createOAuthHandler({getServices: () => f, verifyIdentity: f.identity, origin: () => origin});
  const params = new URLSearchParams({op: 'authorize', ...p.params});
  const req = {method: 'GET', url: '/api/oauth?' + params, headers: {}};
  const login = response(); await handler(req, login);
  assert.equal(login.statusCode, 302); assert.ok(login.headers.Location.startsWith('/login.html?next=%2Fapi%2Foauth'));
  assert.equal(login.headers['Cache-Control'], 'no-store'); assert.equal(login.headers.Pragma, 'no-cache'); assert.equal(login.headers.Vary, 'Cookie, Origin');
  const invalid = response(); await handler({...req, url: req.url + '&resource=bad'}, invalid);
  assert.equal(invalid.statusCode, 400); assert.equal(invalid.headers.Location, undefined);
  const code = await authorized(f), token = response();
  await handler({method: 'POST', url: '/api/oauth?op=token', headers: {'content-type': 'application/x-www-form-urlencoded'}, body: new URLSearchParams(code.exchange).toString()}, token);
  assert.equal(token.statusCode, 200); assert.ok(token.body.access_token);
  const broken = createOAuthHandler({getServices: () => { throw Error('secret private key'); }, origin: () => origin}), failure = response();
  await broken({method: 'GET', url: '/api/oauth?op=connections', headers: {}}, failure);
  assert.deepEqual(failure.body, {error: 'temporarily_unavailable'});
});
