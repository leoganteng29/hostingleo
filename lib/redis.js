'use strict';

const { getRedisConfig, useMemoryStore, ConfigError } = require('./env');

const MEMORY_KEY = '__NEXUS_MEMORY_REDIS_V1__';

function memoryStore() {
  if (!globalThis[MEMORY_KEY]) {
    globalThis[MEMORY_KEY] = { entries: new Map() };
  }
  return globalThis[MEMORY_KEY];
}

function nowMs() {
  return Date.now();
}

function memoryGetEntry(rawKey) {
  const store = memoryStore();
  const entry = store.entries.get(rawKey);
  if (!entry) return null;
  if (entry.expiresAt && entry.expiresAt <= nowMs()) {
    store.entries.delete(rawKey);
    return null;
  }
  return entry;
}

function memorySetEntry(rawKey, entry) {
  memoryStore().entries.set(rawKey, entry);
}

function memoryEnsure(rawKey, type, factory) {
  const entry = memoryGetEntry(rawKey);
  if (entry) {
    if (entry.type !== type) {
      throw new Error(`WRONGTYPE key ${rawKey} holds ${entry.type}, not ${type}`);
    }
    return entry;
  }
  const created = { type, value: factory(), expiresAt: 0 };
  memorySetEntry(rawKey, created);
  return created;
}

