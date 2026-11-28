'use strict';

const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const {
  getJwtSecret,
  getSessionTtlHours,
  getAdminBootstrap,
  getBaseUrl,
  ConfigError
} = require('./env');
const { cmd } = require('./redis');
const { keys } = require('./keys');
const {
  HttpError,
  unauthorized,
  forbidden,
  badRequest
} = require('./errors');
const {
  getUserById,
  getUserByUsername,
  createUser,
  markLogin,
  publicUser,
  normalizeUsername
} = require('./users');

const COOKIE_NAME = 'nexus_session';
const ISSUER = 'nexus-code-hub';
const AUDIENCE = 'nexus-admin';
const BCRYPT_RE = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;
const SCRYPT_RE = /^scrypt\$(\d+)\$(\d+)\$(\d+)\$([A-Za-z0-9+/=]+)\$([A-Za-z0-9+/=]+)$/;

function base64url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function fromBase64url(input) {
  const normalized = String(input).replace(/-/g, '+').replace(/_/g, '/');
  const padding = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + padding, 'base64');
}

function signJwt(payload) {
  const header = { alg: 'HS256', typ: 'JWT' };
  const encodedHeader = base64url(JSON.stringify(header));
  const encodedPayload = base64url(JSON.stringify(payload));
  const signature = crypto
    .createHmac('sha256', getJwtSecret())
    .update(`${encodedHeader}.${encodedPayload}`)
    .digest();
  return `${encodedHeader}.${encodedPayload}.${base64url(signature)}`;
}

function verifyJwt(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [encodedHeader, encodedPayload, encodedSignature] = parts;
  let header;
  let payload;
  try {
    header = JSON.parse(fromBase64url(encodedHeader).toString('utf8'));
    payload = JSON.parse(fromBase64url(encodedPayload).toString('utf8'));
  } catch {
    return null;
  }
  if (!header || header.alg !== 'HS256' || header.typ !== 'JWT') return null;
  const expected = crypto
    .createHmac('sha256', getJwtSecret())
    .update(`${encodedHeader}.${encodedPayload}`)
    .digest();
  let actual;
  try {
    actual = fromBase64url(encodedSignature);
  } catch {
    return null;
  }
  if (actual.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(actual, expected)) return null;
  const now = Math.floor(Date.now() / 1000);
  if (!payload || typeof payload !== 'object') return null;
  if (payload.iss !== ISSUER || payload.aud !== AUDIENCE) return null;
  if (!Number.isFinite(payload.exp) || payload.exp <= now) return null;
  if (!Number.isFinite(payload.iat) || payload.iat > now + 60) return null;
  return payload;
}

function parseCookies(req) {
  const header = req && req.headers ? req.headers.cookie : '';
  const cookies = {};
  if (!header) return cookies;
  for (const pair of String(header).split(';')) {
    const index = pair.indexOf('=');
    if (index === -1) continue;
    const name = pair.slice(0, index).trim();
    const rawValue = pair.slice(index + 1).trim();
    if (!name) continue;
    try {
      cookies[name] = decodeURIComponent(rawValue);
    } catch {
      cookies[name] = rawValue;
    }
  }
  return cookies;
}

function isSecureRequest(req) {
  if (!req) return false;
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  if (proto === 'https') return true;
  const base = getBaseUrl(req);
  return /^https:\/\//i.test(base);
}

function cookieOptions(req) {
  const maxAge = getSessionTtlHours() * 3600;
  return {
    httpOnly: true,
    secure: isSecureRequest(req),
    sameSite: 'Lax',
    path: '/',
    maxAge
  };
}

function serializeCookie(name, value, options) {
  const parts = [`${name}=${encodeURIComponent(value)}`];
  if (options.maxAge !== undefined) parts.push(`Max-Age=${Math.floor(options.maxAge)}`);
  if (options.expires) parts.push(`Expires=${options.expires.toUTCString()}`);
  parts.push(`Path=${options.path || '/'}`);
  if (options.httpOnly) parts.push('HttpOnly');
  if (options.secure) parts.push('Secure');
  if (options.sameSite) parts.push(`SameSite=${options.sameSite}`);
  return parts.join('; ');
}

