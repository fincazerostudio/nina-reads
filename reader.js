// Finca Read page engine: lays one chapter out as screen-wide CSS columns and turns pages.
// Java side: ReaderActivity.Bridge, exposed as window.FzAndroid.
(function () {
  'use strict';
  var A = window.FzAndroid;
  var FZ = (window.FZ = {});
  var se = document.scrollingElement || document.documentElement;
  var page = 0, pages = 1, W = 1, ready = false, touch = null, swiped = false;

  function measure() {
    // The layout viewport, not innerWidth (the visual viewport can grow with wide content),
    // and fractional (clientWidth rounds, and the error adds up page after page).
    W = document.documentElement.getBoundingClientRect().width || window.innerWidth;
    var b = document.body;
    var cs = getComputedStyle(b);
    var pad = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
    // Column width plus gap equals the screen width, so page n starts at n * W.
    b.style.setProperty('column-width', (W - pad) + 'px', 'important');
    b.style.setProperty('column-gap', pad + 'px', 'important');
    b.style.transform = 'none';
    pages = Math.max(1, Math.ceil((se.scrollWidth - 1) / W));
    b.style.transform = 'translateX(' + (-page * W) + 'px)';
  }

  // Pages move with a transform, not scrollLeft: the browser clamps scrolling short of the
  // last column's padding, which shifted every last page sideways.
  function show(p) {
    page = Math.max(0, Math.min(pages - 1, p | 0));
    se.scrollLeft = 0;
    document.body.style.transform = 'translateX(' + (-page * W) + 'px)';
    A.onPage(page, pages);
  }

  function find(id) {
    return document.getElementById(id) || document.getElementsByName(id)[0] || null;
  }

  function pageOf(el) {
    return Math.floor((el.getBoundingClientRect().left + page * W + 1) / W);
  }

  function relayout(fraction) {
    measure();
    show(Math.round(fraction * pages));
  }

  FZ.next = function () { if (!ready) return; if (page < pages - 1) show(page + 1); else A.edge(1); };
  FZ.prev = function () { if (!ready) return; if (page > 0) show(page - 1); else A.edge(-1); };
  FZ.goToId = function (id) { var el = find(id); if (el) show(pageOf(el)); };
  FZ.applyStyle = function (css) {
    var f = page / pages;
    document.getElementById('fz-theme').textContent = css;
    (document.fonts ? document.fonts.ready : Promise.resolve()).then(function () { relayout(f); });
  };

  function start() {
    measure();
    var init = String(A.initial() || 'f:0'), p = 0;
    if (init === 'end') p = pages - 1;
    else if (init.charAt(0) === '#') { var el = find(init.slice(1)); if (el) p = pageOf(el); }
    else p = Math.round((parseFloat(init.slice(2)) || 0) * pages);
    show(p);
    ready = true;
    document.documentElement.classList.add('fz-ready');
  }

  function boot() {
    (document.fonts ? document.fonts.ready : Promise.resolve()).then(start);
  }
  if (document.readyState === 'complete') boot(); else window.addEventListener('load', boot);
  window.addEventListener('resize', function () { if (ready) relayout(page / pages); });

  document.addEventListener('touchstart', function (e) {
    var t = e.touches[0];
    touch = { x: t.clientX, y: t.clientY };
    swiped = false;
  }, { passive: true });
  document.addEventListener('touchend', function (e) {
    if (!touch) return;
    var t = e.changedTouches[0], dx = t.clientX - touch.x, dy = t.clientY - touch.y;
    touch = null;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      swiped = true;
      if (dx < 0) FZ.next(); else FZ.prev();
    }
  }, { passive: true });

  // Taps: left third back, right third forward, middle opens the controls. Links still work.
  document.addEventListener('click', function (e) {
    if (swiped) { swiped = false; e.preventDefault(); return; }
    var a = e.target.closest && e.target.closest('a[href]');
    if (a) {
      var u = new URL(a.getAttribute('href'), location.href);
      if (u.pathname === location.pathname && u.hash) {
        e.preventDefault();
        FZ.goToId(decodeURIComponent(u.hash.slice(1)));
      }
      return;
    }
    var sel = window.getSelection();
    if (sel && !sel.isCollapsed) return;
    var x = e.clientX / W;
    if (x < 0.3) FZ.prev(); else if (x > 0.7) FZ.next(); else A.toggleHud();
  }, true);
})();