function toNumber(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function parseRange(value, min, max) {
  const raw = String(value);
  if (raw === '-inf' || raw === '+inf') return raw;
  const exclusive = raw.startsWith('(');
  const number = toNumber(exclusive ? raw.slice(1) : raw, 0);
  return { value: number, exclusive, min, max };
}

function scoreMatches(score, bound, isMin) {
  if (bound === '-inf') return isMin;
  if (bound === '+inf') return !isMin;
  if (typeof bound === 'number') return isMin ? score >= bound : score <= bound;
  if (bound.exclusive) return isMin ? score > bound.value : score < bound.value;
  return isMin ? score >= bound.value : score <= bound.value;
}

function normalizeSliceIndex(index, length) {
  let value = Number.parseInt(index, 10);
  if (!Number.isFinite(value)) value = 0;
  if (value < 0) value = length + value;
  return value;
}

function memoryCommand(args) {
  if (!Array.isArray(args) || args.length === 0) {
    throw new Error('Perintah Redis kosong.');
  }
  const command = String(args[0]).toUpperCase();
  const rawKey = args[1] !== undefined ? String(args[1]) : '';

  switch (command) {
    case 'PING':
      return 'PONG';
    case 'GET': {
      const entry = memoryGetEntry(rawKey);
      if (!entry) return null;
      if (entry.type !== 'string') throw new Error('WRONGTYPE');
      return entry.value;
    }
    case 'MGET': {
      const result = [];
      for (let i = 1; i < args.length; i += 1) {
        const entry = memoryGetEntry(String(args[i]));
        result.push(entry && entry.type === 'string' ? entry.value : null);
      }
      return result;
    }
    case 'SET': {
      const value = String(args[2]);
      let expiresAt = 0;
      let nx = false;
      let xx = false;
      for (let i = 3; i < args.length; i += 1) {
        const option = String(args[i]).toUpperCase();
        if (option === 'EX') {
          expiresAt = nowMs() + toNumber(args[i + 1], 0) * 1000;
          i += 1;
        } else if (option === 'PX') {
          expiresAt = nowMs() + toNumber(args[i + 1], 0);
          i += 1;
        } else if (option === 'NX') {
          nx = true;
        } else if (option === 'XX') {
          xx = true;
        }
      }
      const existing = memoryGetEntry(rawKey);
      if (nx && existing) return null;
      if (xx && !existing) return null;
      memorySetEntry(rawKey, { type: 'string', value, expiresAt });
      return 'OK';
    }
    case 'SETEX': {
      const seconds = toNumber(args[2], 0);
      memorySetEntry(rawKey, {
        type: 'string',
        value: String(args[3]),
        expiresAt: nowMs() + seconds * 1000
      });
      return 'OK';
    }
    case 'DEL': {
      let count = 0;
      for (let i = 1; i < args.length; i += 1) {
        if (memoryStore().entries.delete(String(args[i]))) count += 1;
      }
      return count;
    }
    case 'EXISTS': {
      let count = 0;
      for (let i = 1; i < args.length; i += 1) {
        if (memoryGetEntry(String(args[i]))) count += 1;
      }
      return count;
    }
    case 'INCR': {
      const entry = memoryEnsure(rawKey, 'string', () => '0');
      entry.value = String(toNumber(entry.value, 0) + 1);
      return Number(entry.value);
    }
    case 'DECR': {
      const entry = memoryEnsure(rawKey, 'string', () => '0');
      entry.value = String(toNumber(entry.value, 0) - 1);
      return Number(entry.value);
    }
    case 'EXPIRE': {
      const entry = memoryGetEntry(rawKey);
      if (!entry) return 0;
      entry.expiresAt = nowMs() + toNumber(args[2], 0) * 1000;
      return 1;
    }
    case 'TTL': {
      const entry = memoryGetEntry(rawKey);
      if (!entry) return -2;
      if (!entry.expiresAt) return -1;
      return Math.max(0, Math.ceil((entry.expiresAt - nowMs()) / 1000));
    }
    case 'HSET': {
      const entry = memoryEnsure(rawKey, 'hash', () => new Map());
      let added = 0;
      for (let i = 2; i + 1 < args.length; i += 2) {
        const field = String(args[i]);
        if (!entry.value.has(field)) added += 1;
        entry.value.set(field, String(args[i + 1]));
      }
      return added;
    }
    case 'HGET': {
      const entry = memoryGetEntry(rawKey);
      if (!entry) return null;
      if (entry.type !== 'hash') throw new Error('WRONGTYPE');
      return entry.value.has(String(args[2])) ? entry.value.get(String(args[2])) : null;
    }
    case 'HDEL': {
      const entry = memoryGetEntry(rawKey);
      if (!entry) return 0;
      if (entry.type !== 'hash') throw new Error('WRONGTYPE');
      let removed = 0;
      for (let i = 2; i < args.length; i += 1) {
        if (entry.value.delete(String(args[i]))) removed += 1;
      }
      return removed;
    }
    case 'HINCRBY': {
      const entry = memoryEnsure(rawKey, 'hash', () => new Map());
      const field = String(args[2]);
      const next = toNumber(entry.value.get(field), 0) + toNumber(args[3], 0);
      entry.value.set(field, String(next));
      return next;
    }
    case 'ZADD': {
      const entry = memoryEnsure(rawKey, 'zset', () => new Map());
      let added = 0;
      for (let i = 2; i + 1 < args.length; i += 2) {
        const score = toNumber(args[i], 0);
        const member = String(args[i + 1]);
        if (!entry.value.has(member)) added += 1;
        entry.value.set(member, score);
      }
      return added;
    }
    case 'ZREM': {
      const entry = memoryGetEntry(rawKey);
      if (!entry) return 0;
      if (entry.type !== 'zset') throw new Error('WRONGTYPE');
      let removed = 0;
      for (let i = 2; i < args.length; i += 1) {
        if (entry.value.delete(String(args[i]))) removed += 1;
      }
      return removed;
    }
    case 'ZCARD': {
      const entry = memoryGetEntry(rawKey);
      return entry && entry.type === 'zset' ? entry.value.size : 0;
    }
    case 'ZCOUNT': {
      const entry = memoryGetEntry(rawKey);
      if (!entry) return 0;
      if (entry.type !== 'zset') throw new Error('WRONGTYPE');
      const min = parseRange(args[2], true, false);
      const max = parseRange(args[3], false, true);
      let count = 0;
      for (const score of entry.value.values()) {
        if (scoreMatches(score, min, true) && scoreMatches(score, max, false)) count += 1;
      }
      return count;
    }
    case 'ZREMRANGEBYRANK': {
      const entry = memoryGetEntry(rawKey);
      if (!entry) return 0;
      if (entry.type !== 'zset') throw new Error('WRONGTYPE');
      const sorted = [...entry.value.entries()].sort((a, b) => {
        if (a[1] !== b[1]) return a[1] - b[1];
        return a[0].localeCompare(b[0]);
      });
      const start = normalizeSliceIndex(args[2], sorted.length);
      const stop = normalizeSliceIndex(args[3], sorted.length);
      const remove = sorted.slice(start, stop + 1).map(([member]) => member);
      for (const member of remove) entry.value.delete(member);
      return remove.length;
    }
    case 'ZRANGE':
    case 'ZREVRANGE': {
      const entry = memoryGetEntry(rawKey);
      if (!entry) return [];
      if (entry.type !== 'zset') throw new Error('WRONGTYPE');
      const sorted = [...entry.value.entries()].sort((a, b) => {
        if (a[1] !== b[1]) return a[1] - b[1];
        return a[0].localeCompare(b[0]);
      });
      if (command === 'ZREVRANGE') sorted.reverse();
      const start = normalizeSliceIndex(args[2], sorted.length);
      const stop = normalizeSliceIndex(args[3], sorted.length);
      return sorted.slice(start, stop + 1).map(([member]) => member);
    }
    case 'ZRANGEBYSCORE':
    case 'ZREVRANGEBYSCORE': {
      const entry = memoryGetEntry(rawKey);
      if (!entry) return [];
      if (entry.type !== 'zset') throw new Error('WRONGTYPE');
      const minArg = command === 'ZREVRANGEBYSCORE' ? args[3] : args[2];
      const maxArg = command === 'ZREVRANGEBYSCORE' ? args[2] : args[3];
      const min = parseRange(minArg, true, false);
      const max = parseRange(maxArg, false, true);
      let offset = 0;
      let count = Infinity;
      for (let i = 4; i < args.length; i += 1) {
        const option = String(args[i]).toUpperCase();
        if (option === 'LIMIT') {
          offset = toNumber(args[i + 1], 0);
          count = toNumber(args[i + 2], Infinity);
          i += 2;
        }
      }
      const sorted = [...entry.value.entries()]
        .filter(([, score]) => scoreMatches(score, min, true) && scoreMatches(score, max, false))
        .sort((a, b) => {
          if (a[1] !== b[1]) return a[1] - b[1];
          return a[0].localeCompare(b[0]);
        });
      if (command === 'ZREVRANGEBYSCORE') sorted.reverse();
      return sorted.slice(offset, offset + count).map(([member]) => member);
    }
    case 'LPUSH':
    case 'RPUSH': {
      const entry = memoryEnsure(rawKey, 'list', () => []);
      const values = args.slice(2).map(String);
      if (command === 'LPUSH') entry.value.unshift(...values);
      else entry.value.push(...values);
      return entry.value.length;
    }
    case 'RPOP': {
      const entry = memoryGetEntry(rawKey);
      if (!entry) return null;
      if (entry.type !== 'list') throw new Error('WRONGTYPE');
      return entry.value.length ? entry.value.pop() : null;
    }
    case 'LLEN': {
      const entry = memoryGetEntry(rawKey);
      return entry && entry.type === 'list' ? entry.value.length : 0;
    }
    case 'LRANGE': {
      const entry = memoryGetEntry(rawKey);
      if (!entry) return [];
      if (entry.type !== 'list') throw new Error('WRONGTYPE');
      const start = normalizeSliceIndex(args[2], entry.value.length);
      const stop = normalizeSliceIndex(args[3], entry.value.length);
      return entry.value.slice(start, stop + 1);
    }
    case 'LTRIM': {
      const entry = memoryGetEntry(rawKey);
      if (!entry) return 'OK';
      if (entry.type !== 'list') throw new Error('WRONGTYPE');
      const start = normalizeSliceIndex(args[2], entry.value.length);
      const stop = normalizeSliceIndex(args[3], entry.value.length);
      entry.value = entry.value.slice(start, stop + 1);
      return 'OK';
    }
    case 'SADD': {
      const entry = memoryEnsure(rawKey, 'set', () => new Set());
      let added = 0;
      for (let i = 2; i < args.length; i += 1) {
        const member = String(args[i]);
        if (!entry.value.has(member)) {
          entry.value.add(member);
          added += 1;
        }
      }
      return added;
    }
    case 'SREM': {
      const entry = memoryGetEntry(rawKey);
      if (!entry) return 0;
      if (entry.type !== 'set') throw new Error('WRONGTYPE');
      let removed = 0;
      for (let i = 2; i < args.length; i += 1) {
        if (entry.value.delete(String(args[i]))) removed += 1;
      }
      return removed;
    }
    case 'SISMEMBER': {
      const entry = memoryGetEntry(rawKey);
      return Boolean(entry && entry.type === 'set' && entry.value.has(String(args[2])));
    }
    case 'SCARD': {
      const entry = memoryGetEntry(rawKey);
      return entry && entry.type === 'set' ? entry.value.size : 0;
    }
    case 'SMEMBERS': {
      const entry = memoryGetEntry(rawKey);
      return entry && entry.type === 'set' ? [...entry.value] : [];
    }
    case 'TYPE': {
      const entry = memoryGetEntry(rawKey);
      return entry ? entry.type : 'none';
    }
    case 'FLUSHDB': {
      memoryStore().entries.clear();
      return 'OK';
    }
    default:
      throw new Error(`Perintah Redis ${command} belum didukung oleh memory store.`);
  }
}

async function upstashCommand(args, config) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(config.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(args.map((arg) => String(arg))),
      signal: controller.signal
    });
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new Error(`Upstash HTTP ${response.status}: ${text.slice(0, 200)}`);
    }
    const payload = await response.json();
    if (payload && payload.error) {
      throw new Error(`Upstash: ${payload.error}`);
    }
    return payload ? payload.result : null;
  } finally {
    clearTimeout(timer);
  }
}

