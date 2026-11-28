'use strict';

const crypto = require('crypto');
const { cmd, pipeline, getJson, setJson, mgetJson } = require('./redis');
const { keys } = require('./keys');
const { HttpError, badRequest, notFound } = require('./errors');

const USERNAME_RE = /^[a-z0-9][a-z0-9_-]{2,31}$/;
const ROLES = new Set(['owner', 'admin', 'user']);

function normalizeUsername(value) {
  return String(value || '').trim().toLowerCase();
}

function validateUsername(value) {
  const username = normalizeUsername(value);
  if (!USERNAME_RE.test(username)) {
    throw badRequest(
      'Username harus 3–32 karakter, diawali huruf/angka, dan hanya boleh berisi huruf, angka, garis bawah, atau tanda hubung.'
    );
  }
  return username;
}

function normalizeRole(value, fallback = 'user') {
  const role = String(value || fallback).toLowerCase();
  if (!ROLES.has(role)) throw badRequest('Role tidak valid.');
  return role;
}

function newUserId() {
  return `usr_${crypto.randomBytes(10).toString('hex')}`;
}

function publicUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    username: user.username,
    role: user.role,
    banned: Boolean(user.banned),
    telegramId: user.telegramId || null,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    lastLoginAt: user.lastLoginAt || null
  };
}

function safeRawUser(user) {
  if (!user) return null;
  return { ...user, passwordHash: user.passwordHash ? '[redacted]' : null };
}

async function getUserById(id) {
  if (!id) return null;
  return getJson(keys.user(String(id)));
}

async function getUserByUsername(username) {
  const normalized = normalizeUsername(username);
  if (!normalized) return null;
  const id = await cmd('GET', keys.username(normalized));
  if (!id) return null;
  return getUserById(String(id));
}

async function createUser({
  username,
  passwordHash,
  role = 'user',
  telegramId = null,
  createdBy = null
}) {
  const normalized = validateUsername(username);
  const normalizedRole = normalizeRole(role);
  if (!passwordHash || typeof passwordHash !== 'string') {
    throw badRequest('Password hash wajib tersedia.');
  }

  const id = newUserId();
  const now = Date.now();
  const user = {
    id,
    username: normalized,
    passwordHash,
    role: normalizedRole,
    banned: false,
    telegramId: telegramId ? String(telegramId) : null,
    createdAt: now,
    updatedAt: now,
    createdBy: createdBy || null,
    lastLoginAt: null
  };

  const usernameKey = keys.username(normalized);
  const reserved = await cmd('SET', usernameKey, id, 'NX');
  if (!reserved) {
    throw new HttpError(409, 'USERNAME_TAKEN', 'Username sudah dipakai.');
  }

  try {
    await setJson(keys.user(id), user);
    await cmd('ZADD', keys.usersIndex(), now, id);
    if (user.telegramId) {
      await setJson(keys.telegramUser(user.telegramId), { userId: id });
      await cmd('SADD', keys.telegramSubscribers(), String(user.telegramId));
    }
  } catch (error) {
    await cmd('DEL', usernameKey).catch(() => {});
    await cmd('DEL', keys.user(id)).catch(() => {});
    throw error;
  }

  return user;
}

async function updateUser(id, patch) {
  const user = await getUserById(id);
  if (!user) throw notFound('User tidak ditemukan.');
  const next = { ...user, updatedAt: Date.now() };

  if (patch.role !== undefined) next.role = normalizeRole(patch.role);
  if (patch.banned !== undefined) next.banned = Boolean(patch.banned);
  if (patch.passwordHash !== undefined) {
    if (!patch.passwordHash) throw badRequest('Password hash tidak valid.');
    next.passwordHash = String(patch.passwordHash);
  }
  if (patch.telegramId !== undefined) {
    const oldChat = next.telegramId;
    const newChat = patch.telegramId ? String(patch.telegramId) : null;
    next.telegramId = newChat;
    if (oldChat && oldChat !== newChat) {
      await cmd('DEL', keys.telegramUser(oldChat));
      await cmd('SREM', keys.telegramSubscribers(), String(oldChat));
    }
    if (newChat) {
      await setJson(keys.telegramUser(newChat), { userId: next.id });
      await cmd('SADD', keys.telegramSubscribers(), String(newChat));
    }
  }
  if (patch.lastLoginAt !== undefined) next.lastLoginAt = patch.lastLoginAt;

  await setJson(keys.user(id), next);
  return next;
}

