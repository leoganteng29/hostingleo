'use strict';

const crypto = require('crypto');
const { getLimits } = require('./env');
const { cmd, getJson, setJson, pipeline } = require('./redis');
const { keys } = require('./keys');
const { badRequest, notFound, forbidden, HttpError } = require('./errors');
const { getUserById } = require('./users');

function newLicenseId() {
  return `lic_${crypto.randomBytes(10).toString('hex')}`;
}

function generateKey() {
  return `nx_live_${crypto.randomBytes(32).toString('base64url')}`;
}

function hashKey(key) {
  return crypto.createHash('sha256').update(String(key)).digest('hex');
}

function keyPreview(key) {
  return `${key.slice(0, 14)}…${key.slice(-4)}`;
}

function normalizeLimit(value, fallback, min, max) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, parsed));
}

function utcDate(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

function licenseStatus(license) {
  if (!license) return 'missing';
  if (license.revokedAt || license.active === false) return 'revoked';
  if (license.expiresAt && license.expiresAt <= Date.now()) return 'expired';
  return 'active';
}

function publicLicense(license, usage = 0) {
  if (!license) return null;
  const status = licenseStatus(license);
  return {
    id: license.id,
    name: license.name,
    plan: license.plan,
    keyPreview: license.keyPreview,
    userId: license.userId,
    username: license.username,
    active: license.active !== false && status === 'active',
    status,
    expiresAt: license.expiresAt || null,
    dailyLimit: license.dailyLimit,
    maxFileSize: license.maxFileSize,
    usageToday: Number(usage) || 0,
    createdAt: license.createdAt,
    updatedAt: license.updatedAt,
    revokedAt: license.revokedAt || null
  };
}

async function getLicenseById(id) {
  if (!id) return null;
  return getJson(keys.license(String(id)));
}

async function findLicenseByApiKey(apiKey) {
  if (!apiKey || typeof apiKey !== 'string') return null;
  if (!/^nx_live_[A-Za-z0-9_-]{20,}$/.test(apiKey)) return null;
  const id = await cmd('GET', keys.apiKey(hashKey(apiKey)));
  if (!id) return null;
  return getLicenseById(String(id));
}

async function createLicense({
  userId,
  name = 'API License',
  expiresInDays = 30,
  dailyLimit,
  maxFileSize,
  plan = 'pro',
  createdBy = null
}) {
  const user = await getUserById(userId);
  if (!user) throw notFound('User pemilik lisensi tidak ditemukan.');
  if (user.banned) throw badRequest('User sedang diblokir.');
  const limits = getLimits();
  const days = Math.max(0, Math.min(3650, Number(expiresInDays) || 0));
  const key = generateKey();
  const now = Date.now();
  const license = {
    id: newLicenseId(),
    name: String(name || 'API License').trim().slice(0, 80) || 'API License',
    plan: String(plan || 'pro').trim().slice(0, 30),
    keyHash: hashKey(key),
    keyPreview: keyPreview(key),
    userId: user.id,
    username: user.username,
    active: true,
    dailyLimit: normalizeLimit(dailyLimit, limits.licenseDailyLimit, 1, 1000000),
    maxFileSize: normalizeLimit(maxFileSize, limits.licenseMaxFileSize, 1024, limits.apiBody),
    expiresAt: days === 0 ? null : now + days * 86400000,
    createdAt: now,
    updatedAt: now,
    createdBy: createdBy || null,
    revokedAt: null,
    rotatedAt: null
  };
  await setJson(keys.license(license.id), license);
  await cmd('SET', keys.apiKey(license.keyHash), license.id);
  await cmd('ZADD', keys.licensesIndex(), now, license.id);
  return { license, apiKey: key };
}

async function updateLicense(id, patch) {
  const license = await getLicenseById(id);
  if (!license) throw notFound('Lisensi tidak ditemukan.');
  const next = { ...license, updatedAt: Date.now() };

  if (patch.name !== undefined) {
    const name = String(patch.name || '').trim().slice(0, 80);
    if (!name) throw badRequest('Nama lisensi wajib diisi.');
    next.name = name;
  }
  if (patch.plan !== undefined) next.plan = String(patch.plan || 'pro').slice(0, 30);
  if (patch.dailyLimit !== undefined) {
    next.dailyLimit = normalizeLimit(patch.dailyLimit, next.dailyLimit, 1, 1000000);
  }
  if (patch.maxFileSize !== undefined) {
    next.maxFileSize = normalizeLimit(patch.maxFileSize, next.maxFileSize, 1024, getLimits().apiBody);
  }
  if (patch.expiresAt !== undefined) {
    if (patch.expiresAt === null) next.expiresAt = null;
    else {
      const timestamp = Number(patch.expiresAt);
      if (!Number.isFinite(timestamp) || timestamp < 0) throw badRequest('Masa aktif tidak valid.');
      next.expiresAt = timestamp === 0 ? null : timestamp;
    }
  }
  if (patch.extendDays !== undefined) {
    const days = Number(patch.extendDays);
    if (!Number.isFinite(days) || days < 1 || days > 3650) throw badRequest('Perpanjangan tidak valid.');
    const base = Math.max(Date.now(), next.expiresAt || 0);
    next.expiresAt = base + days * 86400000;
  }
  if (patch.active !== undefined) {
    next.active = Boolean(patch.active);
    next.revokedAt = next.active ? null : Date.now();
  }
  if (patch.revoke === true) {
    next.active = false;
    next.revokedAt = Date.now();
  }
  if (patch.restore === true) {
    next.active = true;
    next.revokedAt = null;
  }

  await setJson(keys.license(id), next);
  return next;
}

async function rotateLicenseKey(id) {
  const license = await getLicenseById(id);
  if (!license) throw notFound('Lisensi tidak ditemukan.');
  const oldHash = license.keyHash;
  const key = generateKey();
  const next = {
    ...license,
    keyHash: hashKey(key),
    keyPreview: keyPreview(key),
    rotatedAt: Date.now(),
    updatedAt: Date.now()
  };
  await cmd('DEL', keys.apiKey(oldHash));
  await setJson(keys.license(id), next);
  await cmd('SET', keys.apiKey(next.keyHash), id);
  return { license: next, apiKey: key };
}

async function deleteLicense(id) {
  const license = await getLicenseById(id);
  if (!license) return false;
  await cmd('DEL', keys.apiKey(license.keyHash));
  await cmd('DEL', keys.license(id));
  await cmd('ZREM', keys.licensesIndex(), id);
  return true;
}

async function deleteLicensesForUser(userId) {
  const ids = await cmd('ZRANGE', keys.licensesIndex(), 0, -1);
  let count = 0;
  for (const id of ids || []) {
    const license = await getLicenseById(id);
    if (license && license.userId === userId) {
      await deleteLicense(id);
      count += 1;
    }
  }
  return count;
}

async function listLicenses({ q = '', status = '', limit = 200 } = {}) {
  const safeLimit = Math.max(1, Math.min(500, Number(limit) || 200));
  const ids = await cmd('ZREVRANGE', keys.licensesIndex(), 0, Math.max(499, safeLimit * 2 - 1));
  const licenses = [];
  for (const id of ids || []) {
    const license = await getLicenseById(id);
    if (license) licenses.push(license);
  }
  const today = utcDate();
  const usages = licenses.length
    ? await pipeline(licenses.map((license) => ['GET', keys.licenseUsage(license.id, today)]))
    : [];
  const search = String(q || '').trim().toLowerCase();
  return licenses
    .map((license, index) => publicLicense(license, usages[index] || 0))
    .filter((license) => {
      if (status && license.status !== status) return false;
      if (!search) return true;
      return (
        license.name.toLowerCase().includes(search) ||
        license.username.toLowerCase().includes(search) ||
        license.keyPreview.toLowerCase().includes(search) ||
        license.id.toLowerCase().includes(search)
      );
    })
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, safeLimit);
}

