/* ==========================================================================
   NEXUS CODE HUB — docs.js
   Halaman dokumentasi otomatis dari GET /api/docs + contoh curl/Python/Node.
   ========================================================================== */
(function () {
  'use strict';
  var N = window.NEXUS;
  if (!N) return;
  var root = document.getElementById('docs-root');
  if (!root) return;

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function codeBlock(text) {
    var pre = el('pre', 'api-block');
    var code = el('code', '', text);
    var btn = el('button', 'btn btn-sm copy-btn', 'Copy');
    btn.type = 'button';
    btn.addEventListener('click', async function () {
      var ok = await N.copyText(text);
      N.toast(ok ? 'Contoh disalin.' : 'Gagal menyalin.', ok ? 'ok' : 'err');
    });
    pre.appendChild(code);
    pre.appendChild(btn);
    return pre;
  }

  function renderEndpoint(endpoint, index) {
    var card = el('article', 'card');
    card.id = endpoint.id || ('endpoint-' + index);
    var head = el('div', 'card-head');
    head.appendChild(el('span', 'badge ' + (endpoint.method === 'POST' ? 'info' : 'ok'), endpoint.method));
    head.appendChild(el('h3', '', endpoint.name || endpoint.id));
    var spacer = el('div', 'spacer');
    head.appendChild(spacer);
    head.appendChild(el('span', 'badge', endpoint.auth || 'public'));
    card.appendChild(head);
    card.appendChild(el('code', 'mono small muted', endpoint.path));
    if (endpoint.summary) card.appendChild(el('p', 'card-sub', endpoint.summary));

    if (endpoint.body && endpoint.body.length) {
      var wrap = el('div', 'table-wrap');
      wrap.style.marginTop = '14px';
      var table = el('table', 'table');
      var thead = el('thead');
      var tr = el('tr');
      ['Field', 'Tipe', 'Wajib', 'Deskripsi'].forEach(function (h) { tr.appendChild(el('th', '', h)); });
      thead.appendChild(tr); table.appendChild(thead);
      var tbody = el('tbody');
      endpoint.body.forEach(function (field) {
        var row = el('tr');
        row.appendChild(el('td', 'mono', field.name));
        row.appendChild(el('td', '', field.type));
        row.appendChild(el('td', '', field.required ? 'ya' : 'tidak'));
        row.appendChild(el('td', '', field.description));
        tbody.appendChild(row);
      });
      table.appendChild(tbody); wrap.appendChild(table); card.appendChild(wrap);
    }

    var tabs = el('div', 'pill-tabs');
    tabs.style.marginTop = '16px';
    var panels = el('div', 'stack');
    var examples = endpoint.examples || {};
    var kinds = [
      ['curl', examples.curl],
      ['python', examples.python],
      ['node', examples.node]
    ].filter(function (item) { return !!item[1]; });
    if (!kinds.length && endpoint.requestExample) kinds = [['request', endpoint.requestExample]];
    var panelNodes = {};
    kinds.forEach(function (item, i) {
      var btn = el('button', i === 0 ? 'active' : '', item[0]);
      btn.type = 'button';
      btn.addEventListener('click', function () {
        tabs.querySelectorAll('button').forEach(function (b) { b.classList.toggle('active', b === btn); });
        Object.keys(panelNodes).forEach(function (k) { panelNodes[k].hidden = k !== item[0]; });
      });
      tabs.appendChild(btn);
      var panel = codeBlock(item[1]);
      panelNodes[item[0]] = panel;
      if (i > 0) panel.hidden = true;
      panels.appendChild(panel);
    });
    card.appendChild(tabs);
    card.appendChild(panels);
    if (endpoint.responseExample) {
      card.appendChild(el('h4', 'card-title', 'Contoh respons'));
      card.appendChild(codeBlock(typeof endpoint.responseExample === 'string' ? endpoint.responseExample : JSON.stringify(endpoint.responseExample, null, 2)));
    }
    return card;
  }

  function render(docs) {
    root.innerHTML = '';
    var nav = el('nav', 'docs-nav');
    var main = el('div', 'stack');
    var layout = el('div', 'docs-layout');

    var intro = el('div', 'card card-iridescent');
    intro.appendChild(el('h3', 'card-title', docs.title + ' ' + docs.version));
    intro.appendChild(el('p', 'card-sub', 'Base URL: ' + docs.baseUrl + ' • Kirim header ' + docs.auth.header + ' untuk endpoint v1.'));
    intro.appendChild(codeBlock('curl ' + docs.baseUrl + '/api/health'));
    layout.appendChild(main);
    main.appendChild(intro);

    var sections = [
      ['Autentikasi', JSON.stringify(docs.auth, null, 2)],
      ['Format respons', JSON.stringify(docs.responseFormat, null, 2)],
      ['Rate limit', (docs.rateLimits || []).join('\n')],
      ['Batas ukuran', JSON.stringify(docs.limits, null, 2)],
      ['Kode error', JSON.stringify(docs.errors || [], null, 2)]
    ];
    sections.forEach(function (section) {
      var card = el('div', 'card');
      card.appendChild(el('h3', 'card-title', section[0]));
      card.appendChild(codeBlock(section[1]));
      main.appendChild(card);
    });

    var linkIntro = el('a', '', 'Endpoint');
    linkIntro.href = '#endpoint';
    nav.appendChild(linkIntro);
    (docs.endpoints || []).forEach(function (ep, i) {
      var link = el('a', '', ep.name || ep.id);
      link.href = '#' + (ep.id || ('endpoint-' + i));
      nav.appendChild(link);
      var card = renderEndpoint(ep, i);
      if (i === 0) card.id = 'endpoint';
      main.appendChild(card);
    });
    layout.insertBefore(nav, main);
    root.appendChild(layout);
  }

  async function boot() {
    try {
      var docs = await N.apiFetch('/api/docs');
      render(docs);
    } catch (e) {
      root.innerHTML = '';
      var card = el('div', 'card');
      card.appendChild(el('h3', 'card-title', 'Dokumentasi tidak dapat dimuat'));
      card.appendChild(el('p', 'card-sub', N.apiErrorMessage(e)));
      root.appendChild(card);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
