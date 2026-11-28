// Real-browser check of the assembled site. Run: node test/redirect.test.mjs (needs google-chrome or chromium).
import http from 'node:http';
import { readFileSync, existsSync, mkdtempSync, mkdirSync, writeFileSync, cpSync } from 'node:fs';
import { execFileSync, execFile } from 'node:child_process';
import { promisify } from 'node:util';
const execFileP = promisify(execFile);
import { tmpdir } from 'node:os';
import { join, extname } from 'node:path';
import assert from 'node:assert/strict';
const site = mkdtempSync(join(tmpdir(), 'site-'));
execFileSync('bash', ['tool/assemble.sh', site + '/root']);
// Stand-in for the app project at /app/: it only reports where the browser landed.
mkdirSync(site + '/root/app');
writeFileSync(site + '/root/app/index.html', '<!doctype html><title>app</title><body><pre id="o"></pre><script>o.textContent=JSON.stringify({path:location.pathname,search:location.search,hash:location.hash})</script>');
const root = site + '/root';
const types = { '.html': 'text/html', '.json': 'application/json' };
const requests = [];
const srv = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x'); requests.push(u.pathname);
  let p = join(root, u.pathname); if (u.pathname.endsWith('/')) p = join(p, 'index.html');
  if (!existsSync(p)) { r.writeHead(404); return r.end('no'); }
  r.writeHead(200, { 'content-type': types[extname(p)] ?? 'application/octet-stream' }); r.end(readFileSync(p));
});
await new Promise(res => srv.listen(0, '127.0.0.1', res));
const base = 'http://127.0.0.1:' + srv.address().port;
const chrome = ['google-chrome', 'chromium', 'chromium-browser'].find(c => { try { execFileSync(c, ['--version']); return true; } catch { return false; } });
assert.ok(chrome, 'no Chrome/Chromium found');
// Async on purpose: the test server lives in this process and must keep serving while Chrome runs.
const dom = async (url, extra = []) => (await execFileP(chrome, ['--headless=new', '--no-sandbox', '--disable-gpu', '--virtual-time-budget=4000', ...extra, '--dump-dom', url], { encoding: 'utf8', timeout: 30000 })).stdout;
const landed = html => JSON.parse(html.match(/<pre id="o">(.*?)<\/pre>/s)[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
let r = landed(await dom(base + '/'));
assert.deepEqual(r, { path: '/app/', search: '', hash: '' });
r = landed(await dom(base + '/?invite=abc&x=1#/share/accept'));
assert.deepEqual(r, { path: '/app/', search: '?invite=abc&x=1', hash: '#/share/accept' });
// Scripts off: the meta refresh still lands on /app/ (query and fragment are not kept in this fallback).
// Meta-refresh fallback proven on its own: a copy of the page with the script removed.
mkdirSync(root + '/meta', { recursive: true });
const html = readFileSync(root + '/index.html', 'utf8');
assert.match(html, /http-equiv="refresh" content="0; url=\/app\/"/);
writeFileSync(root + '/meta/index.html', html.replace(/<script>.*?<\/script>/s, ''));
const metaOnly = await dom(base + '/meta/?a=1');
assert.match(metaOnly, /<title>app<\/title>/);
// Association file is served as is, with no redirect, and parses.
const res = await fetch(base + '/.well-known/assetlinks.json', { redirect: 'manual' });
assert.equal(res.status, 200); assert.match(res.headers.get('content-type'), /json/);
const j = await res.json(); assert.equal(j[0].target.package_name, 'app.otpanda');
assert.equal(await fetch(base + '/.nojekyll', { redirect: 'manual' }).then(x => x.status), 200);
// Redirect target is a fixed same-origin path: nothing in the query can change it.
const evil = landed(await dom(base + '/?next=https://evil.example#https://evil.example'));
assert.equal(evil.path, '/app/');
srv.close();
console.log('redirect tests pass');
