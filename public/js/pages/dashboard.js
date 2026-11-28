/* ==========================================================================
   NEXUS CODE HUB — dashboard.js
   Statistik nyata dari Redis (/api/admin/stats) + health + status bot.
   Tampilan mengikuti pola dashboard glass: KPI, insights, chart, gauge, bento.
   ========================================================================== */
(function () {
  'use strict';
  var N = window.NEXUS;
  if (!N) return;
  var $ = function (id) { return document.getElementById(id); };
  var lastData = null;
  var lastHealth = null;

  var PATHS = {
    arrowUp: '<path d="M12 19V5M6 11l6-6 6 6"/>',
    arrowDown: '<path d="M12 5v14M6 13l6 6 6-6"/>',
    flat: '<path d="M5 12h14"/>',
    users: '<path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 21a8 8 0 0 1 16 0"/>',
    requests: '<path d="M4 17l5-5 3 3 7-8M15 7h4v4"/>',
    paste: '<path d="M6 3h9l4 4v14H6zM14 3v5h5M9 13h6M9 17h4"/>',
    license: '<path d="M4 5h16v14H4zM8 9h8M8 13h5M8 16h3"/>',
    star: '<path d="m12 3.7 2.6 5.4 5.9.8-4.3 4.2 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.2 5.9-.8L12 3.7Z"/>',
    target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'
  };

  function icon(name) {
    return '<svg class="app-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (PATHS[name] || PATHS.flat) + '</svg>';
  }

  function esc(value) { return N.escapeHtml(String(value == null ? '' : value)); }

  async function guard() {
    var session = await N.getSession(true);
    if (!session) { window.location.replace('/login?next=' + encodeURIComponent(window.location.pathname)); return false; }
    var name = document.getElementById('profile-name');
    if (name && session.user) name.textContent = session.user.username || 'Admin';
    return true;
  }

  function setHeading() {
    var hour = new Date().getHours();
    var greet = hour < 11 ? 'Selamat pagi' : hour < 15 ? 'Selamat siang' : hour < 18 ? 'Selamat sore' : 'Selamat malam';
    var title = $('dash-greeting');
    if (title) title.textContent = greet + ', Admin';
    var date = $('dash-date');
    if (date) {
      try {
        date.textContent = new Intl.DateTimeFormat('id-ID', { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date()).replace('.', '');
      } catch (e) { date.textContent = 'Hari ini'; }
    }
  }

  function values(series) {
    return (series || []).map(function (point) { return Number(point && point.requests) || 0; });
  }

  function sparkline(points) {
    var list = points && points.length ? points : [0, 0];
    var max = Math.max.apply(null, list.concat([1]));
    var coords = list.map(function (value, i) {
      var x = list.length === 1 ? 0 : (i / (list.length - 1)) * 100;
      var y = 28 - (value / max) * 24;
      return x.toFixed(1) + ',' + y.toFixed(1);
    });
    var line = 'M' + coords.join(' L');
    var area = line + ' L100,28 L0,28 Z';
    return '<svg class="spark" viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true">' +
      '<path class="spark-area" d="' + area + '"/><path class="spark-line" d="' + line + '"/></svg>';
  }

  function trendBadge(points) {
    var list = values(points);
    if (list.length < 2) return '<span class="stat-badge flat">' + icon('flat') + ' stabil</span>';
    var now = list[list.length - 1];
    var before = list[list.length - 2];
    if (now > before) return '<span class="stat-badge">' + icon('arrowUp') + ' naik</span>';
    if (now < before) return '<span class="stat-badge down">' + icon('arrowDown') + ' turun</span>';
    return '<span class="stat-badge flat">' + icon('flat') + ' stabil</span>';
  }

  function statCard(label, value, foot, points, glyph) {
    return '<div class="card stat">' +
      '<div class="stat-top"><span class="stat-label">' + esc(label) + '</span><span class="stat-icon">' + icon(glyph) + '</span></div>' +
      '<div class="stat-value">' + esc(value) + '</div>' +
      '<div class="stat-foot">' + esc(foot) + '</div>' +
      '<div class="stat-bottom">' + sparkline(points) + trendBadge(points) + '</div>' +
      '</div>';
  }

  function lineChart(series, toolUsage, mode) {
    var source = mode === 'tools' && toolUsage && toolUsage.length
      ? toolUsage.map(function (item) { return { label: item.tool, value: Number(item.count) || 0 }; })
      : (series || []).map(function (point) { return { label: String(point.date || '').slice(5), value: Number(point.requests) || 0 }; });
    if (!source.length) source = [{ label: '—', value: 0 }];

    var max = Math.max.apply(null, source.map(function (p) { return p.value; }).concat([1]));
    var avg = source.reduce(function (a, b) { return a + b.value; }, 0) / source.length;
    var W = 700, H = 210, left = 34, right = 14, top = 18, bottom = 34;
    var innerW = W - left - right, innerH = H - top - bottom;
    var step = source.length > 1 ? innerW / (source.length - 1) : 0;
    var points = source.map(function (p, i) {
      return { x: left + (source.length === 1 ? innerW / 2 : i * step), y: top + innerH - (p.value / max) * innerH, label: p.label, value: p.value };
    });
    var line = points.map(function (p, i) { return (i ? 'L' : 'M') + p.x.toFixed(1) + ' ' + p.y.toFixed(1); }).join(' ');
    var area = line + ' L' + points[points.length - 1].x.toFixed(1) + ' ' + (top + innerH) + ' L' + points[0].x.toFixed(1) + ' ' + (top + innerH) + ' Z';
    var avgY = top + innerH - (avg / max) * innerH;
    var end = points[points.length - 1];
    var grid = [0, 1, 2, 3].map(function (i) {
      var y = top + (innerH / 3) * i;
      return '<line x1="' + left + '" y1="' + y.toFixed(1) + '" x2="' + (W - right) + '" y2="' + y.toFixed(1) + '"/>';
    }).join('');

    return '<svg class="chart-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Grafik aktivitas tujuh hari terakhir">' +
      '<defs><linearGradient id="chartFill" x1="0" y1="0" x2="0" y2="1"><stop class="chart-stop-a" offset="0%"/><stop class="chart-stop-b" offset="100%"/></linearGradient></defs>' +
      '<g class="chart-grid">' + grid + '</g>' +
      '<line class="chart-target" x1="' + left + '" y1="' + avgY.toFixed(1) + '" x2="' + (W - right) + '" y2="' + avgY.toFixed(1) + '"/>' +
      '<path class="chart-area" d="' + area + '"/><path class="chart-line" d="' + line + '"/>' +
      '<circle class="chart-end" cx="' + end.x.toFixed(1) + '" cy="' + end.y.toFixed(1) + '" r="4"/>' +
      points.map(function (p) {
        return '<text class="chart-axis" x="' + p.x.toFixed(1) + '" y="' + (H - 10) + '" text-anchor="middle">' + esc(p.label.slice(0, 6)) + '</text>';
      }).join('') +
      '</svg>';
  }

  function renderChart(data, mode) {
    var box = $('request-chart');
    if (!box) return;
    var series = data.requestSeries || [];
    var usage = data.toolUsage || [];
    box.innerHTML = lineChart(series, usage, mode);
    var total = mode === 'tools'
      ? usage.reduce(function (a, b) { return a + (Number(b.count) || 0); }, 0)
      : values(series).reduce(function (a, b) { return a + b; }, 0);
    var chip = $('series-total');
    if (chip) chip.textContent = total + (mode === 'tools' ? ' pemakaian tool' : ' request / 7 hari');
  }

  function renderBot(bot) {
    var box = $('bot-status');
    var chip = $('bot-chip');
    if (!bot) {
      if (box) box.textContent = 'Status bot tidak tersedia.';
      if (chip) chip.textContent = '—';
      return;
    }
    var label = bot.online ? 'Bot online · ' + (bot.username || 'terhubung') : bot.configured ? 'Terhubung · ' + (bot.username || 'bot terkonfigurasi') : 'Belum dikonfigurasi';
    if (box) box.textContent = label + (bot.pendingUpdates != null ? ' · ' + bot.pendingUpdates + ' update tertunda' : '') + (bot.lastError ? ' · error: ' + bot.lastError : '');
    if (chip) {
      chip.textContent = bot.online ? 'Online' : bot.configured ? 'Terhubung' : 'Belum dikonfigurasi';
      chip.className = 'badge ' + (bot.online ? 'new' : bot.configured ? 'hot' : '');
    }
  }

  function renderUsage(items) {
    var box = $('tool-usage');
    if (!box) return;
    if (!items || !items.length) { box.innerHTML = '<div class="empty"><div class="empty-icon">' + icon('target') + '</div><strong>Belum ada pemakaian tool.</strong></div>'; return; }
    var max = Math.max.apply(null, items.map(function (item) { return Number(item.count) || 0; }).concat([1]));
    box.innerHTML = items.slice(0, 6).map(function (item) {
      var pct = Math.max(3, Math.round(((Number(item.count) || 0) / max) * 100));
      return '<div class="mini-row"><span class="mi">' + esc(String(item.tool || '?').slice(0, 2).toUpperCase()) + '</span>' +
        '<span><strong>' + esc(item.tool) + '</strong><small>' + esc(item.count) + ' pemakaian</small></span>' +
        '<span class="mini-bar"><i style="width:' + pct + '%"></i></span></div>';
    }).join('');
  }

  function renderLogs(logs) {
    var box = $('recent-logs');
    if (!box) return;
    if (!logs || !logs.length) { box.innerHTML = '<div class="empty"><div class="empty-icon">' + icon('clock') + '</div><strong>Belum ada log.</strong></div>'; return; }
    box.innerHTML = logs.slice(0, 6).map(function (log) {
      var level = String(log.level || 'info');
      return '<div class="mini-row"><span class="mi">' + esc(level.slice(0, 1).toUpperCase()) + '</span>' +
        '<span><strong>' + esc(log.message || log.event) + '</strong><small>' + esc(level) + '</small></span>' +
        '<time>' + esc(N.timeAgo ? N.timeAgo(log.createdAt) : '') + '</time></div>';
    }).join('');
  }

  function renderHealth(health) {
    var chip = $('health-chip');
    if (!chip) return;
    var ok = !!(health && health.services && health.services.redis && health.services.redis.ok);
    chip.textContent = 'Redis ' + (ok ? 'OK' : 'DOWN');
    chip.className = 'badge ' + (ok ? 'new' : 'hot');
    var arc = $('health-arc');
    var length = Math.PI * 64;
    if (arc) arc.setAttribute('stroke-dashoffset', String((ok ? 0 : 1) * length));
    var value = $('health-gauge-value');
    if (value) value.textContent = ok ? '100%' : '0%';
    var text = $('health-gauge-text');
    if (text) text.textContent = ok ? 'OK' : 'Periksa env UPSTASH_REDIS_REST_URL';
  }

  async function load() {
    try {
      var data = await N.apiFetch('/api/admin/stats');
      lastData = data;
      var series = data.requestSeries || [];
      $('stat-grid').innerHTML =
        statCard('Total user', data.users, 'akun terdaftar', series, 'users') +
        statCard('Request hari ini', data.requestsToday, 'semua endpoint', series, 'requests') +
        statCard('Paste aktif', data.activePastes, 'belum kedaluwarsa', series, 'paste') +
        statCard('Lisensi aktif', data.licenses, 'API key valid', series, 'license');
      renderChart(data, 'requests');
      renderBot(data.bot);
      renderUsage(data.toolUsage || []);
      renderLogs(data.recentLogs || []);
    } catch (e) {
      N.toastErr(N.apiErrorMessage(e));
    }
    try {
      lastHealth = await N.apiFetch('/api/health');
      renderHealth(lastHealth);
    } catch (e) { /* health opsional */ }
  }

  function boot() {
    setHeading();
    guard().then(function (ok) {
      if (!ok) return;
      load();
      var refresh = $('refresh-stats');
      if (refresh) refresh.addEventListener('click', load);
      var chart = $('request-chart');
      if (chart) {
        chart.addEventListener('click', function (event) {
          var button = event.target.closest ? event.target.closest('[data-series]') : null;
          if (!button || !lastData) return;
          var group = button.parentElement;
          if (group) group.querySelectorAll('[data-series]').forEach(function (b) { b.classList.toggle('active', b === button); });
          renderChart(lastData, button.getAttribute('data-series'));
        });
      }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
