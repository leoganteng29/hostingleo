#!/usr/bin/env node
/* Generator halaman statis: satu shell kaca yang sama untuk semua halaman.
 * Output ditulis ke public/*.html dan public/admin/index.html. */
'use strict';

const fs = require('fs');
const path = require('path');
const PUBLIC = path.resolve(__dirname, '..', 'public');

const ICONS = {
  home: '<path d="M3 11.2 12 4l9 7.2V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  tools: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3.5 17.5a2 2 0 0 0 2.8 2.8l5.8-5.8a4 4 0 0 0 5.4-5.4l-2.8 2.8-2.8-.7-.7-2.8z"/>',
  hosting: '<path d="M4 7h16v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zM3 3h18v4H3zM9 12h6v2H9z"/>',
  dashboard: '<path d="M4 13h6V4H4zM14 20h6v-9h-6zM4 20h6v-4H4zM14 8h6V4h-6z"/>',
  users: '<path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 21a8 8 0 0 1 16 0z"/>',
  license: '<path d="M4 5h16v14H4zM8 9h8M8 13h5M8 16h3"/>',
  broadcast: '<path d="M4 9v6h4l5 4V5L8 9zM17 8a6 6 0 0 1 0 8M19.5 5.5a10 10 0 0 1 0 13"/>',
  logs: '<path d="M5 3h14v18H5zM8 7h8M8 11h8M8 15h5"/>',
  docs: '<path d="M5 3h9l5 5v13H5zM14 3v5h5M8 13h8M8 17h6"/>',
  login: '<path d="M11 4H5v16h6M14 8l4 4-4 4M9 12h9"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m16 16 5 5"/>',
  bell: '<path d="M18 9a6 6 0 1 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  arrowRight: '<path d="M5 12h14M14 7l5 5-5 5"/>',
  sparkle: '<path d="M12 3.2 14 9l5.8 2-5.8 2-2 5.8-2-5.8-5.8-2L10 9l2-5.8Z"/><path d="m18.8 16.5.9 2.5 2.5.9-2.5.9-.9 2.5-.9-2.5-2.5-.9 2.5-.9.9-2.5Z"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  chevronLeft: '<path d="m15 6-6 6 6 6"/>',
  crown: '<path d="M3.5 8.5 8 12l4-6.5 4 6.5 4.5-3.5-1.8 10H5.3z"/>',
  arrowDown: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>',
  lock: '<rect x="4.5" y="10" width="15" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  link: '<path d="M10.5 13.5a4 4 0 0 0 5.7 0l2.3-2.3a4 4 0 0 0-5.7-5.7l-1.3 1.3M13.5 10.5a4 4 0 0 0-5.7 0L5.5 12.8a4 4 0 0 0 5.7 5.7l1.3-1.3"/>',
  columns: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16M6.5 9h2M15.5 9h2M6.5 13h2M15.5 13h2"/>',
  bot: '<rect x="5" y="8" width="14" height="11" rx="3"/><path d="M12 4v4M9 13h.01M15 13h.01M9.5 16h5"/>',
  obfuscate: '<path d="m8 5-5 7 5 7M16 5l5 7-5 7M14 4l-4 16"/>',
  minify: '<path d="M9 4v5H4M15 20v-5h5M4 9l5-5M20 15l-5 5M10 10h4v4h-4z"/>',
  history: '<path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1M3.5 5v4h4M12 7.5V12l3 2"/>',
  fileText: '<path d="M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h5"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7"/>',
  alert: '<path d="M12 4 3 20h18L12 4zM12 10v4M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  send: '<path d="m21 3-9.5 18-2-7.5L3 11.5 21 3zM9.5 13.5 21 3"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  hash: '<path d="M9 4 7 20M17 4l-2 16M4 9h16M3 15h16"/>',
  type: '<path d="M5 6V4h14v2M12 4v16M9 20h6"/>',
  spinner: '<path d="M12 3a9 9 0 0 1 9 9" opacity=".3"/><path d="M12 3a9 9 0 1 0 9 9"/>'
};

function icon(name, cls) {
  return '<svg class="' + (cls || 'nav-icon') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICONS[name] + '</svg>';
}

function planeMark(cls) {
  return '<svg class="' + (cls || 'plane-mark') + '" viewBox="0 0 32 32" fill="none" aria-hidden="true">' +
    '<path d="M27.5 4.5 3.8 14.1l9.8 3.6 4.1 10.2 9.8-23.4Z" fill="currentColor"/>' +
    '<path d="M13.6 17.7 27.5 4.5 17.7 27.9" stroke="#c4b5fd" stroke-width="1.3" stroke-linejoin="round" opacity=".8"/>' +
    '</svg>';
}

