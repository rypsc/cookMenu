/**
 * 逐皮肤 × 逐页面验证工具
 * 遍历 20 套皮肤 × 9 个页面，截图 + 样式几何断言，并生成拼图供人工核对。
 * 用法：node tools/verify-skins.js
 */
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const http = require('http');

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const URL_TARGET = process.env.TARGET || 'http://localhost:3000';
const OUT = path.join(__dirname, '..', 'audit-shots', 'skin-matrix');
const PORT = 9444;
const W = 390, H = 844;

const PAGES = [
  { id: 'home',      label: '首页',   action: "$root.goTab('home')" },
  { id: 'category',  label: '分类',   action: "$root.goTab('category')" },
  { id: 'favorites', label: '收藏',   action: "$root.goTab('favorites')" },
  { id: 'profile',   label: '我的',   action: "$root.goTab('profile')" },
  { id: 'search',    label: '搜索',   action: "$root.goSearch()" },
  { id: 'skin',      label: '换肤',   action: "$root.goSkin()" },
  { id: 'list',      label: '列表',   action: "$root.goList('hot','家常菜')" },
  { id: 'detail',    label: '详情',   action: "$root.goDetail({id:'mock',code:'mock',name:'底部留白测试',img:'',hasVideo:2})" },
  { id: 'video',     label: '视频',   action: "$root.goVideo({id:'1',code:'1',name:'测试视频',img:''})" }
];

// 用户点名的4套浅色皮肤：底部导航未选中/选中文字色做单独加深
const NAV_EXPECT = {
  3:  ['rgb(107, 52, 25)',  'rgb(184, 95, 38)'],
  6:  ['rgb(62, 70, 56)',   'rgb(79, 97, 69)'],
  7:  ['rgb(90, 65, 48)',   'rgb(130, 92, 54)'],
  19: ['rgb(62, 86, 104)',  'rgb(69, 115, 142)']
};

const CHECK = `(() => {
  const q = s => document.querySelector(s);
  const cs = el => el ? getComputedStyle(el) : null;
  const root = document.getElementById('app').__vue__.$root;
  const header = q('.app-header') || q('.global-list-header') || q('.simple-header');
  const search = q('.home-fixed-search');
  const tabs = q('.global-cat-tabs');
  const tabbar = q('.tabbar');
  const grid = q('.category-grid');
  const icon = q('.cat-icon');
  const sc = q('.app-scroller');
  const bg = el => { const c = cs(el); return c ? c.backgroundImage : ''; };
  const okBar = el => { const b = bg(el); return b.indexOf('linear-gradient') >= 0 && b.indexOf('url(') < 0; };
  const blur = el => { const c = cs(el); return c ? (c.backdropFilter || c.webkitBackdropFilter || '') : ''; };
  return {
    view: root.currentView, skin: root.skin,
    headerBg: header ? bg(header).slice(0, 140) : null,
    tabsBg: tabs ? bg(tabs).slice(0, 140) : null,
    headerBlur: header ? blur(header) : null,
    tabsBlur: tabs ? blur(tabs) : null,
    tabbarOk: okBar(tabbar), tabsOk: tabs ? okBar(tabs) : null, searchOk: search ? okBar(search) : null,
    tabTextColor: (tabbar && tabbar.querySelector('.tabbar-item:not(.active)')) ? cs(tabbar.querySelector('.tabbar-item:not(.active)')).color : null,
    tabActiveColor: (tabbar && tabbar.querySelector('.tabbar-item.active')) ? cs(tabbar.querySelector('.tabbar-item.active')).color : null,
    recipeCardBg: q('.recipe-card') ? cs(q('.recipe-card')).backgroundColor : null,
    detailActionsBg: q('.detail-actions') ? cs(q('.detail-actions')).backgroundColor : null,
    detailActionsBlur: q('.detail-actions') ? blur(q('.detail-actions')) : null,
    detailActionsInScroller: !!q('.app-scroller .detail-actions'),
    headerBottom: header ? Math.round(header.getBoundingClientRect().bottom) : null,
    searchTop: search ? Math.round(search.getBoundingClientRect().top) : null,
    tabsTop: tabs ? Math.round(tabs.getBoundingClientRect().top) : null,
    gridGap: grid ? cs(grid).columnGap : null,
    subcatCount: document.querySelectorAll('.subcat-item').length,
    firstIconInset: (grid && icon) ? Math.round(icon.getBoundingClientRect().left - grid.getBoundingClientRect().left) : null,
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    scrollerOverflowX: sc ? sc.scrollWidth - sc.clientWidth : null
  };
})()`;

