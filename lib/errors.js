'use strict';

class HttpError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.expose = status < 500;
  }
}

function badRequest(message = 'Permintaan tidak valid.', details) {
  return new HttpError(400, 'BAD_REQUEST', message, details);
}

function unauthorized(message = 'Autentikasi diperlukan.') {
  return new HttpError(401, 'UNAUTHORIZED', message);
}

function forbidden(message = 'Akses ditolak.') {
  return new HttpError(403, 'FORBIDDEN', message);
}

function notFound(message = 'Data tidak ditemukan.') {
  return new HttpError(404, 'NOT_FOUND', message);
}

function tooLarge(message = 'Ukuran data melebihi batas.') {
  return new HttpError(413, 'PAYLOAD_TOO_LARGE', message);
}

function rateLimited(message = 'Terlalu banyak permintaan.', retryAfter) {
  return new HttpError(429, 'RATE_LIMITED', message, { retryAfter });
}

function unsupportedMedia(message = 'Tipe konten tidak didukung.') {
  return new HttpError(415, 'UNSUPPORTED_MEDIA_TYPE', message);
}

function unprocessable(message = 'Data tidak dapat diproses.', details) {
  return new HttpError(422, 'UNPROCESSABLE_ENTITY', message, details);
}

function methodNotAllowed(methods) {
  return new HttpError(405, 'METHOD_NOT_ALLOWED', 'Method tidak diizinkan.', {
    allow: methods
  });
}

module.exports = {
  HttpError,
  badRequest,
  unauthorized,
  forbidden,
  notFound,
  tooLarge,
  rateLimited,
  unsupportedMedia,
  unprocessable,
  methodNotAllowed
};
