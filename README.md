# NEXUS CODE HUB

Vanilla HTML/CSS/JavaScript frontend + Node.js serverless API untuk toolkit kode, vault terenkripsi, paste hosting, panel admin, dan bot Telegram/WhatsApp. Data tersimpan di **Upstash Redis** dan **Vercel Blob**; tidak ada framework frontend dan tidak ada CSS framework.

---

## 1. Fitur

### Frontend (`public/`)
- Glassmorphism 2.0 + “Glassy Sidebar V10” adaptasi UI referensi: background ivory/navy/indigo, sidebar navy beku, *active pill* ungu, panel kaca, sudut membulat, dan dashboard dengan KPI strip/insights/chart/gauge/bento.
- Splash pertama kali dibuka: animasi pesawat + CTA “Mulai Terbang” (Enter/Escape/auto 4,3 detik); bisa dilewati dengan `?skip-splash=1`.
- Font **AROMA** untuk UI/display + **JetBrains Mono** untuk kode, animasi GSAP/ScrollTrigger/SplitText, smooth scroll Lenis, efek Three.js. Plus Jakarta Sans tetap sebagai fallback.
- Tombol 3D dengan bayangan bertingkat, *press/tilt* elastis, dan transisi *spring* yang halus; aksen bisa diganti dari topbar.
- Halaman: `Beranda`, `Toolkit`, `Hosting`, `Dokumentasi`, `Masuk`, `Admin Dashboard`, `Users`, `Lisensi`, `Broadcast`, `Logs`, `Paste Viewer`, `404`.
- **Mobile-first**: layout dasar dirancang untuk HP (bottom-nav, kartu satu kolom, area aman safe-area), lalu ditingkatkan di layar ≥820px. Navigasi keyboard, `prefers-reduced-motion`, kontras dan fokus yang jelas.

### Toolkit
- Input tool memakai **upload/drag-drop file** (dengan pratinjau), bukan tempel kode manual: obfuscate, minify/beautify, hash, JWT, diff, analyzer, dan paste hosting.
- Obfuscate JavaScript / HTML / Python, minify & beautify JS/HTML/CSS/JSON/Python.
- AES-256-GCM `.vault.html` **di browser** (PBKDF2-SHA256 310k iterasi; password tidak pernah dikirim ke server).
- Paste hosting dengan expiry `1h/1d/7d/30d/permanent`, password opsional, QR, raw/download URL.
- Base64 encode/decode, ZIP, diff teks, analyzer kode, hash MD5/SHA-1/SHA-256/SHA-512, JWT decoder.

### Backend (`api/`, `lib/`)
- 28 handler Vercel serverless, envelope respons `{ok,data,error}` yang konsisten.
- Login admin password hash **scrypt** (bcrypt lama tetap diterima), JWT `httpOnly` cookie `nexus_session`, CSRF `x-nexus-csrf: 1`, rate limit per IP/user bucket.
- Dashboard metadata nyata dari Redis: statistik harian, series request, tool usage, log terbaru, antrean broadcast, subscriber Telegram.
- Manajemen user, lisensi/API key, log + alerting, webhook Telegram & WhatsApp, REST publik `/api/v1/*`.
- Fallback memori **hanya untuk development** bila Redis/Blob belum dikonfigurasi.

---

## 2. Struktur

```text
nexus-code-hub/
├── api/                    # Vercel serverless handlers (Node.js)
│   ├── admin/              # stats, users, licenses, broadcast, logs, telegram
│   ├── auth/               # login, session, logout
│   ├── cron/               # broadcast queue processor & cleanup
│   ├── paste/              # create/read/unlock paste
│   ├── telegram/webhook.js
│   ├── tools/process.js
│   ├── v1/                 # obfuscate, minify, encrypt, paste, hash
│   ├── wa/incoming.js
│   ├── docs.js             # dokumentasi API dinamis
│   └── health.js
├── lib/                    # auth, redis, storage, tools, pastes, logs, bot, dll.
├── public/
│   ├── css/style.css       # design system Glassmorphism 2.0
│   ├── js/app.js           # helper bersama, API fetch, toast, modal, syntax highlight
│   ├── js/landing.js       # GSAP + ScrollTrigger + SplitText + Lenis + Three.js
│   ├── js/vault.js         # AES-256-GCM client-side
│   ├── js/pages/           # binding tiap halaman
│   ├── fonts/AROMA.ttf     # font UI/display dari referensi (JetBrains Mono untuk kode)
│   ├── vendor/             # gsap.min.js, ScrollTrigger.min.js, SplitText.min.js, lenis-lite.js
│   ├── assets/favicon.svg
│   └── *.html              # 12 halaman yang di-generate
├── scripts/
│   ├── build-pages.js      # generator HTML (jalankan setelah ubah layout)
│   ├── dev-server.js       # server lokal mirip routing Vercel + CSP
│   ├── check.js            # static check -> check-report.json
│   ├── smoke-test.js       # unit smoke test
│   ├── integration-test.js # flow test terhadap dev server -> integration-report.json
│   └── hash-password.js    # generator hash scrypt
├── .env.example
├── vercel.json
└── package.json
```

