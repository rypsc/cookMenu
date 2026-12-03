/**
 * 官网直连模块（免后端方案）
 *
 * 原理：
 * - 在 HBuilderX 5+App 环境里，用 plus.net.XMLHttpRequest 直接请求香哈网官网接口。
 *   这类原生 XHR 不受浏览器 CORS 同源策略限制（官方文档：可进行跨域访问）。
 * - User-Agent 通过 manifest.json 的 useragent_android / useragent_ios 全局覆盖为 PC UA，
 *   从而绕过官网对手机 UA 的 302 跳转反爬。
 * - 本模块在前端完成字段清洗，输出与后端 /api/* 完全一致的数据结构，
 *   因此上层 Vue 组件（app.js）无需任何改动。
 *
 * 注意：仅在 5+App 打包环境（window.plus 存在）下启用直连；
 *       在普通浏览器（本地开发）下自动回退到本地后端 /api/*。
 */

(function (global) {
  'use strict';

  var OFFICIAL_HOST = 'https://www.xiangha.cn';

  // ============ 字段清洗（与后端 xiangha.js 保持一致，ES5 版） ============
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
  function normImg(url) {
    if (!url) return '';
    if (url.indexOf('//') === 0) return 'https:' + url;
    return url;
  }
  function cleanListItem(item) {
    return {
      id: String(item.id || ''),
      code: String(item.code || item.id || ''),   // 详情页URL/视频抓取用
      name: stripHtml(item.name),
      img: normImg(item.img || item.bigImg),
      desc: stripHtml(item.info).slice(0, 80),
      difficult: item.difficult,
      takeTime: item.takeTime || '',
      hasVideo: Number(item.hasVideo || 0),   // 2 = 有视频
      videoId: String(item.videoId || ''),
      favorites: Number(item.favorites || 0),
      likeNum: Number(item.likeNum || 0),
      allClick: Number(item.allClick || 0),
      addTime: item.addTime || ''
    };
  }
  function cleanDetail(item) {
    var d = cleanListItem(item);
    d.desc = stripHtml(item.info);
    d.tip = stripHtml(item.remark);
    d.burdens = item.burdens || '';
    d.nutrition = stripHtml(item.nutrition);
    d.customer = item.customer ? (item.customer.nickName || '') : '';
    d.mainIngredients = (item.ingreMian || []).map(function (m) {
      return { name: stripHtml(m.name), amount: stripHtml(m.content) };
    }).filter(function (m) { return m.name; });
    d.auxIngredients = (item.ingreAid || []).map(function (m) {
      return { name: stripHtml(m.name), amount: stripHtml(m.content) };
    }).filter(function (m) { return m.name; });
    d.steps = (item.make || []).slice().sort(function (a, b) {
      return Number(a.num) - Number(b.num);
    }).map(function (s) {
      return { num: Number(s.num), text: stripHtml(s.info), img: normImg(s.img) };
    }).filter(function (s) { return s.text || s.img; });
    return d;
  }

  // ============ 内存缓存（5分钟） ============
  var cache = {};
  var TTL = 5 * 60 * 1000;
  function cacheGet(k) {
    var c = cache[k];
    if (c && Date.now() - c.t < TTL) return c.d;
    return null;
  }
  function cacheSet(k, d) { cache[k] = { d: d, t: Date.now() }; }

  // ============ 环境检测 ============
  // Capacitor（当前 APK 打包方案）：全局 window.Capacitor
  function isCapacitor() {
    return !!(global.Capacitor && typeof global.Capacitor.isNativePlatform === 'function' && global.Capacitor.isNativePlatform());
  }
  // 官网对手机 UA 会 302 到 m 站，必须用 PC UA；CapacitorHttp 可直接在请求里设 header
  var PC_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

  // ============ 原生跨域请求 ============
  // Capacitor：CapacitorHttp(enabled=true) 会 patch 全局 XMLHttpRequest，
  //   请求绝对 URL 时自动走原生代理（绕过 CORS）；UA 由 MainActivity 全局覆盖为 PC UA。
  // 5+App：plus.net.XMLHttpRequest 原生支持跨域。
  function nativeGetText(url, cb, fail) {
    var isCap = isCapacitor();
    var XHRImpl = null;
    if (isCap) {
      XHRImpl = global.XMLHttpRequest;   // 已被 CapacitorHttp patch
    } else if (global.plus && global.plus.net && global.plus.net.XMLHttpRequest) {
      XHRImpl = global.plus.net.XMLHttpRequest;
    }
    if (!XHRImpl) { if (fail) fail(new Error('无原生网络能力')); return; }

    var done = false;
    function failWith(e) {
      if (done) return;
      // Capacitor 兜底：XHR 代理失败时改走插件直调（同样走原生，带 PC UA）
      if (isCap && global.Capacitor && global.Capacitor.Plugins && global.Capacitor.Plugins.CapacitorHttp) {
        var Http = global.Capacitor.Plugins.CapacitorHttp;
        try {
          Http.get({ url: url, method: 'GET', headers: { 'User-Agent': PC_UA, 'Referer': 'https://www.xiangha.cn/' } })
            .then(function (res) {
              if (done) return; done = true;
              if (res && res.status >= 200 && res.status < 300) {
                var txt = typeof res.data === 'string' ? res.data : JSON.stringify(res.data);
                cb(txt);
              } else if (fail) fail(new Error('HTTP ' + (res && res.status)));
            })['catch'](function () { done = true; if (fail) fail(e); });
          return;
        } catch (e2) { /* 插件也失败，走下面原失败 */ }
      }
      done = true;
      if (fail) fail(e);
    }

    var xhr = new XHRImpl();
    xhr.onreadystatechange = function () {
      if (xhr.readyState === 4) {
        if (xhr.status >= 200 && xhr.status < 300) {
          if (done) return; done = true;
          var t = xhr.responseText || '';
          if (t.charCodeAt(0) === 0xFEFF) t = t.slice(1);
          cb(t);
        } else { failWith(new Error('HTTP ' + xhr.status)); }
      }
    };
    xhr.ontimeout = function () { failWith(new Error('timeout')); };
    xhr.onerror = function () { failWith(new Error('network')); };
    xhr.timeout = 15000;
    xhr.open('GET', url, true);
    try { xhr.send(); } catch (e) { failWith(e); }
  }

  function nativeGet(url, cb, fail) {
    nativeGetText(url, function (text) {
      try { cb(JSON.parse(text)); }
      catch (e) { if (fail) fail(e); }
    }, fail);
  }

  // ============ 查询官网 relateList 接口 ============
  function queryOfficial(key, num, pn, cb, fail) {
    var ck = 'q:' + key + ':' + num + ':' + pn;
    var hit = cacheGet(ck);
    if (hit) { cb(hit); return; }
    var url = OFFICIAL_HOST + '/caipu/relateList?key=' + encodeURIComponent(key) +
              '&fmt=json&num=' + num + '&pn=' + pn;
    nativeGet(url, function (json) {
      if (String(json.code) !== '200' || !json.data || !json.data.length) {
        if (fail) fail(new Error('官网无数据'));
        return;
      }
      var result = {
        list: json.data.map(cleanListItem),
        page: pn,
        hasMore: json.data.length >= num,
        source: '在线数据'
      };
      cacheSet(ck, result);
      cb(result);
    }, fail);
  }

  // ============ 分类体系（与后端 categories.js 一致） ============
  var CATEGORIES = {
    caishi: { id:'caishi', name:'菜式', icon:'🍚', color:'#FF8A4C', items:[
      {name:'家常菜',key:'家常菜'},{name:'素菜',key:'素菜'},{name:'凉菜',key:'凉菜'},{name:'下饭菜',key:'下饭菜'},
      {name:'面食',key:'面食'},{name:'汤羹',key:'汤羹'},{name:'粥',key:'粥'},{name:'热菜',key:'热菜'},
      {name:'荤菜',key:'荤菜'},{name:'水产海鲜',key:'水产海鲜'},{name:'零食',key:'零食'},{name:'饮料',key:'饮料'}]},
    caixi: { id:'caixi', name:'菜系', icon:'🌶️', color:'#E8541F', items:[
      {name:'川菜',key:'川菜'},{name:'粤菜',key:'粤菜'},{name:'湘菜',key:'湘菜'},{name:'鲁菜',key:'鲁菜'},
      {name:'浙菜',key:'浙菜'},{name:'苏菜',key:'苏菜'},{name:'闽菜',key:'闽菜'},{name:'徽菜',key:'徽菜'},
      {name:'东北菜',key:'东北菜'},{name:'京菜',key:'京菜'},{name:'本帮菜',key:'本帮菜'},{name:'客家菜',key:'客家菜'},
      {name:'西餐',key:'西餐'},{name:'日韩料理',key:'日韩料理'},{name:'清真',key:'清真'}]},
    hongbei: { id:'hongbei', name:'烘焙', icon:'🎂', color:'#FFB03A', items:[
      {name:'蛋糕',key:'蛋糕'},{name:'面包',key:'面包'},{name:'饼干',key:'饼干'},{name:'披萨',key:'披萨'},
      {name:'蛋挞',key:'蛋挞'},{name:'曲奇',key:'曲奇'},{name:'月饼',key:'月饼'},{name:'慕斯',key:'慕斯'},
      {name:'吐司',key:'吐司'},{name:'泡芙',key:'泡芙'},{name:'马卡龙',key:'马卡龙'},{name:'提拉米苏',key:'提拉米苏'}]},
    zhushi: { id:'zhushi', name:'主食', icon:'🍜', color:'#FF7A45', items:[
      {name:'炒饭',key:'炒饭'},{name:'面条',key:'面条'},{name:'饺子',key:'饺子'},{name:'馒头',key:'馒头'},
      {name:'包子',key:'包子'},{name:'寿司',key:'寿司'},{name:'饼',key:'饼'},{name:'粥品',key:'粥品'},
      {name:'炒面',key:'炒面'},{name:'馄饨',key:'馄饨'},{name:'汤圆',key:'汤圆'},{name:'意大利面',key:'意大利面'}]},
    qiju: { id:'qiju', name:'器具', icon:'🍲', color:'#FA641E', items:[
      {name:'烤箱',key:'烤箱'},{name:'电饭煲',key:'电饭煲'},{name:'空气炸锅',key:'空气炸锅'},{name:'砂锅',key:'砂锅'},
      {name:'微波炉',key:'微波炉'},{name:'高压锅',key:'高压锅'},{name:'电饼铛',key:'电饼铛'},{name:'面包机',key:'面包机'},
      {name:'破壁机',key:'破壁机'},{name:'蒸锅',key:'蒸锅'},{name:'炒锅',key:'炒锅'},{name:'火锅',key:'火锅'}]},
    fangshi: { id:'fangshi', name:'烹饪方式', icon:'🔥', color:'#E8541F', items:[
      {name:'炒',key:'炒'},{name:'蒸',key:'蒸'},{name:'煮',key:'煮'},{name:'红烧',key:'红烧'},
      {name:'煎',key:'煎'},{name:'炸',key:'炸'},{name:'炖',key:'炖'},{name:'凉拌',key:'凉拌'},
      {name:'烘焙',key:'烘焙'},{name:'焖',key:'焖'},{name:'煲',key:'煲'},{name:'卤',key:'卤'}]},
    shicai: { id:'shicai', name:'食材', icon:'🥬', color:'#52A460', items:[
      {name:'猪肉',key:'猪肉'},{name:'牛肉',key:'牛肉'},{name:'鸡肉',key:'鸡肉'},{name:'鱼',key:'鱼'},
      {name:'虾',key:'虾'},{name:'鸡蛋',key:'鸡蛋'},{name:'豆腐',key:'豆腐'},{name:'土豆',key:'土豆'},
      {name:'茄子',key:'茄子'},{name:'西红柿',key:'西红柿'},{name:'西兰花',key:'西兰花'},{name:'排骨',key:'排骨'}]},
    liaoli: { id:'liaoli', name:'健康食疗', icon:'💚', color:'#3FA66B', items:[
      {name:'减肥',key:'减肥'},{name:'养胃',key:'养胃'},{name:'补钙',key:'补钙'},{name:'补血',key:'补血'},
      {name:'降血压',key:'降血压'},{name:'清热',key:'清热'},{name:'润肺',key:'润肺'},{name:'美容',key:'美容'},
      {name:'孕妇',key:'孕妇'},{name:'儿童',key:'儿童'},{name:'老人',key:'老人'},{name:'早餐',key:'早餐'}]}
  };
  var HOT_KEYWORDS = ['红烧肉','糖醋排骨','番茄炒蛋','可乐鸡翅','麻婆豆腐','鱼香肉丝','宫保鸡丁','酸菜鱼','蒜蓉西兰花','土豆丝'];
  var HOME_KEYS = ['家常菜','川菜','红烧','蛋糕'];

  // ============ 统一接口：模拟后端 /api/* 的返回 ============
  function apiDirect(path, cb, fail) {
    var q = {};
    var qi = path.indexOf('?');
    if (qi >= 0) {
      var parts = path.slice(qi + 1).split('&');
      for (var i = 0; i < parts.length; i++) {
        var kv = parts[i].split('=');
        q[kv[0]] = decodeURIComponent(kv[1] || '');
      }
      path = path.slice(0, qi);
    }

    if (path === '/api/categories') {
      cb({ code: 200, data: CATEGORIES }); return;
    }
    if (path === '/api/hot-keywords') {
      cb({ code: 200, data: HOT_KEYWORDS }); return;
    }
    if (path === '/api/search' || path === '/api/category') {
      var key = q.q || q.key || '';
      var page = parseInt(q.page, 10) || 1;
      if (!key) { cb({ code: 400, msg: '缺少关键词' }); return; }
      queryOfficial(key, 20, page, function (r) {
        cb({ code: 200, keyword: key, list: r.list, page: r.page, hasMore: r.hasMore, source: r.source });
      }, fail);
      return;
    }
    if (path === '/api/home') {
      var sections = [], left = HOME_KEYS.length, done = false;
      for (var h = 0; h < HOME_KEYS.length; h++) {
        (function (idx, k) {
          queryOfficial(k, 6, 1, function (r) {
            if (done) return;
            sections[idx] = { title: k, key: k, list: r.list.slice(0, 6) };
            left--;
            if (left === 0) { cb({ code: 200, sections: sections, hotKeywords: HOT_KEYWORDS, source: '在线数据' }); }
          }, function () {
            if (done) return;
            sections[idx] = { title: k, key: k, list: [] };
            left--;
            if (left === 0) { cb({ code: 200, sections: sections, hotKeywords: HOT_KEYWORDS, source: '在线数据' }); }
          });
        })(h, HOME_KEYS[h]);
      }
      return;
    }
    if (path === '/api/detail') {
      var id = q.id || '', name = q.name || '';
      if (!id) { cb({ code: 400, msg: '缺少ID' }); return; }
      var ck = 'd:' + id;
      var hit = cacheGet(ck);
      if (hit) { cb({ code: 200, data: hit, source: '在线数据' }); return; }
      // 用菜名做 key 查，优先精确匹配 id
      var searchKey = name || id;
      queryOfficialRaw(searchKey, 30, 1, function (dataArr) {
        var raw = null;
        for (var j = 0; j < dataArr.length; j++) {
          if (String(dataArr[j].id) === String(id)) { raw = dataArr[j]; break; }
        }
        if (!raw && dataArr.length) raw = dataArr[0];
        if (!raw) { cb({ code: 404, msg: '未找到该菜谱' }); return; }
        var detail = cleanDetail(raw);
        detail.id = String(id);
        cacheSet(ck, detail);
        cb({ code: 200, data: detail, source: '在线数据' });
      }, fail);
      return;
    }
    if (path === '/api/video') {
      var vcode = q.code || '';
      if (!vcode) { cb({ code: 400, msg: '缺少code' }); return; }
      getVideoUrl(vcode, function (r) { cb(r); }, function (e) {
        cb({ code: 500, msg: e.message || '视频加载失败' });
      });
      return;
    }
    if (path === '/api/health') {
      cb({ code: 200, status: 'ok', mode: 'direct', time: new Date().toISOString() });
      return;
    }
    cb({ code: 404, msg: '未知接口' });
  }

  // 获取原始数据数组（详情精确匹配用）
  function queryOfficialRaw(key, num, pn, cb, fail) {
    var url = OFFICIAL_HOST + '/caipu/relateList?key=' + encodeURIComponent(key) +
              '&fmt=json&num=' + num + '&pn=' + pn;
    nativeGet(url, function (json) {
      if (String(json.code) === '200' && json.data) cb(json.data);
      else if (fail) fail(new Error('官网无数据'));
    }, fail);
  }

  // ============ 视频：实时抓取详情页 m3u8（签名动态，禁止缓存） ============
  function extractM3u8(html) {
    var m = html.match(/<source[^>]+src=["']([^"']+\.m3u8[^"']*)["']/i);
    if (!m) {
      var m2 = html.match(/(https?:[^"'\s]+\.m3u8[^"'\s]*)/i);
      m = m2;
    }
    if (!m) return '';
    return m[1].replace(/&amp;/g, '&');
  }
  function getVideoUrl(code, cb, fail) {
    if (!code) { if (fail) fail(new Error('缺少菜谱code')); return; }
    var url = OFFICIAL_HOST + '/caipu/' + code + '.html';
    nativeGetText(url, function (html) {
      var m3u8 = extractM3u8(html);
      if (!m3u8) { if (fail) fail(new Error('该菜谱暂无视频')); return; }
      // 从 m3u8 所在页面推断封面（大图）
      cb({ code: 200, m3u8: m3u8, codeId: String(code) });
    }, fail);
  }

  global.XH_DIRECT = {
    isDirect: function () {
      // Capacitor（当前APK）：原生平台走 CapacitorHttp 直连
      if (isCapacitor()) return true;
      // 5+App（HBuilderX，备用）：plus XHR
      return !!(global.plus && global.plus.net && global.plus.net.XMLHttpRequest);
    },
    api: apiDirect,
    getVideoUrl: getVideoUrl
  };
})(window);
