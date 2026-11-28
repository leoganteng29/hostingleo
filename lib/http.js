'use strict';

const crypto = require('crypto');
const {
  getAllowedOrigins,
  getBaseUrl,
  getClientIp,
  getLimits,
  hashIdentifier,
  ConfigError
} = require('./env');
const { HttpError, methodNotAllowed, forbidden, tooLarge, badRequest } = require('./errors');
const { enforceRateLimit, rateLimitHeaders } = require('./rate-limit');

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function requestId() {
  try {
    return crypto.randomUUID();
  } catch {
    return crypto.randomBytes(16).toString('hex');
  }
}

function requestPath(req) {
  const raw = String(req.url || '/');
  return raw.split('?')[0] || '/';
}

function ensureQuery(req) {
  if (req.query && typeof req.query === 'object') return req.query;
  const query = {};
  try {
    const url = new URL(req.url || '/', 'http://localhost');
    for (const [key, value] of url.searchParams.entries()) {
      if (query[key] === undefined) query[key] = value;
      else if (Array.isArray(query[key])) query[key].push(value);
      else query[key] = [query[key], value];
    }
  } catch {
    // Query yang rusak akan ditolak oleh validasi endpoint terkait.
  }
  req.query = query;
  return query;
}

function sameOrigin(origin, req) {
  try {
    const parsed = new URL(origin);
    const base = new URL(getBaseUrl(req));
    return parsed.origin === base.origin;
  } catch {
    return false;
  }
}

function resolveCorsOrigin(req, options = {}) {
  const origin = req.headers ? req.headers.origin : null;
  if (!origin) return null;
  if (options.publicApi) return options.credentials ? origin : '*';
  const allowed = getAllowedOrigins();
  if (allowed.includes('*')) {
    return options.credentials ? origin : '*';
  }
  if (allowed.some((entry) => entry === origin.replace(/\/+$/, ''))) {
    return origin;
  }
  if (sameOrigin(origin, req)) return origin;
  return null;
}

function applyCors(req, res, options = {}) {
  const origin = resolveCorsOrigin(req, options);
  const requestOrigin = req.headers ? req.headers.origin : null;
  if (requestOrigin && !origin) {
    throw forbidden('Origin tidak diizinkan oleh konfigurasi CORS.');
  }
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    if (options.credentials) {
      res.setHeader('Access-Control-Allow-Credentials', 'true');
    }
  }
  return origin;
}

function applyPreflightHeaders(res) {
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, X-API-Key, X-Nexus-CSRF, X-Paste-Password, X-Wa-Secret, X-Webhook-Secret, X-Cron-Secret, X-Telegram-Bot-Api-Secret-Token'
  );
  res.setHeader('Access-Control-Max-Age', '86400');
}

function assertCsrf(req) {
  if (SAFE_METHODS.has(String(req.method || 'GET').toUpperCase())) return;
  const header = String(req.headers['x-nexus-csrf'] || '');
  if (header !== '1') {
    throw forbidden('Header CSRF tidak valid. Muat ulang halaman admin.');
  }
  const origin = req.headers.origin;
  if (origin) {
    const allowed = getAllowedOrigins();
    if (!allowed.includes('*') && !allowed.includes(origin) && !sameOrigin(origin, req)) {
      throw forbidden('Origin tidak valid untuk permintaan admin.');
    }
  }
}

function baseHeaders(res, id) {
  res.setHeader('X-Request-Id', id);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('X-Robots-Tag', 'noindex');
}

function normalizeErrorPayload(error) {
  if (error instanceof HttpError) {
    return {
      status: error.status,
      code: error.code,
      message: error.message,
      details: error.details
    };
  }
  if (error instanceof ConfigError) {
    return {
      status: 503,
      code: 'CONFIG_ERROR',
      message: error.message,
      details: error.variable ? { variable: error.variable } : undefined
    };
  }
  if (error && error.name === 'SyntaxError' && error.status === 422) {
    return {
      status: 422,
      code: 'SYNTAX_ERROR',
      message: error.message,
      details: error.details
    };
  }
  return {
    status: 500,
    code: 'INTERNAL_ERROR',
    message:
      process.env.NODE_ENV === 'production'
        ? 'Terjadi kesalahan internal. Silakan coba lagi.'
        : error && error.message
          ? String(error.message)
          : 'Terjadi kesalahan internal.'
  };
}

function sendSuccess(res, data, status = 200, extraHeaders = {}) {
  if (res.writableEnded) return;
  res.statusCode = status;
  for (const [name, value] of Object.entries(extraHeaders)) {
    if (value !== undefined && value !== null) res.setHeader(name, String(value));
  }
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify({ ok: true, data: data === undefined ? null : data, error: null }));
}

function sendFailure(res, error, id) {
  if (res.writableEnded) return;
  const normalized = normalizeErrorPayload(error);
  res.statusCode = normalized.status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (normalized.status === 429 && normalized.details && normalized.details.retryAfter) {
    res.setHeader('Retry-After', String(normalized.details.retryAfter));
  }
  const errorBody = {
    code: normalized.code,
    message: normalized.message
  };
  if (normalized.details !== undefined) errorBody.details = normalized.details;
  if (id) errorBody.requestId = id;
  res.end(JSON.stringify({ ok: false, data: null, error: errorBody }));
}

