/**
 * 香哈纯净版菜谱 App - 前端逻辑（ES5 兼容版）
 * 兼容 Android 5/6 老 WebView：无 async/await、无箭头函数、无模板字符串、无 const/let
 * 所有数据通过 XH_CONFIG.apiUrl() 拼出的地址请求，后端转发自香哈网官网
 */

(function () {
  'use strict';

  // ============ 老内核补丁（ES5 缺失的 API） ============
  // Object.values 在 Android 5/6 老 WebView（Chrome 37~50）不支持
  if (!Object.values) {
    Object.values = function (obj) {
      var arr = [];
      for (var k in obj) { if (Object.prototype.hasOwnProperty.call(obj, k)) arr.push(obj[k]); }
      return arr;
    };
  }

  // ============ 工具函数（ES5） ============
  function apiUrl(path) {
    return (window.XH_CONFIG ? window.XH_CONFIG.apiUrl(path) : path);
  }

  // ============ 版本更新（公开静态清单，无需后端）============
  // GitCode 公开仓库：contents 接口匿名可读，返回 base64 内容；
  // APK 的 download_url 也来自该接口，不依赖 raw.gitcode.com 的预览路径。
  var UPDATE_MANIFEST_URL = 'https://api.atomgit.com/api/v5/repos/qq_40739261/cookMenu/contents/release/version.json';
  var APK_API_BASE = 'https://api.atomgit.com/api/v5/repos/qq_40739261/cookMenu/contents/release/';
  var APP_VERSION_CODE = 12;
  var APP_VERSION_NAME = '1.2';
  var HISTORY_VERSIONS = [
    { version: '1.0', code: 10, apkName: 'cookmenu-v1.0.apk', sizeText: '3.7 MB', size: 0, md5: '', downloadUrl: '', features: ['纯图文菜谱：分类、搜索、详情、用料和步骤', '本地收藏、保存图文长图'] },
    { version: '1.1', code: 11, apkName: 'cookmenu-v1.1.apk', sizeText: '3.9 MB', size: 0, md5: '', downloadUrl: '', features: ['新增视频教程播放、全屏和快进快退', '支持下载视频教程'] },
    { version: '1.2', code: 12, apkName: 'cookmenu-v1.2.apk', sizeText: '5.7 MB', size: 0, md5: '', downloadUrl: '', features: ['新增 20 套主题皮肤'] }
  ];

  function b64ToUtf8(b64) {
    try {
      if (!b64) return '';
      b64 = String(b64).replace(/\s/g, '');
      if (typeof atob !== 'function') return '';
      var bin = atob(b64);
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      if (typeof TextDecoder === 'function') return new TextDecoder('utf-8').decode(bytes);
      return decodeURIComponent(escape(bin));
    } catch (e) { return ''; }
  }
  function parseUpdateManifest(res) {
    if (!res) return null;
    var text = '';
    if (res.content) text = b64ToUtf8(res.content);
    else if (res.data && res.data.content) text = b64ToUtf8(res.data.content);
    else if (res.versionCode) return res;
    if (!text) return null;
    try { return JSON.parse(text); } catch (e) { return null; }
  }

  // 用 XHR 实现 GET JSON，兼容无 fetch 的老 WebView
  function request(url, cb, fail) {
    var xhr = new XMLHttpRequest();
    xhr.open('GET', url, true);
    xhr.timeout = 15000;
    xhr.onreadystatechange = function () {
      if (xhr.readyState === 4) {
        if (xhr.status >= 200 && xhr.status < 300) {
          try { cb(JSON.parse(xhr.responseText)); }
          catch (e) { if (fail) fail(e); }
        } else if (fail) { fail(new Error('HTTP ' + xhr.status)); }
      }
    };
    xhr.ontimeout = function () { if (fail) fail(new Error('timeout')); };
    xhr.onerror = function () { if (fail) fail(new Error('network')); };
    try { xhr.send(); } catch (e) { if (fail) fail(e); }
  }

  function api(path, cb, fail) {
    // 5+App 打包环境：直接请求官网，无需后端
    if (window.XH_DIRECT && window.XH_DIRECT.isDirect()) {
      window.XH_DIRECT.api(path, cb, function (e) {
        // 直连失败时回退到本地后端（若配置了 apiBase）
        var base = window.XH_CONFIG ? window.XH_CONFIG.apiBase : '';
        if (base) { request(apiUrl(path), cb, fail); }
        else if (fail) { fail(e); }
      });
      return;
    }
    // 普通浏览器：走本地后端 /api/*
    request(apiUrl(path), cb, fail);
  }

  // 并发请求（替代 Promise.all）
  function apiParallel(paths, done, fail) {
    var results = new Array(paths.length);
    var left = paths.length;
    var failed = false;
    if (!left) { done([]); return; }
    for (var i = 0; i < paths.length; i++) {
      (function (idx) {
        api(paths[idx], function (r) {
          if (failed) return;
          results[idx] = r;
          left--;
          if (left === 0) done(results);
        }, function (e) { if (!failed) { failed = true; if (fail) fail(e); } });
      })(i);
    }
  }

  function fmtNum(n) {
    n = Number(n) || 0;
    if (n >= 10000) return (n / 10000).toFixed(1) + '万';
    return String(n);
  }
  var DIFF_MAP = { '0': '简单', '1': '中等', '2': '进阶' };
  function diffText(d) { return DIFF_MAP[String(d)] || '简单'; }

  function val(obj, key) { return Object.prototype.hasOwnProperty.call(obj, key); }

  // ============ 内联 SVG 图标库（统一风格，跨机型一致） ============
  function ico(inner) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + inner + '</svg>';
  }
  var CATEGORY_ICONS = {
    caishi: ico('<path d="M3 11h18c0 5.5-4 8.5-9 8.5S3 16.5 3 11z"/><path d="M2 11h20"/><path d="M8 7.5c0-1.4 1-1.9 1-3.3M12 7.5c0-1.4 1-1.9 1-3.3M16 7.5c0-1.4 1-1.9 1-3.3"/>'),
    caixi: ico('<path d="M6 6.5c.6 7.5 4.3 12 10.5 12 1.9 0 3.2-1.1 3.2-2.4 0-1.9-2.8-1.9-3.8-3.8-1.2-2.3.3-4.3 1.8-5.4"/><path d="M18.7 6.9c-.2-2.2 1-3.4 2.3-3.4"/>'),
    hongbei: ico('<path d="M4 20.5h16v-8.2a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8.2z"/><path d="M4 14.5h16"/><path d="M9 10.3V6.6m3 3.7V5.2m3 5.1V7.4"/><path d="M3 20.5h18"/>'),
    zhushi: ico('<path d="M3 11h18c0 5.5-4 8.5-9 8.5S3 16.5 3 11z"/><path d="M2 11h20"/><path d="M7 8c1.5-1 2.5 1 4 0s2.5 1 4 0 2-.5 2.5-1"/>'),
    qiju: ico('<path d="M4 10.5h15v3.2a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5v-3.2z"/><path d="M19 11.5h2.5"/><path d="M8 7.4c0-1.1 1-1.5 1-2.6M12 7.4c0-1.1 1-1.5 1-2.6M16 7.4c0-1.1 1-1.5 1-2.6"/>'),
    fangshi: ico('<path d="M12 21.5c4.1 0 7.2-2.9 7.2-7 0-3-2-5.2-3.1-7.2-1 2.1-2.1 2.3-3.1 4.2-1-2.1-2-4.3-2.1-6.3-3.1 3.1-6.1 6.2-6.1 9.4 0 4.1 3.1 6.9 7.2 6.9z"/>'),
    shicai: ico('<path d="M20.5 3.5C10 3.5 4 8.8 4 15.8c0 2.2 1.2 4.2 3.2 4.2 7 0 13.3-6 13.3-16.5z"/><path d="M4.5 20.5c3-5.2 7-9 12-12"/>'),
    liaoli: ico('<path d="M12 21s-8.2-5-8.2-11.2A4.6 4.6 0 0 1 12 6.9a4.6 4.6 0 0 1 8.2 2.9C20.2 16 12 21 12 21z"/><path d="M12 10.5v4m-2-2h4"/>')
  };
  var TAB_ICONS = {
    home: ico('<path d="M3.5 10.5 12 3.5l8.5 7"/><path d="M5.5 9.5V20a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1V9.5"/><path d="M9.5 21v-7h5v7"/>'),
    category: ico('<rect x="3" y="3" width="7.5" height="7.5" rx="1.6"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.6"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.6"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.6"/>'),
    favorites: ico('<path d="M12 21s-8.2-5-8.2-11.2A4.6 4.6 0 0 1 12 6.9a4.6 4.6 0 0 1 8.2 2.9C20.2 16 12 21 12 21z"/>'),
    profile: ico('<circle cx="12" cy="8" r="4"/><path d="M4.5 21c0-4.2 3.4-7 7.5-7s7.5 2.8 7.5 7"/>')
  };
  function applyCategoryIcons(list) {
    for (var i = 0; i < list.length; i++) {
      list[i].iconSvg = CATEGORY_ICONS[list[i].id] || '';
    }
    return list;
  }

  // ============ 皮肤系统（20套）============
  // 顺序与 public/images/skins/skin1~20.jpg 一一对应
  // nav 为该皮肤固定栏的遮罩浓度，逐套单独调过：
  // 浅色皮肤 0.22~0.28，深色皮肤 0.30~0.34；模糊降到约 2px，皮肤只比原图略糊。
  var SKINS = [
    { n: 1,  name: '暗黑',     dark: true,  nav: 0.32, c1: '#1a1a1e', c2: '#2d2d35', ac: '#E8734A', ad: '#C85A34' },
    { n: 2,  name: '科技蓝',   dark: true,  nav: 0.34, c1: '#0a1e3c', c2: '#123c6b', ac: '#3B82F6', ad: '#2563D6' },
    { n: 3,  name: '暖橙',     dark: false, nav: 0.28, c1: '#FFF0E2', c2: '#FFD9B3', ac: '#D97B3B', ad: '#B85F26', navText: '#6B3419', navActive: '#B85F26' },
    { n: 4,  name: '清新绿',   dark: false, nav: 0.24, c1: '#E8F5EC', c2: '#D4EBDD', ac: '#3FA37A', ad: '#2E8A64' },
    { n: 5,  name: '极简白',   dark: false, nav: 0.26, c1: '#FFFFFF', c2: '#F2F2F2', ac: '#6B7280', ad: '#4B5563' },
    { n: 6,  name: '国风水墨', dark: false, nav: 0.27, c1: '#F2F0E9', c2: '#DFE0D6', ac: '#7A8B6F', ad: '#5E6E55', navText: '#3E4638', navActive: '#4F6145' },
    { n: 7,  name: '复古纸质', dark: false, nav: 0.27, c1: '#F5EBD8', c2: '#E8D9BC', ac: '#A07850', ad: '#825C36', navText: '#5A4130', navActive: '#825C36' },
    { n: 8,  name: '霓虹紫',   dark: true,  nav: 0.32, c1: '#1a0b2e', c2: '#3d1a63', ac: '#A975D4', ad: '#8B55B8' },
    { n: 9,  name: '奶油粉',   dark: false, nav: 0.24, c1: '#FFF0F3', c2: '#FFDDE6', ac: '#E879A8', ad: '#C85A88' },
    { n: 10, name: '深空灰',   dark: true,  nav: 0.34, c1: '#2a2d34', c2: '#454a55', ac: '#8494AD', ad: '#6A7A93' },
    { n: 11, name: '竹影',     dark: false, nav: 0.24, c1: '#EAF2E8', c2: '#D6E6D2', ac: '#5A9E6E', ad: '#428357' },
    { n: 12, name: '深夜蓝',   dark: true,  nav: 0.34, c1: '#0d1b2a', c2: '#1b3a5c', ac: '#4A80C4', ad: '#3568A8' },
    { n: 13, name: '赛博夜',   dark: true,  nav: 0.32, c1: '#12061f', c2: '#2d1152', ac: '#B06BD0', ad: '#924BB2' },
    { n: 14, name: '青河',     dark: true,  nav: 0.32, c1: '#0a2e2e', c2: '#155858', ac: '#2FA89B', ad: '#218A7E' },
    { n: 15, name: '星穹',     dark: true,  nav: 0.34, c1: '#0b1026', c2: '#1e2a55', ac: '#6C7BC4', ad: '#5260A8' },
    { n: 16, name: '熔岩',     dark: true,  nav: 0.34, c1: '#2b0f08', c2: '#5c1e0e', ac: '#D9603A', ad: '#B84724' },
    { n: 17, name: '糖果泡泡', dark: false, nav: 0.22, c1: '#FFF3FA', c2: '#FCE0F0', ac: '#E07BB8', ad: '#C25D99' },
    { n: 18, name: '奶油云',   dark: false, nav: 0.26, c1: '#FFF8EE', c2: '#F5E9D6', ac: '#C88B4A', ad: '#A86E32' },
    { n: 19, name: '云雾',     dark: false, nav: 0.26, c1: '#EFF3F6', c2: '#DCE6EE', ac: '#5E8CA8', ad: '#45738E', navText: '#3E5668', navActive: '#45738E' },
    { n: 20, name: '灵泉',     dark: true,  nav: 0.32, c1: '#0a2420', c2: '#14473c', ac: '#3FA88C', ad: '#2E8A70' }
  ];
  var SKIN_KEY = 'xiangha_skin';
  var FEATURES = window.XH_FEATURES || { skin: true, video: true };
  function hexToRgba(hex, a) {
    var h = hex.replace('#', '');
    if (h.length === 3) h = h.charAt(0)+h.charAt(0)+h.charAt(1)+h.charAt(1)+h.charAt(2)+h.charAt(2);
    var r = parseInt(h.slice(0,2), 16), g = parseInt(h.slice(2,4), 16), b = parseInt(h.slice(4,6), 16);
    return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')';
  }
  function loadSkin() {
    var n = parseInt(localStorage.getItem(SKIN_KEY), 10);
    if (!n || n < 1 || n > SKINS.length) n = 4; // 默认清新绿
    return n;
  }
  function applySkin(n) {
    var s = SKINS[n - 1] || SKINS[3];
    var root = document.documentElement;
    if (!FEATURES.skin) {
      // 无皮肤版本：固定默认主题，不加载任何皮肤图片
      root.style.setProperty('--skin-bg', 'none');
      root.style.setProperty('--skin-c1', '#E8F5EC');
      root.style.setProperty('--skin-c2', '#D4EBDD');
      root.style.setProperty('--primary', '#3FA37A');
      root.style.setProperty('--primary-dark', '#2E8A64');
      root.style.setProperty('--primary-soft', '#3FA37A');
      root.style.setProperty('--primary-light', hexToRgba('#3FA37A', 0.14));
      root.style.setProperty('--skin-nav-a', hexToRgba('#E8F5EC', 0.34));
      root.style.setProperty('--skin-nav-b', hexToRgba('#D4EBDD', 0.34));
      root.style.setProperty('--skin-tab-text', '#6E6860');
      root.style.setProperty('--skin-tab-active', '#3FA37A');
      root.setAttribute('data-skin', 'light');
      return;
    }
    // 用根绝对路径，避免 CSS 变量在样式表/文档两处解析相对路径不一致导致 404
    root.style.setProperty('--skin-bg', 'url("/images/skins/skin' + s.n + '.jpg")');
    root.style.setProperty('--skin-c1', s.c1);
    root.style.setProperty('--skin-c2', s.c2);
    // 主题色联动：按钮/选中态/标签/图标/导航选中 全部跟随皮肤
    root.style.setProperty('--primary', s.ac);
    root.style.setProperty('--primary-dark', s.ad);
    root.style.setProperty('--primary-soft', s.ac);
    // 淡底：主题色 + 透明（用于表头/选中背景）
    root.style.setProperty('--primary-light', hexToRgba(s.ac, 0.14));
    // 导航/标题栏：皮肤主色半透明遮罩（不是纯白/纯黑），
    // 既透出皮肤纹理、又把 fixed 背景切片染成皮肤主色，避免灰白割裂
    root.style.setProperty('--skin-nav', hexToRgba(s.c1, s.nav));
    // 固定栏磨砂用 c1→c2 渐变，遮罩浓度逐皮肤配置，避免一份参数走天下导致部分皮肤糊成一片
    root.style.setProperty('--skin-nav-a', hexToRgba(s.c1, s.nav));
    root.style.setProperty('--skin-nav-b', hexToRgba(s.c2, s.nav));
    // 底部导航文字：默认跟随皮肤文本色，个别浅色皮肤单独加深，避免发灰看不清
    root.style.setProperty('--skin-tab-text', s.navText || (s.dark ? '#C4BEB6' : '#6E6860'));
    root.style.setProperty('--skin-tab-active', s.navActive || s.ac);
    root.setAttribute('data-skin', s.dark ? 'dark' : 'light');
    try { localStorage.setItem(SKIN_KEY, String(n)); } catch (e) {}
  }

  // 收藏（localStorage）
  var FAV_KEY = 'xiangha_pure_favs';
  var HIST_KEY = 'xiangha_pure_history';
  function loadFavs() { try { return JSON.parse(localStorage.getItem(FAV_KEY) || '[]'); } catch (e) { return []; } }
  function saveFavs(v) { localStorage.setItem(FAV_KEY, JSON.stringify(v)); }
  function loadHistory() { try { return JSON.parse(localStorage.getItem(HIST_KEY) || '[]'); } catch (e) { return []; } }
  function saveHistory(v) { localStorage.setItem(HIST_KEY, JSON.stringify(v.slice(0, 10))); }

  // ============ 各页面组件（ES5） ============
  var HomeComp = {
    template: '#tpl-home',
    data: function () { return { categories: [], homeSections: [], homeLoading: true }; },
    mounted: function () { this.load(); },
    methods: {
      fmtNum: fmtNum, diffText: diffText,
      load: function () {
        var self = this;
        self.homeLoading = true;
        apiParallel(['/api/categories', '/api/home'], function (res) {
          var catRes = res[0], homeRes = res[1];
          self.categories = applyCategoryIcons(Object.values(catRes.data || {}));
          self.homeSections = homeRes.sections || [];
          self.homeLoading = false;
        }, function () {
          self.$root.showToast('数据加载失败，请检查网络');
          self.homeLoading = false;
        });
      },
      reload: function () { this.load(); }
    }
  };

  var CategoryComp = {
    template: '#tpl-category',
    computed: {
      // 标签栏已提升到根组件，这里只读取根状态，避免两套背景/两套状态
      currentCat: function () {
        var list = this.$root.categories || [];
        for (var i = 0; i < list.length; i++) {
          if (list[i].id === this.$root.activeDim) return list[i];
        }
        return { name: '', icon: '', iconSvg: '', color: '#FF6B35', items: [] };
      }
    }
  };

  var ListComp = {
    template: '#tpl-list',
    data: function () { return { title: '', key: '', list: [], page: 1, hasMore: true, loading: false, loaded: false }; },
    mounted: function () { this.init(); },
    beforeDestroy: function () {
      var sc = this.$root.scroller();
      if (sc) sc.removeEventListener('scroll', this.onScroll);
      else window.removeEventListener('scroll', this.onScroll);
    },
    methods: {
      fmtNum: fmtNum, diffText: diffText,
      init: function () {
        var p = this.$root.params || {};
        this.title = p.title || '菜谱列表';
        this.key = p.key || '';
        this.list = []; this.page = 1; this.hasMore = true; this.loaded = false;
        var self = this;
        this.fetchList();
        this.onScroll = function () {
          if (self.loading || !self.hasMore) return;
          var el = self.$root.scroller();
          if (!el) return;
          var nearBottom = el.clientHeight + el.scrollTop >= el.scrollHeight - 150;
          if (nearBottom) self.loadMore();
        };
        var sc = this.$root.scroller();
        if (sc) sc.addEventListener('scroll', this.onScroll, { passive: true });
        else window.addEventListener('scroll', this.onScroll);
      },
      fetchList: function () {
        var self = this;
        self.loading = true;
        api('/api/category?key=' + encodeURIComponent(self.key) + '&page=' + self.page, function (r) {
          if (r.code === 200) {
            self.list = self.list.concat(r.list || []);
            self.hasMore = r.hasMore;
            self.$root.listCount = self.list.length;   // 同步到全局固定头部
          }
          self.loading = false; self.loaded = true;
        }, function () {
          self.$root.showToast('加载失败');
          self.loading = false; self.loaded = true;
        });
      },
      loadMore: function () { if (this.hasMore && !this.loading) { this.page++; this.fetchList(); } },
      reload: function () {
        this.list = []; this.page = 1; this.hasMore = true; this.loaded = false;
        this.fetchList();
      }
    }
  };

  var SearchComp = {
    template: '#tpl-search',
    data: function () { return { keyword: '', hotKeywords: [], history: loadHistory() }; },
    mounted: function () {
      var self = this;
      api('/api/hot-keywords', function (r) { self.hotKeywords = r.data || []; });
      this.$nextTick(function () { if (self.$refs.input) self.$refs.input.focus(); });
    },
    methods: {
      doSearch: function () {
        var kw = (this.keyword || '').trim();
        if (!kw) { this.$root.showToast('请输入关键词'); return; }
        var h = loadHistory().filter(function (x) { return x !== kw; });
        h.unshift(kw); saveHistory(h); this.history = loadHistory();
        this.$root.goList(kw, kw, 'search');
      },
      searchWord: function (w) { this.keyword = w; this.doSearch(); },
      clearHistory: function () { saveHistory([]); this.history = []; }
    }
  };

  var DetailComp = {
    template: '#tpl-detail',
    data: function () { return { detail: null, loading: true, isFav: false, preview: '', saving: false }; },
    mounted: function () { this.$root.detailReady = false; this.load(); },
    beforeDestroy: function () { this.$root.detailReady = false; },
    computed: {
      allIngredients: function () {
        var arr = [];
        var d = this.detail;
        if (!d) return arr;
        if (d.mainIngredients && d.mainIngredients.length) {
          arr.push({ isGroup: true, name: '主料' });
          for (var i = 0; i < d.mainIngredients.length; i++) {
            arr.push({ name: d.mainIngredients[i].name, amount: d.mainIngredients[i].amount });
          }
        }
        if (d.auxIngredients && d.auxIngredients.length) {
          arr.push({ isGroup: true, name: '辅料' });
          for (var j = 0; j < d.auxIngredients.length; j++) {
            arr.push({ name: d.auxIngredients[j].name, amount: d.auxIngredients[j].amount });
          }
        }
        return arr;
      }
    },
    methods: {
      fmtNum: fmtNum, diffText: diffText,
      load: function () {
        var self = this;
        var p = this.$root.params || {};
        self.loading = true;
        api('/api/detail?id=' + encodeURIComponent(p.id) + '&name=' + encodeURIComponent(p.name || ''), function (r) {
          if (r.code === 200) {
            self.detail = r.data;
            // 用列表透传的准确信息修正（详情接口 id 匹配可能 fallback 到相似菜）
            if (p.code) self.detail.code = String(p.code);
            if (p.hasVideo !== undefined) self.detail.hasVideo = Number(p.hasVideo);
            if (p.img) self.detail.img = p.img;
            var favs = loadFavs();
            self.isFav = favs.some(function (f) { return String(f.id) === String(r.data.id); });
          }
          self.loading = false;
          self.$root.detailReady = !!self.detail;
        }, function () {
          self.$root.showToast('加载失败');
          self.loading = false;
          self.$root.detailReady = false;
        });
      },
      toggleFav: function () {
        if (!this.detail) return;
        var favs = loadFavs();
        var self = this;
        var idx = -1;
        for (var i = 0; i < favs.length; i++) { if (String(favs[i].id) === String(self.detail.id)) { idx = i; break; } }
        if (idx >= 0) { favs.splice(idx, 1); this.isFav = false; this.$root.showToast('已取消收藏'); }
        else {
          favs.unshift({ id: this.detail.id, name: this.detail.name, img: this.detail.img, takeTime: this.detail.takeTime });
          this.isFav = true; this.$root.showToast('收藏成功');
        }
        saveFavs(favs);
      },
      previewImage: function (url) { this.preview = url; },
      // 保存整篇菜谱为长图到相册
      saveLongImage: function () {
        var self = this;
        if (!self.detail || self.saving) return;
        if (!window.XH_LONGIMAGE) { self.$root.showToast('保存功能未就绪'); return; }
        self.saving = true;
        self.$root.showToast('正在生成长图...');
        window.XH_LONGIMAGE.render(self.detail, self.allIngredients, function (dataUrl) {
          // 原生环境（Capacitor APK）：保存到相册
          if (window.XHNative && window.XHNative.saveImage) {
            window.XH_SAVE_CALLBACK = function (ok) {
              self.saving = false;
              if (!ok) self.$root.showToast('保存失败，请重试');
            };
            try {
              window.XHNative.saveImage(dataUrl, '菜谱_' + self.detail.name);
              // 兜底：8秒后若原生无回调，恢复按钮
              setTimeout(function () { if (self.saving) self.saving = false; }, 8000);
            } catch (e) {
              self.saving = false;
              self.$root.showToast('保存失败，请重试');
            }
          } else {
            // 浏览器环境：触发下载
            try {
              var a = document.createElement('a');
              a.href = dataUrl;
              a.download = '菜谱_' + self.detail.name + '.png';
              document.body.appendChild(a);
              a.click();
              document.body.removeChild(a);
              self.saving = false;
              self.$root.showToast('长图已下载');
            } catch (e) {
              self.saving = false;
              self.$root.showToast('保存失败，请重试');
            }
          }
        }, function () {
          self.saving = false;
          self.$root.showToast('生成失败，请重试');
        });
      }
    }
  };

  // ============ 视频播放页（全屏 / 快进快退 / 下载）============
  var VideoComp = {
    template: '#tpl-video',
    data: function () {
      return {
        videoUrl: '', loading: true, error: '',
        playing: false, currentTime: 0, duration: 0,
        showControls: true, downloading: false, downloadPct: 0,
        hls: null, player: null, _hideTimer: null
      };
    },
    computed: {
      poster: function () {
        var p = this.$root.params || {};
        return p.img || '';
      },
      title: function () {
        var p = this.$root.params || {};
        return p.name || '视频教程';
      },
      timeText: function () { return fmtTime(this.currentTime) + ' / ' + fmtTime(this.duration); }
    },
    mounted: function () { this.initVideo(); },
    beforeDestroy: function () {
      if (this._hideTimer) clearTimeout(this._hideTimer);
      this.destroyPlayer();
    },
    methods: {
      initVideo: function () {
        var self = this;
        var p = this.$root.params || {};
        // 视频抓取必须用详情页 code（URL里的编号），不是列表 id
        var code = p.code || p.id || '';
        if (!code) { self.error = '缺少菜谱信息'; self.loading = false; return; }
        api('/api/video?code=' + encodeURIComponent(code), function (r) {
          if (r.code === 200 && r.m3u8) {
            self.videoUrl = r.m3u8;
            self.loading = false;
            self.$nextTick(function () { self.setupPlayer(); });
          } else {
            self.error = r.msg || '视频暂时无法加载';
            self.loading = false;
          }
        }, function () {
          self.error = '网络异常，请重试';
          self.loading = false;
        });
      },
      setupPlayer: function () {
        var self = this;
        var video = document.getElementById('xh-video');
        if (!video) return;
        self.player = video;
        // HLS：Android 原生支持则直接播，否则用 hls.js
        if (video.canPlayType('application/vnd.apple.mpegurl')) {
          video.src = self.videoUrl;
        } else if (window.Hls && window.Hls.isSupported()) {
          var hls = new window.Hls({ enableWorker: true, lowLatencyMode: false });
          hls.loadSource(self.videoUrl);
          hls.attachMedia(video);
          hls.on(window.Hls.Events.MANIFEST_PARSED, function () { video.play().catch(function () {}); });
          hls.on(window.Hls.Events.ERROR, function (evt, data) {
            if (data && data.fatal) { self.error = '视频播放失败，请重试'; }
          });
          self.hls = hls;
        } else {
          self.error = '当前设备不支持视频播放';
          return;
        }
        video.addEventListener('timeupdate', function () {
          self.currentTime = video.currentTime || 0;
          if (self.duration <= 0 && video.duration) self.duration = video.duration;
        });
        video.addEventListener('loadedmetadata', function () { self.duration = video.duration || 0; });
        video.addEventListener('play', function () { self.playing = true; self.kickHide(); });
        video.addEventListener('pause', function () { self.playing = false; self.showControls = true; });
        video.addEventListener('ended', function () { self.playing = false; self.showControls = true; });
        video.play().catch(function () {});
      },
      destroyPlayer: function () {
        if (this.hls) { try { this.hls.destroy(); } catch (e) {} this.hls = null; }
        if (this.player) { try { this.player.pause(); } catch (e) {} this.player = null; }
      },
      togglePlay: function () {
        var v = this.player;
        if (!v) return;
        if (v.paused) { v.play().catch(function () {}); } else { v.pause(); }
      },
      seek: function (e) {
        var v = this.player;
        if (!v || !this.duration) return;
        var rect = e.currentTarget.getBoundingClientRect();
        var ratio = (e.clientX - rect.left) / rect.width;
        if (ratio < 0) ratio = 0; if (ratio > 1) ratio = 1;
        v.currentTime = ratio * this.duration;
      },
      skip: function (sec) {
        var v = this.player;
        if (!v) return;
        v.currentTime = Math.max(0, Math.min(this.duration || 0, v.currentTime + sec));
      },
      fullscreen: function () {
        var el = document.getElementById('xh-video-wrap');
        if (!el) return;
        if (el.requestFullscreen) el.requestFullscreen().catch(function () {});
        else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
      },
      touchToggle: function () {
        var self = this;
        self.showControls = !self.showControls;
        if (self.showControls) self.kickHide();
      },
      kickHide: function () {
        var self = this;
        if (self._hideTimer) clearTimeout(self._hideTimer);
        self._hideTimer = setTimeout(function () {
          if (self.playing) self.showControls = false;
        }, 3500);
      },
      // 下载：预览阶段拉取TS分片并统计进度，真机打包阶段转 mp4 存相册
      download: function () {
        var self = this;
        if (self.downloading || !self.videoUrl) return;
        self.downloading = true; self.downloadPct = 0;

        // 真机（Capacitor APK）：交给原生层下载 HLS 分片并合并保存
        if (window.XHVideo && window.XHVideo.saveVideo) {
          self.$root.showToast('正在下载视频，请稍候...');
          window.XH_SAVE_VIDEO_PROGRESS = function (pct) { self.downloadPct = pct; };
          window.XH_SAVE_VIDEO_CALLBACK = function (ok) {
            self.downloading = false; self.downloadPct = 0;
          };
          try {
            window.XHVideo.saveVideo(self.videoUrl, '菜谱视频_' + self.title);
          } catch (e) {
            self.downloading = false;
            self.$root.showToast('下载失败，请重试');
          }
          return;
        }

        // 浏览器预览：拉取分片模拟真实进度
        self.$root.showToast('正在准备视频...');
        var xhr = new XMLHttpRequest();
        xhr.open('GET', self.videoUrl, true);
        xhr.onreadystatechange = function () {
          if (xhr.readyState !== 4) return;
          if (xhr.status < 200 || xhr.status >= 300) {
            self.downloading = false; self.$root.showToast('下载失败，请重试'); return;
          }
          var lines = xhr.responseText.split(/\r?\n/), segs = [];
          for (var i = 0; i < lines.length; i++) {
            var l = lines[i].trim();
            if (l && l.charAt(0) !== '#') segs.push(l);
          }
          if (!segs.length) { self.downloading = false; self.$root.showToast('暂无可下载内容'); return; }
          var ok = 0, total = segs.length;
          for (var j = 0; j < total; j++) {
            (function () {
              var x = new XMLHttpRequest();
              x.open('GET', segs[j].charAt(0) === '/' ? ('https://v3.cdn.xiangha.cn' + segs[j]) : segs[j], true);
              x.onreadystatechange = function () {
                if (x.readyState !== 4) return;
                ok++;
                self.downloadPct = Math.round(ok * 100 / total);
                if (ok >= total) {
                  self.downloading = false;
                  self.$root.showToast('预览模式：已拉取 ' + total + ' 段（APK中存为视频文件）');
                }
              };
              x.send();
            })();
          }
        };
        xhr.send();
      }
    }
  };

  function fmtTime(sec) {
    sec = Math.floor(sec || 0);
    var m = Math.floor(sec / 60), s = sec % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }
  // ============ 换肤页 ============
  var SkinComp = {
    template: '#tpl-skin',
    data: function () { return { skins: SKINS, current: this.$root.skin }; },
    methods: {
      pick: function (n) {
        this.current = n;
        this.$root.setSkin(n);
        this.$root.showToast('已切换：' + SKINS[n - 1].name);
      }
    }
  };

  var FavoritesComp = {
    template: '#tpl-favorites',
    data: function () { return { favorites: loadFavs() }; },
    mounted: function () {
      var self = this;
      this.$root.$on('fav-changed', function () { self.favorites = loadFavs(); });
    },
    methods: {
      removeFav: function (id) {
        saveFavs(loadFavs().filter(function (f) { return String(f.id) !== String(id); }));
        this.favorites = loadFavs();
        this.$root.showToast('已取消收藏');
      },
      reload: function () { this.favorites = loadFavs(); }
    }
  };

  var ProfileComp = {
    template: '#tpl-profile',
    data: function () { return { currentSkinName: SKINS[this.$root.skin - 1].name }; },
    methods: {
      clearCache: function () {
        if ('caches' in window) { caches.keys().then(function (keys) { return Promise.all(keys.map(function (k) { return caches['delete'](k); })); }); }
        this.$root.showToast('缓存已清除');
      }
    }
  };

  var HistoryComp = {
    template: '#tpl-history',
    computed: { versions: function () { return HISTORY_VERSIONS; } }
  };

  // ============ 主应用 ============
  var COMPONENTS = {
    home: HomeComp, category: CategoryComp, list: ListComp,
    search: SearchComp, detail: DetailComp,
    favorites: FavoritesComp, profile: ProfileComp, history: HistoryComp
  };
  if (FEATURES.video) COMPONENTS.video = VideoComp;
  if (FEATURES.skin) COMPONENTS.skin = SkinComp;

  var TABS = [
    { id: 'home', name: '首页', icon: TAB_ICONS.home, activeIcon: TAB_ICONS.home },
    { id: 'category', name: '分类', icon: TAB_ICONS.category, activeIcon: TAB_ICONS.category },
    { id: 'favorites', name: '收藏', icon: TAB_ICONS.favorites, activeIcon: TAB_ICONS.favorites },
    { id: 'profile', name: '我的', icon: TAB_ICONS.profile, activeIcon: TAB_ICONS.profile }
  ];

  var app = new Vue({
    el: '#app',
    data: function () {
      return {
        currentView: 'home',
        currentTab: 'home',
        params: {},
        viewKey: 0,
        historyStack: [],
        pageTransition: 'fade',
        tabs: TABS,
        globalLoading: false,
        toast: { show: false, msg: '' },
        _toastTimer: null,
        showFixedSearch: false,
        listCount: 0,
        detailReady: false,   // 详情数据就绪后才显示根层的底部按钮
        updateChecking: false,
        updateDialog: { show: false, message: '' },
        // 分类标签栏提升到根组件，确保它与标题栏处于同一固定层
        categories: [],
        activeDim: 'caishi',
        skin: loadSkin(),
        pullRefresh: { visible: false, loading: false, ready: false, height: 0 }
      };
    },
    created: function () {
      applySkin(this.skin);
      var self = this;
      api('/api/categories', function (r) { self.categories = applyCategoryIcons(Object.values(r.data || {})); });
    },
    computed: {
      hasSkin: function () { return !!FEATURES.skin; },
      hasVideo: function () { return !!FEATURES.video; },
      currentComponent: function () { return COMPONENTS[this.currentView]; },
      showTabBar: function () { return ['home', 'category', 'favorites', 'profile'].indexOf(this.currentView) >= 0; },
      showHeader: function () { return ['home', 'category', 'favorites', 'profile'].indexOf(this.currentView) >= 0; },
      headerTitle: function () {
        if (this.currentView === 'favorites') return '我的收藏';
        if (this.currentView === 'profile') return '我的';
        return '菜谱大全';
      },
      isVideoPage: function () { return this.currentView === 'video'; }
    },
    methods: {
      // 独立滚动容器：统一取/设滚动位置，替代 window.scrollY/scrollTo
      scroller: function () { return this.$refs.scroller || null; },
      getScrollTop: function () { var el = this.scroller(); return el ? el.scrollTop : (window.scrollY || 0); },
      setScrollTop: function (v) {
        var el = this.scroller();
        if (el) el.scrollTop = v; else window.scrollTo(0, v);
      },
      goTab: function (id) {
        this.historyStack = [];
        this.pageTransition = 'fade';
        this.currentView = id; this.currentTab = id; this.viewKey++;
        this.setScrollTop(0);
        this.syncHistory();
      },
      goSearch: function () {
        this.pageTransition = 'slide-left';
        this.historyStack.push({ view: this.currentView, tab: this.currentTab, params: this.params });
        this.currentView = 'search'; this.viewKey++; this.setScrollTop(0);
        this.syncHistory();
      },
      goList: function (key, title, from) {
        this.pageTransition = 'slide-left';
        this.historyStack.push({ view: this.currentView, tab: this.currentTab, params: this.params });
        this.params = { key: key, title: title };
        this.currentView = 'list'; this.viewKey++; this.setScrollTop(0);
        this.syncHistory();
      },
      goDetail: function (item) {
        this.pageTransition = 'slide-left';
        this.historyStack.push({ view: this.currentView, tab: this.currentTab, params: JSON.parse(JSON.stringify(this.params || {})) });
        this.params = { id: item.id, code: item.code || item.id, name: item.name, img: item.img, hasVideo: item.hasVideo };
        this.currentView = 'detail'; this.viewKey++;
        this._listScroll = this.getScrollTop();
        this.setScrollTop(0);
        this.syncHistory();
      },
      setSkin: function (n) {
        this.skin = n;
        applySkin(n);
      },
      goSkin: function () {
        if (!FEATURES.skin) return;
        this.pageTransition = 'slide-left';
        this.historyStack.push({ view: this.currentView, tab: this.currentTab, params: JSON.parse(JSON.stringify(this.params || {})) });
        this.currentView = 'skin'; this.viewKey++;
        this.setScrollTop(0);
        this.syncHistory();
      },
      goVideo: function (item) {
        if (!FEATURES.video) return;
        this.pageTransition = 'slide-left';
        this.historyStack.push({ view: this.currentView, tab: this.currentTab, params: JSON.parse(JSON.stringify(this.params || {})) });
        this.params = { id: item.id || item.code, code: item.code || item.id, name: item.name, img: item.img };
        this._listScroll = this.getScrollTop();   // 记录来源滚动位置，返回时恢复
        this.currentView = 'video'; this.viewKey++;
        this.setScrollTop(0);
        this.syncHistory();
      },
      goCategory: function (dimId) {
        this.currentTab = 'category'; this.historyStack = [];
        this.pageTransition = 'fade';
        if (dimId) this.activeDim = dimId;
        this.currentView = 'category'; this.viewKey++;
        this.syncHistory();
      },
      setDim: function (dimId) { this.activeDim = dimId; },
      goHome: function () { this.goTab('home'); },
      goBack: function () {
        if (this.currentView === 'home') return;
        this.pageTransition = 'slide-right';
        var prev = this.historyStack.pop();
        if (prev) {
          this.currentView = prev.view; this.currentTab = prev.tab; this.params = prev.params; this.viewKey++;
          var self = this;
          var restore = this._listScroll || 0;
          // 返回时恢复来源滚动位置：等组件渲染完再设，确保容器高度已就位
          if (restore > 0) {
            this.$nextTick(function () {
              self.setScrollTop(restore);
              setTimeout(function () { self.setScrollTop(restore); }, 60);
            });
          } else { this.setScrollTop(0); }
          this.syncHistory();
        } else { this.goTab('home'); }
      },
      getLocalVersionCode: function () {
        try {
          if (window.XHUpdater && window.XHUpdater.getVersionCode) {
            var code = Number(window.XHUpdater.getVersionCode());
            if (code > 0) return code;
          }
        } catch (e) {}
        return APP_VERSION_CODE;
      },
      checkUpdate: function (manual) {
        var self = this;
        if (self.updateChecking) return;
        self.updateChecking = true;
        request(UPDATE_MANIFEST_URL, function (res) {
          self.updateChecking = false;
          var info = parseUpdateManifest(res);
          if (!info || !info.versionCode) {
            if (manual) self.showToast('检查更新失败，请稍后再试');
            return;
          }
          var localCode = self.getLocalVersionCode();
          if (Number(info.versionCode) <= localCode) {
            if (manual) self.showToast('当前已是最新版本');
            return;
          }
          self._pendingUpdate = info;
          self.updateDialog.message = '发现新版本，是否更新？';
          self.updateDialog.show = true;
        }, function () {
          self.updateChecking = false;
          if (manual) self.showToast('检查更新失败，请检查网络');
        });
      },
      cancelUpdate: function () {
        this.updateDialog.show = false;
        this._pendingUpdate = null;
      },
      confirmUpdate: function () {
        var info = this._pendingUpdate;
        this.updateDialog.show = false;
        this._pendingUpdate = null;
        if (info) this.downloadUpdate(info);
      },
      goHistory: function () {
        this.pageTransition = 'slide-left';
        this.historyStack.push({ view: this.currentView, tab: this.currentTab, params: JSON.parse(JSON.stringify(this.params || {})) });
        this.currentView = 'history'; this.viewKey++;
        this.setScrollTop(0);
        this.syncHistory();
      },
      downloadHistory: function (v) { this.downloadUpdate(v); },
      downloadUpdate: function (info) {
        var self = this;
        var apkName = info.apkName || 'cookmenu-v' + (info.versionName || info.versionCode) + '.apk';
        function start(url) {
          if (!url) { self.showToast('暂时无法获取下载地址'); return; }
          if (window.XHUpdater && window.XHUpdater.downloadApk) {
            try {
              window.XHUpdater.downloadApk(url, apkName, info.md5 || '', String(info.size || ''));
              self.showToast('已开始下载，请在通知栏查看进度');
              return;
            } catch (e) {}
          }
          // 浏览器预览：直接打开下载地址
          window.open(url, '_blank');
        }
        // 版本清单里若带 downloadUrl 则直接下载，否则通过 API 取最新 blob 直链
        if (info.downloadUrl) { start(info.downloadUrl); return; }
        request(APK_API_BASE + encodeURIComponent(apkName), function (r) {
          start(r && r.download_url ? r.download_url : info.apkUrl);
        }, function () { start(info.apkUrl); });
      },
      showToast: function (msg) {
        var self = this;
        this.toast.msg = msg; this.toast.show = true;
        clearTimeout(this._toastTimer);
        this._toastTimer = setTimeout(function () { self.toast.show = false; }, 2000);
      },
      // 统一处理物理返回键：二级/三级页逐层返回；Tab 页双击退出
      handleHardwareBack: function () {
        var self = this;
        var isTab = ['home', 'category', 'favorites', 'profile'].indexOf(self.currentView) >= 0;
        if (!isTab) {
          // 搜索/列表/详情等二级及以上页面：返回上层
          self.goBack();
          return;
        }
        // Tab 页：2 秒内双击才退出
        var now = Date.now();
        if (self._lastBackAt && (now - self._lastBackAt) < 2000) {
          self._lastBackAt = 0;
          // 优先用 Capacitor 退出，其次 5+App，最后浏览器兜底
          if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App) {
            window.Capacitor.Plugins.App.exitApp();
          } else if (window.plus && window.plus.runtime) {
            window.plus.runtime.quit();
          }
        } else {
          self._lastBackAt = now;
          self.showToast('再按一次退出应用');
        }
      },
      // 把当前视图同步到 history，使浏览器/Android 返回键可接管
      syncHistory: function () {
        this.showFixedSearch = false;
        try { history.pushState({ xh: true, view: this.currentView }, ''); } catch (e) {}
      },
      // 下拉刷新手势（不干扰正常上滑滚动）
      initPullRefresh: function () {
        var self = this;
        var startY = 0, tracking = false, pulling = false;
        var TRIGGER = 56, MAX = 96;
        var getPage = function () { return document.querySelector('.page'); };
        // 不再位移整个页面内容——位移会让顶部露出白色背景，与橙色头栏形成撕裂白条。
        // 下拉反馈完全由顶部橙色指示器（pull-refresh）的高度变化体现。
        var setPageShift = function (px, animate) { /* 有意留空：不位移页面 */ };
        var canRefresh = function () {
          return ['home', 'list', 'favorites'].indexOf(self.currentView) >= 0;
        };

        // touchstart：仅记录起点，不判定方向（passive 不干扰滚动）
        window.addEventListener('touchstart', function (e) {
          if (!canRefresh() || self.getScrollTop() > 2 || self.pullRefresh.loading) {
            tracking = false; return;
          }
          if (e.touches.length !== 1) { tracking = false; return; }
          startY = e.touches[0].clientY;
          tracking = true;   // 只是跟踪，尚未进入下拉模式
          pulling = false;
        }, { passive: true });

        // touchmove 保持 passive:true，绝不 preventDefault —— 保证列表上滑滚动不受任何影响。
        // 弹性回弹改由 CSS overscroll-behavior:none 抑制（已在 app.css 全局设置）。
        window.addEventListener('touchmove', function (e) {
          if (!tracking || self.pullRefresh.loading) return;
          var dy = e.touches[0].clientY - startY;

          // 上滑或水平滑动：立即退出跟踪，完全放行原生滚动
          if (dy <= 0) {
            if (pulling) { pulling = false; self.resetPull(); }
            tracking = false;
            return;
          }

          // 确认下拉（页面本就在顶部，不会有原生滚动可冲突）
          if (!pulling) {
            if (self.getScrollTop() > 2) { tracking = false; return; }
            pulling = true;
          }
          var h = Math.min(MAX, dy * 0.55);
          self.pullRefresh.visible = true;
          self.pullRefresh.height = h;
          self.pullRefresh.ready = h >= TRIGGER;
          setPageShift(h, false);
        }, { passive: true });

        window.addEventListener('touchend', function () {
          tracking = false;
          if (!pulling) return;
          pulling = false;
          if (self.pullRefresh.ready) {
            self.doRefresh();
          } else {
            self.resetPull();
          }
        }, { passive: true });
      },
      doRefresh: function () {
        var self = this;
        self.pullRefresh.loading = true;
        self.pullRefresh.ready = false;
        self.pullRefresh.height = 56;
        var page = self.$refs.page;
        if (page && typeof page.reload === 'function') page.reload();
        setTimeout(function () {
          self.pullRefresh.loading = false;
          self.resetPull();
          self.showToast('刷新成功');
        }, 800);
      },
      resetPull: function () {
        this.pullRefresh.visible = false;
        this.pullRefresh.loading = false;
        this.pullRefresh.ready = false;
        this.pullRefresh.height = 0;
      },
      // 手动刷新（列表页刷新按钮）
      refreshCurrent: function () {
        var page = this.$refs.page;
        if (page && typeof page.reload === 'function') {
          page.reload();
          this.showToast('已刷新');
        }
      }
    },
    mounted: function () {
      var self = this;
      // ===== 物理返回键：统一走 handleHardwareBack =====
      // Capacitor 环境（本 APK 采用）：App 插件监听 backButton，阻止默认退出行为
      function bindCapacitorBack() {
        var App = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
        if (!App || !App.addListener) return false;
        App.addListener('backButton', function () { self.handleHardwareBack(); });
        return true;
      }
      // 5+App（HBuilder/HTML5+）环境兼容
      function bindPlusBack() {
        if (!window.plus || !window.plus.key) return;
        window.plus.key.addEventListener('backbutton', function () { self.handleHardwareBack(); }, false);
      }
      // 普通浏览器：popstate 回退应用内导航（无原生返回键）
      window.addEventListener('popstate', function () {
        if (self.currentView !== 'home') { self.handleHardwareBack(); }
      });

      if (window.Capacitor) {
        // Capacitor 的插件在原生桥接就绪后才可用，稍作延时绑定
        if (!bindCapacitorBack()) { setTimeout(bindCapacitorBack, 300); }
      } else if (window.plus) { bindPlusBack(); }
      else { document.addEventListener('plusready', bindPlusBack, false); }

      // 启动静默检查更新：仅在原生包内自动检查，浏览器预览不打扰
      if (window.XHUpdater && window.XHUpdater.getVersionCode) {
        setTimeout(function () { self.checkUpdate(false); }, 1500);
      }

      // Service Worker 治理：清旧缓存 + 网络优先 + 更新自愈
      if ('serviceWorker' in navigator && window.location.protocol.indexOf('http') === 0) {
        // 1) 启动时清理所有旧版 Cache Storage（防止旧页面缓存导致看到过期界面）
        if (window.caches) {
          caches.keys().then(function (keys) {
            keys.forEach(function (k) {
              if (k !== 'recipe-book-v3') { caches['delete'](k); }
            });
          })['catch'](function () {});
        }
        // 2) 注册并更新 SW；发现新版本时只清缓存，不自动 reload。
        //    自动 reload 会把刚弹出的「发现新版本」对话框刷掉，导致用户看到弹窗一闪而过。
        navigator.serviceWorker.register('./sw.js').then(function (reg) {
          reg.update();
          if (!navigator.serviceWorker.controller) return;
          reg.onupdatefound = function () {
            var nw = reg.installing;
            if (!nw) return;
            nw.onstatechange = function () {
              if (nw.state === 'installed' && navigator.serviceWorker.controller && window.caches) {
                caches.keys().then(function (keys) {
                  return Promise.all(keys.map(function (k) { return caches['delete'](k); }));
                })['catch'](function () {});
              }
            };
          };
        })['catch'](function () {});
      }

      // 下拉刷新（首页/列表页/收藏页）
      this.initPullRefresh();

    }
  });

  // 暴露给调试
  window.XH_APP = app;
})();
