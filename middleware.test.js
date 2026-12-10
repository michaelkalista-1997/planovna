// Spuštění: npm test
// Ověřuje chování brány bez sítě. Volitelně lze přidat skutečný Firebase ID token:
//   PLANOVNA_ID_TOKEN=<token> npm test
import assert from "node:assert/strict";
import {test} from "node:test";
import {SignJWT} from "jose";
import middleware from "./middleware.js";
import {firebaseConfig, keyPath, sessionCookie} from "./auth/config.js";

const origin = "https://planovna.example";
const call = (path, headers = {}) => middleware(new Request(origin + path, {headers}));
const passed = response => response.headers.get("x-middleware-next") === "1";

test("přihlašovací stránka a její soubory jsou dostupné bez přihlášení", async () => {
  for (const path of ["/login.html", "/auth/login.js", "/auth/config.js", "/style.css", "/school.css"]) {
    assert.ok(passed(await call(path)), path);
  }
});

test("API klíč se bere z proměnné prostředí, ne z repa", async () => {
  const saved = process.env.FIREBASE_API_KEY;
  try {
    process.env.FIREBASE_API_KEY = "test-key";
    const served = await call(keyPath);
    assert.equal(served.status, 200);
    assert.match(served.headers.get("content-type"), /javascript/);
    assert.equal(await served.text(), 'export const apiKey = "test-key";\n');

    delete process.env.FIREBASE_API_KEY;
    assert.equal((await call(keyPath)).status, 500);
    assert.equal(firebaseConfig.apiKey, undefined);
  } finally {
    if (saved === undefined) delete process.env.FIREBASE_API_KEY; else process.env.FIREBASE_API_KEY = saved;
  }
});

test("stránka bez přihlášení přesměruje na login a pamatuje si cíl", async () => {
  const home = await call("/", {accept: "text/html"});
  assert.equal(home.status, 302);
  assert.equal(home.headers.get("location"), origin + "/login.html");

  const deep = await call("/index.html?sprava=1", {"sec-fetch-dest": "document"});
  assert.equal(deep.status, 302);
  assert.equal(deep.headers.get("location"), origin + "/login.html?next=%2Findex.html%3Fsprava%3D1");

  const query = await call("/?sprava=1", {accept: "text/html"});
  assert.equal(query.headers.get("location"), origin + "/login.html?next=%2F%3Fsprava%3D1");
});

test("data a skripty bez přihlášení vrací 401, ne obsah", async () => {
  for (const path of ["/plans.json", "/app.js", "/plans.js", "/middleware.js", "/package.json"]) {
    const response = await call(path, {accept: "*/*"});
    assert.equal(response.status, 401, path);
    assert.match(response.headers.get("content-type"), /json/);
  }
});

test("nesmyslný nebo cizí token neprojde", async () => {
  const forged = await new SignJWT({firebase: {sign_in_provider: "password"}})
    .setProtectedHeader({alg: "HS256"}).setSubject("someone")
    .setIssuer("https://securetoken.google.com/" + firebaseConfig.projectId)
    .setAudience(firebaseConfig.projectId).setExpirationTime("1h")
    .sign(new TextEncoder().encode("not-the-google-key-not-the-google-key"));
  for (const token of ["abc", "a.b.c", forged]) {
    const response = await call("/plans.json", {cookie: sessionCookie + "=" + token});
    assert.equal(response.status, 401);
  }
});

test("platný Firebase ID token projde", {skip: !process.env.PLANOVNA_ID_TOKEN}, async () => {
  const response = await call("/plans.json", {cookie: "x=1; " + sessionCookie + "=" + process.env.PLANOVNA_ID_TOKEN});
  assert.ok(passed(response));
});

test('MCP má vlastní autentizaci, schvalování stále vyžaduje Firebase relaci',async()=>{
 for(const path of ['/api/mcp','/api/oauth?op=register'])assert.ok(passed(await call(path)));
 for(const path of ['/api/drafts','/api/teachers','/api/plans'])assert.equal((await call(path,{authorization:'Bearer opaque-placeholder'})).status,401);
 const previous=process.env.PLANOVNA_ORIGIN;process.env.PLANOVNA_ORIGIN='https://planovna.example';
 try {
  const resource=await call('/.well-known/oauth-protected-resource/api/mcp');assert.equal(resource.status,200);
  assert.equal((await resource.json()).resource,'https://planovna.example/api/mcp');
  const server=await call('/.well-known/oauth-authorization-server');assert.equal(server.status,200);
  const data=await server.json();assert.deepEqual(data.code_challenge_methods_supported,['S256']);
 }finally{if(previous===undefined)delete process.env.PLANOVNA_ORIGIN;else process.env.PLANOVNA_ORIGIN=previous;}
});
