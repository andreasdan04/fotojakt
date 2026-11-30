import assert from 'node:assert/strict';
import fs from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';

// Exercise the shipped helper without importing the application's server or data layer.
const helperSource = fs.readFileSync(new URL('../lib/document-cache.ts', import.meta.url), 'utf8');
const helperCode = stripTypeScriptTypes(helperSource, {mode: 'strip'});
const {preventStaleDocument} = await import(`data:text/javascript;base64,${Buffer.from(helperCode).toString('base64')}`);

for (const contentType of ['text/html; charset=utf-8', 'Text/HTML ; charset=UTF-8', 'text/x-component']) {
  const headers = new Headers({
    'Content-Type': contentType,
    'Cache-Control': 'public, max-age=3600',
    Vary: 'Accept, RSC, Next-Router-State-Tree',
    'X-Fixture': 'synthetic',
  });
  headers.append('Set-Cookie', 'fixture_a=one; Path=/; HttpOnly');
  headers.append('Set-Cookie', 'fixture_b=two; Path=/; Secure');
  const original = new Response('synthetic document', {status: 203, statusText: 'Fixture response', headers});
  const result = preventStaleDocument(original);
  assert.notEqual(result, original, `${contentType}: returns a response with editable headers`);
  assert.equal(result.headers.get('Cache-Control'), 'private, no-store');
  assert.equal(result.status, 203);
  assert.equal(result.statusText, 'Fixture response');
  assert.equal(result.headers.get('Content-Type'), contentType);
  assert.equal(result.headers.get('Vary'), 'Accept, RSC, Next-Router-State-Tree');
  assert.equal(result.headers.get('X-Fixture'), 'synthetic');
  assert.deepEqual(result.headers.getSetCookie(), headers.getSetCookie());
  assert.equal(original.headers.get('Cache-Control'), 'public, max-age=3600', 'original headers are not mutated');
  assert.equal(result.body, original.body, 'document streams are forwarded without buffering');
  assert.equal(result.bodyUsed, false);
  assert.equal(await result.text(), 'synthetic document');
}

const missingPage = preventStaleDocument(new Response('synthetic not found', {
  status: 404, statusText: 'Not Found', headers: {'Content-Type': 'text/html'},
}));
assert.equal(missingPage.status, 404);
assert.equal(missingPage.statusText, 'Not Found');
assert.equal(await missingPage.text(), 'synthetic not found');
assert.equal(missingPage.headers.get('Cache-Control'), 'private, no-store');

for (const contentType of ['application/json', 'application/javascript', 'text/css', 'image/jpeg', 'application/manifest+json']) {
  const original = new Response('synthetic asset', {headers: {
    'Content-Type': contentType,
    'Cache-Control': 'public, max-age=31536000, immutable',
  }});
  assert.equal(preventStaleDocument(original), original, `${contentType}: preserves response identity`);
  assert.equal(original.headers.get('Cache-Control'), 'public, max-age=31536000, immutable');
}
const noContentType = new Response(null, {status: 204});
assert.equal(preventStaleDocument(noContentType), noContentType);

// A synthetic data URL gives us an actual Fetch response with immutable headers,
// without making any network request or relying on a mutable Response mock.
const immutable = await fetch('data:text/html;charset=utf-8,synthetic%20immutable%20document');
assert.throws(() => immutable.headers.set('X-Fixture', 'test'), /immutable/i);
const immutableResult = preventStaleDocument(immutable);
assert.equal(immutableResult.status, immutable.status);
assert.equal(immutableResult.headers.get('Cache-Control'), 'private, no-store');
assert.equal(await immutableResult.text(), 'synthetic immutable document');

// Run the real service worker in an isolated event/cache harness. Requests are
// plain synthetic values because the Request constructor disallows navigate mode.
const origin = 'https://foto-jakt.test';
const handlers = new Map();
const stores = new Map([
  ['photo-hunt-static-obsolete', new Map([['/obsolete-static', new Response('obsolete')]])],
  ['unrelated-cache', new Map([['/unrelated', new Response('unrelated')]])],
]);
const cacheOpens = [], cacheAdds = [], cachePuts = [], cacheMatches = [], cacheDeletes = [], networkCalls = [];
let skippedWaiting = 0, claimedClients = 0;
let network = async () => new Response('synthetic live document');
const caches = {
  async open(name) {
    cacheOpens.push(name);
    if (!stores.has(name)) stores.set(name, new Map());
    const store = stores.get(name);
    return {
      async addAll(paths) {
        cacheAdds.push([...paths]);
        for (const path of paths) store.set(path, new Response(`synthetic cached ${path}`));
      },
      async put(request, response) {
        cachePuts.push(request);
        store.set(request.url ?? request, response);
      },
    };
  },
  async keys() { return [...stores.keys()]; },
  async delete(name) { cacheDeletes.push(name); return stores.delete(name); },
  async match(path) {
    cacheMatches.push(path);
    for (const store of stores.values()) if (store.has(path)) return store.get(path);
    return undefined;
  },
};
const self = {
  location: {origin},
  addEventListener(type, handler) { handlers.set(type, handler); },
  async skipWaiting() { skippedWaiting++; },
  clients: {async claim() { claimedClients++; }},
};
vm.runInNewContext(fs.readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8'), {
  self, caches, URL, Date,
  fetch: async (request, options) => {
    networkCalls.push({request, options});
    return network(request, options);
  },
}, {filename: 'public/sw.js'});

