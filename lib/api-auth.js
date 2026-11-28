'use strict';

const { getApiKeyFromRequest } = require('./auth');
const { validateApiKey, consumeDailyUsage, assertFileSize } = require('./licenses');
const { getLimits } = require('./env');
const { enforceRateLimit, rateLimitHeaders } = require('./rate-limit');
const { unauthorized } = require('./errors');

async function authenticateApiKey(req) {
  const apiKey = getApiKeyFromRequest(req);
  if (!apiKey) {
    throw unauthorized('Header x-api-key wajib diisi.');
  }
  return validateApiKey(apiKey);
}

async function applyApiKeyRateLimit(req, res, license) {
  const info = await enforceRateLimit({
    bucket: 'api-key',
    identifier: license.id,
    limit: getLimits().apiKeyRate,
    windowSeconds: 60
  });
  for (const [name, value] of Object.entries(rateLimitHeaders(info))) {
    res.setHeader(name, value);
  }
  return info;
}

async function startApiOperation(req, res, { bytes = 0, consume = true } = {}) {
  const auth = await authenticateApiKey(req);
  if (bytes > 0) assertFileSize(auth.license, bytes);
  const rate = await applyApiKeyRateLimit(req, res, auth.license);
  let usage = null;
  if (consume) usage = await consumeDailyUsage(auth.license);
  return {
    ...auth,
    rate,
    usage,
    licenseInfo: {
      id: auth.license.id,
      name: auth.license.name,
      plan: auth.license.plan,
      dailyLimit: auth.license.dailyLimit,
      maxFileSize: auth.license.maxFileSize
    }
  };
}

module.exports = {
  authenticateApiKey,
  applyApiKeyRateLimit,
  startApiOperation
};