---

## 3. Instalasi lokal

Butuh **Node.js ≥ 18.17**.

```bash
cd nexus-code-hub
npm install
cp .env.example .env.local
npm run hash-password -- "password-admin-anda"
```

Salin hash dari perintah terakhir ke `ADMIN_PASSWORD_HASH` di `.env.local`, lalu isi minimal:

```env
JWT_SECRET=<openssl rand -hex 32>
PUBLIC_BASE_URL=http://localhost:3000
ALLOWED_ORIGINS=http://localhost:3000
```

Jalankan:

```bash
npm run dev
# http://localhost:3000
```

Jika `ADMIN_PASSWORD_HASH` kosong, dev server membuat password sementara dan mencetaknya di terminal:

```text
[dev] ADMIN_PASSWORD_HASH belum diisi. Login sementara: owner / nexus-xxxxxxxxxxxx
```

Buka `/login`, masuk, lalu kelola user/lisensi/broadcast di `/admin`.

### Regenerasi halaman

Semua HTML dibuat oleh generator agar struktur konsisten:

```bash
node scripts/build-pages.js
```

Jangan menaruh `<script>` inline — CSP hanya mengizinkan file eksternal dari `'self'` dan `https://cdn.jsdelivr.net`.

---

## 4. Pemeriksaan

```bash
npm test              # static check + smoke test
npm run integration   # flow API penuh (dev server harus aktif)
```

Laporan:
- `check-report.json` — 14 kategori: syntax JS, JSON, HTML, vendor/CDN pin, CSS responsif, class/ID, dependency, env, handler API, rute, routing Vercel, paritas dev server, keamanan JS.
- `integration-report.json` — 63+ alur: health, halaman, aset, auth + CSRF, dashboard, user/lisensi, semua `/api/v1/*`, paste + password, QR, broadcast, webhook, logout.

Keduanya harus menunjukkan `0 error`.

Untuk integration test dengan kredensial own:

```bash
ADMIN_USERNAME=owner ADMIN_PASSWORD='password-admin-anda' \
TELEGRAM_WEBHOOK_SECRET='secret-telegram' WA_WEBHOOK_SECRET='secret-wa' \
npm run integration
```

---

## 5. Deploy ke Vercel

1. Import repository ke Vercel.
2. **Framework Preset:** Other. **Build Command:** kosong. **Install Command:** `npm install`.
3. **Output Directory:** `public` (wajib, agar rewrite `/tools -> /tools.html` dan aset `/css/style.css` resolve dengan benar).
4. Isi semua Environment Variables di `.env.example` yang bukan placeholder. Minimum produksi:

```env
NODE_ENV=production
PUBLIC_BASE_URL=https://<project>.vercel.app
ALLOWED_ORIGINS=https://<project>.vercel.app
ADMIN_USERNAME=owner
ADMIN_PASSWORD_HASH=scrypt$...
JWT_SECRET=<32+ karakter acak>
UPSTASH_REDIS_REST_URL=https://<db>.upstash.io
UPSTASH_REDIS_REST_TOKEN=<token>
BLOB_READ_WRITE_TOKEN=<token>
TELEGRAM_BOT_TOKEN=<token bot>
TELEGRAM_WEBHOOK_SECRET=<secret>
WA_WEBHOOK_SECRET=<secret>
CRON_SECRET=<secret>
```

5. Deploy. `vercel.json` sudah berisi rewrite clean URL, header CSP/X-Content-Type-Options, dan cron:
   - `/api/cron/broadcast` tiap 5 menit
   - `/api/cron/cleanup` tiap hari pukul 03:00 UTC

> Vercel Cron mengirim `Authorization: Bearer $CRON_SECRET`; handler cron juga menerima `x-cron-secret`.

> Jangan mengisi `NEXUS_MEMORY_STORE=1` di produksi — mode memori hanya untuk demo lokal dan datanya hilang saat restart.

---

## 6. REST API

Semua respons:

```json
{ "ok": true, "data": {}, "error": null }
{ "ok": false, "data": null, "error": { "code": "...", "message": "...", "requestId": "..." } }
```

Dokumentasi lengkap + contoh curl/Python/Node tersedia di halaman `/docs` dan `GET /api/docs`.

### Endpoint publik

| Method | Path | Keterangan |
| --- | --- | --- |
| GET | `/api/health` | Status layanan |
| GET | `/api/docs` | Spesifikasi API dinamis |
| POST | `/api/tools/process` | `obfuscate`, `minify`, `beautify` |
| POST | `/api/paste` | Buat paste (`content`/`contentBase64`, `filename`, `expiry`, `password`) |
| GET/POST | `/api/paste/:id` | Metadata / buka dengan password; `?raw=1`, `?download=1` |
| GET | `/api/qr?data=...` | QR PNG |
| POST | `/api/auth/login` | Cookie session `nexus_session` |
| GET | `/api/auth/session` | Cek sesi |
| POST | `/api/auth/logout` | Hapus sesi |