function createSessionCookie(req, user) {
  const now = Math.floor(Date.now() / 1000);
  const ttl = getSessionTtlHours() * 3600;
  const token = signJwt({
    sub: user.id,
    role: user.role,
    iss: ISSUER,
    aud: AUDIENCE,
    iat: now,
    exp: now + ttl,
    jti: crypto.randomBytes(12).toString('hex')
  });
  return serializeCookie(COOKIE_NAME, token, cookieOptions(req));
}

function clearSessionCookie(req) {
  return serializeCookie(COOKIE_NAME, '', {
    ...cookieOptions(req),
    maxAge: 0,
    expires: new Date(0)
  });
}

function setSessionCookie(req, res, user) {
  res.setHeader('Set-Cookie', createSessionCookie(req, user));
}

function clearSessionCookieOnResponse(req, res) {
  res.setHeader('Set-Cookie', clearSessionCookie(req));
}

async function getSessionUser(req) {
  if (!req) return null;
  if (req.__nexusSessionResolved) return req.__nexusUser || null;
  req.__nexusSessionResolved = true;
  const cookies = parseCookies(req);
  const token = cookies[COOKIE_NAME];
  if (!token) return null;
  let payload;
  try {
    payload = verifyJwt(token);
  } catch (error) {
    if (error instanceof ConfigError) throw error;
    return null;
  }
  if (!payload || !payload.sub) return null;
  if (payload.sub === 'dev') {
    // Sesi developer: hanya sah selama DEV_USERNAME masih diatur di env.
    const dev = devAccountFromEnv();
    if (!dev) return null;
    req.__nexusUser = dev;
    return dev;
  }
  const user = await getUserById(payload.sub);
  if (!user || user.banned) return null;
  req.__nexusUser = user;
  return user;
}

async function requireSession(req, roles = ['owner', 'admin']) {
  const user = await getSessionUser(req);
  if (!user) throw unauthorized('Sesi tidak valid atau sudah berakhir. Silakan login.');
  if (Array.isArray(roles) && roles.length && !roles.includes(user.role)) {
    throw forbidden('Role Anda tidak memiliki akses ke fitur ini.');
  }
  return user;
}

function roleWeight(role) {
  if (role === 'owner') return 3;
  if (role === 'admin') return 2;
  return 1;
}

function canAssignRole(actor, role) {
  if (!actor) return false;
  if (actor.role === 'owner') return ['owner', 'admin', 'user'].includes(role);
  if (actor.role === 'admin') return role === 'user';
  return false;
}

function canManageUser(actor, target) {
  if (!actor || !target) return false;
  if (actor.role === 'owner') return true;
  if (actor.role === 'admin') return target.role === 'user';
  return false;
}

function isBcryptHash(value) {
  return typeof value === 'string' && BCRYPT_RE.test(value);
}

function isPasswordHash(value) {
  return typeof value === 'string' && (SCRYPT_RE.test(value) || BCRYPT_RE.test(value));
}

function scryptDigest(password, salt, N, r, p) {
  return crypto.scryptSync(String(password), Buffer.from(salt, 'base64'), 32, {
    N: N,
    r: r,
    p: p,
    maxmem: 96 * 1024 * 1024
  }).toString('base64');
}

function assertPassword(password, field = 'Password') {
  if (typeof password !== 'string') throw badRequest(`${field} wajib berupa teks.`);
  if (password.length < 8 || password.length > 128) {
    throw badRequest(`${field} harus 8–128 karakter.`);
  }
  return password;
}

async function hashPassword(password) {
  assertPassword(password);
  const salt = crypto.randomBytes(16).toString('base64');
  const digest = scryptDigest(password, salt, 16384, 8, 1);
  return `scrypt$16384$8$1$${salt}$${digest}`;
}

async function verifyPassword(password, hash) {
  if (!password || !hash) return false;
  const value = String(hash);
  const match = SCRYPT_RE.exec(value);
  if (match) {
    try {
      const expected = Buffer.from(match[5], 'base64');
      const actual = Buffer.from(scryptDigest(password, match[4], Number(match[1]), Number(match[2]), Number(match[3])), 'base64');
      return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
    } catch {
      return false;
    }
  }
  // Kompatibilitas dengan hash bcrypt lama.
  try { return await bcrypt.compare(String(password), value); }
  catch { return false; }
}

