// Verify the finished build and its real Worker using only local files and an
// isolated Miniflare runtime. No browser session, account, API, or production access.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile, readdir, stat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const project = fileURLToPath(new URL('..', import.meta.url));
const client = path.join(project, 'dist/client');
const server = path.join(project, 'dist/server');
const require = createRequire(import.meta.url);
const wranglerRequire = createRequire(require.resolve('wrangler/package.json'));
const {Miniflare, Log, LogLevel} = wranglerRequire('miniflare');
let manifestFiles = 0, graphEdges = 0;

async function existingAsset(root, asset, label) {
  assert.equal(typeof asset, 'string', `${label}: asset must be a path`);
  const url = new URL(asset, 'https://build.invalid/');
  assert.equal(url.origin, 'https://build.invalid', `${label}: expected a build-local path`);
  const file = path.resolve(root, decodeURIComponent(url.pathname).replace(/^\/+/, ''));
  assert(file.startsWith(root + path.sep), `${label}: path remains within its build output`);
  assert((await stat(file)).isFile(), `${label}: missing ${asset}`);
  manifestFiles++;
  return file;
}

async function verifyManifest(root) {
  const manifest = JSON.parse(await readFile(path.join(root, '.vite/manifest.json'), 'utf8'));
  assert(Object.keys(manifest).length > 0, `${root}: manifest is populated`);
  for (const [key, entry] of Object.entries(manifest)) {
    await existingAsset(root, entry.file, `${key}.file`);
    for (const field of ['css', 'assets']) {
      for (const asset of entry[field] ?? []) await existingAsset(root, asset, `${key}.${field}`);
    }
    for (const field of ['imports', 'dynamicImports']) {
      for (const dependency of entry[field] ?? []) {
        assert(Object.hasOwn(manifest, dependency), `${key}.${field}: missing manifest dependency ${dependency}`);
        await existingAsset(root, manifest[dependency].file, `${key}.${field}`);
        graphEdges++;
      }
    }
  }
}
await verifyManifest(client);
await verifyManifest(server);
assert(graphEdges > 0, 'the dependency graph was checked');

// These generated server modules describe browser assets, so their paths must
// resolve in the client output rather than merely existing as server chunks.
for (const relative of [
  '__vite_rsc_assets_manifest.js',
  'vinext-client-assets.js',
  'ssr/__vite_rsc_assets_manifest.js',
  'ssr/vinext-client-assets.js',
]) {
  const source = await readFile(path.join(server, relative), 'utf8');
  const references = new Set(source.match(/\/?_next\/static\/[A-Za-z0-9_./~-]+\.(?:js|css)/g));
  assert(references.size > 0, `${relative}: contains browser asset references`);
  for (const asset of references) await existingAsset(client, asset, relative);
}
const entryManifest = JSON.parse(await readFile(path.join(client, 'vinext-client-entry-manifest.json'), 'utf8'));
await existingAsset(client, entryManifest.appBrowserEntry, 'browser entry');
assert.equal(await readFile(path.join(client, 'sw.js'), 'utf8'), await readFile(path.join(project, 'public/sw.js'), 'utf8'), 'the built service worker matches current source');

const externalRequests = [], runtimeMessages = [];
const mf = new Miniflare({
  modules: (await readdir(server, {recursive: true})).filter(file => file.endsWith('.js'))
    .sort((a, b) => a === 'index.js' ? -1 : b === 'index.js' ? 1 : 0)
    .map(file => ({type: 'ESModule', path: path.resolve(server, file)})),
  modulesRoot: server,
  compatibilityDate: '2026-05-15',
  compatibilityFlags: ['nodejs_compat'],
  d1Databases: ['DB'],
  r2Buckets: ['BUCKET'],
  cf: false,
  log: new Log(LogLevel.ERROR),
  outboundService: async request => {
    externalRequests.push(new URL(request.url).origin);
    return new Response('External network is disabled in this test.', {status: 502});
  },
  handleRuntimeStdio(stdout, stderr) {
    for (const stream of [stdout, stderr]) stream.on('data', chunk => runtimeMessages.push(String(chunk)));
  },
});
const origin = 'https://asset-check.invalid';
const browserAssets = new Set();
let htmlRequests = 0, rscRequests = 0;

function referencedAssets(body) {
  return new Set(body.match(/\/_next\/static\/[A-Za-z0-9_./~-]+\.(?:js|css)/g));
}
try {
  const userAgents = {
    desktop: 'Mozilla/5.0 AssetBuildTest/1.0',
    mobile: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1',
  };
  for (const pathname of ['/', '/app', '/?source=app', '/?hunt=fixture']) {
    for (const [device, userAgent] of Object.entries(userAgents)) {
      for (const session of ['clean', 'synthetic-cookie']) {
        const headers = {'User-Agent': userAgent, Accept: 'text/html'};
        if (session === 'synthetic-cookie') headers.Cookie = 'hunt_login=synthetic-asset-check-session';
        const response = await mf.dispatchFetch(origin + pathname, {headers});
        const label = `${pathname} ${device} ${session}`;
        const html = await response.text();
        assert.equal(response.status, 200, `${label}: ${response.status === 200 ? '' : html.slice(0, 1000)}`);
        assert.match(response.headers.get('Content-Type') ?? '', /^text\/html\b/i, label);
        assert.equal(response.headers.get('Cache-Control'), 'private, no-store', label);
        assert.match(html, /<meta\b[^>]*name="viewport"[^>]*content="[^"]*width=device-width[^"]*"/i, `${label}: responsive viewport metadata`);
        if(pathname==='/'){
          assert.match(html,/Se det vanlige/);
          assert.match(html,/href="\/app"/);
          assert.doesNotMatch(html,/\/static\/chunks\/hunt-[a-z0-9_-]+\.js/i,'public cover does not reference the game bundle');
        }else{
          assert.match(html,/Gjør deg klar til jakt/,'app and legacy URLs render the game');
        }
        const assets = referencedAssets(html);
        assert([...assets].some(asset => asset.endsWith('.js')), `${label}: JavaScript references present`);
        assert([...assets].some(asset => asset.endsWith('.css')), `${label}: CSS references present`);
        for (const asset of assets) {
          await existingAsset(client, asset, label);
          browserAssets.add(asset);
        }
        htmlRequests++;
      }
    }
  }
  const rsc = await mf.dispatchFetch(origin + '/?_rsc=asset-check', {headers: {RSC: '1', Accept: 'text/x-component'}});
  assert.equal(rsc.status, 200, 'RSC GET /');
  assert.match(rsc.headers.get('Content-Type') ?? '', /^text\/x-component\b/i, 'the built Worker supports the RSC request');
  assert.equal(rsc.headers.get('Cache-Control'), 'private, no-store', 'RSC does not reuse stale asset references');
  for (const asset of referencedAssets(await rsc.text())) {
    await existingAsset(client, asset, 'RSC response');
    browserAssets.add(asset);
  }
  rscRequests++;
  assert.deepEqual(externalRequests, [], 'the local Worker made no outbound requests');
  console.log(`PASS: ${manifestFiles} manifest/document asset checks, ${graphEdges} dependency edges, ${htmlRequests} local HTML requests (clean/synthetic cookie, desktop/mobile UA), ${rscRequests} RSC request, and ${browserAssets.size} referenced JavaScript/CSS files present. Viewport metadata checked; no rendered viewport or real authenticated session is claimed.`);
} catch (error) {
  if (runtimeMessages.length) console.error(runtimeMessages.join('').slice(-6000));
  throw error;
} finally {
  await mf.dispose();
}
