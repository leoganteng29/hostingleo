#!/usr/bin/env node
/* Pembuat hash password admin memakai scrypt (N=16384, r=8, p=1). */
'use strict';

const crypto = require('crypto');

const password = process.argv[2];

if (!password) {
  console.error('Penggunaan: npm run hash-password -- "password-anda"');
  process.exit(1);
}
if (password.length < 8 || password.length > 128) {
  console.error('Password harus 8–128 karakter.');
  process.exit(1);
}

const salt = crypto.randomBytes(16).toString('base64');
const digest = crypto.scryptSync(password, Buffer.from(salt, 'base64'), 32, {
  N: 16384, r: 8, p: 1, maxmem: 96 * 1024 * 1024
}).toString('base64');
const hash = `scrypt$16384$8$1$${salt}$${digest}`;

console.log('');
console.log('Salin nilai berikut ke environment ADMIN_PASSWORD_HASH:');
console.log('');
console.log(hash);
console.log('');
console.log('Jangan menyimpan password asli di repository atau file .env yang ikut ter-commit.');
