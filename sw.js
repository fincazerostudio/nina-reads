// Nina Reads service worker: keeps the app working offline, and serves each book's chapters,
// pictures and styles straight out of the EPUB stored in IndexedDB (no unpacking, nothing online).
'use strict';
importScripts('lib.js');

var VERSION = 'nina-reads-a019b870da';
var SHELL = [
  './', 'index.html', 'app.css', 'app.js', 'lib.js', 'frame.js', 'reader.js', 'manifest.webmanifest',
  'icon-180.png', 'icon-192.png', 'icon-512.png',
  'fonts/Nunito.ttf', 'fonts/Nunito-Italic.ttf', 'fonts/Cormorant.ttf', 'fonts/Cormorant-Italic.ttf'
];
var SCOPE = self.registration.scope;

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

var zips = new Map(); // book id -> Promise of an open zip

function zipFor(id) {
  if (!zips.has(id)) {
    zips.set(id, Db.get('files', id).then(function (blob) {
      if (!blob) throw new Error('missing book');
      return blob.arrayBuffer();
    }).then(Zip.open).catch(function (err) { zips.delete(id); throw err; }));
  }
  return zips.get(id);
}

var TYPES = {
  xhtml: 'application/xhtml+xml', xht: 'application/xhtml+xml', html: 'text/html', htm: 'text/html',
  css: 'text/css', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif',
  webp: 'image/webp', svg: 'image/svg+xml', ttf: 'font/ttf', otf: 'font/otf', woff: 'font/woff', woff2: 'font/woff2'
};

/** Viewport, the reader's style and bridge (frame.js), and the page engine, added to each chapter. */
function inject(html) {
  var tags = '<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no"/>'
    + '<script src="' + SCOPE + 'frame.js"></script><script src="' + SCOPE + 'reader.js"></script>';
  var m = /<\/head\s*>/i.exec(html);
  if (m) return html.slice(0, m.index) + tags + html.slice(m.index);
  m = /<body[\s>]/i.exec(html);
  return m ? html.slice(0, m.index) + '<head>' + tags + '</head>' + html.slice(m.index) : tags + html;
}

async function serveBook(rest) {
  var slash = rest.indexOf('/');
  if (slash < 0) return new Response('', { status: 404 });
  var id = rest.slice(0, slash), path = decodeURIComponent(rest.slice(slash + 1));
  try {
    var z = await zipFor(id), data = await Zip.read(z, path);
    if (!data) return new Response('', { status: 404 });
    var ext = path.slice(path.lastIndexOf('.') + 1).toLowerCase(), type = TYPES[ext] || 'application/octet-stream';
    if (/html/.test(type)) {
      return new Response(inject(new TextDecoder().decode(data)), { headers: { 'Content-Type': type + '; charset=utf-8' } });
    }
    return new Response(data, { headers: { 'Content-Type': type } });
  } catch (err) {
    return new Response(String(err), { status: 500 });
  }
}

self.addEventListener('message', function (e) {
  if (e.data && e.data.forget) zips.delete(e.data.forget); // a book was removed
});

self.addEventListener('fetch', function (e) {
  var url = e.request.url;
  if (!url.startsWith(SCOPE)) return;
  var rel = url.slice(SCOPE.length).split('#')[0].split('?')[0];
  if (rel.startsWith('book/')) { e.respondWith(serveBook(rel.slice(5))); return; }
  // App files: cached copy first (works offline), refreshed in the background when online.
  e.respondWith(caches.open(VERSION).then(function (c) {
    return c.match(e.request, { ignoreSearch: true }).then(function (hit) {
      var net = fetch(e.request).then(function (r) {
        if (r.ok && e.request.method === 'GET') c.put(e.request, r.clone());
        return r;
      });
      if (hit) { net.catch(function () {}); return hit; }
      return net;
    });
  }));
});
