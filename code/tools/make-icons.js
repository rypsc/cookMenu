/**
 * App 图标生成器（零依赖）
 * 用 Edge 无头浏览器渲染 SVG → CDP 截图为多尺寸 PNG
 * 输出：public/images/icon-{48,72,96,144,192,512}.png
 */
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const http = require('http');

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9377;
const OUT = path.join(__dirname, '..', 'public', 'images');
const SIZES = [48, 72, 96, 144, 192, 512];
const sleep = ms => new Promise(r => setTimeout(r, ms));
function get(u){return new Promise((res,rej)=>http.get(u,r=>{let d='';r.on('data',c=>d+=c);r.on('end',()=>res(d))}).on('error',rej))}

// 图标 SVG：清新橙色圆角背景 + 白色碗筷 + 热气，无品牌字样
function iconSVG(size) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
  *{margin:0;padding:0}html,body{width:${size}px;height:${size}px;overflow:hidden;background:transparent}
  svg{display:block;width:${size}px;height:${size}px}
  </style></head><body>
  <svg viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#FF9A5B"/>
        <stop offset="0.55" stop-color="#FF6B35"/>
        <stop offset="1" stop-color="#EF4E1C"/>
      </linearGradient>
    </defs>
    <rect x="0" y="0" width="512" height="512" rx="112" fill="url(#bg)"/>
    <!-- 火焰（锅下方，做饭意象） -->
    <path d="M214 400 q-26 -40 6 -70 q-8 30 18 40 q14 -34 46 -52 q-10 40 20 60 q22 -10 18 -48 q34 30 16 70 z" fill="#FFE08A"/>
    <!-- 炒锅锅身 -->
    <path d="M96 258 h320 c0 88 -72 150 -160 150 s-160 -62 -160 -150 z" fill="#FFFFFF"/>
    <!-- 锅沿 -->
    <rect x="84" y="238" width="344" height="30" rx="15" fill="#FFFFFF"/>
    <!-- 锅内食材弧线 -->
    <path d="M150 296 q38 -24 76 0 t76 0 t60 0" fill="none" stroke="#FF8A4C" stroke-width="15" stroke-linecap="round" opacity="0.5"/>
    <!-- 锅铲（斜插入锅） -->
    <line x1="372" y1="96" x2="316" y2="250" stroke="#FFE0C8" stroke-width="18" stroke-linecap="round"/>
    <ellipse cx="308" cy="272" rx="30" ry="20" fill="#FFE0C8" transform="rotate(-20 308 272)"/>
    <!-- 热气 -->
    <path d="M178 200 q-16 -24 0 -48 t0 -44" fill="none" stroke="#FFFFFF" stroke-width="15" stroke-linecap="round" opacity="0.9"/>
    <path d="M232 186 q-16 -24 0 -48 t0 -44" fill="none" stroke="#FFFFFF" stroke-width="15" stroke-linecap="round" opacity="0.9"/>
  </svg>
  </body></html>`;
}

(async () => {
  if (!fs.existsSync(OUT)) fs.mkdirSync(OUT, { recursive: true });
  const edge = spawn(EDGE, ['--headless=new','--disable-gpu','--no-sandbox','--force-device-scale-factor=1',
    '--remote-debugging-port='+PORT,'--user-data-dir=/tmp/edge-icons-'+Date.now(),'about:blank'], {stdio:'ignore'});
  let t; for(let i=0;i<40;i++){try{t=JSON.parse(await get(`http://127.0.0.1:${PORT}/json`));break}catch(e){await sleep(250)}}
  const page=t.find(x=>x.type==='page');
  const ws=new WebSocket(page.webSocketDebuggerUrl);
  await new Promise(r=>ws.onopen=r);
  let id=0;const p=new Map();
  ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&p.has(m.id)){p.get(m.id)(m);p.delete(m.id)}};
  const cmd=(method,params)=>new Promise(res=>{const i=++id;p.set(i,res);ws.send(JSON.stringify({id:i,method,params:params||{}}))});
  await cmd('Page.enable');

  for (const size of SIZES) {
    const html = iconSVG(size);
    const b64 = Buffer.from(html,'utf-8').toString('base64');
    await cmd('Emulation.setDeviceMetricsOverride',{width:size,height:size,deviceScaleFactor:1,mobile:false});
    await cmd('Page.navigate',{url:'data:text/html;base64,'+b64});
    await sleep(300);
    const shot = await cmd('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
    const file = path.join(OUT, 'icon-'+size+'.png');
    fs.writeFileSync(file, Buffer.from(shot.result.data,'base64'));
    console.log('生成', path.basename(file), fs.statSync(file).size, 'bytes');
  }
  ws.close(); edge.kill();
  console.log('\n图标生成完成，输出目录:', OUT);
})().catch(e=>{console.error(e);process.exit(1)});