function httpGet(url) {
  return new Promise((res, rej) => {
    http.get(url, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => res(d)); }).on('error', rej);
  });
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const edge = spawn(EDGE, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
    '--remote-debugging-port=' + PORT, '--user-data-dir=/tmp/edge-verify-skins-' + Date.now(),
    'about:blank'
  ], { stdio: 'ignore' });

  let targets;
  for (let i = 0; i < 40; i++) {
    try { targets = JSON.parse(await httpGet(`http://127.0.0.1:${PORT}/json`)); break; }
    catch (e) { await sleep(250); }
  }
  if (!targets) { console.error('CDP 启动失败'); edge.kill(); process.exit(1); }
  const page = targets.find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  const cmd = (method, params) => new Promise(res => {
    const mid = ++id; pending.set(mid, res);
    ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
  });
  const evaluate = async expr => {
    const r = await cmd('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails));
    return r.result.result.value;
  };
  const waitForApp = async (timeout) => {
    const end = Date.now() + (timeout || 6000);
    while (Date.now() < end) {
      try {
        if (await evaluate(`!!(document.getElementById('app') && document.getElementById('app').__vue__)`)) return true;
      } catch (e) {}
      await sleep(150);
    }
    return false;
  };
  const waitFor = async (selector, timeout) => {
    const end = Date.now() + (timeout || 4000);
    while (Date.now() < end) {
      if (await evaluate(`!!document.querySelector(${JSON.stringify(selector)})`)) return true;
      await sleep(150);
    }
    return false;
  };

  await cmd('Page.enable');
  await cmd('Runtime.enable');
  await cmd('Network.enable');
  await cmd('Network.setCacheDisabled', { cacheDisabled: true });
  await cmd('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: true });
  await cmd('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });

  const report = [];
  const failures = [];
  const SKIN_COUNT = parseInt(process.env.SKINS || '20', 10);
  for (let n = 1; n <= SKIN_COUNT; n++) {
    await cmd('Page.navigate', { url: URL_TARGET });
    await waitForApp(8000);
    await sleep(200);
    await evaluate(`document.getElementById('app').__vue__.$root.setSkin(${n})`);
    await sleep(250);
    for (const p of PAGES) {
      await evaluate(`(() => { const $root = document.getElementById('app').__vue__.$root; const doIt = () => { ${p.action} }; doIt(); return true; })()`);
      await sleep(450);
      if (p.id === 'detail') {
        // 接口可能限流，用固定 mock 数据保证布局验证不受网络影响；transition 期间 refs 可能还是旧组件，重试直到注入成功
        const MOCK = `(() => {
          var $root = document.getElementById('app').__vue__.$root;
          var page = $root.$refs.page;
          if (!page) return false;
          var steps = [];
          for (var i = 1; i <= 6; i++) steps.push({ num: i, text: '步骤 ' + i + '：把食材处理好，按照说明依次下锅翻炒，注意火候与调味，直到菜品熟透入味。' });
          page.loading = false;
          $root.detailReady = true;
          page.detail = {
            id: 'mock', code: 'mock', name: '底部留白测试', img: '',
            desc: '这是一段用于验证详情页底部留白的较长简介，内容需要足够多以产生滚动。',
            mainIngredients: [{ name: '青椒', amount: '5个' }, { name: '猪肉', amount: '300克' }],
            steps: steps,
            tip: '小贴士：注意火候。'
          };
          return true;
        })()`;
        for (let attempt = 0; attempt < 20; attempt++) {
          await evaluate(MOCK);
          const ok = await evaluate(`(() => { var p = document.getElementById('app').__vue__.$root.$refs.page; return !!(p && p.detail && p.detail.name === '底部留白测试'); })()`);
          if (ok) break;
          await sleep(150);
        }
        await waitFor('.detail-content', 3000);
      }
      const data = await evaluate(CHECK);
      const shot = await cmd('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      fs.writeFileSync(path.join(OUT, `skin${String(n).padStart(2, '0')}-${p.id}.png`), Buffer.from(shot.result.data, 'base64'));

      // 详情页额外滚到底再截一张，确认内容不会钻到两个按钮下面
      let detailBottom = null;
      if (p.id === 'detail') {
        await evaluate(`(() => { const sc = document.querySelector('.app-scroller'); if (sc) sc.scrollTop = sc.scrollHeight; return true; })()`);
        await sleep(400);
        detailBottom = await evaluate(`(() => {
          const actions = document.querySelector('.detail-actions');
          const content = document.querySelector('.detail-content');
          const pad = content ? parseFloat(getComputedStyle(content).paddingBottom) : 0;
          const scroller = document.querySelector('.app-scroller');
          return {
            actionsTop: actions ? Math.round(actions.getBoundingClientRect().top) : null,
            // 去掉底部留白后的真实内容终点；按钮不应盖住内容
            contentBottom: content ? Math.round(content.getBoundingClientRect().bottom - pad) : null,
            scrollerTop: scroller ? Math.round(scroller.getBoundingClientRect().top) : null,
            scrollerBottom: scroller ? Math.round(scroller.getBoundingClientRect().bottom) : null,
            scrollTop: scroller ? Math.round(scroller.scrollTop) : null,
            scrollHeight: scroller ? scroller.scrollHeight : null,
            clientHeight: scroller ? scroller.clientHeight : null,
            contentTop: content ? Math.round(content.getBoundingClientRect().top) : null,
            contentRawBottom: content ? Math.round(content.getBoundingClientRect().bottom) : null,
            paddingBottom: pad,
            lastChildBottom: (content && content.lastElementChild) ? Math.round(content.lastElementChild.getBoundingClientRect().bottom) : null
          };
        })()`);
        const shotBottom = await cmd('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
        fs.writeFileSync(path.join(OUT, `skin${String(n).padStart(2, '0')}-detail-bottom.png`), Buffer.from(shotBottom.result.data, 'base64'));
      }

      const issues = [];
      if (data.view !== p.id) issues.push('视图未切换:' + data.view);
      if (data.skin !== n) issues.push('皮肤未生效:' + data.skin);
      if (p.id !== 'search' && p.id !== 'skin' && p.id !== 'list' && p.id !== 'detail' && p.id !== 'video' && !data.tabbarOk) issues.push('底栏非统一磨砂');
      if (data.tabs && !data.tabsOk) issues.push('分类栏非统一磨砂');
      if (data.search && !data.searchOk) issues.push('搜索栏非统一磨砂');
      if (data.headerBg && data.headerBg.indexOf('url(') >= 0) issues.push('标题栏残留皮肤图切片');
      if (data.headerBlur && data.headerBlur.indexOf('blur(2px)') < 0) issues.push('模糊未按2px生效:' + data.headerBlur);
      if (NAV_EXPECT[n] && data.tabTextColor && data.tabTextColor !== NAV_EXPECT[n][0]) issues.push('底栏文字色未生效:' + data.tabTextColor);
      if (NAV_EXPECT[n] && data.tabActiveColor && data.tabActiveColor !== NAV_EXPECT[n][1]) issues.push('底栏选中色未生效:' + data.tabActiveColor);
      if (p.id === 'home' && data.recipeCardBg && (data.recipeCardBg.indexOf('rgba(') < 0 || data.recipeCardBg === 'rgba(0, 0, 0, 0)')) issues.push('首页菜谱卡片未半透明:' + data.recipeCardBg);
      if (p.id === 'detail' && data.detailActionsBg && data.detailActionsBg !== 'rgba(0, 0, 0, 0)') issues.push('详情底栏仍有底色:' + data.detailActionsBg);
      if (p.id === 'detail' && data.detailActionsBlur && data.detailActionsBlur !== 'none') issues.push('详情底栏仍有磨砂:' + data.detailActionsBlur);
      if (p.id === 'detail' && data.detailActionsInScroller) issues.push('详情按钮仍在滚动容器内，会被mask淡出');
      if (p.id === 'detail' && detailBottom && detailBottom.contentBottom !== null && detailBottom.actionsTop !== null && detailBottom.contentBottom > detailBottom.actionsTop - 4) issues.push('详情内容遮挡按钮:' + JSON.stringify(detailBottom));
      if (data.tabs && data.headerBg && data.tabsBg && data.headerBg !== data.tabsBg) issues.push('标题栏/分类栏背景不一致');
      if (p.id === 'home' && data.searchTop - data.headerBottom < 8) issues.push('标题与搜索框无间隙');
      if (p.id === 'category' && Math.abs(data.tabsTop - data.headerBottom) > 1) issues.push('标题栏/分类栏有错位');
      if (p.id === 'category' && data.subcatCount === 0) issues.push('分类内容未渲染');
      if (p.id === 'home' && data.gridGap && parseFloat(data.gridGap) < 8) issues.push('分类格子列间距不足');
      if (p.id === 'home' && data.firstIconInset !== null && data.firstIconInset < 2) issues.push('分类图标贴边');
      if (data.overflowX > 1 || (data.scrollerOverflowX !== null && data.scrollerOverflowX > 1)) issues.push('横向溢出');
      if (issues.length) {
        failures.push({ skin: n, page: p.id, issues, data });
        console.log(`✗ 皮肤${n} ${p.label}: ${issues.join(' / ')}`);
      }
      report.push({ skin: n, page: p.id, ...data, detailBottom, issues });
    }
    console.log(`皮肤 ${String(n).padStart(2, '0')}/20 完成`);
  }

  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
  fs.writeFileSync(path.join(OUT, 'failures.json'), JSON.stringify(failures, null, 2));

  // 生成按页面分组的拼图（20 套皮肤一排 5 个 × 4 排），便于逐页目视核对
  const CONTACT_PAGES = PAGES.concat([{ id: 'detail-bottom', label: '详情页滚到底' }]);
  for (const p of CONTACT_PAGES) {
    const cards = [];
    for (let n = 1; n <= 20; n++) {
      cards.push(`<figure><img src="skin${String(n).padStart(2, '0')}-${p.id}.png"><figcaption>${String(n).padStart(2, '0')}</figcaption></figure>`);
    }
    fs.writeFileSync(path.join(OUT, `contact-${p.id}.html`), `<!doctype html><meta charset="utf-8"><style>
      body{margin:0;background:#111;color:#fff;font:13px sans-serif}
      h2{padding:10px 14px;margin:0;background:#222}
      .grid{display:grid;grid-template-columns:repeat(5,1fr);gap:4px;padding:4px}
      figure{margin:0;position:relative;overflow:hidden;background:#000}
      img{width:100%;display:block}
      figcaption{position:absolute;left:0;top:0;background:rgba(0,0,0,.75);padding:2px 6px}
    </style><h2>${p.label} · 20 套皮肤</h2><div class="grid">${cards.join('')}</div>`);
  }

  console.log(`\n总计 ${report.length} 张截图，问题 ${failures.length} 项，目录：${OUT}`);
  ws.close();
  edge.kill();
}
main().catch(e => { console.error(e); process.exit(1); });
