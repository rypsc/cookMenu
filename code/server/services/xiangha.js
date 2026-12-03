/**
 * 香哈网数据服务
 * 所有数据均来自官网接口 www.xiangha.cn，本服务仅做转发、清洗、缓存
 * 核心接口: /caipu/relateList?key={关键词}&fmt=json&num={条数}&pn={页码}
 */

const https = require('https');
const { URL } = require('url');

const HOST = 'www.xiangha.cn';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';

// 简单内存缓存：key -> { data, time }
const cache = new Map();
const CACHE_TTL = 5 * 60 * 1000; // 5分钟

function cacheGet(key) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.time < CACHE_TTL) return hit.data;
  return null;
}
function cacheSet(key, data) { cache.set(key, { data, time: Date.now() }); }

/**
 * 请求官网 JSON 接口
 */
function fetchJSON(path) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: HOST,
      path,
      method: 'GET',
      headers: {
        'User-Agent': UA,
        'Referer': `https://${HOST}/`,
        'Accept': 'application/json, text/plain, */*'
      },
      timeout: 12000
    };
    const req = https.request(options, (res) => {
      let chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const buf = Buffer.concat(chunks);
        let text = buf.toString('utf-8');
        // 兼容可能的 BOM
        if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
        try {
          resolve(JSON.parse(text));
        } catch (e) {
          reject(new Error('官网返回数据解析失败: ' + text.slice(0, 80)));
        }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('请求官网超时')); });
    req.end();
  });
}

/**
 * 去除 HTML 标签
 */
function stripHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * 规范化图片地址：官网 CDN 图片路径末尾带缩放参数，直接可用
 */
function normImg(url) {
  if (!url) return '';
  if (url.startsWith('//')) return 'https:' + url;
  return url;
}

/**
 * 清洗单个菜谱（列表卡片）
 */
function cleanListItem(item) {
  return {
    id: String(item.id || ''),
    code: String(item.code || item.id || ''),   // 详情页URL/视频抓取用
    name: stripHtml(item.name),
    img: normImg(item.img || item.bigImg),
    desc: stripHtml(item.info).slice(0, 80),
    difficult: item.difficult,           // 0简单 1中等 2进阶
    takeTime: item.takeTime || '',
    hasVideo: Number(item.hasVideo || 0),  // 2 = 有视频
    videoId: String(item.videoId || ''),
    favorites: Number(item.favorites || 0),
    likeNum: Number(item.likeNum || 0),
    allClick: Number(item.allClick || 0),
    addTime: item.addTime || ''
  };
}

/**
 * 清洗菜谱详情
 */
function cleanDetail(item) {
  const detail = cleanListItem(item);
  detail.desc = stripHtml(item.info);
  detail.tip = stripHtml(item.remark);
  detail.burdens = item.burdens || '';
  detail.nutrition = stripHtml(item.nutrition);
  detail.customer = item.customer ? (item.customer.nickName || '') : '';
  // 主料
  detail.mainIngredients = (item.ingreMian || []).map((m) => ({
    name: stripHtml(m.name),
    amount: stripHtml(m.content)
  })).filter((m) => m.name);
  // 辅料
  detail.auxIngredients = (item.ingreAid || []).map((m) => ({
    name: stripHtml(m.name),
    amount: stripHtml(m.content)
  })).filter((m) => m.name);
  // 做法步骤
  detail.steps = (item.make || [])
    .slice()
    .sort((a, b) => Number(a.num) - Number(b.num))
    .map((s) => ({
      num: Number(s.num),
      text: stripHtml(s.info),
      img: normImg(s.img)
    })).filter((s) => s.text || s.img);
  return detail;
}

/**
 * 按关键词查询菜谱列表（分页）
 */
async function queryByKey(key, page = 1, num = 20) {
  const cacheKey = `list:${key}:${page}:${num}`;
  const cached = cacheGet(cacheKey);
  if (cached) return cached;

  const path = `/caipu/relateList?key=${encodeURIComponent(key)}&fmt=json&num=${num}&pn=${page}`;
  const json = await fetchJSON(path);
  if (String(json.code) !== '200' || !Array.isArray(json.data)) {
    return { list: [], total: 0, page, hasMore: false };
  }
  const list = json.data.map(cleanListItem);
  const result = {
    list,
    page,
    hasMore: list.length >= num,
    source: `https://www.xiangha.cn${path}`
  };
  cacheSet(cacheKey, result);
  return result;
}

/**
 * 按 id 获取详情
 * 策略：先用 id 作为 key 尝试，再从结果中精确匹配 id；
 *       官网 relateList 支持 code 参数（菜谱id）做关联，组合使用提高命中率。
 */
async function getDetail(id, nameHint) {
  const cacheKey = `detail:${id}`;
  const cached = cacheGet(cacheKey);
  if (cached) return cached;

  // 尝试多个 key 组合以命中目标菜谱
  const keys = [];
  if (nameHint) keys.push(nameHint);
  keys.push(String(id));

  let raw = null;
  for (const k of keys) {
    try {
      const path = `/caipu/relateList?key=${encodeURIComponent(k)}&code=${id}&fmt=json&num=30&pn=1`;
      const json = await fetchJSON(path);
      if (json && Array.isArray(json.data)) {
        // 优先精确匹配 id
        raw = json.data.find((x) => String(x.id) === String(id)) || json.data[0] || null;
        if (raw) break;
      }
    } catch (e) { /* 继续尝试下一个 key */ }
  }

  if (!raw) return null;
  const detail = cleanDetail(raw);
  detail.id = String(id); // 确保 id 与请求一致
  cacheSet(cacheKey, detail);
  return detail;
}

/**
 * 首页聚合推荐（多个分类各取若干）
 */
async function getHomeData() {
  const cacheKey = 'home';
  const cached = cacheGet(cacheKey);
  if (cached) return cached;

  const keys = ['家常菜', '川菜', '红烧', '蛋糕'];
  const sections = [];
  for (const key of keys) {
    try {
      const r = await queryByKey(key, 1, 6);
      sections.push({ title: key, key, list: r.list.slice(0, 6) });
    } catch (e) { /* 跳过失败分类 */ }
  }
  const result = { sections };
  cacheSet(cacheKey, result);
  return result;
}

/**
 * 抓菜谱详情页，提取视频 m3u8 地址（签名动态，实时抓不缓存）
 */
function getVideoUrl(code) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: HOST,
      path: `/caipu/${code}.html`,
      method: 'GET',
      headers: { 'User-Agent': UA, 'Referer': `https://${HOST}/` },
      timeout: 12000
    };
    const req = https.request(options, (res) => {
      let chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const html = Buffer.concat(chunks).toString('utf-8');
        let m = html.match(/<source[^>]+src=["']([^"']+\.m3u8[^"']*)["']/i)
             || html.match(/(https?:[^"'\s]+\.m3u8[^"'\s]*)/i);
        if (!m) { reject(new Error('该菜谱暂无视频')); return; }
        resolve({ code: 200, m3u8: m[1].replace(/&amp;/g, '&'), codeId: String(code) });
      });
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('请求官网超时')); });
    req.end();
  });
}

module.exports = { queryByKey, getDetail, getHomeData, stripHtml, getVideoUrl };
