/**
 * 交互页面走查：自动点击导航到 分类页 / 搜索页 / 详情页 / 收藏页 截图
 */
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const http = require('http');
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9355;
const OUT = path.join(__dirname, '..', 'audit-shots');
const sleep = ms => new Promise(r => setTimeout(r, ms));
function get(u){return new Promise((res,rej)=>http.get(u,r=>{let d='';r.on('data',c=>d+=c);r.on('end',()=>res(d))}).on('error',rej))}

(async () => {
  const edge = spawn(EDGE, ['--headless=new','--disable-gpu','--no-sandbox',
    '--remote-debugging-port='+PORT,'--user-data-dir=/tmp/edge-pages-'+Date.now(),'about:blank'], {stdio:'ignore'});
  let t; for(let i=0;i<40;i++){try{t=JSON.parse(await get(`http://127.0.0.1:${PORT}/json`));break}catch(e){await sleep(250)}}
  const page=t.find(x=>x.type==='page');
  const ws=new WebSocket(page.webSocketDebuggerUrl);
  await new Promise(r=>ws.onopen=r);
  let id=0;const p=new Map();
  ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&p.has(m.id)){p.get(m.id)(m);p.delete(m.id)}};
  const cmd=(method,params)=>new Promise(res=>{const i=++id;p.set(i,res);ws.send(JSON.stringify({id:i,method,params:params||{}}))});

  await cmd('Page.enable'); await cmd('Runtime.enable');
  await cmd('Network.enable'); await cmd('Network.setCacheDisabled',{cacheDisabled:true});
  await cmd('Emulation.setDeviceMetricsOverride',{width:393,height:873,deviceScaleFactor:3,mobile:true});
  await cmd('Page.navigate',{url:'http://localhost:3000'});
  await sleep(2500);

  const shot = async (name) => {
    const r = await cmd('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
    fs.writeFileSync(path.join(OUT,name+'.png'),Buffer.from(r.result.data,'base64'));
    console.log('截图:',name);
  };
  const clickText = async (sel, text) => {
    const expr = `(()=>{const els=[...document.querySelectorAll('${sel}')];const el=els.find(e=>e.textContent.trim().includes('${text}'))||els[0];if(el){el.click();return true}return false})()`;
    await cmd('Runtime.evaluate',{expression:expr});
    await sleep(1500);
  };
  const clickFirst = async (sel) => {
    await cmd('Runtime.evaluate',{expression:`(()=>{const el=document.querySelector('${sel}');if(el){el.click();return true}return false})()`});
    await sleep(2000);
  };

  // 分类页
  await clickText('.tabbar-item','分类');
  await shot('page-category');
  // 分类二级 → 列表页
  await clickFirst('.subcat-item');
  await shot('page-list');
  // 列表第一项 → 详情页
  await clickFirst('.list-card');
  await shot('page-detail');
  // 返回 → 搜索页(通过header search)
  await cmd('Runtime.evaluate',{expression:`window.XH_APP.goBack()`});
  await sleep(600);
  await cmd('Runtime.evaluate',{expression:`window.XH_APP.goSearch()`});
  await sleep(1000);
  await shot('page-search');
  // 我的页
  await cmd('Runtime.evaluate',{expression:`window.XH_APP.goTab('profile')`});
  await sleep(800);
  await shot('page-profile');

  ws.close(); edge.kill();
  console.log('交互页面截图完成');
})().catch(e=>{console.error(e);process.exit(1)});
