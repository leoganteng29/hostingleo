/* ==========================================================================
   NEXUS CODE HUB — app.js
   Inti frontend: helper aman (XSS-safe), fetch envelope, toast/modal, shell
   sidebar (collapse, search, CTRL+K, tab mobile), tilt 3D, reveal, keyboard.
   Script klasik, tidak memakai inline script (CSP ketat).
   ========================================================================== */
(function () {
  'use strict';

  var API_BASE = window.NEXUS_API_BASE || '';
  var CSRF_HEADER = 'x-nexus-csrf';
  var sessionCache = null;

  /* ------------------------------- util dasar ------------------------------ */
  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function apiUrl(path) {
    return API_BASE + (path.charAt(0) === '/' ? path : '/' + path);
  }

  /* Ikon SVG modern — dipakai toast dan halaman dinamis. */
  var ICONS = {
    arrowRight: '<path d="M5 12h14M14 7l5 5-5 5"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7"/>',
    alert: '<path d="M12 4 3 20h18L12 4zM12 10v4M12 17h.01"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    history: '<path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1M3.5 5v4h4M12 7.5V12l3 2"/>',
    send: '<path d="m21 3-9.5 18-2-7.5L3 11.5 21 3zM9.5 13.5 21 3"/>',
    fileText: '<path d="M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h5"/>',
    lock: '<rect x="4.5" y="10" width="15" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
    link: '<path d="M10.5 13.5a4 4 0 0 0 5.7 0l2.3-2.3a4 4 0 0 0-5.7-5.7l-1.3 1.3M13.5 10.5a4 4 0 0 0-5.7 0L5.5 12.8a4 4 0 0 0 5.7 5.7l1.3-1.3"/>',
    list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>'
  };

  function iconSvg(name, cls) {
    var paths = ICONS[name] || ICONS.info;
    return '<svg class="' + (cls || 'ui-ico') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths + '</svg>';
  }

  class ApiError extends Error {
    constructor(status, code, message, details, requestId) {
      super(message || code || 'Permintaan gagal');
      this.name = 'ApiError';
      this.status = status || 0;
      this.code = code || 'UNKNOWN_ERROR';
      this.details = details || null;
      this.requestId = requestId || null;
    }
  }

  async function apiFetch(path, options) {
    var opts = options || {};
    var method = (opts.method || 'GET').toUpperCase();
    var headers = Object.assign({}, opts.headers || {});
    if (method !== 'GET' && method !== 'HEAD' && !headers[CSRF_HEADER] && !headers[CSRF_HEADER.toUpperCase()]) {
      headers[CSRF_HEADER] = '1';
    }
    var body = opts.body;
    if (body !== undefined && body !== null && typeof body !== 'string' && !(body instanceof Blob) && !(body instanceof FormData)) {
      headers['content-type'] = 'application/json';
      body = JSON.stringify(body);
    }
    var response;
    try {
      response = await fetch(apiUrl(path), {
        method: method,
        headers: headers,
        body: method === 'GET' || method === 'HEAD' ? undefined : body,
        credentials: opts.credentials || 'same-origin',
        cache: 'no-store',
        signal: opts.signal
      });
    } catch (e) {
      throw new ApiError(0, 'NETWORK_ERROR', 'Tidak dapat terhubung ke server. Cek koneksi Anda.');
    }
    var json;
    try { json = await response.json(); }
    catch (e) { throw new ApiError(response.status, 'INVALID_RESPONSE', 'Respons server bukan JSON yang valid.'); }
    if (!response.ok || json.ok !== true) {
      var error = json.error || {};
      throw new ApiError(response.status, error.code || 'HTTP_' + response.status,
        error.message || 'Permintaan gagal.', error.details, error.requestId);
    }
    return json.data;
  }

  function apiErrorMessage(error) {
    if (!error) return 'Terjadi kesalahan.';
    var msg = error.message || String(error);
    if (error.details && error.details.retryAfter) msg += ' Coba lagi dalam ' + error.details.retryAfter + ' detik.';
    return msg;
  }

  /* ---------------------------------- toast -------------------------------- */
  function ensureToastContainer() {
    var el = document.getElementById('toast-container');
    if (!el) {
      el = document.createElement('div');
      el.id = 'toast-container';
      el.className = 'toast-container';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      document.body.appendChild(el);
    }
    return el;
  }

  function toast(message, kind, duration) {
    var box = ensureToastContainer();
    var item = document.createElement('div');
    item.className = 'toast ' + (kind || 'info');
    item.setAttribute('role', kind === 'err' ? 'alert' : 'status');
    var icon = document.createElement('span');
    icon.className = 'toast-icon';
    icon.innerHTML = iconSvg(kind === 'ok' ? 'check' : kind === 'err' ? 'alert' : 'info', 'ui-ico');
    var text = document.createElement('span');
    text.textContent = String(message);
    item.appendChild(icon);
    item.appendChild(text);
    box.appendChild(item);
    var life = duration || 4200;
    window.setTimeout(function () {
      item.classList.add('hide');
      window.setTimeout(function () { if (item.parentNode) item.parentNode.removeChild(item); }, 260);
    }, life);
    return item;
  }
  function toastOk(message) { return toast(message, 'ok'); }
  function toastErr(message) { return toast(message, 'err', 6000); }
  function toastInfo(message) { return toast(message, 'info'); }

  /* ---------------------------------- modal -------------------------------- */
  function openModal(opts) {
    var config = opts || {};
    var root = document.getElementById('modal-root');
    if (!root) {
      root = document.createElement('div');
      root.id = 'modal-root';
      document.body.appendChild(root);
    }
    root.innerHTML = '';
    var backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    var modal = document.createElement('div');
    modal.className = 'modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', config.title || 'Dialog');
    var head = document.createElement('div');
    head.className = 'row between';
    var title = document.createElement('h3');
    title.textContent = config.title || '';
    title.style.margin = '0';
    var close = document.createElement('button');
    close.type = 'button';
    close.id = 'modal-close';
    close.className = 'icon-btn';
    close.setAttribute('aria-label', 'Tutup dialog');
    close.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    head.appendChild(title);
    head.appendChild(close);
    var body = document.createElement('div');
    body.id = 'modal-body';
    body.className = 'stack';
    body.style.marginTop = '16px';
    if (typeof config.body === 'string') body.innerHTML = config.body;
    else if (config.body && config.body.nodeType) body.appendChild(config.body);
    modal.appendChild(head);
    modal.appendChild(body);
    if (config.footer) {
      var footer = document.createElement('div');
      footer.className = 'row';
      footer.style.marginTop = '18px';
      footer.style.justifyContent = 'flex-end';
      if (typeof config.footer === 'string') footer.innerHTML = config.footer;
      else if (config.footer.nodeType) footer.appendChild(config.footer);
      modal.appendChild(footer);
    }
    backdrop.appendChild(modal);
    root.appendChild(backdrop);
    function dismiss() {
      document.removeEventListener('keydown', onKey);
      if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
      if (config.onClose) config.onClose();
    }
    function onKey(e) { if (e.key === 'Escape') dismiss(); }
    close.addEventListener('click', dismiss);
    backdrop.addEventListener('click', function (e) { if (e.target === backdrop) dismiss(); });
    document.addEventListener('keydown', onKey);
    close.focus();
    return { element: modal, body: body, close: dismiss };
  }

  /* ------------------------------ clipboard dll ---------------------------- */
  async function copyText(text) {
    var value = String(text == null ? '' : text);
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(value);
        return true;
      }
      var ta = document.createElement('textarea');
      ta.value = value;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (e) {
      return false;
    }
  }

  function downloadText(filename, content, mime) {
    var blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename || 'nexus-output.txt';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }

  function formatBytes(bytes) {
    var n = Number(bytes) || 0;
    if (n < 1024) return n + ' B';
    var units = ['KB', 'MB', 'GB', 'TB'];
    var i = -1;
    do { n /= 1024; i++; } while (n >= 1024 && i < units.length - 1);
    return n.toFixed(n >= 100 ? 0 : 1) + ' ' + units[i];
  }

  function formatDate(value) {
    if (!value) return '—';
    var d = value instanceof Date ? value : new Date(value);
    if (isNaN(d.getTime())) return '—';
    return new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(d);
  }

  function timeAgo(value) {
    if (!value) return '—';
    var d = new Date(value);
    if (isNaN(d.getTime())) return '—';
    var s = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));
    if (s < 60) return s + ' dtk lalu';
    if (s < 3600) return Math.floor(s / 60) + ' mnt lalu';
    if (s < 86400) return Math.floor(s / 3600) + ' jam lalu';
    return Math.floor(s / 86400) + ' hari lalu';
  }

  /* --------------------------- syntax highlighter -------------------------- */
  var TOKEN_RE = /((\/\*[\s\S]*?\*\/|\/\/[^\n]*|#[^\n]*)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)|(\b\d[\d_.]*\b)|(\b(?:const|let|var|function|return|if|else|for|while|class|new|import|from|export|default|async|await|try|catch|throw|def|print|lambda|None|True|False|true|false|null|undefined|this|self|in|of|not|and|or)\b)|([A-Za-z_$][\w$]*)(?=\s*\())/g;

  function highlight(code, lang) {
    var source = String(code == null ? '' : code);
    var language = String(lang || 'javascript').toLowerCase();
    if (language === 'json') {
      var escapedJson = escapeHtml(source);
      var keyed = escapedJson.replace(/("(?:[^"\\]|\\.)*")(\s*:)/g, '<span class="tok-k">$1</span>$2');
      return keyed.replace(/("(?:[^"\\]|\\.)*")/g, '<span class="tok-s">$1</span>')
        .replace(/\b(-?\d+(?:\.\d+)?)\b/g, '<span class="tok-n">$1</span>');
    }
    if (language === 'html' || language === 'xml') {
      var esc = escapeHtml(source);
      var out = '';
      var re = /(&lt;!--[\s\S]*?--&gt;|&lt;\/?)([\w:-]+)?([^&]*?)(\/?&gt;)/g;
      var last = 0;
      var m;
      while ((m = re.exec(esc)) !== null) {
        out += esc.slice(last, m.index);
        if (/^&lt;!--/.test(m[1])) {
          out += '<span class="tok-c">' + m[0] + '</span>';
        } else {
          var attrs = m[3].replace(/([\w:-]+)(=)("[^"]*")/g, '<span class="tok-o">$1</span>$2<span class="tok-s">$3</span>');
          out += '<span class="tok-p">' + m[1] + '</span>' +
            (m[2] ? '<span class="tok-k">' + m[2] + '</span>' : '') + attrs +
            (m[4] ? '<span class="tok-p">' + m[4] + '</span>' : '');
        }
        last = m.index + m[0].length;
      }
      return out + esc.slice(last);
    }
    if (language === 'css') {
      return escapeHtml(source)
        .replace(/(\/\*[\s\S]*?\*\/)/g, '<span class="tok-c">$1</span>')
        .replace(/([\w-]+)(\s*:\s*)([^;{}]+)/g, '<span class="tok-o">$1</span>$2<span class="tok-n">$3</span>')
        .replace(/(#[0-9a-fA-F]{3,8}|\b\d+(?:px|rem|em|%)?\b)/g, '<span class="tok-n">$1</span>');
    }
    TOKEN_RE.lastIndex = 0;
    var result = '';
    var cursor = 0;
    var match;
    while ((match = TOKEN_RE.exec(source)) !== null) {
      if (match.index > cursor) result += escapeHtml(source.slice(cursor, match.index));
      var cls = match[2] ? 'tok-c' : match[3] ? 'tok-s' : match[4] ? 'tok-n' : match[5] ? 'tok-k' : match[6] ? 'tok-f' : '';
      var token = escapeHtml(match[0]);
      result += cls ? '<span class="' + cls + '">' + token + '</span>' : token;
      cursor = match.index + match[0].length;
      if (match[0].length === 0) TOKEN_RE.lastIndex += 1;
    }
    return result + escapeHtml(source.slice(cursor));
  }

  function highlightLines(code, lang) {
    var lines = String(code == null ? '' : code).replace(/\r\n?/g, '\n').split('\n');
    if (!lines.length) lines = [''];
    var escaped = lines.map(function (line) { return highlight(line, lang); });
    return escaped.map(function (line, i) {
      return '<tr class="line"><td class="ln">' + (i + 1) + '</td><td>' + line + '</td></tr>';
    }).join('');
  }

  /* ------------------------------- editor UI ------------------------------- */
  function setEditorValue(id, value) {
    var el = typeof id === 'string' ? document.getElementById(id) : id;
    if (!el) return;
    el.value = String(value == null ? '' : value);
    syncGutter(el);
  }

  function syncGutter(input) {
    var el = typeof input === 'string' ? document.getElementById(input) : input;
    if (!el) return;
    var body = el.closest ? el.closest('.editor-body') : null;
    var gutter = body ? body.querySelector('.editor-gutter') : null;
    if (!gutter) return;
    var count = String(el.value || '').split('\n').length;
    var lines = [];
    for (var i = 1; i <= count; i++) lines.push(i);
    gutter.textContent = lines.join('\n');
  }

  /* --------------------------------- sesi ---------------------------------- */
  async function getSession(force) {
    if (sessionCache && !force) return sessionCache;
    try {
      var data = await apiFetch('/api/auth/session');
      sessionCache = data;
      return data;
    } catch (e) {
      sessionCache = null;
      return null;
    }
  }

  async function logout() {
    try { await apiFetch('/api/auth/logout', { method: 'POST' }); }
    catch (e) { /* cookie tetap akan dihapus bila sesi sudah invalid */ }
    sessionCache = null;
    window.location.assign('/login');
  }

  /* -------------------------- shell / sidebar UI ---------------------------- */
  function initShell() {
    var shell = document.querySelector('.app-shell');
    if (!shell) return;

    var collapse = document.getElementById('sidebar-collapse');
    if (collapse) {
      collapse.addEventListener('click', function () {
        shell.classList.toggle('collapsed');
        var isCollapsed = shell.classList.contains('collapsed');
        collapse.setAttribute('aria-expanded', String(!isCollapsed));
        collapse.setAttribute('aria-label', isCollapsed ? 'Buka sidebar' : 'Ciutkan sidebar');
        try { localStorage.setItem('nexus-sidebar-collapsed', isCollapsed ? '1' : '0'); } catch (e) { /* noop */ }
        window.setTimeout(function () { if (window.ScrollTrigger) window.ScrollTrigger.refresh(); }, 320);
      });
      try {
        var savedRail = localStorage.getItem('nexus-sidebar-collapsed');
        var tablet = window.innerWidth >= 768 && window.innerWidth < 1024;
        if (savedRail === '1' || (savedRail === null && tablet)) {
          shell.classList.add('collapsed');
          collapse.setAttribute('aria-expanded', 'false');
          collapse.setAttribute('aria-label', 'Buka sidebar');
        }
      } catch (e) { /* noop */ }
    }

    var search = document.getElementById('sidebar-search');
    if (search) {
      search.addEventListener('input', function () {
        var q = search.value.trim().toLowerCase();
        var items = document.querySelectorAll('.gsb-item');
        items.forEach(function (item) {
          var label = (item.querySelector('.gsb-label') || item).textContent.toLowerCase();
          item.style.display = !q || label.indexOf(q) !== -1 ? '' : 'none';
        });
      });
      document.addEventListener('keydown', function (e) {
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
          e.preventDefault();
          if (window.NEXUS_SIDEBAR && window.NEXUS_SIDEBAR.expand(true)) return;
          search.focus();
          search.select();
        }
        if (e.key === 'Escape' && document.activeElement === search) {
          search.value = '';
          search.dispatchEvent(new Event('input'));
          search.blur();
        }
      });
    }

    var addBtn = document.getElementById('section-add');
    if (addBtn) {
      addBtn.addEventListener('click', function () {
        openModal({
          title: 'Tambah pintasan',
          body: '<div class="field"><label class="label" for="shortcut-name">Nama</label><input class="input" id="shortcut-name" placeholder="Misal: Monitoring" maxlength="32"></div>' +
                '<div class="field"><label class="label" for="shortcut-url">URL</label><input class="input" id="shortcut-url" placeholder="/tools" maxlength="120"></div>' +
                '<p class="hint">Pintasan disimpan lokal di browser ini.</p>',
          footer: '<button type="button" class="btn btn-sm" id="shortcut-cancel">Batal</button><button type="button" class="btn btn-primary btn-sm" id="shortcut-save">Simpan</button>',
          onClose: null
        });
        var cancel = document.getElementById('shortcut-cancel');
        var save = document.getElementById('shortcut-save');
        if (cancel) cancel.addEventListener('click', function () { var b = document.getElementById('modal-close'); if (b) b.click(); });
        if (save) save.addEventListener('click', function () {
          var name = (document.getElementById('shortcut-name') || {}).value || '';
          var url = (document.getElementById('shortcut-url') || {}).value || '';
          if (!name.trim() || !/^\/[a-zA-Z0-9/_?=&-]*$/.test(url.trim())) {
            toastErr('Nama wajib diisi dan URL harus berupa path relatif (/...).');
            return;
          }
          var group = document.getElementById('custom-nav-group');
          if (group) {
            var a = document.createElement('a');
            a.className = 'gsb-item';
            a.href = url.trim();
            a.innerHTML = '<span class="gsb-ic"><span class="gsb-dot" style="--dot:#ff8fc7"></span></span><span class="gsb-label"></span>';
            a.querySelector('.gsb-label').textContent = name.trim().slice(0, 32);
            a.setAttribute('data-tip', name.trim().slice(0, 32));
            group.appendChild(a);
          }
          var b = document.getElementById('modal-close');
          if (b) b.click();
          toastOk('Pintasan ditambahkan.');
        });
      });
    }

    var page = document.body.getAttribute('data-page') || '';
    document.querySelectorAll('.gsb-item[data-nav]').forEach(function (item) {
      if (item.getAttribute('data-nav') === page) {
        item.classList.add('active');
        item.setAttribute('aria-current', 'page');
      }
    });

    document.querySelectorAll('[data-tilt]').forEach(function (card) {
      card.addEventListener('pointermove', function (e) {
        if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        var rect = card.getBoundingClientRect();
        var x = (e.clientX - rect.left) / rect.width - .5;
        var y = (e.clientY - rect.top) / rect.height - .5;
        card.style.transform = 'perspective(900px) rotateX(' + (-y * 5).toFixed(2) + 'deg) rotateY(' + (x * 5).toFixed(2) + 'deg)';
      });
      card.addEventListener('pointerleave', function () { card.style.transform = ''; });
    });

    document.querySelectorAll('.tabs, .pill-tabs').forEach(function (group) {
      group.addEventListener('click', function (e) {
        var button = e.target.closest('button');
        if (!button || !group.contains(button)) return;
        group.querySelectorAll('button').forEach(function (b) {
          b.classList.toggle('active', b === button);
          b.setAttribute('aria-selected', String(b === button));
        });
        var panels = group.parentElement ? group.parentElement.querySelectorAll('[data-tab-panel]') : [];
        panels.forEach(function (panel) {
          panel.hidden = panel.getAttribute('data-tab-panel') !== button.getAttribute('data-tab');
        });
        var action = button.getAttribute('data-action');
        if (action && typeof window.NEXUS_PAGES !== 'undefined' && window.NEXUS_PAGES[action]) {
          window.NEXUS_PAGES[action]();
        }
      });
    });

    document.addEventListener('click', async function (e) {
      var button = e.target.closest && e.target.closest('[data-copy]');
      if (!button) return;
      var target = document.getElementById(button.getAttribute('data-copy'));
      var value = target ? (target.value !== undefined ? target.value : target.textContent) : button.getAttribute('data-copy-text') || '';
      var ok = await copyText(value);
      toast(ok ? 'Disalin ke clipboard.' : 'Gagal menyalin. Pilih teks lalu salin manual.', ok ? 'ok' : 'err');
    });

    document.querySelectorAll('[data-pro-upgrade]').forEach(function (upgrade) { upgrade.addEventListener('click', function () {
      openModal({
        title: 'Upgrade ke Pro',
        body: '<p class="card-sub">Paket Pro menaikkan kuota harian, batas file, dan prioritas antrean bot. Buat lisensi berbayar dari panel Lisensi setelah pembayaran dikonfigurasi.</p>',
        footer: '<a class="btn btn-primary btn-sm" href="/admin/licenses">Buka Lisensi</a>'
      });
    }); });

    var profileMenu = document.getElementById('profile-menu');
    if (profileMenu) profileMenu.addEventListener('click', function () {
      var body = document.createElement('div');
      body.textContent = 'Keluar dari panel admin?';
      var footer = document.createElement('div');
      var cancel = document.createElement('button');
      cancel.type = 'button'; cancel.className = 'btn btn-sm'; cancel.textContent = 'Batal';
      var confirm = document.createElement('button');
      confirm.type = 'button'; confirm.className = 'btn btn-danger btn-sm'; confirm.textContent = 'Keluar';
      footer.appendChild(cancel); footer.appendChild(confirm);
      var modal = openModal({ title: 'Keluar', body: body, footer: footer });
      cancel.addEventListener('click', modal.close);
      confirm.addEventListener('click', logout);
    });

    document.querySelectorAll('.editor-input').forEach(function (el) { syncGutter(el); });
  }

  function boot() {
    initShell();
    document.querySelectorAll('[data-reveal]').forEach(function (el) {
      if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        el.style.opacity = '1';
        el.style.transform = 'none';
      }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.NEXUS = {
    apiFetch: apiFetch,
    apiUrl: apiUrl,
    ApiError: ApiError,
    apiErrorMessage: apiErrorMessage,
    escapeHtml: escapeHtml,
    icon: iconSvg,
    toast: toast,
    toastOk: toastOk,
    toastErr: toastErr,
    toastInfo: toastInfo,
    openModal: openModal,
    copyText: copyText,
    downloadText: downloadText,
    formatBytes: formatBytes,
    formatDate: formatDate,
    timeAgo: timeAgo,
    highlight: highlight,
    highlightLines: highlightLines,
    setEditorValue: setEditorValue,
    syncGutter: syncGutter,
    getSession: getSession,
    logout: logout,
    initTabs: function () { /* tabs sudah di-bind di initShell */ },
    api: { fetch: apiFetch, error: ApiError }
  };
  window.NEXUS_PAGES = window.NEXUS_PAGES || {};
})();
