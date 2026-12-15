// Public reading uses an explicit static allowlist and GET /api/plans.
// Editing, administration and draft review retain Firebase authentication.
import {oauthMetadata} from "./auth/oauth-meta.js";
import {allowedTeacher} from "./auth/policy.js";
import {next} from "@vercel/functions";
import {createRemoteJWKSet, jwtVerify} from "jose";
import {firebaseConfig, keyPath, loginPath, sessionCookie} from "./auth/config.js";

const keys = createRemoteJWKSet(new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"));
const issuer = "https://securetoken.google.com/" + firebaseConfig.projectId;

const publicFiles=new Set(['/', '/index.html', '/join.html', '/plans.json', '/style.css', '/school.css', '/ui.css', '/ui.js', '/favicon.ico',
  '/documents/svp-it-odborne-predmety.pdf','/documents/svp-it-odborne-predmety.docx',
  '/access.js','/app.js','/subject-icons.js','/competencies.js','/course-catalog.js','/custom.js','/export.js',
  '/fflate.js','/haxagon.js','/plans.js','/skill-data.js','/source.js','/template.js','/terminal.js','/timeline.js']);
const open = path => path === loginPath || path === '/login' || path.startsWith('/auth/') ||
  path.startsWith('/brand/') || publicFiles.has(path);

const headers = {
  "X-Robots-Tag": "noindex, nofollow",
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
  // Původ stránky se musí posílat i Googlu: API klíč je omezený na doménu webu (HTTP referrer).
  "Referrer-Policy": "strict-origin-when-cross-origin"
};

// API klíč Firebase se nedrží v repu. Prohlížeč ho pro přihlášení potřebuje,
// proto ho vydáváme jako malý modul z proměnné prostředí FIREBASE_API_KEY.
function keyModule() {
  const apiKey = process.env.FIREBASE_API_KEY;
  const type = {"Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-store"};
  if (!apiKey) {
    return new Response('throw new Error("Na Vercelu chybí proměnná FIREBASE_API_KEY.");', {status: 500, headers: {...headers, ...type}});
  }
  return new Response("export const apiKey = " + JSON.stringify(apiKey) + ";\n", {headers: {...headers, ...type}});
}

function cookie(request, name) {
  for (const part of (request.headers.get("cookie") || "").split(";")) {
    const index = part.indexOf("=");
    if (index > 0 && part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return "";
}

async function signedIn(request) {
  const token = cookie(request, sessionCookie);
  if (!token) return false;
  try {
    const {payload} = await jwtVerify(token, keys, {issuer, audience: firebaseConfig.projectId, algorithms: ["RS256"]});
    return Boolean(payload.sub) && allowedTeacher(payload);
  } catch {
    return false;
  }
}

export default async function middleware(request) {
  const url = new URL(request.url);
  if (["/.well-known/oauth-authorization-server","/.well-known/oauth-authorization-server/api/mcp",
       "/.well-known/oauth-protected-resource","/.well-known/oauth-protected-resource/api/mcp"].includes(url.pathname)) {
    try {
      const metadata=oauthMetadata(process.env.PLANOVNA_ORIGIN);
      return Response.json(url.pathname.includes("oauth-authorization-server") ? metadata.authorizationServer : metadata.protectedResource,
        {headers:{...headers,"Cache-Control":"no-store","Access-Control-Allow-Origin":"*"}});
    } catch {return Response.json({error:"MCP není nakonfigurované."},{status:503});}
  }
  // These endpoints enforce their own OAuth/bearer authentication in the function.
  if (["/api/mcp","/api/oauth"].includes(url.pathname)) return next({headers:{...headers,"Cache-Control":"no-store"}});
  if (url.pathname === '/api/join' && request.method === 'POST') return next({headers:{...headers,"Cache-Control":"no-store"}});
  if (url.pathname === keyPath) return keyModule();
  if (url.pathname === "/login") return Response.redirect(new URL(loginPath + url.search, url), 308);
  if ((["GET","HEAD"].includes(request.method) && open(url.pathname)) ||
      (request.method === "GET" && ["/api/plans","/api/catalog"].includes(url.pathname)) || await signedIn(request))
    return next({headers:url.pathname==='/documents/svp-it-odborne-predmety.pdf'?{...headers,'X-Frame-Options':'SAMEORIGIN'}:headers});

  const page = request.method === "GET" && (request.headers.get("sec-fetch-dest") === "document" ||
    (request.headers.get("accept") || "").includes("text/html"));
  if (!page) {
    return new Response(JSON.stringify({error: "Přihlášení vypršelo. Načtěte stránku znovu."}), {
      status: 401, headers: {...headers, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store"}
    });
  }
  const target = new URL(loginPath, url);
  if (url.pathname !== "/" || url.search) target.searchParams.set("next", url.pathname + url.search);
  return new Response(null, {status: 302, headers: {...headers, Location: target.toString(), "Cache-Control": "no-store"}});
}
