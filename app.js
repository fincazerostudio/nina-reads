// Nina Reads (web): the shelf, the reader and its controls. Books are stored on the phone
// (IndexedDB); the service worker serves their pages. Nothing is uploaded anywhere.
(function () {
  'use strict';
  var SCOPE = new URL('./', location.href).href;
  var $ = function (id) { return document.getElementById(id); };

  // ---- Reading themes and typefaces (same as the Android edition) ----
  var THEMES = [
    { name: 'BLUSH', bg: '#FBE6EE', fg: '#3A1F2B', accent: '#D0306B', band: '#3A1F2B', dark: false,
      surface: page('radial-gradient(ellipse 120% 70% at 50% 0%,#FFF4F8 0%,transparent 65%),#FBE6EE', '#C2185B') },
    { name: 'GOTHIC', bg: '#0B0709', fg: '#F2D7E3', accent: '#FF3B5C', band: '#0B0709', dark: true,
      surface: page('radial-gradient(ellipse 120% 90% at 50% 40%,#1C0D14 0%,#0B0709 70%,#050304 100%)', '#FF8FC8') },
    { name: 'Y2K', bg: '#FFF2F8', fg: '#2B1730', accent: '#E6007A', band: 'linear-gradient(180deg,#FF5FAE,#E6007A)', dark: false,
      surface: page('linear-gradient(180deg,rgba(255,255,255,.9) 0,rgba(255,255,255,0) 16%),'
        + 'radial-gradient(circle at 88% 10%,rgba(255,150,205,.32),transparent 28%),'
        + 'radial-gradient(circle at 8% 92%,rgba(170,215,255,.38),transparent 32%),'
        + 'linear-gradient(180deg,#FFF7FB,#FFE4F1)', '#FF2E93') },
    { name: 'VELVET', bg: '#1C0A10', fg: '#EFDFD2', accent: '#FF8FB1', band: '#1C0A10', dark: true,
      surface: page('radial-gradient(ellipse 110% 80% at 50% 45%,#2B0F19 0%,#1C0A10 60%,#110508 100%)', '#E9B9A6') }
  ];
  var FONTS = [
    { name: 'SERIF', css: "'Noto Serif','Iowan Old Style',Georgia,serif" },
    { name: 'SANS', css: "-apple-system,'Helvetica Neue',sans-serif" },
    { name: 'ROUND', css: 'Nunito,sans-serif' },
    { name: 'CLASSIC', css: 'Cormorant,serif' }
  ];
  function page(background, heading) {
    return 'html{background:' + background + '!important}body{background:transparent!important}'
      + 'h1,h2,h3,h4,h5,h6{color:' + heading + '!important}';
  }

  var prefs = Object.assign({ look: 0, font: 0, size: 19, lh: 1.55 }, JSON.parse(localStorage.getItem('nina-reads') || '{}'));
  function setPref(k, v) {
    prefs[k] = v;
    localStorage.setItem('nina-reads', JSON.stringify(prefs));
    restyle();
  }
  function theme() { return THEMES[prefs.look] || THEMES[0]; }

  /** The reading style injected into every chapter (ported from ReaderActivity.css()). */
  function css() {
    var t = theme(), top = 26, h = 22, bottom = 14;
    return "@font-face{font-family:Nunito;src:url(" + SCOPE + "fonts/Nunito.ttf);font-weight:200 1000}"
      + "@font-face{font-family:Nunito;src:url(" + SCOPE + "fonts/Nunito-Italic.ttf);font-style:italic;font-weight:200 1000}"
      + "@font-face{font-family:Cormorant;src:url(" + SCOPE + "fonts/Cormorant.ttf);font-weight:300 700}"
      + "@font-face{font-family:Cormorant;src:url(" + SCOPE + "fonts/Cormorant-Italic.ttf);font-style:italic;font-weight:300 700}"
      + "html{visibility:hidden;height:100%;overflow:hidden!important;touch-action:none;"
      + "-webkit-text-size-adjust:100%;background:" + t.bg + "!important}"
      + "html.fz-ready{visibility:visible}"
      + "::-webkit-scrollbar{display:none}"
      + "body{box-sizing:border-box!important;height:100vh!important;margin:0!important;"
      + "padding:" + top + "px " + h + "px " + bottom + "px!important;width:auto!important;max-width:none!important;"
      + "min-height:0!important;column-fill:auto!important;background:" + t.bg + "!important;color:" + t.fg + "!important;"
      + "font-family:" + FONTS[prefs.font].css + "!important;font-size:" + prefs.size + "px!important;"
      + "line-height:" + prefs.lh + "!important;text-align:justify;-webkit-hyphens:auto;hyphens:auto;"
      + "overflow-wrap:break-word;-webkit-user-select:text;user-select:text}"
      + "body *{font-family:inherit!important;color:inherit!important;background-color:transparent!important;max-width:100%}"
      + "p,li,blockquote,div,span{line-height:inherit!important}"
      + "h1,h2,h3,h4,h5,h6{line-height:1.25!important;text-align:left;break-after:avoid;-webkit-hyphens:none;hyphens:none}"
      + "a{color:" + t.accent + "!important;text-decoration:none!important}"
      + "img,svg,video{max-width:100%!important;max-height:calc(100vh - " + (top + bottom) + "px)!important;"
      + "height:auto;object-fit:contain;break-inside:avoid}"
      + "pre,code,tt,kbd{font-family:ui-monospace,monospace!important;white-space:pre-wrap}"
      + "::selection{background:" + t.accent + "55}"
      + t.surface;
  }

  // ---- Shelf ----
  var books = [];

  async function refresh() {
    books = (await Db.all('books')).sort(function (a, b) { return (b.opened || 0) - (a.opened || 0) || b.added - a.added; });
    $('sub').textContent = '♡ my shelf · ' + books.length + (books.length === 1 ? ' book' : ' books');
    var list = $('list');
    list.textContent = '';
    if (!books.length) {
      list.innerHTML = '<div class="empty"><div class="empty-big">no books yet ♡</div>'
        + '<p>tap <b>+ add books</b> and pick EPUB files<br>from Files, iCloud Drive or Downloads</p></div>';
      return;
    }
    books.forEach(function (b, i) { list.appendChild(row(b, i === 0 && b.opened > 0)); });
  }

  function row(b, now) {
    var el = document.createElement('div');
    el.className = 'book' + (now ? ' now' : '');
    var pct = Math.round((b.pct || 0) * 100);
    el.innerHTML = '<img class="cover" alt="">'
      + '<div class="meta">' + (now ? '<div class="tag">♥ now reading</div>' : '')
      + '<div class="title"></div><div class="author"></div>'
      + '<div class="prog"><div class="hbar"><i style="width:' + ((b.pct || 0) * 100) + '%"></i></div>'
      + '<span class="' + (b.opened ? 'pct' : 'new') + '">' + (b.opened ? pct + '%' : 'new') + '</span></div></div>';
    el.querySelector('.cover').src = b.cover;
    el.querySelector('.title').textContent = b.title;
    el.querySelector('.author').textContent = b.author || 'unknown author';
    // Tap opens; press and hold asks to remove.
    var timer = null, held = false;
    el.addEventListener('pointerdown', function () {
      held = false;
      timer = setTimeout(function () {
        held = true;
        if (confirm('Remove “' + b.title + '” and its reading position from the shelf?')) remove(b.id);
      }, 650);
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (ev) { el.addEventListener(ev, function () { clearTimeout(timer); }); });
    el.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    el.addEventListener('click', function () { if (!held) openBook(b.id); });
    return el;
  }

  async function remove(id) {
    await Db.del('books', id);
    await Db.del('files', id);
    if (navigator.serviceWorker.controller) navigator.serviceWorker.controller.postMessage({ forget: id });
    refresh();
  }

  function status(msg, ms) {
    var s = $('status');
    s.hidden = !msg;
    s.textContent = msg || '';
    clearTimeout(status.t);
    if (msg && ms) status.t = setTimeout(function () { status(null); }, ms);
  }

  async function sha1(buf) {
    var h = new Uint8Array(await crypto.subtle.digest('SHA-1', buf));
    return Array.prototype.map.call(h.slice(0, 8), function (x) { return (x < 16 ? '0' : '') + x.toString(16); }).join('');
  }

  /** Add one EPUB (an ArrayBuffer) to the shelf; returns its id. */
  async function importBook(buf) {
    var id = await sha1(buf);
    var have = await Db.get('books', id);
    if (have) return id;
    var z = Zip.open(buf), e = await Epub.parse(z);
    var img = e.cover ? await Zip.read(z, e.cover) : null;
    var book = {
      id: id, title: e.title, author: e.author, spine: e.spine, sizes: e.sizes, toc: e.toc,
      cover: await halftone(img, e.title), at: 0, frac: 0, pct: 0, added: Date.now(), opened: 0
    };
    await Db.put('files', new Blob([buf], { type: 'application/epub+zip' }), id);
    await Db.put('books', book);
    return id;
  }

  async function addFiles(files) {
    var ok = 0, bad = 0;
    for (var i = 0; i < files.length; i++) {
      status('adding ' + (i + 1) + ' of ' + files.length + '…');
      try { await importBook(await files[i].arrayBuffer()); ok++; } catch (err) { bad++; console.warn(files[i].name, err); }
    }
    await refresh();
    status((ok ? '+' + ok + ' added ♡' : '') + (bad ? '  ' + bad + ' could not be read (EPUB only)' : ''), 4000);
  }

  /** A pink halftone of the cover (or a dotted heart when the book has none), as a data URL. */
  function halftone(bytes, title) {
    var W = 140, H = 200, cols = 16, pitch = W / cols, rows = Math.floor(H / pitch);
    var cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    var g = cv.getContext('2d');
    g.fillStyle = '#1A0E14';
    g.fillRect(0, 0, W, H);
    function draw(lum) {
      for (var y = 0; y < rows; y++) for (var x = 0; x < cols; x++) {
        var v = lum(x, y), cx = x * pitch + pitch / 2, cy = y * pitch + pitch / 2 + (H - rows * pitch) / 2;
        g.fillStyle = '#2E1A24';
        g.beginPath(); g.arc(cx, cy, pitch * 0.14, 0, 7); g.fill();
        if (v > 0.06) {
          g.fillStyle = v > 0.55 ? '#FF9ECB' : '#FF7EB9';
          g.globalAlpha = 0.45 + 0.55 * v;
          g.beginPath(); g.arc(cx, cy, pitch * 0.47 * Math.sqrt(v), 0, 7); g.fill();
          g.globalAlpha = 1;
        }
      }
      return cv.toDataURL('image/png');
    }
    var seed = 0;
    for (var i = 0; i < title.length; i++) seed = (seed * 31 + title.charCodeAt(i)) >>> 0;
    function heart() {
      return draw(function (x, y) {
        var nx = (x - cols / 2 + 0.5) / (cols * 0.36), ny = -(y - rows * 0.45) / (cols * 0.36);
        var inside = Math.pow(nx * nx + ny * ny - 1, 3) - nx * nx * ny * ny * ny <= 0;
        seed = (seed * 1103515245 + 12345) >>> 0;
        return inside ? 0.85 : ((seed >>> 16) % 100 < 7 ? 0.25 : 0);
      });
    }
    if (!bytes) return Promise.resolve(heart());
    return new Promise(function (ok) {
      var url = URL.createObjectURL(new Blob([bytes])), im = new Image();
      im.onload = function () {
        var s = document.createElement('canvas');
        s.width = cols; s.height = rows;
        var sg = s.getContext('2d');
        var r = Math.max(cols / im.width, rows / im.height), w = im.width * r, h = im.height * r;
        sg.drawImage(im, (cols - w) / 2, (rows - h) / 2, w, h);
        var px = sg.getImageData(0, 0, cols, rows).data;
        URL.revokeObjectURL(url);
        ok(draw(function (x, y) {
          var k = (y * cols + x) * 4;
          return (0.2126 * px[k] + 0.7152 * px[k + 1] + 0.0722 * px[k + 2]) / 255;
        }));
      };
      im.onerror = function () { URL.revokeObjectURL(url); ok(heart()); };
      im.src = url;
    });
  }

  // ---- Reader ----
  var book = null, cur = 0, pageNo = 0, pages = 1, pending = null, loading = false, hud = false, total = 1;

  async function openBook(id) {
    book = await Db.get('books', id);
    if (!book) return;
    book.opened = Date.now();
    Db.put('books', book);
    total = book.sizes.reduce(function (a, b) { return a + b; }, 0) || 1;
    $('shelf').hidden = true;
    $('reader').hidden = false;
    showHud(false);
    restyle();
    load(book.at || 0, 'f:' + (book.frac || 0));
  }

  function closeBook() {
    showHud(false);
    $('toc').hidden = true;
    $('frame').src = 'about:blank';
    book = null;
    $('reader').hidden = true;
    $('shelf').hidden = false;
    refresh();
  }

  function load(i, position) {
    if (i < 0 || i >= book.spine.length) return;
    cur = i;
    pending = position;
    loading = true;
    $('frame').src = SCOPE + 'book/' + book.id + '/' + book.spine[i].split('/').map(encodeURIComponent).join('/');
    chapterTitle();
  }

  function edge(dir) {
    if (loading) return;
    var next = cur + dir;
    if (next >= book.spine.length) { $('count').textContent = 'the end ♡'; return; }
    if (next >= 0) load(next, dir > 0 ? 'f:0' : 'end');
  }

  function onPage(p, n) {
    loading = false;
    pageNo = p;
    pages = Math.max(1, n);
    pending = null;
    book.at = cur;
    book.frac = p / pages;
    var before = 0;
    for (var i = 0; i < cur; i++) before += book.sizes[i];
    book.pct = (before + book.sizes[cur] * ((p + 1) / pages)) / total;
    $('fill').style.width = (book.pct * 100) + '%';
    $('count').textContent = (p + 1) + '/' + pages;
    $('where').textContent = 'part ' + (cur + 1) + '/' + book.spine.length + ' · ' + Math.round(book.pct * 100) + '% read';
    Db.put('books', book); // saved on every page turn, so nothing is lost if the app is closed
  }

  function tocIndex() {
    var before = -1;
    for (var i = 0; i < book.toc.length; i++) {
      var s = book.toc[i].spine;
      if (s === cur) return i;
      if (s < cur) before = i;
    }
    return before;
  }

  function chapterTitle() {
    var t = tocIndex();
    $('book-title').textContent = book.title;
    $('chapter').textContent = t >= 0 ? book.toc[t].title : 'part ' + (cur + 1);
  }

  function showHud(on) {
    hud = on;
    $('hud-top').hidden = !on;
    $('hud-bottom').hidden = !on;
    if (on) controls();
  }

  function chip(label, on, style, fn) {
    var b = document.createElement('button');
    b.className = 'chip' + (on ? ' on' : '');
    b.textContent = label;
    if (style) Object.assign(b.style, style);
    b.onclick = fn;
    return b;
  }

  function controls() {
    var t = theme();
    var size = $('sizes'), themes = $('themes'), fonts = $('fonts');
    size.textContent = themes.textContent = fonts.textContent = '';
    size.append(
      chip('A−', false, null, function () { setPref('size', Math.max(12, prefs.size - 1)); }),
      chip('A+', false, null, function () { setPref('size', Math.min(34, prefs.size + 1)); }),
      chip('≡−', false, null, function () { setPref('lh', Math.max(1.1, Math.round((prefs.lh - 0.1) * 10) / 10)); }),
      chip('≡+', false, null, function () { setPref('lh', Math.min(2.4, Math.round((prefs.lh + 0.1) * 10) / 10)); }));
    THEMES.forEach(function (th, i) {
      themes.append(chip(th.name, i === prefs.look, { background: th.bg, color: th.fg }, function () { setPref('look', i); }));
    });
    FONTS.forEach(function (f, i) {
      fonts.append(chip(f.name, i === prefs.font, { fontFamily: f.css }, function () { setPref('font', i); }));
    });
    document.documentElement.style.setProperty('--accent', t.accent);
  }

  /** Apply the current prefs to the reader chrome and the open page. */
  function restyle() {
    var t = theme(), r = document.documentElement.style;
    r.setProperty('--page', t.bg);
    r.setProperty('--ink', t.fg);
    r.setProperty('--accent', t.accent);
    r.setProperty('--band', t.band);
    $('reader').classList.toggle('light', !t.dark);
    if (hud) controls();
    var w = $('frame').contentWindow;
    if (book && w && w.FZ) w.FZ.applyStyle(css());
  }

  function openToc() {
    var p = $('toc-list'), here = tocIndex();
    p.textContent = '';
    if (!book.toc.length) {
      p.innerHTML = '<p class="none">this book has no contents list</p>';
    }
    book.toc.forEach(function (e, i) {
      var a = document.createElement('button');
      a.className = 'toc-item' + (i === here ? ' here' : '');
      a.style.paddingLeft = (16 + e.depth * 18) + 'px';
      a.textContent = e.title;
      a.onclick = function () {
        $('toc').hidden = true;
        showHud(false);
        load(e.spine, e.frag ? '#' + e.frag : 'f:0');
      };
      p.appendChild(a);
    });
    $('toc').hidden = false;
    var h = p.querySelector('.here');
    if (h) h.scrollIntoView({ block: 'center' });
  }

  // The page engine inside the frame talks to the app through this bridge (see frame.js).
  window.NinaBridge = {
    initial: function () { return pending || 'f:' + (book ? book.frac : 0); },
    onPage: function (p, n) { onPage(p, n); },
    edge: function (dir) { edge(dir); },
    toggleHud: function () {
      if (!$('toc').hidden) { $('toc').hidden = true; return; }
      showHud(!hud);
    },
    css: css,
    navigate: function (pathname, hash) {
      var prefix = new URL(SCOPE).pathname + 'book/' + book.id + '/';
      if (pathname.indexOf(prefix) !== 0) return;
      var path = decodeURIComponent(pathname.slice(prefix.length)).toLowerCase();
      for (var i = 0; i < book.spine.length; i++) {
        if (book.spine[i].toLowerCase() === path) {
          load(i, hash ? '#' + decodeURIComponent(hash.slice(1)) : 'f:0');
          return;
        }
      }
    },
    key: function (k) {
      var w = $('frame').contentWindow;
      if (!w || !w.FZ) return;
      if (k === 'ArrowRight' || k === ' ' || k === 'PageDown') w.FZ.next();
      else if (k === 'ArrowLeft' || k === 'PageUp') w.FZ.prev();
      else if (k === 'Escape') showHud(!hud);
    }
  };

  function clock() {
    var d = new Date(), h = d.getHours() % 12 || 12, m = d.getMinutes();
    $('clock').textContent = h + ':' + (m < 10 ? '0' : '') + m;
  }

  // ---- Start ----
  /** The service worker must control the page before a book can open (it serves the pages). */
  async function worker() {
    if (!('serviceWorker' in navigator)) throw new Error('this browser cannot run Nina Reads');
    await navigator.serviceWorker.register('sw.js');
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise(function (ok) { navigator.serviceWorker.addEventListener('controllerchange', ok, { once: true }); });
    }
  }

  async function start() {
    $('file').addEventListener('change', function () {
      var f = Array.prototype.slice.call(this.files);
      this.value = '';
      if (f.length) addFiles(f);
    });
    $('back').onclick = closeBook;
    $('toc-open').onclick = openToc;
    $('toc-close').onclick = function () { $('toc').hidden = true; };
    document.addEventListener('keydown', function (e) { if (book) NinaBridge.key(e.key); });
    clock();
    setInterval(clock, 20000);
    restyle();
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
    try {
      await worker();
    } catch (err) {
      status(String(err.message || err));
      return;
    }
    await refresh();
    await devHooks();
  }

  // Local testing only (localhost): ?demo=<epub url>&open=1&look=N&font=N&hud=1&toc=1
  async function devHooks() {
    if (!/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return;
    var q = new URLSearchParams(location.search);
    if (q.has('look')) setPref('look', +q.get('look'));
    if (q.has('font')) setPref('font', +q.get('font'));
    if (q.has('demo')) {
      var id = await importBook(await (await fetch(q.get('demo'))).arrayBuffer());
      await refresh();
      if (q.has('open')) {
        await openBook(id);
        if (q.has('chapter')) load(+q.get('chapter'), 'f:0');
        if (q.has('hud')) setTimeout(function () { showHud(true); }, 1500);
        if (q.has('toc')) setTimeout(openToc, 1500);
      }
    }
  }

  start();
})();
