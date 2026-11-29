'use strict';

const crypto = require('crypto');
const { getLimits } = require('./env');

function stableExample(seed, bytes = 24) {
  return crypto.createHash('sha256').update(seed).digest('base64').slice(0, bytes);
}

function examples(baseUrl, path, body, description) {
  const bodyJson = JSON.stringify(body, null, 2);
  const compact = JSON.stringify(body);
  return {
    curl: `curl -X POST "${baseUrl}${path}" \\
  -H "x-api-key: $NEXUS_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '${compact}'`,
    python: `import os
import requests

BASE = "${baseUrl}"
API_KEY = os.environ["NEXUS_API_KEY"]

response = requests.post(
    f"{BASE}${path}",
    headers={"x-api-key": API_KEY},
    json=${bodyJson.replace(/\n/g, '\n    ')},
    timeout=30,
)
response.raise_for_status()
print(response.json()["data"])
`,
    node: `const base = "${baseUrl}";
const apiKey = process.env.NEXUS_API_KEY;

const response = await fetch(\`\${base}${path}\`, {
  method: "POST",
  headers: {
    "x-api-key": apiKey,
    "content-type": "application/json",
  },
  body: JSON.stringify(${bodyJson.replace(/\n/g, '\n  ')}),
});

const payload = await response.json();
if (!payload.ok) throw new Error(payload.error.message);
console.log(payload.data);
`,
    description
  };
}