async function ensureOwnerBootstrap() {
  const bootstrap = getAdminBootstrap();
  if (!bootstrap.passwordHash) {
    throw new ConfigError(
      'ADMIN_PASSWORD_HASH belum diisi. Jalankan `npm run hash-password -- "password-anda"` lalu simpan hasilnya di environment.',
      'ADMIN_PASSWORD_HASH'
    );
  }
  if (!isPasswordHash(bootstrap.passwordHash)) {
    throw new ConfigError(
      'ADMIN_PASSWORD_HASH bukan hash scrypt/bcrypt yang valid (contoh: scrypt$16384$8$1$...).',
      'ADMIN_PASSWORD_HASH'
    );
  }
  const username = normalizeUsername(bootstrap.username || 'owner');
  const existing = await getUserByUsername(username);
  if (existing) return existing;

  const lockKey = keys.bootstrapLock();
  const locked = await cmd('SET', lockKey, '1', 'NX', 'EX', 20);
  if (!locked) {
    const retry = await getUserByUsername(username);
    if (retry) return retry;
    throw new HttpError(503, 'BOOTSTRAP_BUSY', 'Bootstrap admin sedang berjalan. Coba lagi.');
  }

  try {
    const recheck = await getUserByUsername(username);
    if (recheck) return recheck;
    return await createUser({
      username,
      passwordHash: bootstrap.passwordHash,
      role: 'owner',
      createdBy: 'bootstrap'
    });
  } finally {
    await cmd('DEL', lockKey).catch(() => {});
  }
}

// ---- Akun developer tunggal (dari env DEV_USERNAME dan DEV_PASSWORD di Vercel) ----
// Tidak disimpan di database. Dibaca ulang dari env setiap permintaan,
// jadi mengganti password di Vercel + redeploy langsung berlaku.
function devAccountFromEnv() {
  const username = String(process.env.DEV_USERNAME || '').trim().toLowerCase();
  const password = String(process.env.DEV_PASSWORD || '');
  if (!username || password.length < 10) return null;
  return { id: 'dev', username, role: 'owner', banned: false, createdAt: 0, updatedAt: 0, isDev: true };
}

function devPasswordMatches(given) {
  const expected = String(process.env.DEV_PASSWORD || '');
  if (!expected) return false;
  const a = crypto.createHash('sha256').update(String(given)).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

async function authenticateCredentials(username, password) {
  const dev = devAccountFromEnv();
  if (dev && username === dev.username) {
    return devPasswordMatches(password) ? dev : null;
  }
  await ensureOwnerBootstrap();
  const user = await getUserByUsername(username);
  if (!user) {
    await bcrypt.compare(String(password || ''), '$2b$12$C6UzMDM.H6dfI/f/IKcEe.3jZ8G7Lr8sKv0mB7W5oQ7dYh1jK3Q0a').catch(() => {});
    return null;
  }
  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) return null;
  if (user.banned) {
    throw forbidden('Akun ini diblokir. Hubungi owner.');
  }
  await markLogin(user.id);
  return { ...user, lastLoginAt: Date.now() };
}

function generateApiKey() {
  return `nx_live_${crypto.randomBytes(32).toString('base64url')}`;
}

function hashApiKey(apiKey) {
  return crypto.createHash('sha256').update(String(apiKey)).digest('hex');
}

function getApiKeyFromRequest(req) {
  if (!req || !req.headers) return '';
  const direct = req.headers['x-api-key'];
  if (direct && typeof direct === 'string') return direct.trim();
  const authHeader = req.headers.authorization;
  if (authHeader && /^Bearer\s+/i.test(authHeader)) {
    return authHeader.replace(/^Bearer\s+/i, '').trim();
  }
  return '';
}

function sessionUserResponse(user) {
  const safe = publicUser(user);
  return safe;
}

module.exports = {
  COOKIE_NAME,
  base64url,
  fromBase64url,
  signJwt,
  verifyJwt,
  parseCookies,
  isSecureRequest,
  createSessionCookie,
  clearSessionCookie,
  setSessionCookie,
  clearSessionCookieOnResponse,
  getSessionUser,
  requireSession,
  roleWeight,
  canAssignRole,
  canManageUser,
  isBcryptHash,
  isPasswordHash,
  assertPassword,
  hashPassword,
  verifyPassword,
  ensureOwnerBootstrap,
  authenticateCredentials,
  generateApiKey,
  hashApiKey,
  getApiKeyFromRequest,
  sessionUserResponse
};
