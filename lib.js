// Nina Reads: shared by the page and the service worker.
// Zip: a minimal reader (stored + deflate, via the browser's DecompressionStream).
// Db: a tiny IndexedDB wrapper. Epub.parse (page only, needs DOMParser): spine, contents, cover.
'use strict';

var Zip = (function () {
  function u16(d, o) { return d[o] | (d[o + 1] << 8); }
  function u32(d, o) { return (d[o] | (d[o + 1] << 8) | (d[o + 2] << 16) | (d[o + 3] << 24)) >>> 0; }

  /** Index a zip held in memory: name -> {method, csize, size, off}. */
  function open(buffer) {
    var d = new Uint8Array(buffer), end = -1;
    for (var i = d.length - 22; i >= Math.max(0, d.length - 65558); i--) {
      if (u32(d, i) === 0x06054b50) { end = i; break; }
    }
    if (end < 0) throw new Error('not an EPUB (no zip directory)');
    var n = u16(d, end + 10), p = u32(d, end + 16), files = new Map(), dec = new TextDecoder();
    for (var k = 0; k < n && u32(d, p) === 0x02014b50; k++) {
      var nl = u16(d, p + 28), xl = u16(d, p + 30), cl = u16(d, p + 32);
      files.set(dec.decode(d.subarray(p + 46, p + 46 + nl)), {
        method: u16(d, p + 10), csize: u32(d, p + 20), size: u32(d, p + 24), off: u32(d, p + 42)
      });
      p += 46 + nl + xl + cl;
    }
    return { d: d, files: files };
  }

  function entry(z, name) {
    var e = z.files.get(name);
    if (e) return e;
    var low = name.toLowerCase();
    for (var [k, v] of z.files) if (k.toLowerCase() === low) return v;
    return null;
  }

  /** The bytes of one file, or null if the zip has no such file. */
  async function read(z, name) {
    var e = entry(z, name);
    if (!e) return null;
    var d = z.d, o = e.off, start = o + 30 + u16(d, o + 26) + u16(d, o + 28);
    var raw = d.subarray(start, start + e.csize);
    if (e.method === 0) return raw.slice();
    if (e.method !== 8) throw new Error('unsupported zip compression ' + e.method);
    var s = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(s).arrayBuffer());
  }

  async function text(z, name) {
    var b = await read(z, name);
    return b ? new TextDecoder().decode(b) : null;
  }

  return { open: open, read: read, text: text, entry: entry };
})();

var Db = (function () {
  var db = null;
  function open() {
    if (db) return db;
    db = new Promise(function (ok, fail) {
      var r = indexedDB.open('nina-reads', 1);
      r.onupgradeneeded = function () {
        r.result.createObjectStore('books', { keyPath: 'id' });
        r.result.createObjectStore('files');
      };
      r.onsuccess = function () { ok(r.result); };
      r.onerror = function () { fail(r.error); };
    });
    return db;
  }
  function req(store, mode, fn) {
    return open().then(function (d) {
      return new Promise(function (ok, fail) {
        var t = d.transaction(store, mode), r = fn(t.objectStore(store));
        t.oncomplete = function () { ok(r && r.result); };
        t.onerror = t.onabort = function () { fail(t.error); };
      });
    });
  }
  return {
    get: function (store, key) { return req(store, 'readonly', function (s) { return s.get(key); }); },
    all: function (store) { return req(store, 'readonly', function (s) { return s.getAll(); }); },
    put: function (store, value, key) { return req(store, 'readwrite', function (s) { return key === undefined ? s.put(value) : s.put(value, key); }); },
    del: function (store, key) { return req(store, 'readwrite', function (s) { return s.delete(key); }); }
  };
})();

