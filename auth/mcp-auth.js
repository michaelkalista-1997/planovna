import {createHash, randomBytes} from 'node:crypto';
import {MCP_SCOPES, oauthMetadata} from './oauth-meta.js';

export const ACCESS_SECONDS = 3600;
const CODE_MS = 5 * 60_000, PENDING_MS = 10 * 60_000, GRANT_MS = 30 * 86400_000;
export const digest = value => createHash('sha256').update(value).digest('base64url');
export class OAuthError extends Error {
  constructor(error, status = 400) { super(error); this.status = status; }
}
const fail = (error = 'invalid_request', status = 400) => { throw new OAuthError(error, status); };
const opaque = value => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);
const text = (value, max = 2048) => typeof value === 'string' && value.length > 0 && value.length <= max;
const activeTeacher = profile => profile?.active === true && (profile.role == null || ['teacher', 'admin'].includes(profile.role));
const accountAllowed = account => account && !account.disabled && account.emailVerified === true &&
  /^[^@\s]+@ssps\.cz$/i.test(account.email || '') && account.providerData?.some(p => p.providerId === 'password');
export function validRedirect(value) {
  if (!text(value)) return false;
  try {
    const u = new URL(value);
    return !u.username && !u.password && !value.includes('#') && !/[\s\\]/.test(value) &&
      (u.protocol === 'https:' || (u.protocol === 'http:' && ['127.0.0.1', '[::1]', 'localhost'].includes(u.hostname)));
  } catch { return false; }
}
function scopes(value) {
  if (!text(value, 100)) fail('invalid_scope');
  const result = value.split(' ');
  if (new Set(result).size !== result.length || result.some(s => !MCP_SCOPES.includes(s))) fail('invalid_scope');
  return result;
}
const live = (doc, now) => doc && Number.isFinite(doc.expiresAt) && doc.expiresAt > now;
const record = (data, expiresAt) => ({...data, expiresAt, cleanupAt: new Date(expiresAt)});

// All bearer authentication checks current account/profile and current grant, never cookies.
export async function mcpIdentity(req, db, auth, scope) {
  if (!MCP_SCOPES.includes(scope)) fail('insufficient_scope', 403);
  const match = /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(req.headers?.authorization || '');
  if (!match) fail('invalid_token', 401);
  const now = Date.now(), token = (await db.doc(`oauthTokens/${digest(match[1])}`).get()).data();
  const resource = oauthMetadata(process.env.PLANOVNA_ORIGIN).protectedResource.resource;
  if (!live(token, now) || token.resource !== resource || !opaque(token.grantId) || !text(token.uid, 128)) fail('invalid_token', 401);
  const [grantSnap, profileSnap, account] = await Promise.all([
    db.doc(`oauthGrants/${token.grantId}`).get(), db.doc(`teachers/${token.uid}`).get(),
    auth.getUser(token.uid).catch(() => null),
  ]);
  const grant = grantSnap.data();
  if (!live(grant, now) || grant.revokedAt != null || grant.uid !== token.uid || grant.clientId !== token.clientId ||
      grant.resource !== resource || !accountAllowed(account) || !activeTeacher(profileSnap.data())) fail('invalid_token', 401);
  if (!token.scopes?.includes(scope) || !grant.scopes?.includes(scope)) fail('insufficient_scope', 403);
  return {uid: token.uid, email: account.email};
}