function getApiDocs(baseUrl) {
  const limits = getLimits();
  const sampleCipher = stableExample('nexus-cipher-example', 96);
  const sampleTag = stableExample('nexus-tag-example', 22);
  const sampleSalt = stableExample('nexus-salt-example', 22);
  const sampleIv = stableExample('nexus-iv-example', 16);
  const sampleApiKey = 'nx_live_ganti_dengan_key_dari_dashboard';

  const endpoints = [
    {
      id: 'obfuscate',
      method: 'POST',
      path: '/api/v1/obfuscate',
      name: 'Obfuscate',
      summary: 'Obfuscate JavaScript, HTML, atau Python dengan level proteksi.',
      auth: 'x-api-key',
      body: [
        { name: 'code', type: 'string', required: true, description: 'Kode sumber yang akan di-obfuscate.' },
        {
          name: 'language',
          type: 'string',
          required: false,
          description: 'javascript | html | python. Default: javascript.'
        },
        {
          name: 'level',
          type: 'string',
          required: false,
          description: 'low | medium | high untuk JavaScript. Default: medium.'
        },
        {
          name: 'options.packer',
          type: 'boolean',
          required: false,
          description: 'Bungkus output JavaScript dengan eval packer.'
        },
        {
          name: 'options.antiCopy',
          type: 'boolean',
          required: false,
          description: 'Aktifkan anti-copy untuk HTML.'
        },
        {
          name: 'options.layers',
          type: 'integer',
          required: false,
          description: 'Jumlah layer base64+zlib untuk Python (1–5).'
        }
      ],
      requestExample: {
        code: 'function greet(name) { console.log("Hello, " + name); }\ngreet("NEXUS");',
        language: 'javascript',
        level: 'medium',
        options: { packer: false }
      },
      responseExample: {
        language: 'javascript',
        level: 'medium',
        code: '/* output ter-obfuscate */',
        inputBytes: 70,
        outputBytes: 1240,
        durationMs: 120
      },
      examples: examples(
        baseUrl,
        '/api/v1/obfuscate',
        {
          code: 'function greet(name){console.log("Hello, "+name)}greet("NEXUS")',
          language: 'javascript',
          level: 'medium',
          options: { packer: false }
        },
        'Contoh obfuscate JavaScript.'
      )
    },
    {
      id: 'minify',
      method: 'POST',
      path: '/api/v1/minify',
      name: 'Minify & Beautify',
      summary: 'Minify atau beautify JavaScript, HTML, CSS, JSON, dan Python.',
      auth: 'x-api-key',
      body: [
        { name: 'code', type: 'string', required: true, description: 'Kode sumber.' },
        {
          name: 'language',
          type: 'string',
          required: false,
          description: 'javascript | html | css | json | python. Default: javascript.'
        },
        {
          name: 'mode',
          type: 'string',
          required: false,
          description: 'minify | beautify. Default: minify.'
        }
      ],
      requestExample: {
        code: 'const value = 1;\nfunction add(a, b) {\n  return a + b;\n}',
        language: 'javascript',
        mode: 'minify'
      },
      responseExample: {
        language: 'javascript',
        mode: 'minify',
        code: 'const value=1;function add(a,b){return a+b}',
        inputBytes: 58,
        outputBytes: 41,
        durationMs: 18
      },
      examples: examples(
        baseUrl,
        '/api/v1/minify',
        {
          code: 'function add(a, b) { return a + b; }\nconsole.log(add(2, 3));',
          language: 'javascript',
          mode: 'minify'
        },
        'Contoh minify JavaScript.'
      )
    },
    {
      id: 'encrypt',
      method: 'POST',
      path: '/api/v1/encrypt',
      name: 'Encrypt AES-256-GCM',
      summary: 'Enkripsi teks/base64 dengan AES-256-GCM, PBKDF2-SHA256, salt dan IV acak.',
      auth: 'x-api-key',
      body: [
        {
          name: 'text',
          type: 'string',
          required: false,
          description: 'Teks yang dienkripsi. Wajib salah satu: text atau base64.'
        },
        {
          name: 'base64',
          type: 'string',
          required: false,
          description: 'File biner dalam base64. Wajib salah satu: text atau base64.'
        },
        {
          name: 'password',
          type: 'string',
          required: true,
          description: 'Password 8–128 karakter. Tidak disimpan server.'
        },
        {
          name: 'filename',
          type: 'string',
          required: false,
          description: 'Nama file asli untuk metadata.'
        }
      ],
      requestExample: {
        text: 'Rahasia NEXUS',
        password: 'password-yang-kuat',
        filename: 'rahasia.txt'
      },
      responseExample: {
        algorithm: 'AES-256-GCM',
        kdf: 'PBKDF2-SHA256',
        iterations: 310000,
        salt: sampleSalt,
        iv: sampleIv,
        tag: sampleTag,
        ciphertext: sampleCipher,
        filename: 'rahasia.txt',
        bytes: 14
      },
      examples: examples(
        baseUrl,
        '/api/v1/encrypt',
        {
          text: 'Rahasia NEXUS',
          password: 'password-yang-kuat',
          filename: 'rahasia.txt'
        },
        'Contoh enkripsi data.'
      )
    },
    {
      id: 'paste',
      method: 'POST',
      path: '/api/v1/paste',
      name: 'Paste Hosting',
      summary: 'Buat paste/kode hosting dengan link, raw URL, masa berlaku, dan password opsional.',
      auth: 'x-api-key',
      body: [
        { name: 'content', type: 'string', required: false, description: 'Teks kode. Wajib jika contentBase64 tidak diisi.' },
        { name: 'contentBase64', type: 'string', required: false, description: 'Konten biner dalam base64.' },
        {
          name: 'filename',
          type: 'string',
          required: false,
          description: 'Nama file, misalnya app.js. Default: snippet.txt.'
        },
        {
          name: 'expiry',
          type: 'string',
          required: false,
          description: '1h | 1d | 7d | 30d | permanent. Default: 7d.'
        },
        {
          name: 'password',
          type: 'string',
          required: false,
          description: 'Password opsional 4–128 karakter.'
        }
      ],
      requestExample: {
        content: 'console.log("hello from NEXUS");',
        filename: 'hello.js',
        expiry: '7d',
        password: ''
      },
      responseExample: {
        id: 'AbCdEf123456',
        filename: 'hello.js',
        language: 'javascript',
        size: 33,
        hasPassword: false,
        expiresAt: 1760000000000,
        url: `${baseUrl}/p/AbCdEf123456`,
        rawUrl: `${baseUrl}/api/paste/AbCdEf123456?raw=1`,
        qrUrl: `${baseUrl}/api/qr?data=...`
      },
      examples: examples(
        baseUrl,
        '/api/v1/paste',
        {
          content: 'console.log("hello from NEXUS");',
          filename: 'hello.js',
          expiry: '7d'
        },
        'Contoh membuat paste.'
      )
    },
    {
      id: 'hash',
      method: 'POST',
      path: '/api/v1/hash',
      name: 'Hash',
      summary: 'Hitung MD5, SHA-1, SHA-256, atau SHA-512 dari teks.',
      auth: 'x-api-key',
      body: [
        { name: 'text', type: 'string', required: true, description: 'Teks yang di-hash.' },
        {
          name: 'algorithm',
          type: 'string',
          required: false,
          description: 'md5 | sha1 | sha256 | sha512. Default: sha256.'
        }
      ],
      requestExample: { text: 'NEXUS CODE HUB', algorithm: 'sha256' },
      responseExample: {
        algorithm: 'sha256',
        hex: stableExample('nexus-hash-example', 64),
        base64: stableExample('nexus-hash-base64', 44)
      },
      examples: examples(
        baseUrl,
        '/api/v1/hash',
        { text: 'NEXUS CODE HUB', algorithm: 'sha256' },
        'Contoh menghitung hash.'
      )
    }
  ];

  return {
    title: 'NEXUS CODE HUB API',
    version: 'v1',
    baseUrl,
    auth: {
      header: 'x-api-key',
      alternative: 'Authorization: Bearer <api-key>',
      keyHint: sampleApiKey,
      note: 'API key dibuat dari Dashboard -> Licenses. Key hanya ditampilkan sekali saat dibuat/dirotasi.'
    },
    responseFormat: {
      success: { ok: true, data: 'object', error: null },
      error: {
        ok: false,
        data: null,
        error: {
          code: 'ERROR_CODE',
          message: 'Pesan error',
          details: 'opsional',
          requestId: 'request-id'
        }
      }
    },
    rateLimits: [
      `${limits.apiKeyRate} request/menit per API key (API_KEY_RATE_PER_MIN).`,
      `${limits.publicToolRate} request/menit untuk tool publik (PUBLIC_TOOL_RATE_PER_MIN).`,
      `${limits.publicPasteRate} request/menit untuk paste publik (PUBLIC_PASTE_RATE_PER_MIN).`,
      'Batas harian dan ukuran file mengikuti lisensi.',
      'Error 429 menyertakan header Retry-After.'
    ],
    limits: {
      toolInputBytes: limits.toolInput,
      pasteSizeBytes: limits.pasteSize,
      note: 'Nilai aktual dapat lebih rendah mengikuti environment dan lisensi.'
    },
    errors: [
      { code: 'INVALID_API_KEY', status: 401, meaning: 'Header x-api-key tidak valid.' },
      { code: 'LICENSE_EXPIRED', status: 401, meaning: 'Lisensi sudah kedaluwarsa.' },
      { code: 'LICENSE_REVOKED', status: 401, meaning: 'Lisensi sudah dicabut.' },
      { code: 'DAILY_LIMIT_EXCEEDED', status: 429, meaning: 'Batas harian lisensi habis.' },
      { code: 'RATE_LIMITED', status: 429, meaning: 'Terlalu banyak request per menit.' },
      { code: 'UNPROCESSABLE_ENTITY', status: 422, meaning: 'Kode tidak valid atau proses gagal.' },
      { code: 'CONFIG_ERROR', status: 503, meaning: 'Server belum dikonfigurasi lengkap.' }
    ],
    endpoints
  };
}

module.exports = { getApiDocs };