async function getUsageToday(licenseId) {
  const raw = await cmd('GET', keys.licenseUsage(licenseId, utcDate()));
  return Number(raw || 0);
}

async function consumeDailyUsage(license) {
  const date = utcDate();
  const rawKey = keys.licenseUsage(license.id, date);
  const current = Number((await cmd('GET', rawKey)) || 0);
  if (current >= license.dailyLimit) {
    throw new HttpError(
      429,
      'DAILY_LIMIT_EXCEEDED',
      `Batas harian lisensi tercapai (${license.dailyLimit} request/hari).`,
      { dailyLimit: license.dailyLimit, used: current }
    );
  }
  const next = Number(await cmd('INCR', rawKey));
  if (next === 1) await cmd('EXPIRE', rawKey, 2 * 86400);
  return {
    used: next,
    limit: license.dailyLimit,
    remaining: Math.max(0, license.dailyLimit - next)
  };
}

async function validateApiKey(apiKey) {
  const license = await findLicenseByApiKey(apiKey);
  if (!license) {
    throw new HttpError(401, 'INVALID_API_KEY', 'API key tidak valid.');
  }
  const status = licenseStatus(license);
  if (status === 'revoked') {
    throw new HttpError(401, 'LICENSE_REVOKED', 'Lisensi sudah dicabut.');
  }
  if (status === 'expired') {
    throw new HttpError(401, 'LICENSE_EXPIRED', 'Lisensi sudah kedaluwarsa.');
  }
  const user = await getUserById(license.userId);
  if (!user) throw new HttpError(401, 'LICENSE_OWNER_MISSING', 'Pemilik lisensi tidak ditemukan.');
  if (user.banned) throw forbidden('Pemilik lisensi sedang diblokir.');
  return { license, user };
}

function assertFileSize(license, bytes) {
  if (Number(bytes) > Number(license.maxFileSize)) {
    throw new HttpError(
      413,
      'LICENSE_FILE_TOO_LARGE',
      `Ukuran data melebihi batas lisensi (${license.maxFileSize} byte).`,
      { maxFileSize: license.maxFileSize }
    );
  }
}

async function countLicenses() {
  return Number(await cmd('ZCARD', keys.licensesIndex())) || 0;
}

module.exports = {
  getLicenseById,
  findLicenseByApiKey,
  createLicense,
  updateLicense,
  rotateLicenseKey,
  deleteLicense,
  deleteLicensesForUser,
  listLicenses,
  publicLicense,
  validateApiKey,
  assertFileSize,
  consumeDailyUsage,
  getUsageToday,
  countLicenses,
  licenseStatus,
  hashKey
};
