import http from 'node:http';
import { readFile, mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';

const root = process.env.BEYOND_CAPTURE_PUBLIC || fileURLToPath(new URL('../public/', import.meta.url));
const output = path.resolve(process.argv[2] || 'art-review');
const browser = process.env.BROWSER_EXE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const page = `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>*{margin:0}main{height:100vh}canvas{width:100%;height:100%;display:block}.landmark-layer,button{display:none}</style><main></main><script type="module">
import {initWorld} from '/voxel-world.js';
import {LANDMARKS} from '/world-layout.js';
import {toNetwork} from '/navigation.js';
import {riverX} from '/mountain-terrain.js';
import {seasonAt,seasonById} from '/seasons.js';
const q=new URLSearchParams(location.search);
const initialTime=Date.parse('2026-11-26T'+q.get('hour')+':00:00+08:00');
const initialSeason={...seasonAt(initialTime),...seasonById(q.get('season'))};
const sampleCount = q.has('soak') ? 1800 : 120;
const samples=[];
let last,firstFrameMs;
const monitor=q.has('profile') ? {
  active:true, enabled:()=>true, ecologyDebug:()=>null,
  sceneReady(ms){firstFrameMs=ms;},
  frame(now,cpu,render,scale,stats){
    if(last!==undefined) samples.push({dt:now-last,cpu,calls:render.calls,triangles:render.triangles,models:stats.modelCount,textures:stats.memory.textures,geometries:stats.memory.geometries,heap:performance.memory?.usedJSHeapSize,gpu:stats.gpu});
    last=now;
  }
} : undefined;
const view=q.get('view');
const capturePlayer={id:'preview-player',...toNetwork(-28,-13),action:'idle',avatar:{style:'short',outfit:'#527a85'}};
const world=await initWorld({container:document.querySelector('main'),onMove:(x,y)=>world.sync([{...capturePlayer,x,y}],capturePlayer.id),initialTime,initialSeason,monitor,compact:q.has('mobile'),breakHall:view==='break-hall',wishGrove:view==='wish-grove'||view==='insect-flight',calmTrial:view==='calm-trial',initialQuality:'high'});
if(q.has('street')) world.sync([capturePlayer],capturePlayer.id);
if(q.has('bridge')) world.frameAt(riverX(-16),.55,-16,.58);
else if(view==='character'||view==='character-walk') world.frameAt(-28,1.5,-13,.27);
else if(q.has('street')) world.frameAt(-29,4.8,-18,.65); else if(view==='wish-grove'){world.setWishCount(32);world.frameAt(0,6.8,-3,.98);}
else if(view==='ridge-overview') world.overview();
else if(view==='insect-flight') world.frameAt(4,1,-6,.45);
else if(view==='land-wildlife') world.frameAt(-28,.8,-15,.37);
else if(view==='bird-flight') world.frameAt(-30,6,23,.83);
else if(view==='waterfall') world.frameAt(riverX(-42),3,-42,.69);
else if(view==='break-hall') world.frameAt(0,2,-12,.93);
else if(view==='calm-trial') world.frameAt(0,2,-26,1);
else if(view){const l=LANDMARKS.find(l=>l.type===view);world.frameAt(l.x,3.2,l.z,.62);}
else world.frameAt(35,3,-1,.38);
await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
if(view==='character-walk'){
  world.travel('listen');
  await new Promise(resolve=>setTimeout(resolve,390));
}
if(monitor){
  while(samples.length<sampleCount+5) await new Promise(requestAnimationFrame);
  const frames=samples.slice(5,sampleCount+5);
  const sorted=frames.map(f=>f.dt).sort((a,b)=>a-b);
  window.profile={samples:frames.length,firstFrameMs,averageFps:1000*frames.length/frames.reduce((n,f)=>n+f.dt,0),firstMeasuredFrame:frames[0],p95FrameMs:sorted[Math.ceil(frames.length*.95)-1],meanCpuMs:frames.reduce((n,f)=>n+f.cpu,0)/frames.length,lastFrame:frames.at(-1)};
}
window.ready=true;
</script>`;
const live = process.argv.includes('--live');
const testData = live ? await mkdtemp(path.join(tmpdir(),'beyond-game-qa-')) : null;
const server = live ? (await import('../server.mjs')).createApp({dataDir:testData}) : http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/') return res.end(page);
  const file = path.resolve(root, '.' + decodeURIComponent(url.pathname));
  if (!file.startsWith(path.resolve(root) + path.sep)) { res.writeHead(403).end(); return; }
  try { const bytes = await readFile(file); res.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : 'application/octet-stream'); res.end(bytes); }
  catch { res.writeHead(404).end(); }
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const profile = await mkdtemp(path.join(tmpdir(), 'beyond-art-'));
const child = spawn(browser, ['--headless=new','--remote-debugging-port=0','--no-first-run','--disable-extensions','--enable-unsafe-swiftshader','--user-data-dir='+profile,'about:blank'], {windowsHide:true,stdio:'ignore'});
const delay = ms => new Promise(resolve=>setTimeout(resolve,ms));
let ws;
try {
  let port;
  for(let i=0;i<100 && !port;i++) { await delay(200); try {port=(await readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\s/)[0];} catch {} }
  if(!port) throw Error('Browser debugging port unavailable');
  const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);
  await once(ws,'open');
  let id=0;
  const pending=new Map();
  ws.onmessage=({data})=>{const m=JSON.parse(data); if(m.id){pending.get(m.id)?.(m);pending.delete(m.id);} if(m.method==='Runtime.exceptionThrown') console.error(m.params.exceptionDetails.exception?.description);};
  function call(method,params={}) {return new Promise((resolve,reject)=>{const key=++id;const timer=setTimeout(()=>{pending.delete(key);reject(Error(method+' timed out'));},30000);pending.set(key,m=>{clearTimeout(timer);m.error?reject(Error(m.error.message)):resolve(m.result);});ws.send(JSON.stringify({id:key,method,params}));});}
  await call('Runtime.enable');
  const mobile=process.argv.includes('--mobile');
  await call('Emulation.setDeviceMetricsOverride',mobile?{width:390,height:844,deviceScaleFactor:2,mobile:true}:{width:1280,height:800,deviceScaleFactor:1,mobile:false});
  await mkdir(output,{recursive:true});
  if (live) {
    const base='http://127.0.0.1:'+server.address().port;
    const registration = await fetch(base+'/api/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'street_review',password:'Local-art-review-only-2026'})});
    if(!registration.ok) throw Error('Test registration failed: '+registration.status);
    const cookie=registration.headers.get('set-cookie').split(';')[0];
    const role=await fetch(base+'/api/characters',{method:'POST',headers:{'Content-Type':'application/json',cookie},body:JSON.stringify({name:'溪亭',avatar:{style:'short',outfit:'#527a85'}})});
    if(!role.ok) throw Error('Test character failed: '+role.status);
    const split=cookie.indexOf('=');
    await call('Network.setCookie',{url:base,name:cookie.slice(0,split),value:cookie.slice(split+1)});
    const evaluate=async expression=>(await call('Runtime.evaluate',{expression,returnByValue:true})).result.value;
    const editSpecies = process.argv.includes('--edit-species');
    if (editSpecies) {
      await call('Page.navigate',{url:base+'/characters?new=1'});
      let ready = false;
      for (let i = 0; i < 120 && !ready; i++) {
        await delay(250);
        ready = await evaluate("Boolean(document.querySelector('#character-species'))");
      }
      if (!ready) throw Error('Character editor did not open');
      await evaluate(`(() => {
        const species = document.querySelector('#character-species');
        species.value = 'rabbit';
        species.dispatchEvent(new Event('change', { bubbles: true }));
        document.querySelector('#character-name').value = '兔子旅人';
      })()`);
      if (!await evaluate("getComputedStyle(document.querySelector('#character-style').closest('.field')).display === 'none'"))
        throw Error('Human-only controls were not hidden');
      await delay(800);
      const {data} = await call('Page.captureScreenshot',{format:'png'});
      await writeFile(path.join(output,'character-editor-rabbit.png'),Buffer.from(data,'base64'));
      await evaluate("document.querySelector('#character-form').requestSubmit()");
      let saved = false;
      for (let i = 0; i < 120 && !saved; i++) {
        await delay(250);
        const account = await fetch(base+'/api/account',{headers:{cookie}});
        const result = await account.json();
        saved = result.user?.characters.some(role => role.id === result.user.activeCharacterId && role.avatar.species === 'rabbit');
      }
      if (!saved) throw Error('Rabbit appearance was not persisted by the editor');
    }
    const passed=[];
    const liveVenues = editSpecies ? [['world','']] : [['world',''],['wish','?venue=wish'],['break','?venue=break'],['calm','?trial=calm']];
    for (const [venue,suffix] of liveVenues) {
      await call('Page.navigate',{url:base+'/play.html'+suffix});
      let ready=false;
      for(let i=0;i<120&&!ready;i++){await delay(250);ready=await evaluate("document.body.classList.contains('is-3d') && location.search==="+JSON.stringify(suffix));}
      if(!ready) throw Error('Game entry failed for '+venue);
      if(venue==='world'){
        if (editSpecies) await evaluate("document.querySelector('#visit-dismiss')?.click()");
        await call('Input.dispatchKeyEvent',{type:'keyDown',key:'F8',code:'F8',windowsVirtualKeyCode:119});
        await call('Input.dispatchKeyEvent',{type:'keyUp',key:'F8',code:'F8',windowsVirtualKeyCode:119});
        await evaluate("document.querySelector('#ecology-dev').open=true; for(const [id,value] of [['ecology-season','autumn'],['ecology-hour','15']]){const el=document.getElementById(id);el.value=value;el.dispatchEvent(new Event('change'));}document.querySelector('#preview-teahouse').click()");
        await delay(2500);
        if(!await evaluate("document.querySelector('#season-title').textContent.includes('秋')")) throw Error('Season preview did not apply');
        await evaluate("document.querySelector('#immersive-view').click()");
        if(!await evaluate("document.body.classList.contains('immersive')")) throw Error('Immersive mode failed');
        if (editSpecies) {
          await evaluate("document.querySelector('#visit-dismiss')?.click(); document.querySelector('#portrait-button').click()");
          await delay(500);
        }
      }
      const {data}=await call('Page.captureScreenshot',{format:'png'});
      await writeFile(path.join(output,'play-'+venue+'.png'),Buffer.from(data,'base64'));
      passed.push(venue);
    }
    await writeFile(path.join(output,'live-results.json'),JSON.stringify({registration:true,character:true,webglEntries:passed,...(editSpecies ? { editorSpecies: 'rabbit' } : {}),seasonPreview:true,immersive:true},null,2));
  }
  const matrix=process.argv.includes('--matrix');
  const venues=process.argv.includes('--venues');
  const selectedView = process.argv.find(arg => arg.startsWith('--view='))?.slice(7);
  const seasons = matrix || process.argv.includes('--seasons') ? ['spring','summer','autumn','winter'] : ['autumn'];
  const views=selectedView ? [selectedView] : venues?['listen','library','home','letter','calm','mood','release','wish','break','wish-grove','calm-trial','break-hall']:[''];
  const requestedHours = process.argv.find(arg => arg.startsWith('--hours='))?.slice(8).split(',');
  if (requestedHours?.some(hour => !/^(?:[01]\d|2[0-3])$/.test(hour))) throw Error('Invalid capture hours');
  const hours = requestedHours ?? (matrix ? ['06','09','12','15','18','21','02']
    : venues || selectedView ? ['15'] : ['14','21']);
  for(const view of live ? [] : views) for(const season of seasons) for(const hour of hours) {
    const query='?'+(mobile?'mobile=1&':'')+(process.argv.includes('--soak')?'soak=1&':'')+'view='+view+'&season='+season+'&hour='+hour+(process.argv.includes('--profile')?'&profile=1':'')+(process.argv.includes('--street')?'&street=1':'')+(process.argv.includes('--bridge')?'&bridge=1':'');
    await call('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/'+query});
    let ready=false;
    for(let i=0;i<(process.argv.includes('--soak')?1200:200) && !ready;i++){await delay(300);ready=(await call('Runtime.evaluate',{expression:'window.ready===true && location.search==='+JSON.stringify(query)})).result.value;}
    if(!ready) throw Error('Scene failed to render');
    if(process.argv.includes('--profile')){
      const {result}=await call('Runtime.evaluate',{expression:'window.profile',returnByValue:true});
      await writeFile(path.join(output,'performance-'+season+'-'+hour+'.json'),JSON.stringify(result.value,null,2));
    }
    const {data}=await call('Page.captureScreenshot',{format:'png'});
    await writeFile(path.join(output,(view||'gallery')+'-'+season+'-'+hour+'.png'),Buffer.from(data,'base64'));
  }
} finally {
  ws?.close(); child.kill(); server.closeAllConnections(); server.close();
  if(child.exitCode===null && child.signalCode===null) await once(child,'exit');
  if(testData) await rm(testData,{recursive:true,force:true});
  try {
    await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:250});
  } catch (error) {
    if (error.code !== 'EBUSY' && error.code !== 'EPERM') throw error;
    console.warn('Browser still holds its temporary profile:', profile);
  }
}