async function lifetime(type) {
  const pending = [];
  handlers.get(type)({waitUntil(promise) { pending.push(promise); }});
  assert.equal(pending.length, 1, `${type}: extends the service worker lifetime`);
  await Promise.all(pending);
}
function dispatchFetch(request) {
  let intercepted = false, response;
  handlers.get('fetch')({request, respondWith(promise) {
    assert.equal(intercepted, false, 'respondWith is called only once');
    intercepted = true;
    response = Promise.resolve(promise);
  }});
  return {intercepted, response};
}
function request(path, options = {}) {
  return {url: new URL(path, origin).href, method: 'GET', mode: 'navigate', ...options};
}

await lifetime('install');
assert.equal(cacheOpens.length, 1);
const cacheName = cacheOpens[0];
assert.match(cacheName, /^photo-hunt-static-/);
assert.deepEqual(cacheAdds, [['/offline.html', '/icons/icon-fj-192.png', '/icons/icon-fj-512.png']]);
assert.deepEqual([...stores.get(cacheName).keys()].sort(), ['/icons/icon-fj-192.png', '/icons/icon-fj-512.png', '/offline.html']);
assert.equal(skippedWaiting, 1);
await lifetime('activate');
assert.deepEqual(cacheDeletes, ['photo-hunt-static-obsolete']);
assert.equal(stores.has('unrelated-cache'), true, 'activation preserves unrelated caches');
assert.equal(claimedClients, 1);

for (const path of ['/?source=app', '/personvern?fixture=1']) {
  const navigation = request(path);
  const liveResponse = new Response('synthetic fresh document', {headers: {'Content-Type': 'text/html'}});
  network = async () => liveResponse;
  const result = dispatchFetch(navigation);
  assert.equal(result.intercepted, true);
  assert.equal(await result.response, liveResponse, 'successful network responses pass through');
  const call = networkCalls.at(-1);
  assert.equal(call.request, navigation, 'navigation request credentials and headers are preserved');
  assert.equal(call.options.cache, 'no-store', 'navigation bypasses and does not populate the HTTP cache');
  assert.deepEqual(Object.keys(call.options), ['cache']);
}
assert.deepEqual(cacheMatches, [], 'online navigation never reads cached documents');

const httpFailure = new Response('synthetic HTTP error', {status: 503});
network = async () => httpFailure;
assert.equal(await dispatchFetch(request('/')).response, httpFailure, 'HTTP errors are not replaced by the offline page');
assert.deepEqual(cacheMatches, []);

network = async () => { throw new TypeError('synthetic offline network'); };
const offline = dispatchFetch(request('/?source=app'));
assert.equal(offline.intercepted, true);
assert.equal(await offline.response, stores.get(cacheName).get('/offline.html'));
assert.deepEqual(cacheMatches, ['/offline.html'], 'network failure reads only the explicit public offline fallback');

const beforeBypass = networkCalls.length;
for (const bypass of [
  request('/api/fixture', {mode: 'cors'}),
  request('/api/photo/fixture', {mode: 'same-origin'}),
  request('/icons/icon-fj-192.png', {mode: 'no-cors'}),
  request('/_next/static/chunks/fixture.js', {mode: 'cors'}),
  request('/_next/static/css/fixture.css', {mode: 'no-cors'}),
  request('/manifest.webmanifest', {mode: 'cors'}),
  request('/signin-with-chatgpt?return_to=%2F'),
  request('/signout-with-chatgpt'),
  request('/callback?fixture=1'),
  request('/api/fixture', {method: 'POST', mode: 'cors'}),
  request('/?fixture=1', {method: 'HEAD'}),
  request('https://other.test/'),
]) {
  const result = dispatchFetch(bypass);
  assert.equal(result.intercepted, false, `${bypass.method} ${bypass.url}: bypasses the worker`);
  assert.equal(result.response, undefined);
}
assert.equal(networkCalls.length, beforeBypass, 'bypassed requests do not trigger a worker fetch');
assert.equal(cacheOpens.length, 1, 'runtime navigation never opens a response cache');
assert.deepEqual(cachePuts, [], 'no page, API response, photo, or asset is cached at runtime');
assert.deepEqual(cacheMatches, ['/offline.html'], 'bypassed requests never consult CacheStorage');
assert.deepEqual([...stores.get(cacheName).keys()].sort(), ['/icons/icon-fj-192.png', '/icons/icon-fj-512.png', '/offline.html']);

console.log('PASS: HTML/RSC cache policy and immutable headers; real service worker install, activation, fresh navigation, offline fallback, and private/resource request isolation.');
