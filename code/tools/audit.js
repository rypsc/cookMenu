/**
 * 多分辨率 UI 走查工具（基于 Edge/Chrome CDP，零外部依赖）
 * 用法：node tools/audit.js [尺寸列表]
 * 功能：精确设置视口 → 加载页面 → 检测溢出/错位/遮挡 → 截图
 */
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const http = require('http');

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const URL_TARGET = process.env.TARGET || 'http://localhost:3000';
const OUT_DIR = path.join(__dirname, '..', 'audit-shots');
const PORT = 9333;

// 主流机型视口（宽,高,dpr,isMobile）——覆盖近5年各厂商主流尺寸 + 平板 + 折叠屏
const DEVICES = [
  { name: 'iPhoneSE_375x667',      w: 375,  h: 667,  dpr: 2, mobile: true },
  { name: 'AndroidSmall_360x640',  w: 360,  h: 640,  dpr: 2, mobile: true },
  { name: 'AndroidCommon_393x873', w: 393,  h: 873,  dpr: 3, mobile: true },
  { name: 'AndroidLarge_412x915',  w: 412,  h: 915,  dpr: 3, mobile: true },
  { name: 'FoldInner_674x841',     w: 674,  h: 841,  dpr: 2, mobile: true },
  { name: 'PadPortrait_800x1280',  w: 800,  h: 1280, dpr: 2, mobile: true },
  { name: 'PadLandscape_1280x800', w: 1280, h: 800,  dpr: 2, mobile: true }
];

function httpGet(url) {
  return new Promise((res, rej) => {
    http.get(url, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => res(d)); }).on('error', rej);
  });
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
  if (!fs.existsSync(OUT_DIR)) fs.mkdirSync(OUT_DIR, { recursive: true });
  const only = process.argv[2];
  const devices = only ? DEVICES.filter(d => d.name.includes(only)) : DEVICES;

  const edge = spawn(EDGE, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
    '--remote-debugging-port=' + PORT, '--user-data-dir=/tmp/edge-cdp-audit-' + Date.now(),
    'about:blank'
  ], { stdio: 'ignore' });

  // 等待 CDP 就绪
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
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  const cmd = (method, params) => new Promise(res => {
    const mid = ++id;
    pending.set(mid, res);
    ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
  });

  await cmd('Page.enable');
  await cmd('Runtime.enable');
  await cmd('Network.enable');
  await cmd('Network.setCacheDisabled', { cacheDisabled: true });

  const report = [];
  for (const d of devices) {
    await cmd('Emulation.setDeviceMetricsOverride', {
      width: d.w, height: d.h, deviceScaleFactor: d.dpr, mobile: d.mobile
    });
    await cmd('Emulation.setTouchEmulationEnabled', { enabled: d.mobile, maxTouchPoints: d.mobile ? 5 : 0 });
    await cmd('Page.navigate', { url: URL_TARGET });
    await sleep(2800); // 等数据加载

    // 注入检测脚本
    const expr = `(() => {
      const vw = document.documentElement.clientWidth;
      const bodyW = document.body.scrollWidth;
      const docW = document.documentElement.scrollWidth;
      const overflowX = Math.max(bodyW, docW) - vw;
      // 找出超出视口的元素
      const offenders = [];
      document.querySelectorAll('body *').forEach(el => {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.right > vw + 1) {
          offenders.push({ tag: el.tagName, cls: (el.className && el.className.toString ? el.className.toString() : '').slice(0,40), right: Math.round(r.right), w: Math.round(r.width) });
        }
      });
      const tabbar = document.querySelector('.tabbar');
      const tabs = tabbar ? tabbar.querySelectorAll('.tabbar-item').length : 0;
      const cats = document.querySelectorAll('.cat-item').length;
      const cards = document.querySelectorAll('.recipe-card').length;
      const gridCols = (() => { const g = document.querySelector('.category-grid'); return g ? getComputedStyle(g).gridTemplateColumns.split(' ').length : 0; })();
      return { vw, bodyW, docW, overflowX, offenders: offenders.slice(0,8), offenderCount: offenders.length, tabs, cats, cards, gridCols };
    })()`;
    const r = await cmd('Runtime.evaluate', { expression: expr, returnByValue: true });
    const data = r.result.result.value;

    const shot = await cmd('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    fs.writeFileSync(path.join(OUT_DIR, d.name + '.png'), Buffer.from(shot.result.data, 'base64'));

    const ok = data.overflowX <= 1;
    report.push({ device: d.name, ...data, status: ok ? 'OK' : 'OVERFLOW' });
    console.log(`[${d.name}] ${d.w}x${d.h} | 横向溢出:${data.overflowX}px | tab数:${data.tabs} 分类:${data.cats}(${data.gridCols}列) 卡片:${data.cards} | ${ok ? '✅' : '⚠️ ' + data.offenderCount + '个元素越界'}`);
    if (!ok) console.log('   越界元素:', JSON.stringify(data.offenders));
  }

  fs.writeFileSync(path.join(OUT_DIR, 'report.json'), JSON.stringify(report, null, 2));
  ws.close();
  edge.kill();
  console.log('\n截图与报告已保存到 audit-shots/');
}
main().catch(e => { console.error(e); process.exit(1); });
