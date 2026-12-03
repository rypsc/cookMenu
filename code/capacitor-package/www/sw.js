/**
 * Service Worker - PWA 离线壳
 * 策略：网络优先（保证永远拿到最新版本），断网时回退缓存
 * 缓存版本升级时自动清理所有旧缓存
 */
const CACHE_NAME = 'recipe-book-v3';
const SHELL = [
  './',
  './index.html',
  './css/app.css',
  './js/app.js',
  './js/config.js',
  './js/direct.js',
  './js/vendor/vue.min.js',
  './manifest.webmanifest',
  './images/icon-192.png'
];

self.addEventListener('install', (e) => {
  // 安装时不预缓存，交给 fetch 按需缓存，避免缓存旧版本
  e.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(
      keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))
    )).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // 跨域请求（官网接口/CDN图片）：不介入，交给浏览器
  if (url.origin !== self.location.origin) return;

  // API 请求：仅网络，不缓存
  if (url.pathname.startsWith('/api/')) {
    e.respondWith(fetch(req));
    return;
  }

  // 静态资源：网络优先，成功则更新缓存；失败才用缓存兜底
  e.respondWith(
    fetch(req).then(res => {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE_NAME).then(c => c.put(req, copy));
      }
      return res;
    }).catch(() => caches.match(req))
  );
});
