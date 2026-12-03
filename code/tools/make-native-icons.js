/**
 * 生成 Android 原生桌面图标（ic_launcher + ic_launcher_round）
 * 用 Edge 渲染 SVG → 截图为对应密度尺寸的 PNG
 * 输出到 android/app/src/main/res/ 下各 mipmap 目录（APK 桌面图标真正读取的位置）
 */
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const http = require('http');

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9431;
const RES = path.join(__dirname, '..', 'capacitor-package', 'android', 'app', 'src', 'main', 'res');
const sleep = ms => new Promise(r => setTimeout(r, ms));
function get(u){return new Promise((res,rej)=>http.get(u,r=>{let d='';r.on('data',c=>d+=c);r.on('end',()=>res(d))}).on('error',rej))}

// 密度 → 尺寸
const DENS = [
  { dir: 'mipmap-mdpi', size: 48 },
  { dir: 'mipmap-hdpi', size: 72 },
  { dir: 'mipmap-xhdpi', size: 96 },
  { dir: 'mipmap-xxhdpi', size: 144 },
  { dir: 'mipmap-xxxhdpi', size: 192 }
];

// svgBody: 是否圆形裁剪
function iconHTML(size, round) {
  const clip = round
    ? '<clipPath id="c"><circle cx="256" cy="256" r="256"/></clipPath>'
    : '';
  const clipAttr = round ? ' clip-path="url(#c)"' : '';
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
  *{margin:0;padding:0}html,body{width:${size}px;height:${size}px;overflow:hidden;background:transparent}
  svg{display:block;width:${size}px;height:${size}px}
  </style></head><body>
  <svg viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#FF9A5B"/><stop offset="0.55" stop-color="#FF6B35"/><stop offset="1" stop-color="#EF4E1C"/>
      </linearGradient>
      ${clip}
    </defs>
    <g${clipAttr}>
      <!-- 背景：方形图标留圆角，圆形图标铺满 -->
      ${round ? '<rect x="0" y="0" width="512" height="512" fill="url(#bg)"/>' : '<rect x="0" y="0" width="512" height="512" rx="112" fill="url(#bg)"/>'}
      <!-- 火焰 -->
      <path d="M214 400 q-26 -40 6 -70 q-8 30 18 40 q14 -34 46 -52 q-10 40 20 60 q22 -10 18 -48 q34 30 16 70 z" fill="#FFE08A"/>
      <!-- 炒锅 -->
      <path d="M96 258 h320 c0 88 -72 150 -160 150 s-160 -62 -160 -150 z" fill="#FFFFFF"/>
      <rect x="84" y="238" width="344" height="30" rx="15" fill="#FFFFFF"/>
      <path d="M150 296 q38 -24 76 0 t76 0 t60 0" fill="none" stroke="#FF8A4C" stroke-width="15" stroke-linecap="round" opacity="0.5"/>
      <!-- 锅铲 -->
      <line x1="372" y1="96" x2="316" y2="250" stroke="#FFE0C8" stroke-width="18" stroke-linecap="round"/>
      <ellipse cx="308" cy="272" rx="30" ry="20" fill="#FFE0C8" transform="rotate(-20 308 272)"/>
      <!-- 热气 -->
      <path d="M178 200 q-16 -24 0 -48 t0 -44" fill="none" stroke="#FFFFFF" stroke-width="15" stroke-linecap="round" opacity="0.9"/>
      <path d="M232 186 q-16 -24 0 -48 t0 -44" fill="none" stroke="#FFFFFF" stroke-width="15" stroke-linecap="round" opacity="0.9"/>
    </g>
  </svg>
  </body></html>`;
}

(async () => {
  const edge = spawn(EDGE, ['--headless=new','--disable-gpu','--no-sandbox','--force-device-scale-factor=1',
    '--remote-debugging-port='+PORT,'--user-data-dir=/tmp/edge-nativeicons-'+Date.now(),'about:blank'], {stdio:'ignore'});
  let t; for(let i=0;i<40;i++){try{t=JSON.parse(await get(`http://127.0.0.1:${PORT}/json`));break}catch(e){await sleep(250)}}
  const page=t.find(x=>x.type==='page');
  const ws=new WebSocket(page.webSocketDebuggerUrl);
  await new Promise(r=>ws.onopen=r);
  let id=0;const p=new Map();
  ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&p.has(m.id)){p.get(m.id)(m);p.delete(m.id)}};
  const cmd=(method,params)=>new Promise(res=>{const i=++id;p.set(i,res);ws.send(JSON.stringify({id:i,method,params:params||{}}))});
  await cmd('Page.enable');

  for (const d of DENS) {
    for (const round of [false, true]) {
      const name = round ? 'ic_launcher_round.png' : 'ic_launcher.png';
      const b64 = Buffer.from(iconHTML(d.size, round), 'utf-8').toString('base64');
      await cmd('Emulation.setDeviceMetricsOverride',{width:d.size,height:d.size,deviceScaleFactor:1,mobile:false});
      await cmd('Page.navigate',{url:'data:text/html;base64,'+b64});
      await sleep(250);
      const shot = await cmd('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
      const file = path.join(RES, d.dir, name);
      fs.writeFileSync(file, Buffer.from(shot.result.data,'base64'));
      console.log('生成', d.dir + '/' + name, d.size + 'x' + d.size);
    }
  }
  ws.close(); edge.kill();
  console.log('\nAndroid 原生图标生成完成');
})().catch(e=>{console.error(e);process.exit(1)});