### Endpoint `/api/v1/*` (butuh `x-api-key` atau `Authorization: Bearer`)

| Method | Path | Field utama |
| --- | --- | --- |
| POST | `/api/v1/obfuscate` | `code`, `language`, `level`, `options` |
| POST | `/api/v1/minify` | `code`, `language`, `mode` (`minify`/`beautify`) |
| POST | `/api/v1/encrypt` | `text`/`base64`, `password` |
| POST | `/api/v1/paste` | `content`/`contentBase64`, `filename`, `expiry`, `password` |
| POST | `/api/v1/hash` | `text`, `algorithm` |

Contoh:

```bash
curl -sS -X POST https://<project>.vercel.app/api/v1/hash \
  -H 'content-type: application/json' \
  -H 'x-api-key: nx_live_xxx' \
  -d '{"text":"nexus","algorithm":"sha256"}'
```

API key dibuat di `/admin/licenses`. Mutasi admin membutuhkan cookie session **dan** header `x-nexus-csrf: 1`.

---

## 7. Webhook bot

### Telegram

```bash
curl -sS -X POST "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/setWebhook" \
  -H 'content-type: application/json' \
  -d '{
    "url": "https://<project>.vercel.app/api/telegram/webhook",
    "secret_token": "<TELEGRAM_WEBHOOK_SECRET>",
    "allowed_updates": ["message", "callback_query"]
  }'
```

Perintah bot: `/start`, `/help`, `/id`, `/link <api-key>`, `/unlink`, `/status`, `/cancel`, `/obfuscate`, `/minify`, `/host`. Kirim file `.js/.html/.py/.css/.json` untuk diproses.

### WhatsApp

Gateway Baileys/WhatsApp Anda meneruskan pesan ke:

```
POST https://<project>.vercel.app/api/wa/incoming
x-wa-secret: <WA_WEBHOOK_SECRET>
```

Payload minimal:

```json
{ "from": "628...", "text": "/help" }
```

Atau untuk file:

```json
{
  "from": "628...",
  "action": "host|obfuscate|minify",
  "filename": "file.js",
  "base64": "<isi file>"
}
```

Respons berisi `reply` dan opsional `document.base64`; pengiriman balasan dilakukan oleh gateway Anda.

---

## 8. Troubleshooting

| Gejala | Penyebab & solusi |
| --- | --- |
| `403 FORBIDDEN` saat POST admin | Tambahkan header `x-nexus-csrf: 1` dan kirim cookie session. |
| `403 Origin tidak diizinkan` | Masukkan origin dengan exact match ke `ALLOWED_ORIGINS` (tanpa trailing slash). |
| `401 INVALID_CREDENTIALS` | Hash tidak cocok. Ulangi `npm run hash-password -- "password"` dan restart server. |
| `TELEGRAM_NOT_CONFIGURED` / `503` | Isi `TELEGRAM_BOT_TOKEN` **dan** `TELEGRAM_WEBHOOK_SECRET`. |
| `INVALID_WA_SECRET` | Header `x-wa-secret` harus sama persis dengan `WA_WEBHOOK_SECRET` (min. 16 karakter). |
| `PASTE_CONTENT_UNAVAILABLE` / `410` | Blob token invalid atau paste sudah dihapus; cek `BLOB_READ_WRITE_TOKEN`. |
| Halaman `/tools` 404 di Vercel | Pastikan **Output Directory = `public`** di pengaturan project. |
| Three.js/font diblokir browser | CSP harus mengizinkan `script-src https://cdn.jsdelivr.net`, `style-src https://fonts.googleapis.com`, `font-src https://fonts.gstatic.com`. |
| Request limit / 429 | Rate limit aktif; tunggu sesuai `X-RateLimit-Reset` atau naikkan bucket di `.env.example`. |
| Data hilang setelah restart | Itu perilaku fallback memori; konfigurasi Upstash Redis + Vercel Blob untuk produksi. |
| Animasi tidak jalan | Cek vendor lokal di `public/vendor/` dan `prefers-reduced-motion` pada sistem. |

---

## 9. Catatan keamanan

- Password admin/power user di-hash dengan scrypt (`N=16384,r=8,p=1`) atau bcrypt; tidak disimpan plaintext.
- Session JWT ada di cookie `httpOnly; SameSite=Lax; Secure` (Secure otomatis di HTTPS).
- Semua input melewati batas ukuran, validasi tipe, dan rate limit.
- Enkripsi vault dan dekripsi `.vault.html` terjadi sepenuhnya di browser.
- CSP melarang inline script, `eval`, `document.write`, dan `debugger` di frontend.
- File paste disajikan dengan `Content-Security-Policy: default-src 'none'; sandbox` dan `nosniff`.

Lisensi: MIT.
