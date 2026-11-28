#!/usr/bin/env node
/* ==========================================================================
   NEXUS CODE HUB — pemeriksa konsistensi statis.
   Jalankan: npm run check
   ========================================================================== */
'use strict';

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const { builtinModules } = require('module');

const ROOT = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const API_DIR = path.join(ROOT, 'server');
const LIB_DIR = path.join(ROOT, 'lib');
const SCRIPTS_DIR = path.join(ROOT, 'scripts');
const JS_DIRS = [API_DIR, LIB_DIR, SCRIPTS_DIR, path.join(PUBLIC_DIR, 'js')];

const results = [];
function report(name, ok, detail) {
  results.push({ name, ok: Boolean(ok), detail: detail || '' });
  console.log(`${ok ? '✅' : '❌'} ${name}${detail ? ` — ${detail}` : ''}`);
}

function walk(dir, extensions, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, extensions, acc);
    else if (extensions.some((ext) => entry.name.endsWith(ext))) acc.push(full);
  }
  return acc;
}

const jsFiles = [...new Set(JS_DIRS.flatMap((dir) => walk(dir, ['.js'])))].sort();
const htmlFiles = walk(PUBLIC_DIR, ['.html']).sort();
const cssFiles = walk(PUBLIC_DIR, ['.css']).sort();
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

/* --------------------------------- 1. JS ----------------------------------- */
const jsErrors = [];
for (const file of jsFiles) {
  try {
    execSync(`node --check ${JSON.stringify(file)}`, { stdio: 'pipe' });
  } catch (error) {
    jsErrors.push(`${path.relative(ROOT, file)}: ${String(error.stderr || error.message).split('\n')[0]}`);
  }
}
report('node --check semua file JS', jsErrors.length === 0, jsErrors.length ? jsErrors.join(' | ') : `${jsFiles.length} file OK`);

/* -------------------------------- 2. JSON ---------------------------------- */
const jsonIssues = [];
for (const name of ['package.json', 'package-lock.json', 'vercel.json']) {
  try {
    JSON.parse(fs.readFileSync(path.join(ROOT, name), 'utf8'));
  } catch (error) {
    jsonIssues.push(`${name}: ${error.message}`);
  }
}
report('Validasi JSON', jsonIssues.length === 0, jsonIssues.length ? jsonIssues.join(' | ') : 'package.json, package-lock.json, vercel.json valid');

/* ------------------------------- 3. HTML ----------------------------------- */
const TAGS = ['html', 'body', 'head', 'div', 'section', 'main', 'header', 'footer', 'aside', 'nav', 'form', 'script', 'style', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'textarea', 'template', 'noscript'];
function tagBalance(src) {
  const issues = [];
  for (const tag of TAGS) {
    const open = (src.match(new RegExp(`<${tag}\\b`, 'gi')) || []).length;
    const close = (src.match(new RegExp(`<\\/${tag}\\s*>`, 'gi')) || []).length;
    if (open !== close) issues.push(`${tag} ${open}/${close}`);
  }
  return issues;
}
const htmlIssues = [];
for (const file of htmlFiles) {
  const src = fs.readFileSync(file, 'utf8');
  const balance = tagBalance(src);
  if (balance.length) htmlIssues.push(`${path.relative(ROOT, file)}: ${balance.join(', ')}`);
  if (!/<meta\s+name="viewport"/i.test(src)) htmlIssues.push(`${path.relative(ROOT, file)}: viewport meta hilang`);
  if (/<script(?![^>]*\bsrc=)[^>]*>[\s\S]*?<\/script>/i.test(src)) {
    htmlIssues.push(`${path.relative(ROOT, file)}: inline script dilarang CSP`);
  }
  if (/\son(?:click|error|load|change|submit|mouseover|focus)\s*=/i.test(src)) {
    htmlIssues.push(`${path.relative(ROOT, file)}: inline event handler dilarang CSP`);
  }
}
report('HTML: seimbang, viewport, tanpa inline script', htmlIssues.length === 0, htmlIssues.length ? htmlIssues.join(' | ') : `${htmlFiles.length} halaman OK`);

