// Service worker: (1) cache lõi ứng dụng để chạy offline, (2) thêm COOP/COEP vào phản hồi cùng nguồn
// → trang "crossOriginIsolated" dù hosting không cho cấu hình header (WASM đa luồng cho Whisper).
const VERSION = 'mystyle-v3'
const SHELL = ['./', './index.html', './manifest.webmanifest', './fonts/LatoBlack.ttf', './icons/icon-192.png', './icons/icon-512.png']

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()))
})

const isolate = (r) => {
  if (!r || r.status === 0 || r.type === 'opaque') return r
  const h = new Headers(r.headers)
  h.set('Cross-Origin-Opener-Policy', 'same-origin'); h.set('Cross-Origin-Embedder-Policy', 'require-corp'); h.set('Cross-Origin-Resource-Policy', 'cross-origin')
  return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h })
}

self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((r) => { if (r.ok) caches.open(VERSION).then((c) => c.put('./index.html', r.clone())); return isolate(r) })
      .catch(() => caches.match('./index.html').then(isolate)))
    return
  }
  e.respondWith(caches.match(req).then((hit) => hit ? isolate(hit) : fetch(req).then((r) => {
    if (r.ok && !req.url.includes('/ort/')) { const copy = r.clone(); caches.open(VERSION).then((c) => c.put(req, copy)) } // wasm lớn: để HTTP cache lo
    return isolate(r)
  })))
})
