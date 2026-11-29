#!/usr/bin/env node
/* ==========================================================================
   NEXUS CODE HUB — integration flow test against a running dev server.
   Jalankan: npm run integration  (dev server harus aktif di BASE_URL)
   ========================================================================== */
'use strict';

const fs = require('fs');
const path = require('path');

const BASE_URL = (process.env.BASE_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '');
const ADMIN_USERNAME = process.env.ADMIN_USERNAME || 'owner';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'NexusDemo2026!';
const TELEGRAM_SECRET = process.env.TELEGRAM_WEBHOOK_SECRET || 'telegram-secret-for-preview';
const WA_SECRET = process.env.WA_WEBHOOK_SECRET || 'wa-secret-for-preview';
const CSRF = { 'x-nexus-csrf': '1' };

const results = [];
let cookie = '';

function record(name, ok, detail) {
  const entry = { name, ok: Boolean(ok), detail: String(detail || '') };
  results.push(entry);
  console.log(`${ok ? '[OK]' : '[FAIL]'} ${name}${entry.detail ? ` — ${entry.detail}` : ''}`);
  return ok;
}

async function request(method, target, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.body !== undefined) headers['content-type'] = 'application/json';
  if (cookie) headers.cookie = cookie;
  const response = await fetch(`${BASE_URL}${target}`, {
    method,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    redirect: 'manual'
  });
  const setCookie = response.headers.get('set-cookie');
  if (setCookie) cookie = setCookie.split(';')[0];
  const contentType = response.headers.get('content-type') || '';
  const payload = contentType.includes('json') ? await response.json() : await response.text();
  return { status: response.status, payload, contentType, headers: response.headers };
}

function isOk(response) {
  return Boolean(response.payload && response.payload.ok === true && response.payload.error === null);
}

function checkEnvelope(name, response, statuses = [200]) {
  const detail = `${response.status} ${isOk(response) ? 'ok:true' : JSON.stringify(response.payload).slice(0, 160)}`;
  return record(name, statuses.includes(response.status) && isOk(response), detail);
}

function body(response) {
  return response.payload && response.payload.data;
}