function esc(text) {
  return String(text).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

function navItem(page, label, href, iconName, badge, dot) {
  return '<a class="gsb-item" data-nav="' + page + '" data-tip="' + esc(label) + '" href="' + href + '">' +
    '<span class="gsb-ic">' + (dot ? '<span class="gsb-dot" style="--dot:' + dot + '"></span>' : icon(iconName, 'gsb-svg')) + '</span>' +
    '<span class="gsb-label">' + esc(label) + '</span>' +
    (badge ? '<span class="gsb-badge">' + badge + '</span>' : '') +
    '</a>';
}

/* Sidebar "Glassy V10": kapsul kaca yang bisa diciutkan jadi rail ikon,
 * item aktif berupa pill putih yang menyambung ke tab putih di sisi kanan. */
function sidebar() {
  return `
  <aside class="gsb" id="sidebar" aria-label="Navigasi utama">
    <div class="gsb-main">
      <div class="gsb-head">
        <a class="gsb-logo" id="sidebar-logo" href="/" data-tip="Buka sidebar" aria-label="NEXUS CODE HUB — Beranda">${planeMark('gsb-plane')}</a>
        <div class="gsb-title">
          <span class="gsb-name">NEXUS CODE HUB</span>
          <span class="gsb-sub">toolkit • bot • api</span>
        </div>
        <button class="gsb-round gsb-collapse" id="sidebar-collapse" type="button" aria-expanded="true" aria-label="Ciutkan sidebar" title="Ciutkan sidebar">${icon('chevronLeft', 'gsb-svg')}</button>
        <button class="gsb-round gsb-close" id="sidebar-close" type="button" aria-label="Tutup menu" title="Tutup menu">${icon('close', 'gsb-svg')}</button>
      </div>
      <label class="gsb-search" for="sidebar-search" data-tip="Cari menu">
        <span class="gsb-ic">${icon('search', 'gsb-svg')}</span>
        <input id="sidebar-search" type="search" placeholder="Cari menu..." autocomplete="off" aria-label="Cari menu">
        <kbd class="gsb-kbd">CTRL K</kbd>
      </label>
      <nav class="gsb-nav" aria-label="Menu utama">
        <div class="gsb-scroll">
          <div class="gsb-group">
            ${navItem('home', 'Beranda', '/', 'home')}
            ${navItem('tools', 'Code Tools', '/tools', 'tools', 'PRO')}
            ${navItem('hosting', 'Hosting & Paste', '/hosting', 'hosting')}
          </div>
          <div class="gsb-group" id="custom-nav-group"></div>
          <div class="gsb-sec"><span class="gsb-sec-text">Bot &amp; API</span><button class="gsb-add" id="section-add" type="button" aria-label="Tambah pintasan" title="Tambah pintasan">${icon('plus', 'gsb-svg')}</button></div>
          <div class="gsb-group">
            ${navItem('dashboard', 'Dashboard', '/admin', 'dashboard', '', '#22d3ee')}
            ${navItem('users', 'User', '/admin/users', 'users', '', '#8b7cf6')}
            ${navItem('licenses', 'Lisensi', '/admin/licenses', 'license', '', '#ffd75e')}
            ${navItem('broadcast', 'Broadcast', '/admin/broadcast', 'broadcast', '', '#ff8fc7')}
            ${navItem('logs', 'Log & Monitoring', '/admin/logs', 'logs', '', '#ef4d6a')}
            ${navItem('docs', 'Dokumentasi API', '/docs', 'docs', '', '#a3e635')}
          </div>
        </div>
      </nav>
      <div class="gsb-foot">
        <div class="gsb-pro">
          <button class="gsb-ring" type="button" data-pro-upgrade data-tip="Go Pro" aria-label="Upgrade ke Pro">${icon('crown', 'gsb-svg')}</button>
          <span class="gsb-pro-copy"><strong>Go Pro</strong><small>Fitur penuh</small></span>
          <button class="gsb-up" type="button" data-pro-upgrade>Upgrade</button>
        </div>
        <div class="gsb-me">
          <span class="gsb-av" aria-hidden="true">NX<i class="gsb-live"></i></span>
          <span class="gsb-me-copy"><span class="gsb-me-name" id="profile-name">Owner</span><span class="gsb-me-sub">Online</span></span>
          <button class="gsb-more" id="profile-menu" type="button" aria-label="Keluar" title="Keluar" data-tip="Keluar">${icon('login', 'gsb-svg')}</button>
        </div>
      </div>
    </div>
    <div class="gsb-tab" aria-hidden="true">
      <span class="gsb-tab-ic" id="gsb-tab-ic"></span>
      <span class="gsb-tab-label" id="gsb-tab-label"></span>
    </div>
  </aside>`;
}

function topbar(crumbs, actions) {
  return `<div class="topbar">
    <button class="icon-btn menu-btn" id="menu-btn" type="button" aria-label="Buka menu" aria-expanded="false">
      ${icon('menu', 'bi')}
    </button>
    <div class="topbar-title"><span class="topbar-kicker">NEXUS CODE HUB</span><strong>${crumbs}</strong></div>
    <div class="spacer"></div>
    <div class="topbar-actions">
      <button class="icon-btn" id="quick-search" type="button" aria-label="Cari menu" data-tip="Cari menu" title="Cari menu">${icon('search', 'bi')}</button>
      ${actions || ''}
      <a class="sec-chip" id="sec-chip" href="/admin/logs" aria-label="Buka monitoring" data-tip="Status sistem"><span class="sec-dot"></span><span>Lokal</span></a>
      <button class="icon-btn" id="theme-btn" type="button" aria-label="Ganti aksen" data-tip="Ganti aksen" title="Ganti aksen">${icon('sparkle', 'bi')}</button>
      <a class="icon-btn" id="top-settings-btn" href="/admin" aria-label="Pengaturan admin" data-tip="Pengaturan" title="Pengaturan">${icon('docs', 'bi')}</a>
      <div class="avatar top-avatar" aria-hidden="true">NX</div>
    </div>
  </div>`;
}

function bottomItem(page, label, href, iconName, active) {
  return '<a class="bottom-item' + (active ? ' active' : '') + '" data-nav="' + page + '" href="' + href + '">' + icon(iconName, 'bi') + '<small>' + label + '</small></a>';
}

function bottomNav(page) {
  return `<nav class="bottom-nav" aria-label="Navigasi cepat">
    ${bottomItem('home', 'Beranda', '/', 'home', page === 'home')}
    ${bottomItem('tools', 'Tools', '/tools', 'tools', page === 'tools')}
    ${bottomItem('hosting', 'Hosting', '/hosting', 'hosting', page === 'hosting')}
    ${bottomItem('dashboard', 'Admin', '/admin', 'dashboard', page === 'dashboard')}
    ${bottomItem('docs', 'Docs', '/docs', 'docs', page === 'docs')}
  </nav>`;
}

function head(title, description, pageScripts) {
  const threeTag = '  <script src="https://cdn.jsdelivr.net/npm/three@0.160.1/build/three.min.js" integrity="sha384-qOkzR5Ke/XkQxuGVJ9hpFEpDlcoLtWwVYhnJf06cLIZa2vaIptSqaubivErzmD5O" crossorigin="anonymous" defer></script>';
  const scripts = ['/vendor/gsap.min.js', '/vendor/ScrollTrigger.min.js', '/vendor/SplitText.min.js', '/vendor/lenis-lite.js', '/js/app.js', '/js/landing.js', '/js/shell.js']
    .concat(pageScripts || [])
    .map((src) => '  <script src="' + src + '" defer></script>').join('\n');
  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="theme-color" content="#7657ff">
  <meta name="description" content="${description}">
  <meta name="robots" content="index,follow">
  <title>${title} — NEXUS CODE HUB</title>
  <link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/css/style.css">
  <link rel="stylesheet" href="/css/sidebar.css">
${threeTag}
${scripts}
</head>`;
}

function shell(opts) {
  var isLogin = opts.page === 'login';
  var body = isLogin
    ? `<main class="auth-main" id="main" tabindex="-1">
    ${opts.content}
  </main>`
    : `<div class="app-shell" id="app-shell">
    ${sidebar()}
    <div class="main-column">
      <main class="content-panel" id="main" tabindex="-1">
        <div class="content-inner">
          ${opts.content}
        </div>
      </main>
    </div>
  </div>
  <div class="gsb-scrim" id="sidebar-scrim" hidden></div>
  ${bottomNav(opts.page)}`;
  return `${head(opts.title, opts.description, opts.scripts)}
<body data-page="${opts.page}">
  <a class="skip-link" href="#main">Lewati ke konten</a>
  <div class="ambient-bg" aria-hidden="true"><span class="cloud cloud-a"></span><span class="cloud cloud-b"></span></div>
  ${body}
  <div id="toast-container" class="toast-container" role="status" aria-live="polite"></div>
  <div id="modal-root"></div>
</body>
</html>
`;
}

/* -------------------------------- halaman --------------------------------- */
const pages = {};

pages['index.html'] = shell({
  page: 'home',
  title: 'Beranda',
  description: 'NEXUS CODE HUB — obfuscator, minifier, enkripsi vault, paste hosting, panel admin dan API bot Telegram/WhatsApp dalam satu tempat.',
  scripts: [],
  content: `${topbar('<b>NEXUS</b> / Beranda', '<a class="btn btn-sm btn-ghost" href="/docs">Dokumentasi</a><a class="btn btn-primary btn-sm" href="/tools">Buka Tools</a>')}
  <section class="hero" aria-labelledby="hero-title">
    <canvas id="hero-canvas" aria-hidden="true"></canvas>
    <span class="kicker" data-hero-fade>${icon('sparkle', 'ui-ico')} Glassmorphism 2.0 • Liquid Glass</span>
    <h1 class="hero-title" id="hero-title">Satu hub untuk semua kode Anda.</h1>
    <p class="hero-sub" data-hero-fade>Obfuscate, minify, enkripsi, dan hosting paste dalam satu workspace. Panel admin lengkap dengan API siap pakai untuk bot Telegram dan WhatsApp.</p>
    <div class="hero-cta" data-hero-fade>
      <a class="btn btn-primary btn-lg" href="/tools">Mulai Coding ${icon('arrowRight', 'ui-ico')}</a>
      <a class="btn btn-secondary btn-lg" href="/hosting">Hosting Paste</a>
    </div>
    <div class="hero-stats" data-hero-fade>
      <div class="hero-stat"><b>10+</b><span>Tools</span></div>
      <div class="hero-stat"><b>AES-GCM</b><span>Enkripsi</span></div>
      <div class="hero-stat"><b>2 Bot</b><span>Telegram &amp; WA</span></div>
      <div class="hero-stat"><b>REST</b><span>API v1</span></div>
    </div>
    <div class="scroll-hint" aria-hidden="true">${icon('arrowDown', 'ui-ico')} scroll untuk menjelajah</div>
  </section>

  <div class="section-head" data-reveal><div><span class="kicker">Toolkit</span><h2>Semua yang Anda butuhkan</h2><p>Dari obfuskasi sampai analisis, semuanya berjalan cepat di browser atau melalui API.</p></div></div>
  <div class="grid grid-3" data-reveal-group>
    <article class="card feature-card tilt-card" data-tilt><div class="feature-icon">${icon('obfuscate', 'ui-ico')}</div><h3>Obfuscator 3 bahasa</h3><p>JavaScript dengan string array &amp; packer, HTML dengan anti-copy, Python berlapis base64+zlib+marshal.</p></article>
    <article class="card feature-card tilt-card" data-tilt><div class="feature-icon">${icon('minify', 'ui-ico')}</div><h3>Minify &amp; Beautify</h3><p>JS, HTML, CSS, JSON, dan Python. Ratakan atau rapikan kode dalam satu klik.</p></article>
    <article class="card feature-card tilt-card" data-tilt><div class="feature-icon">${icon('lock', 'ui-ico')}</div><h3>Vault .vault.html</h3><p>Enkripsi AES-256-GCM + PBKDF2 sepenuhnya di browser. Satu file, satu password.</p></article>
    <article class="card feature-card tilt-card" data-tilt><div class="feature-icon">${icon('link', 'ui-ico')}</div><h3>Paste hosting</h3><p>Link syntax highlight, raw link, QR, password, dan masa berlaku yang bisa diatur.</p></article>
    <article class="card feature-card tilt-card" data-tilt><div class="feature-icon">${icon('columns', 'ui-ico')}</div><h3>Diff &amp; Analyzer</h3><p>Bandingkan dua versi kode side-by-side dan cek ukuran, baris, serta error syntax.</p></article>
    <article class="card feature-card tilt-card" data-tilt><div class="feature-icon">${icon('bot', 'ui-ico')}</div><h3>Bot &amp; REST API</h3><p>Endpoint konsisten dengan API key, webhook Telegram, dan incoming WhatsApp.</p></article>
  </div>

  <div class="section-head" data-reveal><div><span class="kicker">Cara kerja</span><h2>Tiga langkah selesai</h2></div></div>
  <div class="steps grid grid-3" data-reveal-group>
    <div class="card"><h3>Tulis atau upload kode</h3><p class="muted small">Tempel kode, pilih bahasa, atau seret file ke dropzone.</p></div>
    <div class="card"><h3>Pilih operasi</h3><p class="muted small">Obfuscate, minify, enkripsi, hash, atau hosting.</p></div>
    <div class="card"><h3>Copy, download, bagikan</h3><p class="muted small">Hasil siap pakai dengan satu klik, termasuk link dan QR.</p></div>
  </div>

  <div class="section-head" data-reveal><div><span class="kicker">Panel admin</span><h2>Kontrol penuh dari satu dashboard</h2></div></div>
  <div class="card card-iridescent" data-reveal>
    <div class="row between"><div><h3 class="card-title">Statistik nyata dari Redis</h3><p class="card-sub">Total user, request hari ini, paste aktif, status bot, dan grafik 7 hari.</p></div><a class="btn btn-primary" href="/admin">Buka Dashboard</a></div>
  </div>
  <footer class="site" style="margin-top:34px;padding-top:18px;border-top:1px solid #e9e6dc;display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;font-size:11px;color:#6f7192" data-reveal>
    <span>© ${new Date().getFullYear()} NEXUS CODE HUB</span><span>Vanilla JS • Vercel Serverless • Upstash Redis • Vercel Blob</span>
  </footer>`
});

pages['tools.html'] = shell({
  page: 'tools',
  title: 'Code Tools',
  description: 'Obfuscator JS/HTML/Python, minify, beautify, AES vault, hash, JWT decoder, base64, ZIP, diff checker, dan analyzer.',
  scripts: ['/js/pages/tools.js', '/js/vault.js'],
  content: `${topbar('<b>NEXUS</b> / <span>Code Tools</span>', '<span class="badge info">Public tools: 40 req/menit</span>')}
  <div class="page-head"><span class="kicker">Toolkit</span><h1>Code Tools</h1><p>Semua transformasi kode dalam satu panel. Kode user dirender sebagai teks, bukan dieksekusi.</p></div>

  <div class="tabs" role="tablist" aria-label="Kategori tool">
    <button type="button" class="active" data-tab="obfuscate" role="tab" aria-selected="true">Obfuscate</button>
    <button type="button" data-tab="format" role="tab" aria-selected="false">Minify / Beautify</button>
    <button type="button" data-tab="vault" role="tab" aria-selected="false">Enkripsi Vault</button>
    <button type="button" data-tab="encode" role="tab" aria-selected="false">Encode / Hash</button>
    <button type="button" data-tab="convert" role="tab" aria-selected="false">Convert / ZIP</button>
    <button type="button" data-tab="diff" role="tab" aria-selected="false">Diff &amp; Analyzer</button>
  </div>

  <section data-tab-panel="obfuscate" style="margin-top:20px">
    <div class="card">
      <div class="card-head"><h3>Obfuscator</h3><div class="spacer"></div><span class="badge info">JS • HTML • Python</span></div>
      <div class="row-gap" style="margin-bottom:14px">
        <label class="field" style="margin:0"><span class="label">Bahasa</span><select class="select" id="obf-language" style="min-width:170px"><option value="javascript">JavaScript</option><option value="html">HTML</option><option value="python">Python</option></select></label>
        <label class="field" style="margin:0"><span class="label">Level</span><select class="select" id="obf-level" style="min-width:140px"><option value="low">Low</option><option value="medium" selected>Medium</option><option value="high">High</option></select></label>
        <label class="switch"><input type="checkbox" id="obf-packer"><span class="track"></span> JS Packer</label>
        <label class="switch"><input type="checkbox" id="obf-anticopy"><span class="track"></span> Anti-copy (HTML)</label>
        <label class="field" style="margin:0"><span class="label">Layers (Python)</span><input class="input" id="obf-layers" type="number" min="1" max="5" value="2" style="width:92px"></label>
      </div>
      <div class="grid grid-2">
        <div>
          <label class="label">File sumber</label>
          <div class="dropzone compact js-upload" data-target="obf-input" data-chip="obf-file-chip" data-preview="obf-preview" data-limit="4">
            <span class="dz-icon">${icon('upload', 'ui-ico')}</span><b>Pilih file .js / .html / .py</b><span class="small muted">Ketuk atau tarik file ke sini • maks 4 MB</span>
            <input type="file" id="obf-file" accept=".js,.mjs,.html,.htm,.py,.txt,.json" hidden>
          </div>
          <div class="file-chip" id="obf-file-chip" hidden></div>
          <textarea id="obf-input" hidden></textarea>
          <div class="code-view" style="margin-top:10px"><div class="code-view-head"><span>Pratinjau file</span></div><pre class="code"><code id="obf-preview">Belum ada file dipilih.</code></pre></div>
        </div>
        <div>
          <label class="label" for="obf-output">Hasil</label>
          <div class="code-view"><div class="code-view-head"><span id="obf-meta">Belum ada hasil</span><div class="spacer"></div></div><pre class="code"><code id="obf-output">Hasil akan muncul di sini.</code></pre><div class="code-actions"><button class="btn btn-sm" type="button" data-copy="obf-output">Copy</button><button class="btn btn-sm" type="button" id="obf-download">Download</button></div></div>
        </div>
      </div>
      <div class="toolbar" style="margin-top:16px"><button class="btn btn-primary" type="button" id="obf-run">Obfuscate</button><button class="btn btn-ghost" type="button" id="obf-sample">Muat contoh</button><div class="spacer"></div><span class="small muted" id="obf-status"></span></div>
    </div>
  </section>

  <section data-tab-panel="format" hidden style="margin-top:20px">
    <div class="card">
      <div class="card-head"><h3>Minify &amp; Beautify</h3><div class="spacer"></div><span class="badge ok">JS • HTML • CSS • JSON • Python</span></div>
      <div class="row-gap" style="margin-bottom:14px">
        <select class="select" id="fmt-language" style="min-width:160px" aria-label="Bahasa"><option value="javascript">JavaScript</option><option value="html">HTML</option><option value="css">CSS</option><option value="json">JSON</option><option value="python">Python</option></select>
        <div class="pill-tabs" role="tablist" aria-label="Mode"><button type="button" class="active" data-mode="minify">Minify</button><button type="button" data-mode="beautify">Beautify</button></div>
      </div>
      <div class="grid grid-2">
        <div>
          <label class="label">File input</label>
          <div class="dropzone compact js-upload" data-target="fmt-input" data-chip="fmt-file-chip" data-preview="fmt-preview" data-limit="4">
            <span class="dz-icon">${icon('upload', 'ui-ico')}</span><b>Pilih file .js / .html / .css / .json / .py</b><span class="small muted">Ketuk atau tarik file ke sini • maks 4 MB</span>
            <input type="file" id="fmt-file" accept=".js,.mjs,.html,.htm,.css,.json,.py,.txt" hidden>
          </div>
          <div class="file-chip" id="fmt-file-chip" hidden></div>
          <textarea id="fmt-input" hidden></textarea>
          <div class="code-view" style="margin-top:10px"><div class="code-view-head"><span>Pratinjau file</span></div><pre class="code"><code id="fmt-preview">Belum ada file dipilih.</code></pre></div>
        </div>
        <div><label class="label" for="fmt-output">Output</label><div class="code-view"><div class="code-view-head"><span id="fmt-meta">Belum ada hasil</span></div><pre class="code"><code id="fmt-output">Hasil akan muncul di sini.</code></pre><div class="code-actions"><button class="btn btn-sm" type="button" data-copy="fmt-output">Copy</button></div></div></div>
      </div>
      <div class="toolbar" style="margin-top:16px"><button class="btn btn-secondary" type="button" id="fmt-run">Proses</button><span class="small muted" id="fmt-status"></span></div>
    </div>
  </section>

  <section data-tab-panel="vault" hidden style="margin-top:20px">
    <div class="grid grid-2">
      <div class="card">
        <div class="card-head"><h3>Buat .vault.html</h3><div class="spacer"></div><span class="badge ok">100% client-side</span></div>
        <p class="card-sub">Enkripsi file .zip/.js/.html/.py atau teks menjadi satu file HTML yang bisa dibuka dengan password.</p>
        <div class="field" style="margin-top:16px"><label class="label" for="vault-file">File (opsional)</label><div class="dropzone" id="vault-drop"><span class="dz-icon">${icon('upload', 'ui-ico')}</span><b>Tarik file ke sini atau klik untuk pilih</b><span class="small muted" id="vault-file-name">Maks 8 MB • .zip .js .html .py .txt .json</span><input type="file" id="vault-file" accept=".zip,.js,.html,.py,.txt,.json,.css" hidden></div></div>
        <div class="field"><label class="label" for="vault-text">Atau teks</label><textarea class="textarea" id="vault-text" rows="5" placeholder="Teks rahasia..."></textarea></div>
        <div class="field"><label class="label" for="vault-password">Password (min. 8 karakter)</label><input class="input" id="vault-password" type="password" minlength="8" autocomplete="new-password" placeholder="••••••••"></div>
        <button class="btn btn-primary btn-block" type="button" id="vault-create">Enkripsi &amp; Download .vault.html</button>
      </div>
      <div class="card">
        <div class="card-head"><h3>Buka .vault.html</h3></div>
        <p class="card-sub">Unggak perlu server: dekripsi terjadi di browser Anda.</p>
        <div class="field" style="margin-top:16px"><label class="label" for="vault-open">File vault</label><input class="input" id="vault-open" type="file" accept=".html,.vault.html"></div>
        <div class="field"><label class="label" for="vault-open-password">Password</label><input class="input" id="vault-open-password" type="password" autocomplete="current-password"></div>
        <button class="btn btn-secondary btn-block" type="button" id="vault-decrypt">Dekripsi</button>
        <div class="code-view" style="margin-top:16px"><div class="code-view-head"><span id="vault-open-meta">Hasil dekripsi</span></div><pre class="code"><code id="vault-open-output">—</code></pre><div class="code-actions"><button class="btn btn-sm" type="button" data-copy="vault-open-output">Copy</button><button class="btn btn-sm" type="button" id="vault-save">Simpan file</button></div></div>
      </div>
    </div>
  </section>

  <section data-tab-panel="encode" hidden style="margin-top:20px">
    <div class="grid grid-2">
      <div class="card">
        <h3 class="card-title">Encode / Decode</h3>
        <div class="field"><label class="label">File / teks</label>
          <div class="dropzone compact js-upload" data-target="enc-text" data-chip="enc-file-chip"><span class="dz-icon">${icon('upload', 'ui-ico')}</span><b>Unggah file untuk dienkripsi/encode</b><span class="small muted">Ketuk atau tarik file ke sini • maks 4 MB</span><input type="file" accept=".js,.mjs,.html,.htm,.css,.json,.py,.txt,.xml,.md" hidden></div>
          <div class="file-chip" id="enc-file-chip" hidden></div>
          <textarea id="enc-text" hidden></textarea>
        </div>
        <div class="row-gap"><button class="btn btn-sm" type="button" id="enc-b64">Base64 Encode</button><button class="btn btn-sm" type="button" id="dec-b64">Base64 Decode</button><button class="btn btn-sm" type="button" id="enc-hex">Hex Encode</button><button class="btn btn-sm" type="button" id="dec-hex">Hex Decode</button><button class="btn btn-sm" type="button" id="enc-url">URL Encode</button><button class="btn btn-sm" type="button" id="dec-url">URL Decode</button></div>
        <div class="field" style="margin-top:16px"><label class="label" for="enc-output">Hasil</label><textarea class="textarea" id="enc-output" rows="5" spellcheck="false"></textarea></div>
      </div>
      <div class="card">
        <h3 class="card-title">Hash &amp; JWT</h3>
        <div class="field"><label class="label">File untuk di-hash</label>
          <div class="dropzone compact js-upload" data-target="hash-text" data-chip="hash-file-chip"><span class="dz-icon">${icon('upload', 'ui-ico')}</span><b>Unggah file</b><span class="small muted">Hash langsung dari isi file</span><input type="file" accept=".js,.mjs,.html,.htm,.css,.json,.py,.txt,.xml,.md" hidden></div>
          <div class="file-chip" id="hash-file-chip" hidden></div>
          <input id="hash-text" hidden>
        </div>
        <div class="row-gap"><button class="btn btn-sm" type="button" data-hash="MD5">MD5</button><button class="btn btn-sm" type="button" data-hash="SHA-1">SHA-1</button><button class="btn btn-sm" type="button" data-hash="SHA-256">SHA-256</button><button class="btn btn-sm" type="button" data-hash="SHA-512">SHA-512</button></div>
        <div class="code-view" style="margin-top:14px"><pre class="code"><code id="hash-output">—</code></pre></div>
        <div class="divider"></div>
        <div class="field"><label class="label">File JWT / token</label>
          <div class="dropzone compact js-upload" data-target="jwt-input" data-chip="jwt-file-chip"><span class="dz-icon">${icon('upload', 'ui-ico')}</span><b>Unggah file berisi token</b><span class="small muted">Atau simpan token di file .txt</span><input type="file" accept=".txt,.json,.jwt,.log" hidden></div>
          <div class="file-chip" id="jwt-file-chip" hidden></div>
          <input id="jwt-input" hidden>
        </div>
        <button class="btn btn-secondary btn-sm" type="button" id="jwt-decode">Decode JWT</button>
        <pre class="code" id="jwt-output" style="border-radius:16px;margin-top:12px">—</pre>
      </div>
    </div>
  </section>

  <section data-tab-panel="convert" hidden style="margin-top:20px">
    <div class="grid grid-2">
      <div class="card">
        <h3 class="card-title">File / Base64</h3>
        <p class="card-sub">File menjadi data URL base64, atau base64 menjadi file yang bisa diunduh.</p>
        <input class="input" id="b64-file" type="file" style="margin-top:14px">
        <div class="row-gap" style="margin-top:12px"><button class="btn btn-sm btn-primary" type="button" id="file-to-b64">File ke Base64</button><button class="btn btn-sm btn-secondary" type="button" id="b64-to-file">Base64 ke File</button></div>
        <textarea class="textarea" id="file-b64" rows="7" placeholder="data:application/octet-stream;base64,..." style="margin-top:12px"></textarea>
        <div class="field"><label class="label" for="b64-filename">Nama file saat download</label><input class="input" id="b64-filename" value="file.bin"></div>
      </div>
      <div class="card">
        <h3 class="card-title">ZIP / Unzip online</h3>
        <p class="card-sub">Buat arsip ZIP dari beberapa file atau ekstrak .zip di browser.</p>
        <input class="input" id="zip-files" type="file" multiple style="margin-top:14px">
        <div class="row-gap" style="margin-top:12px"><button class="btn btn-sm btn-primary" type="button" id="zip-create">Buat ZIP</button><input class="input" id="zip-open" type="file" accept=".zip" style="flex:1;min-width:150px"><button class="btn btn-sm btn-secondary" type="button" id="zip-extract">Ekstrak</button></div>
        <div class="stack" id="zip-list" style="margin-top:14px"><span class="small muted">Belum ada file.</span></div>
      </div>
    </div>
  </section>

  <section data-tab-panel="diff" hidden style="margin-top:20px">
    <div class="card">
      <div class="card-head"><h3>Diff checker side-by-side</h3><div class="spacer"></div><button class="btn btn-sm btn-primary" type="button" id="diff-run">Bandingkan</button></div>
      <div class="diff-side">
        <div><label class="label">Versi A</label>
          <div class="dropzone compact js-upload" data-target="diff-left" data-chip="diff-a-chip"><span class="dz-icon">${icon('upload', 'ui-ico')}</span><b>Unggah file versi A</b><span class="small muted">Ketuk atau tarik file ke sini</span><input type="file" hidden></div>
          <div class="file-chip" id="diff-a-chip" hidden></div><textarea id="diff-left" hidden></textarea>
        </div>
        <div><label class="label">Versi B</label>
          <div class="dropzone compact js-upload" data-target="diff-right" data-chip="diff-b-chip"><span class="dz-icon">${icon('upload', 'ui-ico')}</span><b>Unggah file versi B</b><span class="small muted">Ketuk atau tarik file ke sini</span><input type="file" hidden></div>
          <div class="file-chip" id="diff-b-chip" hidden></div><textarea id="diff-right" hidden></textarea>
        </div>
      </div>
      <div class="code-view"><div class="code-view-head"><span id="diff-meta">Hasil diff</span></div><table class="diff-table" id="diff-table"><tbody><tr><td class="ln">—</td><td>Bandingkan dua versi kode.</td></tr></tbody></table></div>
    </div>
    <div class="card" style="margin-top:16px">
      <div class="card-head"><h3>Analyzer</h3><div class="spacer"></div><button class="btn btn-sm btn-secondary" type="button" id="analyze-run">Analisis</button></div>
      <div class="dropzone compact js-upload" data-target="analyze-input" data-chip="analyze-file-chip" data-preview="analyze-preview"><span class="dz-icon">${icon('upload', 'ui-ico')}</span><b>Unggah file JS / JSON / HTML untuk dianalisis</b><span class="small muted">Ketuk atau tarik file ke sini • maks 4 MB</span><input type="file" accept=".js,.mjs,.html,.htm,.json,.css,.py,.txt" hidden></div>
      <div class="file-chip" id="analyze-file-chip" hidden></div>
      <textarea id="analyze-input" hidden></textarea>
      <div class="code-view" style="margin-top:10px"><div class="code-view-head"><span>Pratinjau file</span></div><pre class="code"><code id="analyze-preview">Belum ada file dipilih.</code></pre></div>
      <div class="stat-grid" style="margin-top:16px">
        <div class="card stat-card"><span class="stat-icon">${icon('hash', 'ui-ico')}</span><div><div class="stat-value" id="an-bytes">—</div><div class="stat-label">Ukuran</div></div></div>
        <div class="card stat-card"><span class="stat-icon teal">${icon('list', 'ui-ico')}</span><div><div class="stat-value" id="an-lines">—</div><div class="stat-label">Baris</div></div></div>
        <div class="card stat-card"><span class="stat-icon yellow">${icon('check', 'ui-ico')}</span><div><div class="stat-value" id="an-status">—</div><div class="stat-label">Syntax</div></div></div>
        <div class="card stat-card"><span class="stat-icon blue">${icon('type', 'ui-ico')}</span><div><div class="stat-value" id="an-chars">—</div><div class="stat-label">Karakter</div></div></div>
      </div>
    </div>
  </section>`
});

pages['hosting.html'] = shell({
  page: 'hosting',
  title: 'Hosting & Paste',
  description: 'Buat paste dengan highlight syntax, raw link, QR, password, dan masa berlaku 1 jam sampai permanen.',
  scripts: ['/js/pages/hosting.js'],
  content: `${topbar('<b>NEXUS</b> / <span>Hosting &amp; Paste</span>', '<a class="btn btn-sm btn-ghost" href="/tools">Code Tools</a>')}
  <div class="page-head"><span class="kicker">Berbagi kode</span><h1>Hosting &amp; Paste</h1><p>Bagikan snippet dengan link cantik, raw link, QR, dan perlindungan password.</p></div>
  <div class="grid grid-2">
    <div class="card">
      <div class="card-head"><h3>Buat paste baru</h3><div class="spacer"></div><span class="badge info">Publik • 12 req/menit</span></div>
      <div class="dropzone" id="paste-drop" style="margin-bottom:14px"><span class="dz-icon">${icon('upload', 'ui-ico')}</span><b>Tarik file ke sini atau klik untuk pilih</b><span class="small muted" id="paste-file-name">Maks 2 MB</span><input type="file" id="paste-file" hidden></div>
      <div class="field"><label class="label" for="paste-filename">Nama file</label><input class="input" id="paste-filename" value="snippet.js" maxlength="120"></div>
      <div class="field"><label class="label" for="paste-language">Bahasa</label><select class="select" id="paste-language"><option value="javascript">JavaScript</option><option value="html">HTML</option><option value="css">CSS</option><option value="python">Python</option><option value="json">JSON</option><option value="text">Teks</option></select></div>
      <div class="field"><label class="label">Pratinjau isi file</label>
        <div class="code-view"><div class="code-view-head"><span id="paste-preview-meta">Belum ada file</span></div><pre class="code"><code id="paste-preview">Pilih file untuk melihat isinya.</code></pre></div>
        <textarea id="paste-content" hidden></textarea>
      </div>
      <div class="grid grid-2">
        <div class="field"><label class="label" for="paste-expiry">Masa berlaku</label><select class="select" id="paste-expiry"><option value="1h">1 jam</option><option value="1d">1 hari</option><option value="7d" selected>7 hari</option><option value="30d">30 hari</option><option value="permanent">Permanen</option></select></div>
        <div class="field"><label class="label" for="paste-password">Password (opsional)</label><input class="input" id="paste-password" type="password" minlength="4" placeholder=" Kosongkan jika publik"></div>
      </div>
      <button class="btn btn-primary btn-block" type="button" id="paste-create">Buat Link Paste</button>
    </div>
    <div class="stack">
      <div class="card card-iridescent">
        <h3 class="card-title">Hasil</h3>
        <p class="card-sub">Link siap dibagikan. QR dibuat otomatis oleh server.</p>
        <div id="paste-result"><div class="empty"><div class="empty-icon">${icon('link', 'ui-ico')}</div>Belum ada paste dibuat.</div></div>
      </div>
      <div class="card">
        <div class="card-head"><h3>Paste terakhir di browser ini</h3><div class="spacer"></div><button class="btn btn-sm" type="button" id="paste-clear">Hapus riwayat</button></div>
        <div id="paste-history"><div class="empty"><div class="empty-icon">${icon('history', 'ui-ico')}</div>Riwayat kosong.</div></div>
      </div>
    </div>
  </div>`
});

pages['paste.html'] = shell({
  page: 'hosting',
  title: 'Lihat Paste',
  description: 'Buka paste yang dibagikan, lengkap dengan highlight, raw link, unduhan, dan QR.',
  scripts: ['/js/pages/paste-view.js'],
  content: `${topbar('<b>NEXUS</b> / <span>Paste</span>', '<a class="btn btn-sm btn-ghost" href="/hosting">Buat paste</a>')}
  <div class="page-head"><span class="kicker">Paste</span><h1 id="paste-title">Memuat paste...</h1><p id="paste-sub">Mengambil metadata dari server.</p></div>
  <div id="paste-view"><div class="card"><div class="skeleton" style="height:22px;width:45%;margin-bottom:12px"></div><div class="skeleton" style="height:14px;width:80%;margin-bottom:8px"></div><div class="skeleton" style="height:14px;width:65%"></div></div></div>
  <div class="card" id="paste-lock" hidden style="margin-top:16px">
    <h3 class="card-title">Paste ini dilindungi password</h3>
    <div class="field"><label class="label" for="paste-unlock-password">Password</label><input class="input" id="paste-unlock-password" type="password" autocomplete="current-password"></div>
    <button class="btn btn-primary" type="button" id="paste-unlock">Buka paste</button>
  </div>`
});

pages['admin/index.html'] = shell({
  page: 'dashboard',
  title: 'Dashboard',
  description: 'Dashboard admin NEXUS CODE HUB dengan statistik nyata dari Redis.',
  scripts: ['/js/pages/dashboard.js'],
  content: `${topbar('<b>NEXUS</b> / <span>Dashboard</span>', '<span class="badge info" id="health-chip">Mengecek status...</span><button class="btn btn-sm" type="button" id="refresh-stats">Refresh</button>')}
  <div class="dash-header">
    <div class="dash-heading"><span class="eyebrow">Overview</span><h1 id="dash-greeting">Dashboard</h1><p id="dash-subtitle">Statistik langsung dari Redis — bukan angka contoh.</p></div>
    <div class="dash-actions">
      <div class="dash-tools">
        <span class="dash-date" id="dash-date">Hari ini</span>
        <a class="btn btn-outline-plus" href="/tools" aria-label="Buka semua tools" title="Buka tools">${icon('plus', 'bi')}</a>
      </div>
      <div class="dash-tools"><a class="btn" href="/admin/logs">Monitoring</a><a class="btn btn-primary" href="/tools">+ Buka Tools</a></div>
    </div>
  </div>

  <div class="section stat-strip" id="stat-grid">
    <div class="card stat"><div class="stat-top"><span class="stat-label">Loading</span><span class="stat-icon"><span class="loading-ring"></span></span></div><div class="stat-value">…</div><div class="stat-foot">Mengambil data Redis</div></div>
    <div class="card stat"><div class="stat-top"><span class="stat-label">Loading</span><span class="stat-icon"><span class="loading-ring"></span></span></div><div class="stat-value">…</div><div class="stat-foot">Mengambil data Redis</div></div>
    <div class="card stat"><div class="stat-top"><span class="stat-label">Loading</span><span class="stat-icon"><span class="loading-ring"></span></span></div><div class="stat-value">…</div><div class="stat-foot">Mengambil data Redis</div></div>
    <div class="card stat"><div class="stat-top"><span class="stat-label">Loading</span><span class="stat-icon"><span class="loading-ring"></span></span></div><div class="stat-value">…</div><div class="stat-foot">Mengambil data Redis</div></div>
  </div>

  <div class="section insights-shell">
    <div class="insights-label">${icon('sparkle', 'bi')}<strong>INSIGHTS</strong></div>
    <div class="insights">
      <div class="insight"><span class="insight-icon blue">${icon('tools', 'bi')}</span><strong>Toolkit siap dipakai</strong><a class="link" href="/tools">Buka tools ${icon('arrowRight', 'ui-ico')}</a></div>
      <div class="insight"><span class="insight-icon cyan">${icon('hosting', 'bi')}</span><strong>Paste hosting dengan expiry &amp; password</strong><a class="link" href="/hosting">Buat paste ${icon('arrowRight', 'ui-ico')}</a></div>
      <div class="insight"><span class="insight-icon indigo">${icon('dashboard', 'bi')}</span><strong>User, lisensi, dan bot dalam satu panel</strong><a class="link" href="/admin/users">Kelola akses ${icon('arrowRight', 'ui-ico')}</a></div>
      <div class="insight"><span class="insight-icon amber">${icon('docs', 'bi')}</span><strong>API v1 untuk Telegram &amp; WhatsApp</strong><a class="link" href="/docs">Baca docs ${icon('arrowRight', 'ui-ico')}</a></div>
    </div>
  </div>

  <div class="section panels">
    <div class="card panel">
      <div class="panel-head"><div><span class="eyebrow">Aktivitas</span><h3 class="card-title mt-8">Request 7 hari terakhir</h3><p class="panel-sub">Data request dan pemakaian tool dari Redis</p></div><div class="panel-tools"><div class="segmented" role="group" aria-label="Seri grafik"><button type="button" class="active" data-series="requests">Request</button><button type="button" data-series="tools">Tool</button></div><span class="badge hot" id="series-total">—</span></div></div>
      <div id="request-chart"><div class="skeleton" style="height:150px"></div></div>
      <div class="chart-legend"><span><i></i>Request API</span><span><i class="dashed"></i>Rata-rata harian</span></div>
    </div>
    <div class="card panel gauge-card">
      <div class="panel-head"><div><span class="eyebrow">Kesehatan</span><h3 class="card-title mt-8">Status Redis</h3></div><a class="link" href="/admin/logs">Detail ${icon('arrowRight', 'ui-ico')}</a></div>
      <div class="gauge-wrap">
        <svg class="gauge-svg" viewBox="0 0 160 100" role="img" aria-label="Kesehatan Redis"><path class="gauge-track" d="M16 86 A64 64 0 0 1 144 86"></path><path class="gauge-value-arc" id="health-arc" d="M16 86 A64 64 0 0 1 144 86" stroke-dasharray="201.1" stroke-dashoffset="201.1"></path></svg>
        <div class="gauge-center"><strong id="health-gauge-value">—</strong><small>redis sehat</small></div>
      </div>
      <div class="gauge-legend"><span><i style="background:#5145d9"></i>Status <b id="health-gauge-text">Mengecek</b></span></div>
    </div>
  </div>

  <div class="section bento">
    <div class="card card-pad span-5">
      <div class="spread"><div><span class="eyebrow">Terbaru</span><h3 class="card-title mt-8">Log terakhir</h3></div><a class="btn btn-sm btn-ghost" href="/admin/logs">Semua log ${icon('arrowRight', 'ui-ico')}</a></div>
      <div class="mini-list mt-16" id="recent-logs"><div class="mini-row"><span class="mi"><span class="mini-ring"></span></span><span><strong>Memuat log…</strong><small>Redis</small></span></div></div>
    </div>
    <div class="card card-pad span-4">
      <div class="spread"><div><span class="eyebrow">Populer</span><h3 class="card-title mt-8">Pemakaian tool</h3></div><a class="btn btn-sm btn-ghost" href="/tools">Tools ${icon('arrowRight', 'ui-ico')}</a></div>
      <div class="mini-list mt-16" id="tool-usage"><div class="mini-row"><span class="mi"><span class="mini-ring"></span></span><span><strong>Memuat…</strong><small>Statistik</small></span></div></div>
    </div>
    <div class="card card-pad challenge-card span-3">
      <div class="challenge-top"><span class="eyebrow">Bot &amp; webhook</span></div>
      <h3 class="card-title mt-8">Status Telegram</h3>
      <p class="challenge-q" id="bot-status">Mengecek konfigurasi bot...</p>
      <div class="row"><span class="badge hot" id="bot-chip">—</span></div>
      <a class="btn btn-primary btn-block mt-16" href="/admin/broadcast">Buka broadcast ${icon('arrowRight', 'ui-ico')}</a>
    </div>
  </div>`
});

pages['users.html'] = shell({
  page: 'users',
  title: 'User',
  description: 'Kelola user, ban/unban, dan role owner/admin/user.',
  scripts: ['/js/pages/users.js'],
  content: `${topbar('<b>NEXUS</b> / <span>User</span>', '<button class="btn btn-primary btn-sm" type="button" id="user-add">+ Tambah user</button>')}
  <div class="page-head"><span class="kicker">Akses</span><h1>Manajemen User</h1><p>Tambah pengguna, ubah role, blokir, atau hapus akun.</p></div>
  <div class="toolbar">
    <input class="input" id="user-q" placeholder="Cari username..." style="max-width:260px" aria-label="Cari user">
    <select class="select" id="user-role" style="max-width:160px" aria-label="Filter role"><option value="">Semua role</option><option value="owner">owner</option><option value="admin">admin</option><option value="user">user</option></select>
    <select class="select" id="user-status" style="max-width:160px" aria-label="Filter status"><option value="">Semua status</option><option value="active">aktif</option><option value="banned">diblokir</option></select>
    <div class="spacer"></div><button class="btn btn-sm" type="button" id="user-refresh">Refresh</button>
  </div>
  <div class="table-wrap"><table class="table"><thead><tr><th>User</th><th>Role</th><th>Status</th><th>Telegram</th><th>Login terakhir</th><th class="right">Aksi</th></tr></thead><tbody id="user-rows"><tr><td colspan="6" class="muted">Memuat...</td></tr></tbody></table></div>`
});

pages['licenses.html'] = shell({
  page: 'licenses',
  title: 'Lisensi',
  description: 'Buat dan kelola API key, masa aktif, kuota harian, dan batas ukuran file.',
  scripts: ['/js/pages/licenses.js'],
  content: `${topbar('<b>NEXUS</b> / <span>Lisensi</span>', '<button class="btn btn-primary btn-sm" type="button" id="license-add">+ Buat API key</button>')}
  <div class="page-head"><span class="kicker">API &amp; Premium</span><h1>Lisensi &amp; API Key</h1><p>API key hanya ditampilkan sekali saat dibuat atau dirotasi. Simpan di tempat aman.</p></div>
  <div class="toolbar">
    <input class="input" id="license-q" placeholder="Cari nama / user..." style="max-width:260px" aria-label="Cari lisensi">
    <select class="select" id="license-status" style="max-width:170px" aria-label="Filter status"><option value="">Semua status</option><option value="active">aktif</option><option value="expired">kedaluwarsa</option><option value="revoked">dicabut</option></select>
    <div class="spacer"></div><button class="btn btn-sm" type="button" id="license-refresh">Refresh</button>
  </div>
  <div class="table-wrap"><table class="table"><thead><tr><th>Nama</th><th>Key</th><th>Plan</th><th>Status</th><th>Kuota hari ini</th><th>Berakhir</th><th class="right">Aksi</th></tr></thead><tbody id="license-rows"><tr><td colspan="7" class="muted">Memuat...</td></tr></tbody></table></div>`
});

pages['broadcast.html'] = shell({
  page: 'broadcast',
  title: 'Broadcast',
  description: 'Broadcast Telegram dengan antrean, riwayat pengiriman, dan pengaturan webhook bot.',
  scripts: ['/js/pages/broadcast.js'],
  content: `${topbar('<b>NEXUS</b> / <span>Broadcast</span>', '<button class="btn btn-sm" type="button" id="broadcast-refresh">Refresh</button>')}
  <div class="page-head"><span class="kicker">Bot &amp; API</span><h1>Broadcast Telegram</h1><p>Pesan masuk antrean agar tidak melewati batas rate Telegram.</p></div>
  <div class="grid grid-2">
    <div class="card">
      <h3 class="card-title">Kirim pesan</h3>
      <div class="field" style="margin-top:14px"><label class="label" for="broadcast-text">Pesan (maks 3900 karakter)</label><textarea class="textarea" id="broadcast-text" rows="7" maxlength="3900" placeholder="Tulis pengumuman..."></textarea></div>
      <label class="checkline"><input type="checkbox" id="broadcast-now" checked> Proses antrean sekarang</label>
      <button class="btn btn-primary btn-block" type="button" id="broadcast-send">Masukkan antrean</button>
      <button class="btn btn-danger btn-sm" type="button" id="broadcast-clear" style="margin-top:10px">Hapus antrean</button>
    </div>
    <div class="stack">
      <div class="stat-grid" style="grid-template-columns:repeat(3,minmax(0,1fr))">
        <div class="card stat-card"><span class="stat-icon teal">${icon('send', 'ui-ico')}</span><div><div class="stat-value" id="bc-sent">—</div><div class="stat-label">Terkirim</div></div></div>
        <div class="card stat-card"><span class="stat-icon yellow">≡</span><div><div class="stat-value" id="bc-queue">—</div><div class="stat-label">Antrean</div></div></div>
        <div class="card stat-card"><span class="stat-icon">${icon('alert', 'ui-ico')}</span><div><div class="stat-value" id="bc-failed">—</div><div class="stat-label">Gagal</div></div></div>
      </div>
      <div class="card">
        <div class="card-head"><h3>Webhook Telegram</h3><div class="spacer"></div><span class="badge" id="tg-status">—</span></div>
        <p class="small muted" id="tg-url">—</p>
        <div class="row-gap"><button class="btn btn-sm btn-primary" type="button" id="tg-set">Set webhook</button><button class="btn btn-sm" type="button" id="tg-delete">Hapus webhook</button><button class="btn btn-sm btn-secondary" type="button" id="tg-test">Kirim tes</button></div>
      </div>
    </div>
  </div>
  <div class="card" style="margin-top:18px"><div class="card-head"><h3>Riwayat broadcast</h3></div><div id="bc-history"></div></div>`
});

pages['logs.html'] = shell({
  page: 'logs',
  title: 'Log & Monitoring',
  description: 'Log request, error berulang, dan alert Telegram admin.',
  scripts: ['/js/pages/logs.js'],
  content: `${topbar('<b>NEXUS</b> / <span>Log</span>', '<button class="btn btn-sm" type="button" id="logs-refresh">Refresh</button><button class="btn btn-danger btn-sm" type="button" id="logs-clear">Hapus log</button>')}
  <div class="page-head"><span class="kicker">Monitoring</span><h1>Log &amp; Alert</h1><p>Error berulang otomatis memicu alert ke Telegram admin.</p></div>
  <div class="toolbar">
    <input class="input" id="logs-q" placeholder="Cari pesan log..." style="max-width:280px" aria-label="Cari log">
    <select class="select" id="logs-level" style="max-width:160px" aria-label="Filter level"><option value="">Semua level</option><option value="error">error</option><option value="warn">warn</option><option value="info">info</option></select>
    <div class="spacer"></div><span class="small muted" id="logs-count">—</span>
  </div>
  <div class="table-wrap"><table class="table"><thead><tr><th>Waktu</th><th>Level</th><th>Event</th><th>Pesan</th><th>Aktor</th><th>Request ID</th></tr></thead><tbody id="logs-rows"><tr><td colspan="6" class="muted">Memuat...</td></tr></tbody></table></div>`
});

pages['docs.html'] = shell({
  page: 'docs',
  title: 'Dokumentasi API',
  description: 'Dokumentasi REST API NEXUS CODE HUB dengan contoh curl, Python, dan Node.js.',
  scripts: ['/js/pages/docs.js'],
  content: `${topbar('<b>NEXUS</b> / <span>Dokumentasi API</span>', '<a class="btn btn-sm btn-ghost" href="/admin/licenses">Buat API key</a>')}
  <div class="page-head"><span class="kicker">REST API v1</span><h1>Dokumentasi API</h1><p>Dokumen ini diambil otomatis dari <code class="mono">GET /api/docs</code>. Semua respons memakai envelope yang konsisten.</p></div>
  <div id="docs-root"><div class="card"><div class="skeleton" style="height:28px;width:40%"></div><div class="skeleton" style="height:14px;margin-top:12px"></div><div class="skeleton" style="height:14px;width:70%;margin-top:8px"></div></div></div>`
});

pages['login.html'] = shell({
  page: 'login',
  title: 'Login Admin',
  description: 'Masuk ke panel admin NEXUS CODE HUB dengan sesi JWT httpOnly.',
  scripts: ['/js/pages/login.js'],
  content: `<div class="auth-wrap auth-gate">
    <div class="auth-card">
      <div class="auth-brand"><div class="auth-mark" aria-hidden="true">${planeMark()}</div><strong>NEXUS CODE HUB</strong><small>secure admin gateway</small></div>
      <h1 class="auth-title">Selamat datang kembali</h1>
      <p class="auth-sub">Masuk untuk mengelola user, lisensi, bot, dan monitoring.</p>
      <form class="auth-form" id="login-form" novalidate>
        <div class="auth-field"><span>Username</span><input id="login-username" name="username" autocomplete="username" maxlength="64" required placeholder="owner"></div>
        <div class="auth-field"><span>Password</span><input id="login-password" name="password" type="password" autocomplete="current-password" maxlength="128" required placeholder="••••••••••"></div>
        <div class="row between"><label class="checkline"><input type="checkbox" id="login-show"> Tampilkan password</label><span class="small">5x salah akan mengunci selama 15 menit</span></div>
        <button class="auth-go" type="submit" id="login-submit">Masuk ke dashboard ${icon('arrowRight', 'ui-ico')}</button>
      </form>
      <p class="auth-alt">Sesi disimpan dalam cookie httpOnly berbasis JWT. Tidak ada password hardcode.</p>
    </div>
  </div>`
});

pages['404.html'] = shell({
  page: '404',
  title: 'Halaman tidak ditemukan',
  description: 'Halaman yang Anda cari tidak tersedia.',
  scripts: [],
  content: `${topbar('<b>NEXUS</b> / <span>404</span>', '<a class="btn btn-sm btn-primary" href="/">Ke beranda</a>')}
  <div class="empty" style="padding:90px 20px">
    <div class="empty-icon" style="font-size:22px;font-weight:800">404</div>
    <h1 style="font-size:34px;color:#171546;letter-spacing:-.04em;margin:0 0 8px">Halaman tidak ditemukan</h1>
    <p>Mungkin tautannya salah, paste sudah kedaluwarsa, atau halaman dipindahkan.</p>
    <div class="hero-cta" style="justify-content:center"><a class="btn btn-primary" href="/">Kembali ke beranda</a><a class="btn btn-secondary" href="/tools">Buka tools</a></div>
  </div>`
});

/* --------------------------------- tulis ---------------------------------- */
fs.mkdirSync(path.join(PUBLIC, 'admin'), { recursive: true });
let total = 0;
for (const [name, html] of Object.entries(pages)) {
  const target = path.join(PUBLIC, name);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, html);
  total++;
}
console.log('Ditulis ' + total + ' halaman HTML ke public/');