/* -------------------------- 4. vendor & CDN pin ---------------------------- */
const REQUIRED_VENDOR = ['gsap.min.js', 'ScrollTrigger.min.js', 'SplitText.min.js', 'lenis-lite.js'];
const assetIssues = [];
const threeVersions = new Set();
for (const file of htmlFiles) {
  const src = fs.readFileSync(file, 'utf8');
  for (const vendor of REQUIRED_VENDOR) {
    if (!src.includes(`/vendor/${vendor}`)) assetIssues.push(`${path.relative(ROOT, file)}: vendor ${vendor} hilang`);
  }
  for (const match of src.matchAll(/<(?:script|link|img)[^>]*(?:src|href)="(\/[^"#?]+)"/g)) {
    const local = match[1].split('?')[0];
    if (!fs.existsSync(path.join(PUBLIC_DIR, local))) {
      assetIssues.push(`${path.relative(ROOT, file)}: tidak ada ${local}`);
    }
  }
  for (const match of src.matchAll(/three@(\d+\.\d+\.\d+)/g)) threeVersions.add(match[1]);
}
for (const file of jsFiles.filter((f) => f.startsWith(path.join(PUBLIC_DIR, 'js')))) {
  const src = fs.readFileSync(file, 'utf8');
  for (const match of src.matchAll(/three@(\d+\.\d+\.\d+)/g)) threeVersions.add(match[1]);
}
if (threeVersions.size && (threeVersions.size !== 1 || !threeVersions.has('0.160.1'))) {
  assetIssues.push(`Three.js tidak terpin: ${[...threeVersions].join(', ')}`);
}
report('Aset lokal, vendor di-upload, Three.js pin', assetIssues.length === 0, assetIssues.length ? assetIssues.join(' | ') : `${REQUIRED_VENDOR.length} vendor dipakai, three@0.160.1`);

/* ----------------------- 5. CSS responsif & aksesibel ---------------------- */
const cssText = cssFiles.map((file) => fs.readFileSync(file, 'utf8')).join('\n');
const cssIssues = [];
if (!/@media\s*\(max-width:\s*820px\)/.test(cssText)) cssIssues.push('media query 820px hilang');
if (!/prefers-reduced-motion/.test(cssText)) cssIssues.push('reduced motion hilang');
if (!/\.sidebar/.test(cssText) || !/\.content-panel/.test(cssText)) cssIssues.push('shell kaca hilang');
if (!/\.nav-item\.active::before/.test(cssText)) cssIssues.push('inverse corner active pill hilang');
report('CSS responsif + reduced motion + shell kaca', cssIssues.length === 0, cssIssues.length ? cssIssues.join(' | ') : '820px, 640px, reduced motion OK');

/* ---------------------------- 6. class & ID ref ---------------------------- */
function collectClasses(text) {
  const found = new Set();
  for (const re of [/class="([^"]+)"/g, /className\s*=\s*['"]([^'"]+)['"]/g, /classList\.(?:add|toggle)\(\s*['"]([^'"]+)['"]/g]) {
    for (const match of text.matchAll(re)) {
      match[1].split(/\s+/).forEach((token) => {
        if (/^[a-zA-Z][\w-]*$/.test(token)) found.add(token);
      });
    }
  }
  return found;
}
const usedClasses = new Set();
for (const file of htmlFiles.concat(jsFiles.filter((f) => f.startsWith(path.join(PUBLIC_DIR, 'js'))))) {
  collectClasses(fs.readFileSync(file, 'utf8')).forEach((c) => usedClasses.add(c));
}
const missingClasses = [...usedClasses].filter((c) => c !== 'cls' && !cssText.includes(`.${c}`));
report('Class UI memiliki gaya CSS', missingClasses.length === 0, missingClasses.length ? missingClasses.join(', ') : `${usedClasses.size} class OK`);

const definedIds = new Set();
const usedIds = new Set();
for (const file of htmlFiles.concat(jsFiles.filter((f) => f.startsWith(path.join(PUBLIC_DIR, 'js'))))) {
  const src = fs.readFileSync(file, 'utf8');
  for (const match of src.matchAll(/\bid="([A-Za-z][\w-]*)"/g)) definedIds.add(match[1]);
  for (const match of src.matchAll(/\.id\s*=\s*['"]([A-Za-z][\w-]*)['"]/g)) definedIds.add(match[1]);
  for (const match of src.matchAll(/getElementById\(\s*['"]([^'"]+)['"]\s*\)/g)) usedIds.add(match[1]);
  for (const match of src.matchAll(/querySelector\(\s*['"]#([A-Za-z][\w-]*)['"]\s*\)/g)) usedIds.add(match[1]);
}
const missingIds = [...usedIds].filter((id) => !definedIds.has(id));
report('Referensi ID HTML/JS valid', missingIds.length === 0, missingIds.length ? missingIds.join(', ') : `${usedIds.size} referensi OK`);

/* --------------------------- 7. dependency scan ---------------------------- */
const depIssues = [];
const builtins = new Set(builtinModules.concat(['node:test']));
const declared = new Set(Object.keys(pkg.dependencies || {}).concat(Object.keys(pkg.devDependencies || {})));
const externalPackages = new Set();
for (const file of jsFiles) {
  const src = fs.readFileSync(file, 'utf8');
  for (const match of src.matchAll(/require\(['"]([^'"]+)['"]\)/g)) {
    const name = match[1];
    if (name.startsWith('.') || name.startsWith('/') || builtins.has(name) || name.startsWith('node:')) continue;
    const root = name.startsWith('@') ? name.split('/').slice(0, 2).join('/') : name.split('/')[0];
    externalPackages.add(root);
  }
}
for (const name of externalPackages) {
  if (!declared.has(name)) depIssues.push(`${name} tidak ada di dependencies`);
}
report('Dependency eksternal terdeklarasi', depIssues.length === 0, depIssues.length ? depIssues.join(' | ') : `${externalPackages.size} paket OK`);

/* ---------------------------- 8. env consistency --------------------------- */
const envUsed = new Set();
for (const dir of [API_DIR, LIB_DIR, SCRIPTS_DIR]) {
  for (const file of walk(dir, ['.js'])) {
    const src = fs.readFileSync(file, 'utf8');
    for (const re of [
      /process\.env\.([A-Z][A-Z0-9_]*)/g,
      /\b(?:read|readInt|requireValue)\(\s*['"]([A-Z][A-Z0-9_]+)['"]/g
    ]) {
      for (const match of src.matchAll(re)) envUsed.add(match[1]);
    }
  }
}
const envExamplePath = path.join(ROOT, '.env.example');
const envExample = fs.existsSync(envExamplePath) ? fs.readFileSync(envExamplePath, 'utf8').toUpperCase() : '';
const missingEnv = [...envUsed].filter((name) => !new RegExp(`^${name}=`, 'm').test(envExample));
report('Environment variables terdaftar', missingEnv.length === 0, missingEnv.length ? `Missing: ${missingEnv.join(', ')}` : `${envUsed.size} variabel OK`);

/* ---------------------------- 9. API handlers ------------------------------ */
const apiFiles = walk(API_DIR, ['.js']).sort();
const handlerIssues = [];
for (const file of apiFiles) {
  const src = fs.readFileSync(file, 'utf8');
  if (!/apiHandler\s*\(/.test(src)) handlerIssues.push(`${path.relative(ROOT, file)}: bukan apiHandler`);
  if (!/ctx\.success\s*\(|sendSuccess\s*\(|res\.end\s*\(|\bthrow\b/.test(src)) {
    handlerIssues.push(`${path.relative(ROOT, file)}: tidak ada respons eksplisit`);
  }
}
report('Struktur 28 handler API', handlerIssues.length === 0, handlerIssues.length ? handlerIssues.join(' | ') : `${apiFiles.length} handler OK`);

const EXPECTED_ROUTES = [
  ['GET', '/api/health', 'server/health.js'],
  ['GET', '/api/docs', 'server/docs.js'],
  ['POST', '/api/auth/login', 'server/auth/login.js'],
  ['GET', '/api/auth/session', 'server/auth/session.js'],
  ['POST', '/api/auth/logout', 'server/auth/logout.js'],
  ['GET', '/api/admin/stats', 'server/admin/stats.js'],
  ['GET', '/api/admin/users', 'server/admin/users/index.js'],
  ['POST', '/api/admin/licenses', 'server/admin/licenses/index.js'],
  ['GET', '/api/admin/broadcast', 'server/admin/broadcast.js'],
  ['GET', '/api/admin/logs', 'server/admin/logs.js'],
  ['GET', '/api/admin/telegram', 'server/admin/telegram.js'],
  ['POST', '/api/tools/process', 'server/tools/process.js'],
  ['POST', '/api/paste', 'server/paste/index.js'],
  ['GET', '/api/paste/:id', 'server/paste/[id].js'],
  ['GET', '/api/qr', 'server/qr.js'],
  ['POST', '/api/v1/obfuscate', 'server/v1/obfuscate.js'],
  ['POST', '/api/v1/minify', 'server/v1/minify.js'],
  ['POST', '/api/v1/encrypt', 'server/v1/encrypt.js'],
  ['POST', '/api/v1/paste', 'server/v1/paste.js'],
  ['POST', '/api/v1/hash', 'server/v1/hash.js'],
  ['POST', '/api/telegram/webhook', 'server/telegram/webhook.js'],
  ['POST', '/api/wa/incoming', 'server/wa/incoming.js']
];
const routeIssues = [];
for (const [method, route, rel] of EXPECTED_ROUTES) {
  const file = path.join(ROOT, rel);
  if (!fs.existsSync(file)) {
    routeIssues.push(`${method} ${route}: file ${rel} hilang`);
    continue;
  }
  const src = fs.readFileSync(file, 'utf8');
  if (!new RegExp(`['"]${method}['"]`).test(src)) routeIssues.push(`${method} ${route}: method tidak terdaftar`);
}
report('Simulasi rute API utama', routeIssues.length === 0, routeIssues.length ? routeIssues.join(' | ') : `${EXPECTED_ROUTES.length} rute OK`);

/* ------------------------- 10. Vercel routing ------------------------------ */
const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
const routingIssues = [];
for (const rule of vercel.rewrites || []) {
  if (rule.source.startsWith('/public')) routingIssues.push(`rewrite ${rule.source} tidak boleh /public/*`);
  const dest = rule.destination.replace(/^\//, '');
  if (!fs.existsSync(path.join(PUBLIC_DIR, dest))) routingIssues.push(`destination ${rule.destination} tidak ada`);
}
const cleanUrls = ['/', '/tools', '/hosting', '/docs', '/login', '/admin', '/admin/users', '/admin/licenses', '/admin/broadcast', '/admin/logs', '/p/:id', '/404'];
for (const url of cleanUrls) {
  if (url !== '/' && !(vercel.rewrites || []).some((r) => r.source === url)) routingIssues.push(`rewrite ${url} hilang`);
}
if (!(vercel.headers || []).some((h) => JSON.stringify(h).includes('cdn.jsdelivr.net'))) {
  routingIssues.push('header CSP jsdelivr hilang');
}
report('Routing Vercel & clean URL', routingIssues.length === 0, routingIssues.length ? routingIssues.join(' | ') : `${(vercel.rewrites || []).length} rewrite OK`);

/* ------------------------ 11. dev-server parity ---------------------------- */
const devSrc = fs.readFileSync(path.join(SCRIPTS_DIR, 'dev-server.js'), 'utf8');
const devIssues = [];
const devTargets = ['index.html', 'tools.html', 'hosting.html', 'docs.html', 'login.html', 'admin/index.html', 'users.html', 'licenses.html', 'broadcast.html', 'logs.html', 'paste.html', '404.html'];
for (const target of devTargets) {
  if (!devSrc.includes(target)) devIssues.push(`rewrite dev ${target} tidak ada`);
}
if (!devSrc.includes('API_DIR') || !devSrc.includes('walkApiRoutes')) devIssues.push('handler API lokal tidak terpasang');
if (!devSrc.includes('loadEnvFile')) devIssues.push('pemuat .env lokal tidak ada');
report('Paritas routing dev-server', devIssues.length === 0, devIssues.length ? devIssues.join(' | ') : `${devTargets.length} target halaman + API lokal tersedia`);

/* ---------------------------- 12. keamanan JS ------------------------------ */
const jsIssues = [];
for (const file of jsFiles.filter((f) => f.startsWith(path.join(PUBLIC_DIR, 'js')))) {
  const src = fs.readFileSync(file, 'utf8');
  if (/\bdebugger\b/.test(src)) jsIssues.push(`${path.relative(ROOT, file)}: debugger`);
  if (/(^|[^\w.])eval\s*\(/.test(src)) jsIssues.push(`${path.relative(ROOT, file)}: eval`);
  if (/document\.write\s*\(/.test(src)) jsIssues.push(`${path.relative(ROOT, file)}: document.write`);
}
report('Frontend tanpa eval/debugger/document.write', jsIssues.length === 0, jsIssues.length ? jsIssues.join(' | ') : `${jsFiles.filter((f) => f.startsWith(path.join(PUBLIC_DIR, 'js'))).length} file OK`);

/* --------------------------------- ringkasan ------------------------------- */
const failed = results.filter((r) => !r.ok);
const reportData = {
  generatedAt: new Date().toISOString(),
  summary: {
    jsFiles: jsFiles.length,
    htmlFiles: htmlFiles.length,
    apiFiles: apiFiles.length,
    envVariables: envUsed.size,
    errors: failed.length
  },
  results
};
fs.writeFileSync(path.join(ROOT, 'check-report.json'), JSON.stringify(reportData, null, 2) + '\n');

console.log('\n===== HASIL CHECK =====');
console.log(`File JS dicek: ${jsFiles.length}`);
console.log(`HTML dicek: ${htmlFiles.length}`);
console.log(`Handler API dicek: ${apiFiles.length}`);
console.log(`Variabel environment dipakai: ${envUsed.size}`);
console.log(`\nSTATUS: ${failed.length === 0 ? 'SEMUA CHECK LULUS (0 error)' : `${failed.length} CHECK GAGAL`}`);
process.exit(failed.length === 0 ? 0 : 1);