async function run() {
  console.log(`NEXUS integration test -> ${BASE_URL}\n`);

  const health = await request('GET', '/api/health');
  checkEnvelope('GET /api/health', health);
  record('health services', body(health) && body(health).status === 'ok', `redis=${body(health)?.services?.redis?.ok}`);

  const pages = [
    ['/', 'Beranda'],
    ['/tools', 'Toolkit'],
    ['/hosting', 'Hosting'],
    ['/docs', 'Dokumentasi'],
    ['/login', 'Masuk'],
    ['/p/contoh', 'Paste'],
    ['/404', '404']
  ];
  for (const [url, marker] of pages) {
    const page = await request('GET', url);
    const html = typeof page.payload === 'string' ? page.payload : '';
    record(
      `GET ${url}`,
      page.status === 200 && html.includes('NEXUS') && html.includes(marker),
      `${page.status}, ${html.length} byte`
    );
  }
  record(
    'CSP & Three.js pin pada HTML',
    pages.length > 0 &&
      (await request('GET', '/')).headers.get('content-security-policy')?.includes('cdn.jsdelivr.net') &&
      (await request('GET', '/')).payload.includes('three@0.160.1'),
    'script-src jsdelivr + three@0.160.1'
  );

  for (const vendor of ['gsap.min.js', 'ScrollTrigger.min.js', 'SplitText.min.js', 'lenis-lite.js']) {
    const asset = await request('GET', `/vendor/${vendor}`);
    record(`GET /vendor/${vendor}`, asset.status === 200 && asset.payload.length > 500, `${asset.status}, ${asset.payload.length} byte`);
  }

  const docs = await request('GET', '/api/docs');
  checkEnvelope('GET /api/docs', docs);
  record('dokumentasi endpoints', Array.isArray(body(docs)?.endpoints) && body(docs).endpoints.length >= 5, `${body(docs)?.endpoints?.length || 0} endpoint v1`);

  const badLogin = await request('POST', '/api/auth/login', {
    body: { username: ADMIN_USERNAME, password: 'salah-password' }
  });
  record('POST /api/auth/login (salah)', badLogin.status === 401 && badLogin.payload.ok === false, `${badLogin.status} ${badLogin.payload.error?.code}`);

  const login = await request('POST', '/api/auth/login', {
    body: { username: ADMIN_USERNAME, password: ADMIN_PASSWORD }
  });
  checkEnvelope('POST /api/auth/login (benar)', login);
  record('cookie httpOnly nexus_session', /^nexus_session=.+/.test(cookie) && /HttpOnly/i.test(login.headers.get('set-cookie') || ''), cookie.split('=')[0]);

  const session = await request('GET', '/api/auth/session');
  checkEnvelope('GET /api/auth/session', session);

  const noCsrf = await request('POST', '/api/admin/users', { body: { username: 'x', password: 'Password123!' } });
  record('CSRF guard admin', noCsrf.status === 403 && noCsrf.payload.ok === false, `${noCsrf.status} ${noCsrf.payload.error?.code}`);

  const stats = await request('GET', '/api/admin/stats');
  checkEnvelope('GET /api/admin/stats', stats);
  const statsData = body(stats) || {};
  record(
    'field dashboard real',
    ['users', 'requestsToday', 'activePastes', 'licenses', 'telegramSubscribers', 'requestSeries', 'toolUsage', 'recentLogs'].every((key) => key in statsData),
    Object.keys(statsData).length + ' field'
  );

  const suffix = Date.now().toString(36);
  const users = await request('GET', '/api/admin/users');
  checkEnvelope('GET /api/admin/users', users);

  const userCreate = await request('POST', '/api/admin/users', {
    headers: CSRF,
    body: { username: `flow_${suffix}`, password: 'UserPass123!', role: 'user' }
  });
  checkEnvelope('POST /api/admin/users', userCreate, [201]);
  const userId = body(userCreate)?.user?.id;

  const licenses = await request('GET', '/api/admin/licenses');
  checkEnvelope('GET /api/admin/licenses', licenses);

  const licenseCreate = await request('POST', '/api/admin/licenses', {
    headers: CSRF,
    body: {
      userId,
      name: 'Integration License',
      expiresInDays: 30,
      dailyLimit: 1000,
      maxFileSize: 1048576,
      plan: 'pro'
    }
  });
  checkEnvelope('POST /api/admin/licenses', licenseCreate, [201]);
  const apiKey = body(licenseCreate)?.apiKey;
  record('api key dibuat', typeof apiKey === 'string' && apiKey.length > 12, String(apiKey || '').slice(0, 12) + '…');

  const telegramLink = await request('POST', '/api/telegram/webhook', {
    headers: { 'x-telegram-bot-api-secret-token': TELEGRAM_SECRET },
    body: {
      update_id: 1,
      message: {
        message_id: 1,
        date: Math.floor(Date.now() / 1000),
        chat: { id: 910001, type: 'private' },
        from: { id: 910001, is_bot: false, first_name: 'Flow' },
        text: `/link ${apiKey}`
      }
    }
  });
  checkEnvelope('webhook Telegram /link', telegramLink);

  const unauthV1 = await request('POST', '/api/v1/hash', { body: { text: 'nexus', algorithm: 'sha256' } });
  record('POST /api/v1/hash tanpa key', unauthV1.status === 401 && unauthV1.payload.ok === false, `${unauthV1.status} ${unauthV1.payload.error?.code}`);

  const v1Headers = { 'x-api-key': apiKey };
  const hash = await request('POST', '/api/v1/hash', {
    headers: v1Headers,
    body: { text: 'nexus', algorithm: 'sha256' }
  });
  checkEnvelope('POST /api/v1/hash', hash);
  record('sha256 hex valid', /^[a-f0-9]{64}$/.test(body(hash)?.hex || ''), body(hash)?.hex?.slice(0, 16) + '…');

  const v1Obfuscate = await request('POST', '/api/v1/obfuscate', {
    headers: v1Headers,
    body: { code: 'const sapa = (nama) => "Halo " + nama;', language: 'javascript', level: 'medium' }
  });
  checkEnvelope('POST /api/v1/obfuscate', v1Obfuscate);
  record('output obfuscate', typeof body(v1Obfuscate)?.code === 'string' && body(v1Obfuscate).code.length > 10, `${body(v1Obfuscate)?.outputBytes || 0} byte`);

  const v1Minify = await request('POST', '/api/v1/minify', {
    headers: v1Headers,
    body: { code: 'function tambah (a, b) { return a + b; }', language: 'javascript', mode: 'minify' }
  });
  checkEnvelope('POST /api/v1/minify', v1Minify);
  record('output minify', typeof body(v1Minify)?.code === 'string' && body(v1Minify).code.includes('function'), body(v1Minify)?.code?.slice(0, 40));

  const v1Encrypt = await request('POST', '/api/v1/encrypt', {
    headers: v1Headers,
    body: { text: 'rahasia nexus', password: 'password-kuat-123' }
  });
  checkEnvelope('POST /api/v1/encrypt', v1Encrypt);
  record('AES-256-GCM payload', body(v1Encrypt)?.algorithm === 'AES-256-GCM' && Boolean(body(v1Encrypt)?.tag), `${body(v1Encrypt)?.iterations} iterasi`);

  const v1Paste = await request('POST', '/api/v1/paste', {
    headers: v1Headers,
    body: { content: 'paste dari api key', filename: 'api.txt', expiry: '1d' }
  });
  checkEnvelope('POST /api/v1/paste', v1Paste);
  record('paste dari API menghasilkan id', Boolean(body(v1Paste)?.id), body(v1Paste)?.id || '');

  const tool = await request('POST', '/api/tools/process', {
    body: { action: 'obfuscate', language: 'javascript', code: 'const x = 1;', level: 'low' }
  });
  checkEnvelope('POST /api/tools/process', tool);
  record('tool output', Boolean(body(tool)?.code), `${body(tool)?.outputBytes || 0} byte`);

  const content = `Hello NEXUS ${suffix}`;
  const paste = await request('POST', '/api/paste', {
    body: { content, filename: 'hello.txt', language: 'text', expiry: '1h' }
  });
  checkEnvelope('POST /api/paste', paste, [201]);
  const pasteId = body(paste)?.paste?.id;
  record('paste id & url', Boolean(pasteId && body(paste)?.paste?.url), `${pasteId} ${body(paste)?.paste?.url || ''}`);

  const pasteMeta = await request('GET', `/api/paste/${pasteId}`);
  checkEnvelope('GET /api/paste/:id', pasteMeta);
  const pasteRaw = await request('GET', `/api/paste/${pasteId}?raw=1`);
  record('GET /api/paste/:id?raw=1', pasteRaw.status === 200 && pasteRaw.payload === content, `${pasteRaw.status}, isi cocok`);

  const locked = await request('POST', '/api/paste', {
    body: { content: 'rahasia', filename: 'locked.txt', expiry: '1h', password: 'kunci123' }
  });
  checkEnvelope('POST /api/paste (password)', locked, [201]);
  const lockedId = body(locked)?.paste?.id;
  const wrongUnlock = await request('POST', `/api/paste/${lockedId}`, { body: { password: 'salah' } });
  record('unlock password salah', wrongUnlock.status === 401, `${wrongUnlock.status} ${wrongUnlock.payload.error?.code}`);
  const rightUnlock = await request('POST', `/api/paste/${lockedId}`, { body: { password: 'kunci123' } });
  checkEnvelope('unlock password benar', rightUnlock);
  record('isi paste terenkripsi password', body(rightUnlock)?.content === 'rahasia', body(rightUnlock)?.encoding || 'utf8');

  const qr = await request('GET', '/api/qr?data=NEXUS-CODE-HUB');
  record('GET /api/qr', qr.status === 200 && qr.contentType.includes('image/png') && qr.payload.length > 100, `${qr.status} ${qr.contentType}`);

  const broadcast = await request('GET', '/api/admin/broadcast');
  checkEnvelope('GET /api/admin/broadcast', broadcast);
  const broadcastCreate = await request('POST', '/api/admin/broadcast', {
    headers: CSRF,
    body: { text: 'Hai dari integration test', processNow: false }
  });
  checkEnvelope('POST /api/admin/broadcast', broadcastCreate, [201]);

  const logs = await request('GET', '/api/admin/logs');
  checkEnvelope('GET /api/admin/logs', logs);
  record('log admin terisi', Array.isArray(body(logs)?.logs) && body(logs).logs.length > 0, `${body(logs)?.logs?.length || 0} entri`);

  const telegramAdmin = await request('GET', '/api/admin/telegram');
  checkEnvelope('GET /api/admin/telegram', telegramAdmin);

  const tgBad = await request('POST', '/api/telegram/webhook', { body: {} });
  record('webhook Telegram tanpa secret', tgBad.status === 401, `${tgBad.status} ${tgBad.payload.error?.code}`);
  const tgGood = await request('POST', '/api/telegram/webhook', {
    headers: { 'x-telegram-bot-api-secret-token': TELEGRAM_SECRET },
    body: {}
  });
  checkEnvelope('webhook Telegram secret valid', tgGood);

  const waBad = await request('POST', '/api/wa/incoming', { body: { from: 'test', text: '/help' } });
  record('webhook WhatsApp tanpa secret', waBad.status === 401, `${waBad.status} ${waBad.payload.error?.code}`);
  const waGood = await request('POST', '/api/wa/incoming', {
    headers: { 'x-wa-secret': WA_SECRET },
    body: { from: 'test', text: '/help' }
  });
  checkEnvelope('webhook WhatsApp secret valid', waGood);
  record('balasan WA /help', String(body(waGood)?.reply || '').includes('NEXUS WA GATEWAY'), body(waGood)?.reply?.split('\n')[0]);

  const logout = await request('POST', '/api/auth/logout', { headers: CSRF, body: {} });
  checkEnvelope('POST /api/auth/logout', logout);
  const sessionAfter = await request('GET', '/api/auth/session');
  record('sesi hilang setelah logout', sessionAfter.status === 401, `${sessionAfter.status} ${sessionAfter.payload.error?.code}`);

  const failed = results.filter((entry) => !entry.ok);
  const reportData = {
    generatedAt: new Date().toISOString(),
    baseUrl: BASE_URL,
    summary: { checks: results.length, errors: failed.length },
    results
  };
  fs.writeFileSync(path.join(__dirname, '..', 'integration-report.json'), JSON.stringify(reportData, null, 2) + '\n');
  console.log(`\n===== HASIL INTEGRASI =====`);
  console.log(`Check: ${results.length}, error: ${failed.length}`);
  console.log(`STATUS: ${failed.length ? `${failed.length} CHECK GAGAL` : 'SEMUA FLOW LULUS (0 error)'}`);
  process.exit(failed.length ? 1 : 0);
}

run().catch((error) => {
  console.error('Integration test gagal:', error);
  process.exit(1);
});