async function readRawBody(req, limit) {
  if (req.body !== undefined && req.body !== null) {
    if (Buffer.isBuffer(req.body)) return req.body;
    if (typeof req.body === 'string') return Buffer.from(req.body);
    if (typeof req.body === 'object') {
      return Buffer.from(JSON.stringify(req.body));
    }
  }
  const contentLength = Number(req.headers['content-length'] || 0);
  if (contentLength > limit) {
    throw tooLarge(`Body melebihi batas ${limit} byte.`);
  }
  const chunks = [];
  let total = 0;
  try {
    for await (const chunk of req) {
      total += chunk.length;
      if (total > limit) throw tooLarge(`Body melebihi batas ${limit} byte.`);
      chunks.push(chunk);
    }
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw badRequest('Body permintaan tidak dapat dibaca.');
  }
  return Buffer.concat(chunks);
}

async function readJsonBody(req, limit = getLimits().apiBody) {
  if (req.body && typeof req.body === 'object' && !Array.isArray(req.body) && !Buffer.isBuffer(req.body)) {
    return req.body;
  }
  const raw = await readRawBody(req, limit);
  if (!raw.length) {
    throw badRequest('Body JSON wajib diisi.');
  }
  try {
    const parsed = JSON.parse(raw.toString('utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw badRequest('Body JSON harus berupa objek.');
    }
    return parsed;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw badRequest('JSON tidak valid.');
  }
}

async function readTextBody(req, limit = getLimits().apiBody) {
  const raw = await readRawBody(req, limit);
  return raw.toString('utf8');
}

function rateLimitContext(options, req, ip) {
  if (!options || !options.rateLimit) return null;
  const config = options.rateLimit;
  const identifier = config.identifier ? config.identifier(req) : ip;
  return {
    bucket: config.bucket,
    identifier,
    limit: config.limit,
    windowSeconds: config.windowSeconds
  };
}

function apiHandler(handler, options = {}) {
  const methods = (options.methods || ['GET']).map((method) => method.toUpperCase());
  const corsMode = options.cors || 'admin';
  const useCsrf = Boolean(options.csrf);

  return async function nexusHandler(req, res) {
    const id = requestId();
    const started = Date.now();
    const ip = getClientIp(req);
    const path = requestPath(req);
    baseHeaders(res, id);
    ensureQuery(req);

    let rateInfo = null;
    let caughtError = null;

    try {
      if (req.method === 'OPTIONS') {
        if (corsMode !== 'none') {
          applyCors(req, res, {
            credentials: corsMode === 'admin',
            publicApi: corsMode === 'public'
          });
          applyPreflightHeaders(res);
        }
        res.statusCode = 204;
        res.end();
        return;
      }

      if (corsMode !== 'none') {
        applyCors(req, res, {
          credentials: corsMode === 'admin',
          publicApi: corsMode === 'public'
        });
      }

      if (!methods.includes(String(req.method || 'GET').toUpperCase())) {
        const error = methodNotAllowed(methods);
        res.setHeader('Allow', methods.join(', '));
        throw error;
      }

      if (useCsrf) assertCsrf(req);

      if (options.trackStats !== false) {
        try {
          const { trackRequest } = require('./logs');
          await trackRequest();
        } catch (error) {
          if (process.env.NODE_ENV !== 'production') {
            console.warn('[nexus] stats gagal:', error.message);
          }
        }
      }

      const limiter = rateLimitContext(options, req, ip);
      if (limiter) {
        rateInfo = await enforceRateLimit(limiter);
        for (const [name, value] of Object.entries(rateLimitHeaders(rateInfo))) {
          res.setHeader(name, value);
        }
      }

      const context = {
        reqId: id,
        ip,
        baseUrl: getBaseUrl(req),
        startedAt: started,
        path,
        method: req.method,
        rate: rateInfo,
        readJson: (limit) => readJsonBody(req, limit),
        readText: (limit) => readTextBody(req, limit),
        success: (data, status = 200, headers = {}) => sendSuccess(res, data, status, headers),
        fail: (error) => sendFailure(res, error, id)
      };

      req.nexus = context;
      await handler(req, res, context);

      if (!res.writableEnded) {
        throw new Error('Handler API tidak mengirim respons.');
      }
    } catch (error) {
      caughtError = error;
      if (!res.writableEnded) sendFailure(res, error, id);
      if (!(error instanceof HttpError) && !(error instanceof ConfigError)) {
        console.error(`[nexus] ${req.method} ${path} error:`, error);
      }
    } finally {
      if (options.logRequest !== false) {
        try {
          const { logRequest } = require('./logs');
          await logRequest({
            method: req.method,
            path,
            status: res.statusCode || 500,
            durationMs: Date.now() - started,
            ipHash: hashIdentifier(ip),
            requestId: id,
            errorCode: caughtError
              ? caughtError.code || caughtError.name || 'ERROR'
              : undefined,
            errorMessage: caughtError ? caughtError.message : undefined
          });
        } catch (logError) {
          console.warn('[nexus] log request gagal:', logError.message);
        }
      }
    }
  };
}

module.exports = {
  apiHandler,
  sendSuccess,
  sendFailure,
  readJsonBody,
  readTextBody,
  readRawBody,
  assertCsrf,
  applyCors,
  requestPath,
  requestId,
  sameOrigin
};