async function upstashPipeline(commands, config) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(`${config.url}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(commands.map((command) => command.map((arg) => String(arg)))),
      signal: controller.signal
    });
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new Error(`Upstash pipeline HTTP ${response.status}: ${text.slice(0, 200)}`);
    }
    const payload = await response.json();
    if (!Array.isArray(payload)) throw new Error('Respons pipeline Upstash tidak valid.');
    return payload.map((item) => {
      if (item && item.error) throw new Error(`Upstash: ${item.error}`);
      return item ? item.result : null;
    });
  } finally {
    clearTimeout(timer);
  }
}

async function cmd(...args) {
  if (useMemoryStore()) {
    return memoryCommand(args);
  }
  const config = getRedisConfig();
  if (!config) {
    throw new ConfigError(
      'Database Redis belum dikonfigurasi. Isi UPSTASH_REDIS_REST_URL dan UPSTASH_REDIS_REST_TOKEN.'
    );
  }
  return upstashCommand(args, config);
}

async function pipeline(commands) {
  if (!Array.isArray(commands) || commands.length === 0) return [];
  if (useMemoryStore()) {
    return commands.map((command) => memoryCommand(command));
  }
  const config = getRedisConfig();
  if (!config) {
    throw new ConfigError(
      'Database Redis belum dikonfigurasi. Isi UPSTASH_REDIS_REST_URL dan UPSTASH_REDIS_REST_TOKEN.'
    );
  }
  return upstashPipeline(commands, config);
}

async function setJson(rawKey, value, ttlSeconds) {
  const serialized = JSON.stringify(value);
  if (ttlSeconds) {
    return cmd('SET', rawKey, serialized, 'EX', ttlSeconds);
  }
  return cmd('SET', rawKey, serialized);
}

async function getJson(rawKey) {
  const value = await cmd('GET', rawKey);
  if (value === null || value === undefined) return null;
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(String(value));
  } catch {
    return null;
  }
}

async function mgetJson(rawKeys) {
  if (!rawKeys.length) return [];
  const values = await pipeline(rawKeys.map((rawKey) => ['GET', rawKey]));
  return values.map((value) => {
    if (value === null || value === undefined) return null;
    if (typeof value === 'object') return value;
    try {
      return JSON.parse(String(value));
    } catch {
      return null;
    }
  });
}

async function incrementWithTtl(rawKey, ttlSeconds) {
  const value = await cmd('INCR', rawKey);
  if (value === 1 && ttlSeconds) await cmd('EXPIRE', rawKey, ttlSeconds);
  return Number(value);
}

async function deleteKeys(rawKeys) {
  if (!rawKeys.length) return 0;
  return cmd('DEL', ...rawKeys);
}

async function hset(rawKey, values) {
  const args = ['HSET', rawKey];
  for (const [field, value] of Object.entries(values)) {
    args.push(field, String(value));
  }
  return cmd(...args);
}

async function hget(rawKey, field) {
  return cmd('HGET', rawKey, field);
}

async function hincrement(rawKey, field, amount = 1) {
  return cmd('HINCRBY', rawKey, field, amount);
}

async function redisHealth() {
  const started = Date.now();
  const result = await cmd('PING');
  return { ok: result === 'PONG', latencyMs: Date.now() - started };
}

function flushMemoryStore() {
  if (globalThis[MEMORY_KEY]) globalThis[MEMORY_KEY].entries.clear();
}

module.exports = {
  cmd,
  pipeline,
  setJson,
  getJson,
  mgetJson,
  incrementWithTtl,
  deleteKeys,
  hset,
  hget,
  hincrement,
  redisHealth,
  flushMemoryStore,
  memoryCommand
};