async function markLogin(id) {
  return updateUser(id, { lastLoginAt: Date.now() });
}

async function deleteUser(id) {
  const user = await getUserById(id);
  if (!user) return null;
  await pipeline([
    ['DEL', keys.user(id)],
    ['DEL', keys.username(user.username)],
    ['ZREM', keys.usersIndex(), id],
    ...(user.telegramId
      ? [
          ['DEL', keys.telegramUser(user.telegramId)],
          ['SREM', keys.telegramSubscribers(), String(user.telegramId)]
        ]
      : [])
  ]);
  return user;
}

async function listUsers({ q = '', role = '', status = '', limit = 200 } = {}) {
  const safeLimit = Math.min(500, Math.max(1, Number(limit) || 200));
  const ids = await cmd('ZREVRANGE', keys.usersIndex(), 0, safeLimit - 1);
  const users = await mgetJson((ids || []).map((id) => keys.user(id)));
  const search = String(q || '').trim().toLowerCase();
  const roleFilter = String(role || '').toLowerCase();
  const statusFilter = String(status || '').toLowerCase();

  return users
    .filter(Boolean)
    .filter((user) => {
      if (roleFilter && user.role !== roleFilter) return false;
      if (statusFilter === 'active' && user.banned) return false;
      if (statusFilter === 'banned' && !user.banned) return false;
      if (!search) return true;
      return (
        user.username.includes(search) ||
        user.id.toLowerCase().includes(search) ||
        String(user.telegramId || '').includes(search)
      );
    })
    .sort((a, b) => b.createdAt - a.createdAt)
    .map(publicUser);
}

async function countUsers() {
  return Number(await cmd('ZCARD', keys.usersIndex())) || 0;
}

async function linkTelegram(userId, chatId) {
  const user = await getUserById(userId);
  if (!user) throw notFound('User tidak ditemukan.');
  const chat = String(chatId);
  const previous = user.telegramId;
  if (previous && previous !== chat) {
    await cmd('DEL', keys.telegramUser(previous));
    await cmd('SREM', keys.telegramSubscribers(), String(previous));
  }
  await setJson(keys.telegramUser(chat), { userId });
  await cmd('SADD', keys.telegramSubscribers(), chat);
  const next = { ...user, telegramId: chat, updatedAt: Date.now() };
  await setJson(keys.user(userId), next);
  return next;
}

async function unlinkTelegram(userId) {
  const user = await getUserById(userId);
  if (!user) return null;
  if (user.telegramId) {
    await cmd('DEL', keys.telegramUser(user.telegramId));
    await cmd('SREM', keys.telegramSubscribers(), String(user.telegramId));
  }
  const next = { ...user, telegramId: null, updatedAt: Date.now() };
  await setJson(keys.user(userId), next);
  return next;
}

async function getTelegramUser(chatId) {
  const link = await getJson(keys.telegramUser(String(chatId)));
  if (!link || !link.userId) return null;
  return getUserById(link.userId);
}

async function listTelegramSubscribers(limit = 1000) {
  const chatIds = await cmd('SMEMBERS', keys.telegramSubscribers());
  const safe = (chatIds || []).slice(0, Math.max(1, Math.min(2000, limit)));
  if (!safe.length) return [];
  const links = await mgetJson(safe.map((chatId) => keys.telegramUser(chatId)));
  const userIds = links.filter(Boolean).map((link) => link.userId);
  if (!userIds.length) return [];
  const users = await mgetJson(userIds.map((id) => keys.user(id)));
  return users
    .filter(Boolean)
    .filter((user) => !user.banned)
    .map((user) => ({
      chatId: String(user.telegramId || ''),
      userId: user.id,
      username: user.username
    }))
    .filter((entry) => entry.chatId);
}

async function countTelegramSubscribers() {
  return Number(await cmd('SCARD', keys.telegramSubscribers())) || 0;
}

module.exports = {
  ROLES,
  normalizeUsername,
  validateUsername,
  normalizeRole,
  publicUser,
  safeRawUser,
  getUserById,
  getUserByUsername,
  createUser,
  updateUser,
  markLogin,
  deleteUser,
  listUsers,
  countUsers,
  linkTelegram,
  unlinkTelegram,
  getTelegramUser,
  listTelegramSubscribers,
  countTelegramSubscribers
};
