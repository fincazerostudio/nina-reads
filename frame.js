// Runs at the top of every chapter page (inside the reader's frame): connects the page engine
// (reader.js) to the app, applies the reading style, and routes links.
(function () {
  'use strict';
  var B = parent.NinaBridge;
  window.FzAndroid = B; // reader.js was written for the Android bridge; same four calls.
  var s = document.createElementNS('http://www.w3.org/1999/xhtml', 'style');
  s.id = 'fz-theme';
  s.textContent = B.css();
  (document.head || document.documentElement).appendChild(s);

  // Links to another chapter go through the app (so progress and the footer follow);
  // web links open in Safari. Same-page footnote links are left to reader.js.
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href]');
    if (!a) return;
    var u = new URL(a.getAttribute('href'), location.href);
    if (u.origin === location.origin && u.pathname === location.pathname) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (u.origin === location.origin) B.navigate(u.pathname, u.hash);
    else if (/^https?:$/.test(u.protocol)) window.open(u.href, '_blank', 'noopener');
  }, true);

  // Arrow keys (desktop testing, keyboards).
  document.addEventListener('keydown', function (e) { B.key(e.key); });
})();
