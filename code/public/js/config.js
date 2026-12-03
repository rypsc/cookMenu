/**
 * 香哈纯净版菜谱 App - 运行时配置
 *
 * 后端 API 地址配置优先级（从高到低）：
 *   1. URL 参数 ?api=https://your-domain.com  （打包在线壳时最方便）
 *   2. window.APP_CONFIG.apiBase  （在 index.html 或原生壳里注入）
 *   3. localStorage 的 xiangha_api_base
 *   4. 空字符串 '' → 使用相对路径 /api/*（本地 node server 或同域部署）
 *
 * 说明：
 * - 本地开发 `node server/app.js` 时无需任何配置，默认走相对路径即可。
 * - 打包成 APK（在线壳）时，把后端部署到公网，然后在打开地址后加
 *   ?api=https://your-domain.com 即可，App 会把该地址记到 localStorage，
 *   之后无需每次都带参数。
 */

(function (global) {
  'use strict';

  var API_BASE_KEY = 'xiangha_api_base';

  function getParam(name) {
    try {
      var reg = new RegExp('(^|&)' + name + '=([^&]*)(&|$)', 'i');
      var m = global.location.search.substr(1).match(reg);
      if (m) return decodeURIComponent(m[2]);
    } catch (e) {}
    return '';
  }

  function trimSlash(s) {
    return (s || '').replace(/\/+$/, '');
  }

  var apiBase = '';

  // 1) URL 参数优先级最高
  var fromUrl = trimSlash(getParam('api'));
  // 2) 全局注入
  var fromGlobal = trimSlash(global.APP_CONFIG && global.APP_CONFIG.apiBase);
  // 3) localStorage
  var fromStore = '';
  try { fromStore = trimSlash(global.localStorage.getItem(API_BASE_KEY)); } catch (e) {}

  if (fromUrl) {
    apiBase = fromUrl;
    try { global.localStorage.setItem(API_BASE_KEY, fromUrl); } catch (e) {}
  } else if (fromGlobal) {
    apiBase = fromGlobal;
  } else if (fromStore) {
    apiBase = fromStore;
  }

  // 功能开关：构建不同版本时由脚本改写；默认全开
  global.XH_FEATURES = {
    skin: true,
    video: true
  };

  global.XH_CONFIG = {
    apiBase: apiBase,
    // 拼接完整接口地址
    apiUrl: function (path) {
      return this.apiBase + path;
    },
    // 修改 API 地址（供"我的"页调试用）
    setApiBase: function (url) {
      url = trimSlash(url);
      this.apiBase = url;
      try {
        if (url) global.localStorage.setItem(API_BASE_KEY, url);
        else global.localStorage.removeItem(API_BASE_KEY);
      } catch (e) {}
    }
  };
})(window);
