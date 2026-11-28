'use strict';

const crypto = require('crypto');
const { getLimits, getBaseUrl } = require('./env');
const { cmd, getJson, setJson } = require('./redis');
const { keys, PERMANENT_EXPIRY } = require('./keys');
const { badRequest, notFound, tooLarge } = require('./errors');
const { putContent, readContent, deleteContent, safeFilename } = require('./storage');

const EXPIRY_OPTIONS = {
  '1h': { ms: 3600000, label: '1 jam' },
  '1d': { ms: 86400000, label: '1 hari' },
  '7d': { ms: 7 * 86400000, label: '7 hari' },
  '30d': { ms: 30 * 86400000, label: '30 hari' },
  permanent: { ms: null, label: 'permanen' }
};

const EXTENSION_MAP = {
  js: { language: 'javascript', contentType: 'text/javascript; charset=utf-8' },
  mjs: { language: 'javascript', contentType: 'text/javascript; charset=utf-8' },
  cjs: { language: 'javascript', contentType: 'text/javascript; charset=utf-8' },
  jsx: { language: 'javascript', contentType: 'text/javascript; charset=utf-8' },
  ts: { language: 'typescript', contentType: 'text/plain; charset=utf-8' },
  tsx: { language: 'typescript', contentType: 'text/plain; charset=utf-8' },
  html: { language: 'html', contentType: 'text/html; charset=utf-8' },
  htm: { language: 'html', contentType: 'text/html; charset=utf-8' },
  css: { language: 'css', contentType: 'text/css; charset=utf-8' },
  json: { language: 'json', contentType: 'application/json; charset=utf-8' },
  py: { language: 'python', contentType: 'text/x-python; charset=utf-8' },
  md: { language: 'markdown', contentType: 'text/markdown; charset=utf-8' },
  txt: { language: 'plaintext', contentType: 'text/plain; charset=utf-8' },
  sh: { language: 'bash', contentType: 'text/x-shellscript; charset=utf-8' },
  bash: { language: 'bash', contentType: 'text/x-shellscript; charset=utf-8' },
  yml: { language: 'yaml', contentType: 'text/yaml; charset=utf-8' },
  yaml: { language: 'yaml', contentType: 'text/yaml; charset=utf-8' },
  xml: { language: 'xml', contentType: 'application/xml; charset=utf-8' },
  sql: { language: 'sql', contentType: 'text/plain; charset=utf-8' },
  c: { language: 'c', contentType: 'text/x-c; charset=utf-8' },
  h: { language: 'c', contentType: 'text/x-c; charset=utf-8' },
  cpp: { language: 'cpp', contentType: 'text/x-c; charset=utf-8' },
  java: { language: 'java', contentType: 'text/x-java; charset=utf-8' },
  go: { language: 'go', contentType: 'text/plain; charset=utf-8' },
  rs: { language: 'rust', contentType: 'text/plain; charset=utf-8' },
  php: { language: 'php', contentType: 'text/plain; charset=utf-8' },
  rb: { language: 'ruby', contentType: 'text/plain; charset=utf-8' },
  csv: { language: 'plaintext', contentType: 'text/csv; charset=utf-8' },
  log: { language: 'plaintext', contentType: 'text/plain; charset=utf-8' },
  zip: { language: 'binary', contentType: 'application/zip' }
};

const ALLOWED_EXTENSIONS = new Set(Object.keys(EXTENSION_MAP));

function extensionOf(filename) {
  const clean = String(filename || '');
  const index = clean.lastIndexOf('.');
  return index >= 0 ? clean.slice(index + 1).toLowerCase() : '';
}

function detectFileType(filename, contentType = '') {
  const ext = extensionOf(filename);
  if (EXTENSION_MAP[ext]) return { ...EXTENSION_MAP[ext], ext };
  if (String(contentType).startsWith('text/')) {
    return { language: 'plaintext', contentType: 'text/plain; charset=utf-8', ext };
  }
  return { language: 'binary', contentType: contentType || 'application/octet-stream', ext };
}

function assertAllowedFile(filename, contentType) {
  const ext = extensionOf(filename);
  const type = detectFileType(filename, contentType);
  if (ext && ALLOWED_EXTENSIONS.has(ext)) return type;
  if (String(contentType).startsWith('text/')) return type;
  if (!ext && type.language !== 'binary') return type;
  throw badRequest(
    `Tipe file .${ext || 'tanpa ekstensi'} tidak diizinkan. Gunakan file kode/teks atau .zip.`
  );
}

function parseExpiry(value) {
  const raw = String(value || '7d').toLowerCase();
  const option = EXPIRY_OPTIONS[raw];
  if (!option) {
    throw badRequest('Masa berlaku harus salah satu dari: 1h, 1d, 7d, 30d, permanent.');
  }
  const expiresAt = option.ms === null ? PERMANENT_EXPIRY : Date.now() + option.ms;
  return {
    key: raw,
    label: option.label,
    ms: option.ms,
    expiresAt,
    permanent: option.ms === null
  };
}

function newPasteId() {
  return crypto.randomBytes(8).toString('base64url').replace(/[-_]/g, 'x').slice(0, 12);
}

