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
  for (const path of ["/login.html", "/join.html", "/auth/join.js", "/auth/login.js", "/auth/config.js", "/style.css", "/school.css"]) {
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

test("veřejný web a zveřejněné plány jsou dostupné bez přihlášení", async () => {
  for(const path of ['/', '/index.html', '/plans.json', '/app.js', '/access.js', '/subject-icons.js', '/ui.css', '/ui.js','/api/plans','/api/catalog','/documents/svp-it-odborne-predmety.pdf','/documents/svp-it-odborne-predmety.docx'])assert.ok(passed(await call(path)),path);
  assert.equal((await call('/documents/svp-it-odborne-predmety.pdf')).headers.get('x-frame-options'),'SAMEORIGIN');
  assert.equal((await call('/documents/svp-it-odborne-predmety.docx')).headers.get('x-frame-options'),'DENY');
});
test("správa a návrhy zůstávají chráněné",async()=>{
 for(const path of ['/api/drafts','/api/teachers','/api/activate','/middleware.js','/package.json'])assert.equal((await call(path,{accept:'application/json'})).status,401,path);
 const response=await call('/api/teachers?test=1',{accept:'text/html'});
 assert.equal(response.status,302);assert.equal(response.headers.get('location'),origin+'/login.html?next=%2Fapi%2Fteachers%3Ftest%3D1');
 const write=await middleware(new Request(origin+'/api/plans',{method:'PUT',headers:{accept:'application/json'}}));
 assert.equal(write.status,401);
});
test('sdílený registrační odkaz povoluje jen veřejný POST formulář',async()=>{
 assert.ok(passed(await middleware(new Request(origin+'/api/join',{method:'POST'}))));
 assert.equal((await call('/api/join',{accept:'application/json'})).status,401);
});

test("nesmyslný nebo cizí token neprojde", async () => {
  const forged = await new SignJWT({firebase: {sign_in_provider: "password"}})
    .setProtectedHeader({alg: "HS256"}).setSubject("someone")
    .setIssuer("https://securetoken.google.com/" + firebaseConfig.projectId)
    .setAudience(firebaseConfig.projectId).setExpirationTime("1h")
    .sign(new TextEncoder().encode("not-the-google-key-not-the-google-key"));
  for (const token of ["abc", "a.b.c", forged]) {
    const response = await call("/api/drafts", {cookie: sessionCookie + "=" + token});
    assert.equal(response.status, 401);
  }
});

test("platný Firebase ID token projde", {skip: !process.env.PLANOVNA_ID_TOKEN}, async () => {
  const response = await call("/plans.json", {cookie: "x=1; " + sessionCookie + "=" + process.env.PLANOVNA_ID_TOKEN});
  assert.ok(passed(response));
});

test('MCP má vlastní autentizaci, schvalování stále vyžaduje Firebase relaci',async()=>{
 for(const path of ['/api/mcp','/api/oauth?op=register'])assert.ok(passed(await call(path)));
 for(const path of ['/api/drafts','/api/teachers'])assert.equal((await call(path,{authorization:'Bearer opaque-placeholder'})).status,401);
 const previous=process.env.PLANOVNA_ORIGIN;process.env.PLANOVNA_ORIGIN='https://planovna.example';
 try {
  const resource=await call('/.well-known/oauth-protected-resource/api/mcp');assert.equal(resource.status,200);
  assert.equal((await resource.json()).resource,'https://planovna.example/api/mcp');
  const server=await call('/.well-known/oauth-authorization-server');assert.equal(server.status,200);
  const data=await server.json();assert.deepEqual(data.code_challenge_methods_supported,['S256']);
 }finally{if(previous===undefined)delete process.env.PLANOVNA_ORIGIN;else process.env.PLANOVNA_ORIGIN=previous;}
});