var Epub = (function () {
  function dirOf(p) { var i = p.lastIndexOf('/'); return i < 0 ? '' : p.slice(0, i + 1); }

  /** Resolve an href (URL-encoded, maybe with ../ and #frag) against a directory in the zip. */
  function resolve(dir, href) {
    var frag = '', h = href.indexOf('#');
    if (h >= 0) { frag = href.slice(h + 1); href = href.slice(0, h); }
    try { href = decodeURIComponent(href); } catch (e) { /* keep as is */ }
    var parts = (href.charAt(0) === '/' ? href.slice(1) : dir + href).split('/'), out = [];
    parts.forEach(function (s) { if (s === '..') out.pop(); else if (s && s !== '.') out.push(s); });
    return { path: out.join('/'), frag: frag };
  }

  function xml(s) { return new DOMParser().parseFromString(s, 'application/xml'); }
  function tags(doc, name) { return Array.prototype.slice.call(doc.getElementsByTagNameNS('*', name)); }
  function clean(s) { return (s || '').replace(/\s+/g, ' ').trim(); }

  /** Parse an EPUB: {title, author, spine:[path], sizes:[bytes], toc:[{title, spine, frag, depth}], cover}. */
  async function parse(z) {
    var container = await Zip.text(z, 'META-INF/container.xml');
    if (!container) throw new Error('not an EPUB (no container.xml)');
    var rootfile = tags(xml(container), 'rootfile')[0];
    var opfPath = rootfile && rootfile.getAttribute('full-path');
    var opfText = opfPath && await Zip.text(z, opfPath);
    if (!opfText) throw new Error('not an EPUB (no package file)');
    var opf = xml(opfText), base = dirOf(opfPath);

    var items = {}, cover = null, navPath = null;
    tags(opf, 'item').forEach(function (it) {
      var path = resolve(base, it.getAttribute('href') || '').path;
      var props = it.getAttribute('properties') || '';
      items[it.getAttribute('id')] = { path: path, type: it.getAttribute('media-type') || '' };
      if (/\bcover-image\b/.test(props)) cover = path;
      if (/\bnav\b/.test(props)) navPath = path;
    });
    if (!cover) {
      var meta = tags(opf, 'meta').filter(function (m) { return m.getAttribute('name') === 'cover'; })[0];
      var ci = meta && items[meta.getAttribute('content')];
      if (ci && /^image\//.test(ci.type)) cover = ci.path;
    }
    if (!cover) {
      for (var id in items) if (/cover/i.test(id) && /^image\//.test(items[id].type)) { cover = items[id].path; break; }
    }

    var spineEl = tags(opf, 'spine')[0];
    var spine = tags(opf, 'itemref').map(function (r) { return items[r.getAttribute('idref')]; })
      .filter(function (i) { return i && /html|xml/.test(i.type); }).map(function (i) { return i.path; });
    if (!spine.length) throw new Error('this EPUB has no readable chapters');
    var sizes = spine.map(function (p) { var e = Zip.entry(z, p); return e ? Math.max(1, e.size) : 1; });
    function spineIndex(path) {
      var low = path.toLowerCase();
      for (var i = 0; i < spine.length; i++) if (spine[i].toLowerCase() === low) return i;
      return -1;
    }

    var toc = [];
    function add(title, href, dir, depth) {
      var r = resolve(dir, href), s = spineIndex(r.path);
      if (s >= 0 && clean(title)) toc.push({ title: clean(title), spine: s, frag: r.frag, depth: depth });
    }
    if (navPath) {
      var nav = await Zip.text(z, navPath);
      if (nav) {
        var ndoc = xml(nav), navs = tags(ndoc, 'nav');
        var tocNav = navs.filter(function (n) { return /toc/.test(n.getAttribute('epub:type') || n.getAttributeNS('http://www.idpf.org/2007/ops', 'type') || ''); })[0] || navs[0];
        if (tocNav) {
          (function walk(ol, depth) {
            Array.prototype.forEach.call(ol.children, function (li) {
              if (li.localName !== 'li') return;
              var a = Array.prototype.filter.call(li.children, function (c) { return c.localName === 'a' || c.localName === 'span'; })[0];
              if (a && a.getAttribute('href')) add(a.textContent, a.getAttribute('href'), dirOf(navPath), depth);
              Array.prototype.forEach.call(li.children, function (c) { if (c.localName === 'ol') walk(c, depth + 1); });
            });
          })(tags(tocNav, 'ol')[0] || tocNav, 0);
        }
      }
    }
    var ncxId = spineEl && spineEl.getAttribute('toc');
    if (!toc.length && ncxId && items[ncxId]) {
      var ncxPath = items[ncxId].path, ncx = await Zip.text(z, ncxPath);
      if (ncx) {
        var map = tags(xml(ncx), 'navMap')[0];
        if (map) (function walk(el, depth) {
          Array.prototype.forEach.call(el.children, function (np) {
            if (np.localName !== 'navPoint') return;
            var label = tags(np, 'text')[0], content = tags(np, 'content')[0];
            if (content) add(label ? label.textContent : '', content.getAttribute('src') || '', dirOf(ncxPath), depth);
            walk(np, depth + 1);
          });
        })(map, 0);
      }
    }

    var title = clean((tags(opf, 'title')[0] || {}).textContent) || 'Untitled';
    var author = clean((tags(opf, 'creator')[0] || {}).textContent);
    return { title: title, author: author, spine: spine, sizes: sizes, toc: toc, cover: cover };
  }

  return { parse: parse, resolve: resolve, dirOf: dirOf };
})();
