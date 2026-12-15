import {services, identity} from '../auth/server.js';
import {createOAuthService, OAuthError} from '../auth/mcp-auth.js';

const MAX_BODY = 16 * 1024;
const bad = (error = 'invalid_request', status = 400) => { throw new OAuthError(error, status); };
function parameters(entries) {
  const result = Object.create(null);
  for (const [key, value] of entries) {
    if (Object.hasOwn(result, key)) bad();
    result[key] = value;
  }
  return result;
}
export async function readBody(req) {
  const length = req.headers?.['content-length'];
  if (length != null && (!/^\d+$/.test(String(length)) || Number(length) > MAX_BODY)) bad('invalid_request', 413);
  const type = (req.headers?.['content-type'] || '').split(';')[0].trim().toLowerCase();
  if (!['application/json', 'application/x-www-form-urlencoded'].includes(type)) bad('invalid_request', 415);
  let body = req.body;
  if (body === undefined) {
    const chunks = []; let size = 0;
    for await (const chunk of req) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += buffer.length;
      if (size > MAX_BODY) bad('invalid_request', 413);
      chunks.push(buffer);
    }
    body = Buffer.concat(chunks).toString('utf8');
  }
  if (Buffer.isBuffer(body)) body = body.toString('utf8');
  if (typeof body === 'string') {
    if (Buffer.byteLength(body) > MAX_BODY) bad('invalid_request', 413);
    if (type === 'application/x-www-form-urlencoded') return parameters(new URLSearchParams(body));
    try { body = JSON.parse(body); } catch { bad(); }
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) bad();
  if (Buffer.byteLength(JSON.stringify(body)) > MAX_BODY) bad('invalid_request', 413);
  return body;
}

// Dependency injection is solely for tests; production uses the existing Firebase services.
export function createOAuthHandler({getServices = services, verifyIdentity = identity, origin = () => process.env.PLANOVNA_ORIGIN} = {}) {
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Vary', 'Cookie, Origin');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const reply = (status, data) => res.status(status).json(data);
    try {
      const configuredOrigin = origin();
      if (typeof req.url !== 'string' || Buffer.byteLength(req.url) > 8192) bad();
      const url = new URL(req.url, configuredOrigin);
      if (url.origin !== configuredOrigin || url.pathname !== '/api/oauth') bad();
      const params = parameters(url.searchParams), op = params.op;
      const methods = {register: 'POST', authorize: 'GET', consent: 'POST', token: 'POST', connections: 'GET', revoke: 'POST'};
      if (!Object.hasOwn(methods, op)) bad();
      if (['register', 'token'].includes(op)) {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
        if (req.method === 'OPTIONS') return res.status(204).end();
      }
      if (req.method !== methods[op]) { res.setHeader('Allow', methods[op]); return reply(405, {error: 'invalid_request'}); }
      const {db, auth} = getServices();
      const service = createOAuthService({db, auth, identity: verifyIdentity, origin: configuredOrigin});
      if (['register', 'token'].includes(op)) {
        // Vercel overwrites this header; never trust the caller's X-Forwarded-For.
        const address = req.headers?.['x-vercel-forwarded-for'] || req.socket?.remoteAddress || 'unknown';
        await service.rateLimit(op, String(address).slice(0, 256));
      }
      if (op === 'authorize') {
        try {
          const redirect = await service.authorize(req, params);
          res.setHeader('Location', redirect); return res.status(302).end();
        } catch (error) {
          if (error instanceof OAuthError && error.message === 'login_required') {
            res.setHeader('Location', '/login.html?next=' + encodeURIComponent(url.pathname + url.search));
            return res.status(302).end();
          }
          throw error;
        }
      }
      if (op === 'connections') return reply(200, await service.connections(req, params.mcp_request ?? params.request_id));
      const body = await readBody(req);
      const result = op === 'register' || op === 'token' ? await service[op](body) : await service[op](req, body);
      return reply(op === 'register' ? 201 : 200, result);
    } catch (error) {
      if (error instanceof OAuthError) {
        if (error.status === 429) res.setHeader('Retry-After', '60');
        return reply(error.status, {error: error.message});
      }
      // Do not leak credentials, Firestore details, or Firebase error messages.
      return reply(503, {error: 'temporarily_unavailable'});
    }
  };
}
export default createOAuthHandler();