function hashPastePassword(password) {
  const value = String(password || '');
  if (!value) return null;
  if (value.length < getLimits().pastePasswordMin || value.length > getLimits().pastePasswordMax) {
    throw badRequest(
      `Password paste harus ${getLimits().pastePasswordMin}–${getLimits().pastePasswordMax} karakter.`
    );
  }
  const salt = crypto.randomBytes(16);
  const derived = crypto.scryptSync(value, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return `scrypt$16384$8$1$${salt.toString('base64')}$${derived.toString('base64')}`;
}

function verifyPastePassword(meta, password) {
  if (!meta || !meta.passwordHash) return true;
  const parts = String(meta.passwordHash).split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, nRaw, rRaw, pRaw, saltRaw, hashRaw] = parts;
  try {
    const salt = Buffer.from(saltRaw, 'base64');
    const expected = Buffer.from(hashRaw, 'base64');
    const actual = crypto.scryptSync(String(password || ''), salt, expected.length, {
      N: Number(nRaw),
      r: Number(rRaw),
      p: Number(pRaw),
      maxmem: 64 * 1024 * 1024
    });
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function publicPaste(meta, req) {
  if (!meta) return null;
  const baseUrl = getBaseUrl(req);
  const url = `${baseUrl}/p/${meta.id}`;
  return {
    id: meta.id,
    filename: meta.filename,
    language: meta.language,
    contentType: meta.contentType,
    size: meta.size,
    createdAt: meta.createdAt,
    expiresAt: meta.permanent ? null : meta.expiresAt,
    permanent: Boolean(meta.permanent),
    expiryLabel: meta.expiryLabel,
    hasPassword: Boolean(meta.passwordHash),
    source: meta.source || 'web',
    url,
    rawUrl: `${baseUrl}/api/paste/${meta.id}?raw=1`,
    qrUrl: `${baseUrl}/api/qr?data=${encodeURIComponent(url)}`
  };
}

async function createPaste({
  buffer,
  filename,
  language,
  contentType,
  expiry = '7d',
  password = '',
  createdBy = null,
  source = 'web',
  req,
  sizeLimit = getLimits().pasteSize
}) {
  if (!Buffer.isBuffer(buffer)) throw badRequest('Konten paste tidak valid.');
  if (!buffer.length) throw badRequest('Konten paste tidak boleh kosong.');
  if (buffer.length > sizeLimit) {
    throw tooLarge(`Ukuran paste maksimal ${sizeLimit} byte.`);
  }
  const safeName = safeFilename(filename || 'snippet.txt');
  const type = assertAllowedFile(safeName, contentType);
  const detectedLanguage = String(language || type.language || 'plaintext').toLowerCase();
  const expiryInfo = parseExpiry(expiry);
  const id = newPasteId();
  const passwordHash = hashPastePassword(password);

  const stored = await putContent({
    id,
    filename: safeName,
    buffer,
    contentType: type.contentType,
    req
  });

  const meta = {
    id,
    filename: safeName,
    language: detectedLanguage,
    contentType: type.contentType,
    size: buffer.length,
    createdAt: Date.now(),
    expiresAt: expiryInfo.expiresAt,
    permanent: expiryInfo.permanent,
    expiryLabel: expiryInfo.label,
    passwordHash,
    createdBy: createdBy || null,
    source: source || 'web',
    storage: stored.storage,
    url: stored.url,
    localToken: stored.localToken || null,
    pathname: stored.pathname,
    views: 0
  };

  const ttl = expiryInfo.permanent
    ? undefined
    : Math.max(60, Math.ceil((expiryInfo.expiresAt - Date.now()) / 1000) + 7 * 86400);
  await setJson(keys.paste(id), meta, ttl);
  await cmd('ZADD', keys.pastesIndex(), expiryInfo.expiresAt, id);
  return { meta, public: publicPaste(meta, req) };
}

async function getPasteById(id) {
  if (!id || typeof id !== 'string') return null;
  const meta = await getJson(keys.paste(id));
  if (!meta) return null;
  if (!meta.permanent && meta.expiresAt <= Date.now()) {
    await deletePaste(id, meta);
    return null;
  }
  return meta;
}

async function getPasteContent(meta) {
  if (!meta) throw notFound('Paste tidak ditemukan.');
  return readContent(meta);
}

async function deletePaste(id, existingMeta = null) {
  const meta = existingMeta || (await getJson(keys.paste(id)));
  if (meta) await deleteContent(meta);
  await cmd('DEL', keys.paste(id));
  await cmd('ZREM', keys.pastesIndex(), id);
  return Boolean(meta);
}

async function countActivePastes() {
  return Number(await cmd('ZCOUNT', keys.pastesIndex(), Date.now(), '+inf')) || 0;
}

async function cleanupExpiredPastes(limit = 100) {
  const ids = await cmd(
    'ZRANGEBYSCORE',
    keys.pastesIndex(),
    '-inf',
    Date.now(),
    'LIMIT',
    0,
    Math.max(1, Math.min(500, Number(limit) || 100))
  );
  let removed = 0;
  for (const id of ids || []) {
    const meta = await getJson(keys.paste(id));
    if (meta) await deleteContent(meta);
    await cmd('DEL', keys.paste(id));
    await cmd('ZREM', keys.pastesIndex(), id);
    removed += 1;
  }
  return removed;
}

async function listRecentPastes(limit = 20) {
  const ids = await cmd('ZREVRANGE', keys.pastesIndex(), 0, Math.max(0, Number(limit) - 1));
  const items = [];
  for (const id of ids || []) {
    const meta = await getJson(keys.paste(id));
    if (meta) items.push(meta);
  }
  return items;
}

module.exports = {
  EXPIRY_OPTIONS,
  ALLOWED_EXTENSIONS,
  detectFileType,
  assertAllowedFile,
  parseExpiry,
  publicPaste,
  createPaste,
  getPasteById,
  getPasteContent,
  deletePaste,
  countActivePastes,
  cleanupExpiredPastes,
  listRecentPastes,
  verifyPastePassword,
  hashPastePassword,
  safeFilename
};
