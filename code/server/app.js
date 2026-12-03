/**
 * 香哈纯净版菜谱 App - 后端服务
 * 零依赖：仅使用 Node.js 内置模块
 * 职责：静态资源托管 + API 代理（所有数据来自官网）
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');

const { CATEGORIES, HOT_KEYWORDS, HOME_RECOMMEND } = require('./services/categories');
const { queryByKey, getDetail, getHomeData, getVideoUrl } = require('./services/xiangha');

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, '..', 'public');

// MIME 映射
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json'
};

function sendJSON(res, code, data) {
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'no-cache'
  });
  res.end(JSON.stringify(data));
}

function serveStatic(req, res, pathname) {
  let filePath = path.join(PUBLIC_DIR, decodeURIComponent(pathname));
  if (pathname === '/' || pathname === '') filePath = path.join(PUBLIC_DIR, 'index.html');
  // 防目录穿越
  if (!filePath.startsWith(PUBLIC_DIR)) { res.writeHead(403); res.end('Forbidden'); return; }
  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      // SPA 回退到 index.html
      const index = path.join(PUBLIC_DIR, 'index.html');
      fs.readFile(index, (e, data) => {
        if (e) { res.writeHead(404); res.end('Not Found'); return; }
        res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0' });
        res.end(data);
      });
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    // sw.js 与 HTML 使用 no-store，确保浏览器每次都拿最新版本，避免旧SW缓存死锁
    const isCritical = filePath.endsWith('sw.js') || filePath.endsWith('index.html') || filePath.endsWith('manifest.webmanifest');
    const cacheCtrl = isCritical ? 'no-store, no-cache, must-revalidate, max-age=0' : 'no-cache';
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': cacheCtrl });
    fs.createReadStream(filePath).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  const parsed = url.parse(req.url, true);
  const pathname = parsed.pathname;
  const q = parsed.query;

  // 处理 CORS 预检
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    });
    res.end();
    return;
  }

  try {
    // ===== API 路由 =====

    // 分类体系
    if (pathname === '/api/categories') {
      return sendJSON(res, 200, { code: 200, data: CATEGORIES });
    }

    // 热门搜索词
    if (pathname === '/api/hot-keywords') {
      return sendJSON(res, 200, { code: 200, data: HOT_KEYWORDS });
    }

    // 搜索
    if (pathname === '/api/search') {
      const keyword = (q.q || '').trim();
      const page = Math.max(1, parseInt(q.page, 10) || 1);
      if (!keyword) return sendJSON(res, 400, { code: 400, msg: '请输入关键词' });
      const result = await queryByKey(keyword, page, 20);
      return sendJSON(res, 200, { code: 200, keyword, ...result, source: '在线数据' });
    }

    // 分类列表（本质是按分类关键词查询）
    if (pathname === '/api/category') {
      const keyword = (q.key || '').trim();
      const page = Math.max(1, parseInt(q.page, 10) || 1);
      if (!keyword) return sendJSON(res, 400, { code: 400, msg: '缺少分类参数' });
      const result = await queryByKey(keyword, page, 20);
      return sendJSON(res, 200, { code: 200, keyword, ...result, source: '在线数据' });
    }

    // 菜谱详情
    if (pathname === '/api/detail') {
      const id = (q.id || '').trim();
      const name = (q.name || '').trim();
      if (!id) return sendJSON(res, 400, { code: 400, msg: '缺少菜谱ID' });
      const detail = await getDetail(id, name);
      if (!detail) return sendJSON(res, 404, { code: 404, msg: '未找到该菜谱' });
      return sendJSON(res, 200, { code: 200, data: detail, source: '在线数据' });
    }

    // 首页聚合
    if (pathname === '/api/home') {
      const result = await getHomeData();
      return sendJSON(res, 200, { code: 200, ...result, hotKeywords: HOT_KEYWORDS, source: '在线数据' });
    }

    // 视频地址（实时抓详情页，签名动态不缓存）
    if (pathname === '/api/video') {
      const code = q.code || '';
      if (!code) return sendJSON(res, 200, { code: 400, msg: '缺少code' });
      try {
        const result = await getVideoUrl(code);
        return sendJSON(res, 200, result);
      } catch (e) {
        return sendJSON(res, 200, { code: 500, msg: e.message || '视频加载失败' });
      }
    }

    // 健康检查
    if (pathname === '/api/health') {
      return sendJSON(res, 200, { code: 200, status: 'ok', time: new Date().toISOString() });
    }

    // 缓存重置页：注销所有 SW + 清空 Cache Storage + 跳回首页
    if (pathname === '/reset') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>正在更新...</title></head>
<body style="font-family:sans-serif;text-align:center;padding:60px;color:#666">
<p>正在清理缓存并更新到最新版本，请稍候...</p>
<script>
(async function(){
  try {
    if ('serviceWorker' in navigator) {
      var regs = await navigator.serviceWorker.getRegistrations();
      for (var i=0;i<regs.length;i++){ await regs[i].unregister(); }
    }
    if (window.caches) {
      var keys = await caches.keys();
      for (var j=0;j<keys.length;j++){ await caches.delete(keys[j]); }
    }
  } catch(e) {}
  location.replace('/?fresh=' + Date.now());
})();
</script></body></html>`);
      return;
    }

    // ===== 静态资源 =====
    serveStatic(req, res, pathname);

  } catch (err) {
    console.error('[ERROR]', pathname, err.message);
    sendJSON(res, 500, { code: 500, msg: err.message || '服务器内部错误' });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('============================================');
  console.log('  菜谱大全（内部版）服务已启动');
  console.log(`  本地访问: http://localhost:${PORT}`);
  console.log(`  缓存重置: http://localhost:${PORT}/reset`);
  console.log('============================================');
});
