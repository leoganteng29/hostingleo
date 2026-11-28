/* ==========================================================================
   NEXUS CODE HUB — landing.js
   Animasi memakai vendor LOKAL: gsap.min.js, ScrollTrigger.min.js,
   SplitText.min.js, lenis-lite.js. Three.js dari CDN versi pin.
   Smooth scroll disinkronkan ke gsap.ticker + ScrollTrigger.update.
   ========================================================================== */
(function () {
  'use strict';

  var reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var cleanups = [];
  var lenis = null;
  var split = null;

  function showEverything() {
    document.querySelectorAll('[data-reveal]').forEach(function (el) {
      el.style.opacity = '1';
      el.style.transform = 'none';
    });
    var title = document.getElementById('hero-title');
    if (title) title.style.opacity = '1';
  }

  function initSmoothScroll() {
    if (reduced || !window.Lenis || !window.gsap) return;
    lenis = new window.Lenis({ lerp: 0.11, wheelMultiplier: 0.95 });
    lenis.on('scroll', function () {
      if (window.ScrollTrigger) window.ScrollTrigger.update();
    });
    var tick = function (time) { lenis.raf(time * 1000); };
    window.gsap.ticker.add(tick);
    window.gsap.ticker.lagSmoothing(0);
    cleanups.push(function () { window.gsap.ticker.remove(tick); lenis.destroy(); });
    document.querySelectorAll('a[href^="#"]').forEach(function (link) {
      link.addEventListener('click', function (e) {
        var id = link.getAttribute('href');
        if (!id || id === '#') return;
        var target = document.querySelector(id);
        if (!target) return;
        e.preventDefault();
        lenis.scrollTo(target, { offset: -20 });
      });
    });
  }

  function initScrollAnimations() {
    var gsap = window.gsap;
    if (!gsap || reduced) { showEverything(); return; }
    if (window.ScrollTrigger) gsap.registerPlugin(window.ScrollTrigger);

    var title = document.getElementById('hero-title');
    if (title) {
      if (window.SplitText) {
        gsap.registerPlugin(window.SplitText);
        split = new window.SplitText(title, { type: 'words', wordsClass: 'hero-word' });
        split.words.forEach(function (word) {
          var inner = document.createElement('span');
          inner.className = 'hero-word-inner';
          inner.setAttribute('data-text', word.textContent);
          while (word.firstChild) inner.appendChild(word.firstChild);
          word.appendChild(inner);
        });
        gsap.fromTo(split.words, { yPercent: 115, opacity: 0 }, {
          yPercent: 0, opacity: 1, duration: 1.05, ease: 'expo.out', stagger: .065, delay: .12
        });
      } else {
        gsap.fromTo(title, { y: 22, opacity: 0 }, { y: 0, opacity: 1, duration: .9, ease: 'power3.out' });
      }
    }

    var heroBits = document.querySelectorAll('[data-hero-fade]');
    if (heroBits.length) gsap.fromTo(heroBits, { y: 18, opacity: 0 }, { y: 0, opacity: 1, duration: .85, stagger: .08, delay: .38, ease: 'expo.out' });

    if (window.ScrollTrigger) {
      document.querySelectorAll('[data-reveal]').forEach(function (el) {
        var delay = Number(el.getAttribute('data-reveal-delay') || 0);
        gsap.fromTo(el, { y: 26, opacity: 0 }, {
          y: 0, opacity: 1, duration: .85, delay: delay, ease: 'expo.out',
          scrollTrigger: { trigger: el, start: 'top 90%', once: true }
        });
      });
      document.querySelectorAll('[data-reveal-group]').forEach(function (group) {
        var children = group.children;
        if (!children.length) return;
        gsap.fromTo(children, { y: 24, opacity: 0 }, {
          y: 0, opacity: 1, duration: .75, stagger: .08, ease: 'power2.out',
          scrollTrigger: { trigger: group, start: 'top 85%', once: true }
        });
      });
    } else {
      showEverything();
    }

    document.querySelectorAll('.nav-item').forEach(function (item, i) {
      gsap.fromTo(item, { x: -14, opacity: 0 }, { x: 0, opacity: 1, duration: .55, delay: .04 * i, ease: 'power2.out' });
    });
  }

  function initThree() {
    var canvas = document.getElementById('hero-canvas');
    if (!canvas || reduced || !window.THREE || canvas.offsetParent === null) return;
    var THREE = window.THREE;
    var scene, camera, renderer, mesh, particles, raf;
    try {
      scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera(48, 1, .1, 100);
      camera.position.set(0, 0, 6.2);
      renderer = new THREE.WebGLRenderer({ canvas: canvas, alpha: true, antialias: false, powerPreference: 'low-power' });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));

      var geo = new THREE.IcosahedronGeometry(1.55, 1);
      var mat = new THREE.MeshBasicMaterial({ color: 0x8f7bff, wireframe: true, transparent: true, opacity: .55 });
      mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(2.35, .18, 0);
      scene.add(mesh);

      var core = new THREE.Mesh(
        new THREE.IcosahedronGeometry(.86, 0),
        new THREE.MeshBasicMaterial({ color: 0x22d3ee, wireframe: true, transparent: true, opacity: .35 })
      );
      core.position.set(2.35, .18, 0);
      scene.add(core);

      var count = 140;
      var positions = new Float32Array(count * 3);
      for (var i = 0; i < count; i++) {
        positions[i * 3] = (Math.random() - .5) * 12;
        positions[i * 3 + 1] = (Math.random() - .5) * 7;
        positions[i * 3 + 2] = (Math.random() - .5) * 6 - 2;
      }
      var pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      particles = new THREE.Points(pGeo, new THREE.PointsMaterial({ color: 0xffffff, size: .026, transparent: true, opacity: .6 }));
      scene.add(particles);

      function resize() {
        var w = canvas.clientWidth || canvas.parentElement.clientWidth;
        var h = canvas.clientHeight || 420;
        renderer.setSize(w, h, false);
        camera.aspect = w / Math.max(1, h);
        camera.updateProjectionMatrix();
      }
      resize();
      window.addEventListener('resize', resize);

      var start = performance.now();
      function frame(now) {
        var t = (now - start) / 1000;
        if (mesh) { mesh.rotation.x = t * .16; mesh.rotation.y = t * .24; mesh.position.y = .18 + Math.sin(t * .7) * .14; }
        if (core) { core.rotation.x = -t * .2; core.rotation.y = t * .3; }
        if (particles) particles.rotation.y = t * .012;
        renderer.render(scene, camera);
        raf = requestAnimationFrame(frame);
      }
      raf = requestAnimationFrame(frame);
      cleanups.push(function () {
        cancelAnimationFrame(raf);
        window.removeEventListener('resize', resize);
        geo.dispose(); mat.dispose(); pGeo.dispose();
        if (renderer && renderer.dispose) renderer.dispose();
      });
    } catch (e) {
      if (canvas) canvas.style.display = 'none';
    }
  }

  function initMicro() {
    document.querySelectorAll('.btn').forEach(function (btn) {
      btn.addEventListener('pointerdown', function () {
        if (window.gsap && !reduced) window.gsap.fromTo(btn, { scale: .96 }, { scale: 1, duration: .32, ease: 'elastic.out(1, .5)', clearProps: 'scale' });
      });
    });
  }

  function initTilt() {
    if (reduced || !window.gsap || !window.gsap.quickTo) return;
    if (!window.matchMedia || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    document.querySelectorAll('.tilt-card').forEach(function (card) {
      var rotateX = window.gsap.quickTo(card, 'rotationX', { duration: .55, ease: 'power3.out' });
      var rotateY = window.gsap.quickTo(card, 'rotationY', { duration: .55, ease: 'power3.out' });
      card.addEventListener('pointermove', function (event) {
        var rect = card.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        rotateY(((event.clientX - rect.left) / rect.width - .5) * 7);
        rotateX((.5 - (event.clientY - rect.top) / rect.height) * 7);
      });
      card.addEventListener('pointerleave', function () { rotateX(0); rotateY(0); });
    });
  }

  function boot() {
    initSmoothScroll();
    initScrollAnimations();
    initThree();
    initMicro();
    initTilt();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.NEXUS_LANDING = {
    cleanup: function () {
      cleanups.forEach(function (fn) { try { fn(); } catch (e) { /* noop */ } });
      cleanups = [];
      if (split && split.revert) { try { split.revert(); } catch (e) { /* noop */ } split = null; }
    }
  };
})();
