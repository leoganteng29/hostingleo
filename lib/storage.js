'use strict';

const crypto = require('crypto');
const { put, del } = require('@vercel/blob');
const {
  getBlobToken,
  isBlobConfigured,
  useMemoryStore,
  getBaseUrl,
  ConfigError
} = require('./env');
const { setJson, getJson, cmd } = require('./redis');
const { keys } = require('./keys');

function safeFilename(filename, fallback = 'nexus-file.txt') {
  const base = String(filename || fallback)
    .replace(/\\/g, '/')
    .split('/')
    .pop()
    .replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^\.+/, '')
    .slice(0, 120);
  return base || fallback;
}

function randomToken() {
  return crypto.randomBytes(24).toString('base64url');
}

async function putContent({ id, filename, buffer, contentType, req }) {
  const safeName = safeFilename(filename);
  if (!buffer || !Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error('Konten kosong.');
  }
  const pathname = `nexus/pastes/${id}/${safeName}`;

  if (isBlobConfigured()) {
    const result = await put(pathname, buffer, {
      access: 'public',
      addRandomSuffix: false,
      allowOverwrite: false,
      contentType: contentType || 'application/octet-stream',
      cacheControlMaxAge: 60,
      token: getBlobToken()
    });
    return {
      storage: 'blob',
      url: result.url,
      pathname: result.pathname,
      filename: safeName,
      size: buffer.length,
      contentType: result.contentType || contentType || 'application/octet-stream'
    };
  }

  if (!useMemoryStore()) {
    throw new ConfigError(
      'Penyimpanan file belum dikonfigurasi. Hubungkan Vercel Blob dan isi BLOB_READ_WRITE_TOKEN.',
      'BLOB_READ_WRITE_TOKEN'
    );
  }

  const token = randomToken();
  const baseUrl = getBaseUrl(req);
  await setJson(
    keys.localBlob(token),
    {
      bufferBase64: buffer.toString('base64'),
      contentType: contentType || 'application/octet-stream',
      filename: safeName,
      size: buffer.length,
      createdAt: Date.now()
    },
    30 * 86400
  );
  return {
    storage: 'redis',
    url: `${baseUrl}/api/blob/${token}`,
    localToken: token,
    pathname,
    filename: safeName,
    size: buffer.length,
    contentType: contentType || 'application/octet-stream'
  };
}

async function readContent(meta) {
  if (!meta) throw new Error('Metadata file tidak tersedia.');
  if (meta.storage === 'redis') {
    const record = await getJson(keys.localBlob(meta.localToken || ''));
    if (!record || !record.bufferBase64) throw new Error('File lokal sudah kedaluwarsa.');
    return {
      buffer: Buffer.from(record.bufferBase64, 'base64'),
      contentType: record.contentType || meta.contentType || 'application/octet-stream',
      filename: record.filename || meta.filename
    };
  }
  if (!meta.url) throw new Error('URL file tidak tersedia.');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(meta.url, {
      signal: controller.signal,
      headers: { accept: '*/*' },
      cache: 'no-store'
    });
    if (!response.ok) throw new Error(`Gagal mengambil file (HTTP ${response.status}).`);
    const buffer = Buffer.from(await response.arrayBuffer());
    return {
      buffer,
      contentType: response.headers.get('content-type') || meta.contentType || 'application/octet-stream',
      filename: meta.filename
    };
  } finally {
    clearTimeout(timer);
  }
}

async function deleteContent(meta) {
  if (!meta) return false;
  try {
    if (meta.storage === 'redis') {
      await cmd('DEL', keys.localBlob(meta.localToken || ''));
      return true;
    }
    if (meta.url) {
      await del(meta.url, { token: getBlobToken() });
      return true;
    }
  } catch (error) {
    console.warn('[nexus] gagal menghapus blob:', error.message);
  }
  return false;
}

async function getLocalBlobRecord(token) {
  if (!token) return null;
  return getJson(keys.localBlob(token));
}

module.exports = {
  safeFilename,
  putContent,
  readContent,
  deleteContent,
  getLocalBlobRecord
};
