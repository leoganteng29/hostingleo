/* ==========================================================================
   NEXUS CODE HUB — shell.js
   Splash "Mulai Terbang" + sidebar kaca (drawer di HP, rail di desktop).
   ========================================================================== */
(function () {
  'use strict';

  var SPLASH_KEY = 'nexus_splash_seen';
  var reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  function seen() {
    try { return window.localStorage.getItem(SPLASH_KEY) === '1'; } catch (e) { return false; }
  }

  function markSeen() {
    try { window.localStorage.setItem(SPLASH_KEY, '1'); } catch (e) { /* noop */ }
  }

  function splashMarkup() {
    return '<div class="splash" id="splash" role="dialog" aria-modal="true" aria-label="Selamat datang di NEXUS CODE HUB">' +
      '<div class="splash-aurora" aria-hidden="true"><i></i><i></i><i></i></div>' +
      '<div class="splash-sparks" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div>' +
      '<div class="splash-flight" aria-hidden="true">' +
        '<svg viewBox="0 0 560 190" preserveAspectRatio="xMidYMid meet">' +
          '<path class="flight-arc" d="M 8 148 C 120 18, 420 18, 552 132"></path>' +
          '<path class="flight-dots" d="M 8 148 C 120 18, 420 18, 552 132"></path>' +
          '<circle class="flight-tip" cx="552" cy="132" r="3.5"></circle>' +
          '<g class="flight-plane">' +
            '<svg viewBox="0 0 32 32" fill="none">' +
              '<path d="M27.5 4.5 3.8 14.1l9.8 3.6 4.1 10.2 9.8-23.4Z" fill="currentColor"></path>' +
              '<path d="M13.6 17.7 27.5 4.5 17.7 27.9" stroke="#fff" stroke-width="1.3" stroke-linejoin="round" opacity=".72"></path>' +
            '</svg>' +
          '</g>' +
        '</svg>' +
      '</div>' +
      '<div class="splash-inner">' +
        '<span class="splash-kicker">WELCOME TO NEXUS</span>' +
        '<h1 class="splash-logo">NEXUS CODE HUB</h1>' +
        '<p class="splash-sub">Fly smarter, code faster.</p>' +
        '<button class="btn splash-cta" id="splash-launch" type="button">' +
          '<svg class="splash-plane" viewBox="0 0 32 32" fill="none" aria-hidden="true"><path d="M27.5 4.5 3.8 14.1l9.8 3.6 4.1 10.2 9.8-23.4Z" fill="currentColor"/><path d="M13.6 17.7 27.5 4.5 17.7 27.9" stroke="#c4b5fd" stroke-width="1.3" stroke-linejoin="round" opacity=".8"/></svg>' +
          '<span>Mulai Terbang</span><span class="splash-arrow" aria-hidden="true">' + (window.NEXUS && window.NEXUS.icon ? window.NEXUS.icon('arrowRight', 'ui-ico') : '') + '</span>' +
        '</button>' +
        '<span class="splash-hint">Tekan Enter atau tunggu beberapa detik</span>' +
      '</div>' +
    '</div>';
  }

  function initSplash() {
    if (seen() || document.getElementById('splash')) return;
    if (window.location.search.indexOf('skip-splash=1') !== -1) return;
    document.body.insertAdjacentHTML('afterbegin', splashMarkup());
    document.body.classList.add('splash-active');

    var overlay = document.getElementById('splash');
    var timer = null;
    var launched = false;

    function launch() {
      if (launched || !overlay) return;
      launched = true;
      if (timer) window.clearTimeout(timer);
      markSeen();
      overlay.classList.add('splash-leaving');
      overlay.style.pointerEvents = 'none';
      window.setTimeout(function () {
        if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
        document.body.classList.remove('splash-active');
        var main = document.getElementById('main');
        if (main && main.focus) main.focus({ preventScroll: true });
      }, reduced ? 60 : 420);
    }

    var button = document.getElementById('splash-launch');
    if (button) button.addEventListener('click', launch);
    overlay.addEventListener('click', function (event) {
      if (event.target === overlay) launch();
    });
    document.addEventListener('keydown', function onKey(event) {
      if (event.key === 'Enter' && !launched) {
        var tag = document.activeElement ? document.activeElement.tagName : '';
        if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'BUTTON') launch();
      }
      if (event.key === 'Escape') launch();
      if (launched) document.removeEventListener('keydown', onKey);
    });
    if (!reduced) timer = window.setTimeout(launch, 4300);
  }

  var MOBILE = '(max-width: 767px)';
  function isMobile() { return !!(window.matchMedia && window.matchMedia(MOBILE).matches); }
  function railOn() {
    var shell = document.getElementById('app-shell');
    return !!shell && shell.classList.contains('collapsed') && !isMobile();
  }

  /* Drawer mobile: panel kaca melayang + scrim tanpa blur */
  function initDrawer() {
    var button = document.getElementById('menu-btn');
    var close = document.getElementById('sidebar-close');
    var scrim = document.getElementById('sidebar-scrim');
    var sidebar = document.getElementById('sidebar');
    if (!button || !scrim || !sidebar) return;
    var hideTimer = null;

    sidebar.querySelectorAll('.gsb-item').forEach(function (item, i) { item.style.setProperty('--i', String(i)); });

    function open(state) {
      state = !!state;
      if (state === document.body.classList.contains('sidebar-open')) return;
      document.body.classList.toggle('sidebar-open', state);
      sidebar.classList.toggle('open', state);
      button.setAttribute('aria-expanded', String(state));
      window.clearTimeout(hideTimer);
      if (state) {
        scrim.hidden = false;
        window.requestAnimationFrame(function () { window.requestAnimationFrame(function () { scrim.classList.add('show'); }); });
      } else {
        scrim.classList.remove('show');
        hideTimer = window.setTimeout(function () { scrim.hidden = true; }, reduced ? 0 : 360);
      }
    }

    button.addEventListener('click', function () { open(!document.body.classList.contains('sidebar-open')); });
    if (close) close.addEventListener('click', function () { open(false); });
    scrim.addEventListener('click', function () { open(false); });
    sidebar.querySelectorAll('a[href]').forEach(function (link) {
      link.addEventListener('click', function () { if (isMobile()) open(false); });
    });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') open(false);
    });
    window.addEventListener('resize', function () {
      if (!isMobile()) open(false);
    });
  }

  /* Interaksi sidebar: tooltip rail, spotlight hover, tab aktif, expand dari rail */
  function initGlassSidebar() {
    var sidebar = document.getElementById('sidebar');
    if (!sidebar) return;
    var shell = document.getElementById('app-shell');
    var toggle = document.getElementById('sidebar-collapse');

    // tab putih di kanan: ikon + nama halaman aktif
    var page = document.body.getAttribute('data-page') || '';
    var active = page ? sidebar.querySelector('.gsb-item[data-nav="' + page + '"]') : null;
    var tabLabel = document.getElementById('gsb-tab-label');
    var tabIcon = document.getElementById('gsb-tab-ic');
    if (active) {
      active.classList.add('active');
      active.setAttribute('aria-current', 'page');
      var text = active.querySelector('.gsb-label');
      if (tabLabel && text) tabLabel.textContent = text.textContent;
      var ic = active.querySelector('.gsb-ic');
      if (tabIcon && ic) tabIcon.innerHTML = ic.outerHTML;
    } else if (tabIcon) {
      var logo = sidebar.querySelector('.gsb-plane');
      if (logo) tabIcon.appendChild(logo.cloneNode(true));
    }

    // tooltip untuk mode rail
    var tip = document.createElement('div');
    tip.className = 'gsb-tip';
    tip.setAttribute('role', 'tooltip');
    document.body.appendChild(tip);
    function showTip(el) {
      if (!railOn()) return;
      var label = el.getAttribute('data-tip');
      if (!label) return;
      var r = el.getBoundingClientRect();
      tip.textContent = label;
      tip.style.left = (r.right + 14) + 'px';
      tip.style.top = (r.top + r.height / 2) + 'px';
      tip.classList.add('show');
    }
    function hideTip() { tip.classList.remove('show'); }
    sidebar.addEventListener('pointerover', function (event) {
      var el = event.target.closest ? event.target.closest('[data-tip]') : null;
      if (el && event.pointerType !== 'touch') showTip(el); else hideTip();
    });
    sidebar.addEventListener('pointerleave', hideTip);
    sidebar.addEventListener('focusin', function (event) {
      var el = event.target.closest ? event.target.closest('[data-tip]') : null;
      if (el) showTip(el);
    });
    sidebar.addEventListener('focusout', hideTip);
    sidebar.addEventListener('scroll', hideTip, true);

    // spotlight kaca mengikuti pointer
    sidebar.addEventListener('pointermove', function (event) {
      if (event.pointerType === 'touch') return;
      var item = event.target.closest ? event.target.closest('.gsb-item') : null;
      if (!item) return;
      var r = item.getBoundingClientRect();
      item.style.setProperty('--mx', (event.clientX - r.left) + 'px');
      item.style.setProperty('--my', (event.clientY - r.top) + 'px');
    });

    // dari rail: logo & kolom cari membuka sidebar
    function expand(focusSearch) {
      if (!railOn() || !toggle) return false;
      hideTip();
      toggle.click();
      if (focusSearch) {
        window.setTimeout(function () {
          var input = document.getElementById('sidebar-search');
          if (input) { input.focus(); input.select(); }
        }, reduced ? 60 : 420);
      }
      return true;
    }
    var logoLink = document.getElementById('sidebar-logo');
    if (logoLink) logoLink.addEventListener('click', function (event) {
      if (expand(false)) event.preventDefault();
    });
    var searchBox = sidebar.querySelector('.gsb-search');
    if (searchBox) searchBox.addEventListener('click', function (event) {
      if (expand(true)) event.preventDefault();
    });
    window.NEXUS_SIDEBAR = { expand: expand };

    // transisi hanya aktif setelah render pertama (hindari animasi saat memuat state tersimpan)
    window.requestAnimationFrame(function () {
      window.requestAnimationFrame(function () { document.documentElement.classList.add('gsb-ready'); });
    });
    if (shell) shell.removeAttribute('hidden');
  }

  function initQuickSearch() {
    var button = document.getElementById('quick-search');
    var search = document.getElementById('sidebar-search');
    if (!button || !search) return;
    button.addEventListener('click', function () {
      if (isMobile()) {
        if (!document.body.classList.contains('sidebar-open')) {
          var menu = document.getElementById('menu-btn');
          if (menu) menu.click();
        }
        window.setTimeout(function () { search.focus(); }, reduced ? 60 : 380);
        return;
      }
      if (window.NEXUS_SIDEBAR && window.NEXUS_SIDEBAR.expand(true)) return;
      search.focus();
      search.select();
    });
  }

  function initAccent() {
    var root = document.documentElement;
    var accents = ['blue', 'violet', 'cyan'];
    var button = document.getElementById('theme-btn');
    try {
      var saved = window.localStorage.getItem('nexus-accent');
      if (accents.indexOf(saved) >= 0 && saved !== 'blue') root.setAttribute('data-accent', saved);
    } catch (e) { /* noop */ }
    if (!button) return;
    button.addEventListener('click', function () {
      var current = root.getAttribute('data-accent') || 'blue';
      var next = accents[(accents.indexOf(current) + 1) % accents.length];
      if (next === 'blue') root.removeAttribute('data-accent');
      else root.setAttribute('data-accent', next);
      try { window.localStorage.setItem('nexus-accent', next); } catch (e) { /* noop */ }
      button.setAttribute('aria-label', 'Ganti aksen — ' + next);
      button.setAttribute('title', 'Ganti aksen — ' + next);
    });
  }

  function boot() {
    initSplash();
    initDrawer();
    initGlassSidebar();
    initQuickSearch();
    initAccent();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