// Injectable clock/entropy/session verifier allow deterministic transaction tests.
export function createOAuthService({db, auth, identity, origin, now = Date.now, random = () => randomBytes(32).toString('base64url')}) {
  const resource = oauthMetadata(origin).protectedResource.resource;
  const ref = (collection, id) => db.doc(`${collection}/${id}`);
  async function current(req) {
    let user;
    try { user = await identity(req, auth); } catch { fail('login_required', 401); }
    if (!text(user?.uid, 128) || user.uid.includes('/')) fail('access_denied', 403);
    const [account, profile] = await Promise.all([auth.getUser(user.uid).catch(() => null), ref('teachers', user.uid).get()]);
    if (!accountAllowed(account) || !activeTeacher(profile.data())) fail('access_denied', 403);
    return {uid: user.uid, email: account.email};
  }
  function sameOrigin(req) { if (req.headers?.origin !== origin) fail('access_denied', 403); }
  async function rateLimit(kind, address = 'unknown') {
    // Fixed windows are persisted, with both per-address and service-wide bounds.
    const window = Math.floor(now() / 60_000), limit = kind === 'register' ? 10 : 60;
    const keys = [ref('oauthRateLimits', digest(`${kind}:${window}:${address}`)), ref('oauthRateLimits', digest(`${kind}:${window}:global`))];
    await db.runTransaction(async tx => {
      const docs = await Promise.all(keys.map(key => tx.get(key)));
      if (docs.some((d, i) => (d.data()?.count || 0) >= (i ? limit * 20 : limit))) fail('slow_down', 429);
      keys.forEach((key, i) => tx.set(key, record({count: (docs[i].data()?.count || 0) + 1}, (window + 2) * 60_000)));
    });
  }
  async function register(body) {
    if (!Array.isArray(body.redirect_uris) || body.redirect_uris.length < 1 || body.redirect_uris.length > 10 ||
        !body.redirect_uris.every(validRedirect) || new Set(body.redirect_uris).size !== body.redirect_uris.length ||
        (body.token_endpoint_auth_method != null && body.token_endpoint_auth_method !== 'none') ||
        (body.grant_types != null && (!Array.isArray(body.grant_types) || body.grant_types.length !== 1 || body.grant_types[0] !== 'authorization_code')) ||
        (body.response_types != null && (!Array.isArray(body.response_types) || body.response_types.length !== 1 || body.response_types[0] !== 'code')) ||
        (body.client_name != null && (!text(body.client_name, 120) || /[\u0000-\u001f\u007f]/.test(body.client_name)))) fail();
    const clientId = random(), client = {client_id: clientId, client_name: body.client_name || 'MCP klient', redirect_uris: body.redirect_uris,
      token_endpoint_auth_method: 'none', grant_types: ['authorization_code'], response_types: ['code']};
    await ref('oauthClients', clientId).set({...client, createdAt: now()});
    return client;
  }
  async function authorize(req, params) {
    // Validate before login; never redirect errors to an unvalidated client URL.
    if (params.response_type !== 'code' || !opaque(params.client_id) || !validRedirect(params.redirect_uri) ||
        params.resource !== resource || params.code_challenge_method !== 'S256' || !opaque(params.code_challenge) ||
        (params.state != null && !text(params.state, 1024))) fail();
    const requestedScopes = scopes(params.scope);
    const client = (await ref('oauthClients', params.client_id).get()).data();
    if (!client || !client.redirect_uris.includes(params.redirect_uri)) fail('invalid_client');
    const user = await current(req), pendingId = random();
    await ref('oauthPending', digest(pendingId)).set(record({uid: user.uid, clientId: params.client_id, clientName: client.client_name,
      redirectUri: params.redirect_uri, resource, scopes: requestedScopes, challenge: params.code_challenge, state: params.state ?? null}, now() + PENDING_MS));
    return `/?mcp_request=${pendingId}#mcp`;
  }
  const safePending = pending => ({client_name: pending.clientName, redirect_uri: pending.redirectUri, scopes: pending.scopes, expires_at: pending.expiresAt});
  const safeGrant = (id, grant) => ({id, client_name: grant.clientName, redirect_uri: grant.redirectUri, scopes: grant.scopes, created_at: grant.createdAt, expires_at: grant.expiresAt});
  async function connections(req, pendingId) {
    const user = await current(req);
    let pending = null;
    if (pendingId != null) {
      if (!opaque(pendingId)) fail();
      const data = (await ref('oauthPending', digest(pendingId)).get()).data();
      if (!live(data, now()) || data.uid !== user.uid || data.usedAt != null) fail('invalid_request');
      pending = safePending(data);
    }
    // Single-field query: no composite Firestore index required.
    const docs = await db.collection('oauthGrants').where('uid', '==', user.uid).get();
    return {pending, connections: docs.docs.filter(d => live(d.data(), now()) && d.data().revokedAt == null).map(d => safeGrant(d.id, d.data()))};
  }
  async function consent(req, body) {
    sameOrigin(req);
    const user = await current(req);
    if (!opaque(body.request_id) || !['allow', 'deny'].includes(body.decision)) fail();
    const pendingRef = ref('oauthPending', digest(body.request_id));
    const code = random(), grantId = random(), timestamp = now();
    return db.runTransaction(async tx => {
      const pending = (await tx.get(pendingRef)).data(), teacher = (await tx.get(ref('teachers', user.uid))).data();
      if (!live(pending, timestamp) || pending.uid !== user.uid || pending.usedAt != null || !activeTeacher(teacher)) fail('access_denied', 403);
      const callback = new URL(pending.redirectUri);
      callback.searchParams.delete('code'); callback.searchParams.delete('error'); callback.searchParams.delete('state');
      callback.searchParams.set('iss', origin);
      if (pending.state != null) callback.searchParams.set('state', pending.state);
      tx.update(pendingRef, {usedAt: timestamp});
      if (body.decision === 'deny') callback.searchParams.set('error', 'access_denied');
      else {
        tx.set(ref('oauthGrants', grantId), record({uid: user.uid, clientId: pending.clientId, clientName: pending.clientName,
          redirectUri: pending.redirectUri, resource, scopes: pending.scopes, createdAt: timestamp, revokedAt: null}, timestamp + GRANT_MS));
        tx.set(ref('oauthCodes', digest(code)), record({uid: user.uid, grantId, clientId: pending.clientId,
          redirectUri: pending.redirectUri, resource, scopes: pending.scopes, challenge: pending.challenge, usedAt: null}, timestamp + CODE_MS));
        callback.searchParams.set('code', code);
      }
      return {redirect_url: callback.href};
    });
  }
  async function token(body) {
    if (body.grant_type !== 'authorization_code') fail('unsupported_grant_type');
    if (!opaque(body.code) || !opaque(body.client_id) || !validRedirect(body.redirect_uri) || body.resource !== resource ||
        !text(body.code_verifier, 128) || !/^[A-Za-z0-9._~-]{43,128}$/.test(body.code_verifier)) fail('invalid_grant');
    const codeRef = ref('oauthCodes', digest(body.code)), accessToken = random(), timestamp = now();
    const result = await db.runTransaction(async tx => {
      const code = (await tx.get(codeRef)).data();
      if (!live(code, timestamp) || code.clientId !== body.client_id || code.redirectUri !== body.redirect_uri ||
          code.resource !== body.resource || code.challenge !== digest(body.code_verifier)) return null;
      const grantRef = ref('oauthGrants', code.grantId), grant = (await tx.get(grantRef)).data();
      const profile = (await tx.get(ref('teachers', code.uid))).data();
      if (code.usedAt != null) { if (grant) tx.update(grantRef, {revokedAt: timestamp}); return null; }
      if (!live(grant, timestamp) || grant.revokedAt != null || grant.uid !== code.uid || grant.clientId !== code.clientId ||
          grant.resource !== resource || !activeTeacher(profile)) return null;
      const account = await auth.getUser(code.uid).catch(() => null);
      if (!accountAllowed(account)) return null;
      tx.update(codeRef, {usedAt: timestamp});
      tx.set(ref('oauthTokens', digest(accessToken)), record({uid: code.uid, grantId: code.grantId, clientId: code.clientId,
        resource, scopes: code.scopes}, Math.min(timestamp + ACCESS_SECONDS * 1000, grant.expiresAt)));
      return {access_token: accessToken, token_type: 'Bearer', expires_in: ACCESS_SECONDS, scope: code.scopes.join(' ')};
    });
    if (!result) fail('invalid_grant');
    return result;
  }
  async function revoke(req, body) {
    sameOrigin(req);
    const user = await current(req);
    if (!opaque(body.grant_id)) fail();
    await db.runTransaction(async tx => {
      const grantRef = ref('oauthGrants', body.grant_id), grant = (await tx.get(grantRef)).data();
      if (!grant || grant.uid !== user.uid) fail('access_denied', 403);
      tx.update(grantRef, {revokedAt: now()});
    });
    return {revoked: true};
  }
  return {register, authorize, connections, consent, token, revoke, rateLimit};
}
