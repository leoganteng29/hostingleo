'use strict';

/**
 * NEXUS CODE HUB — smoke tests untuk library inti.
 * Jalankan: npm run smoke
 */

const assert = require('assert');

async function main() {
  const tools = require('../lib/tools');
  const env = require('../lib/env');
  const errors = require('../lib/errors');
  const auth = require('../lib/auth');
  const logs = require('../lib/logs');
  const pastes = require('../lib/pastes');
  const licenses = require('../lib/licenses');
  const broadcast = require('../lib/broadcast');
  const apiDocs = require('../lib/api-docs');
  const rateLimit = require('../lib/rate-limit');

  assert.strictEqual(tools.normalizeLanguage('js'), 'javascript');
  assert.strictEqual(tools.normalizeLanguage('py'), 'python');
  assert.strictEqual(tools.normalizeLanguage('json'), 'json');
  assert.ok(tools.LANGUAGES.has('javascript'));
  assert.ok(tools.LANGUAGES.has('python'));

  assert.strictEqual(pastes.parseExpiry('1h').ms, 3600000);
  assert.strictEqual(pastes.parseExpiry('permanent').permanent, true);
  assert.strictEqual(typeof broadcast.normalizeText, 'function');
  assert.strictEqual(typeof logs.logEvent, 'function');
  assert.strictEqual(typeof rateLimit.enforceRateLimit, 'function');

  const limits = env.getLimits();
  assert.ok(limits.toolInput > 0);
  assert.ok(limits.apiKeyRate > 0);

  const httpError = errors.badRequest('test');
  assert.strictEqual(httpError.status, 400);
  assert.strictEqual(httpError.code, 'BAD_REQUEST');

  const hash = await auth.hashPassword('password-123');
  assert.strictEqual(typeof hash, 'string');
  assert.ok(hash.startsWith('scrypt$16384$8$1$'));
  assert.strictEqual(auth.isPasswordHash(hash), true);
  assert.strictEqual(await auth.verifyPassword('password-123', hash), true);
  assert.strictEqual(await auth.verifyPassword('password-456', hash), false);

  const docs = apiDocs.getApiDocs('https://example.com');
  assert.ok(Array.isArray(docs.endpoints));
  assert.ok(docs.endpoints.length >= 5);

  console.log('Semua smoke test lulus.');
}

main().then(() => process.exit(0)).catch((error) => {
  console.error('[GAGAL] Smoke test gagal:', error);
  process.exit(1);
});
