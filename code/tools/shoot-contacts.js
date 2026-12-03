/** 把逐皮肤验证生成的 contact-*.html 渲染成拼图 PNG，供逐页目视核对。 */
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const http = require('http');
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const DIR = path.join(__dirname, '..', 'audit-shots', 'skin-matrix');
const PORT = 9445;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const httpGet = url => new Promise((res, rej) => http.get(url, r => { let d=''; r.on('data',c=>d+=c); r.on('end',()=>res(d)); }).on('error', rej));

async function main() {
  const edge = spawn(EDGE, ['--headless=new','--disable-gpu','--no-sandbox','--hide-scrollbars',
    '--remote-debugging-port='+PORT,'--user-data-dir=/tmp/edge-contacts-'+Date.now(),'about:blank'], {stdio:'ignore'});
  let targets;
  for (let i=0;i<40;i++) { try { targets=JSON.parse(await httpGet(`http://127.0.0.1:${PORT}/json`)); break; } catch(e){ await sleep(250); } }
  if (!targets) { console.error('CDP 启动失败'); edge.kill(); process.exit(1); }
  const page = targets.find(t=>t.type==='page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res,rej)=>{ws.onopen=res;ws.onerror=rej;});
  let id=0; const pending=new Map();
  ws.onmessage=e=>{const m=JSON.parse(e.data); if(m.id&&pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id);}};
  const cmd=(method,params)=>new Promise(res=>{const mid=++id;pending.set(mid,res);ws.send(JSON.stringify({id:mid,method,params:params||{}}));});
  await cmd('Page.enable');
  await cmd('Emulation.setDeviceMetricsOverride',{width:1040,height:1800,deviceScaleFactor:1,mobile:false});
  for (const f of fs.readdirSync(DIR).filter(f=>f.startsWith('contact-')&&f.endsWith('.html'))) {
    await cmd('Page.navigate',{url:'file:///'+path.join(DIR,f).replace(/\\/g,'/')});
    await sleep(900);
    const shot=await cmd('Page.captureScreenshot',{format:'png',captureBeyondViewport:true});
    fs.writeFileSync(path.join(DIR,f.replace('.html','.png')),Buffer.from(shot.result.data,'base64'));
    console.log('已生成', f.replace('.html','.png'));
  }
  ws.close(); edge.kill();
}
main().catch(e=>{console.error(e);process.exit(1);});
