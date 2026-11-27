import http from 'node:http';
import { readFile, mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';

const root = process.env.BEYOND_CAPTURE_PUBLIC || fileURLToPath(new URL('../public/', import.meta.url));
const output = path.resolve(process.argv.slice(2).find(arg => !arg.startsWith('--')) ?? 'runtime/art-review');
const browser = process.env.BROWSER_EXE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const characterGlb = process.argv.find(arg => arg.startsWith('--character-glb='))?.slice(16);
const characterSpecies = process.argv.find(arg => arg.startsWith('--character-species='))?.split('=')[1] ?? 'raccoon';
const characterPrefix = {raccoon:'GEO-raccoon-', hedgehog:'GEO-hhog-'}[characterSpecies];
if (typeof characterPrefix !== 'string') throw Error('Unknown character species ' + characterSpecies);
const threeAddons = new URL('../node_modules/three/examples/jsm/', import.meta.url);
const characterPage = `<!doctype html><style>*{margin:0}canvas{display:block;width:100vw;height:100vh}</style><script type="module">
import * as THREE from '/vendor/three.module.js';
import { GLTFLoader } from '/vendor/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from '/capture-draco/DRACOLoader.js';
const draco = new DRACOLoader().setDecoderPath('/capture-draco/');
const started = performance.now();
const { scene: character, animations } = await new GLTFLoader().setDRACOLoader(draco).loadAsync('/capture-character.glb');
const assetLoadMs = performance.now() - started;
draco.dispose();
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x454944);
scene.add(character);
character.updateMatrixWorld(true);
const prefix = ${JSON.stringify(characterPrefix)};
const body = character.getObjectByName(prefix + 'body');
const center = new THREE.Box3().setFromObject(body).getCenter(new THREE.Vector3());
const forward = new THREE.Vector3();
for (const side of ['L', 'R']) {
  const eye = character.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(prefix + 'eye.' + side));
  forward.add(new THREE.Box3().setFromObject(eye).getCenter(new THREE.Vector3()));
}
forward.multiplyScalar(.5).sub(center).setY(0).normalize();
const up = new THREE.Vector3(0, 1, 0);
const side = new THREE.Vector3().crossVectors(up, forward);
const height = new THREE.Box3().setFromObject(body).getSize(new THREE.Vector3()).y;
const query = new URLSearchParams(location.search);
const angle = Number(query.get('angle')) * Math.PI / 180;
const direction = forward.clone().multiplyScalar(Math.cos(angle)).addScaledVector(side, Math.sin(angle));
const aspect = innerWidth / innerHeight;
const d = height * .8;
const camera = new THREE.OrthographicCamera(-d * aspect, d * aspect, d, -d, .01, 100);
camera.position.copy(center).addScaledVector(direction, height * 3.14).addScaledVector(up, height * .43);
camera.lookAt(center);
scene.add(new THREE.HemisphereLight(0xfff6e9, 0xb4bacd, 1.5));
for (const [along, across, lift, intensity] of [[1,1,1.7,2.2], [1,-1,.6,.8], [-1,.3,1.2,1.1]]) {
  const light = new THREE.DirectionalLight(0xffffff, intensity);
  light.position.copy(center).addScaledVector(forward, along).addScaledVector(side, across).addScaledVector(up, lift);
  light.target.position.copy(center);
  scene.add(light, light.target);
}
const renderer = new THREE.WebGLRenderer({antialias:true});
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
document.body.append(renderer.domElement);
const actions = Object.fromEntries(animations.map(clip => [clip.name, clip.duration]));
const skinned = [];
character.traverse(object => { if (object.isSkinnedMesh) skinned.push(object); });
let movement, bodyFloor;
if (query.has('clip')) {
  const clipName = query.get('clip');
  const clip = THREE.AnimationClip.findByName(animations, clipName);
  if (!clip || !skinned.length) throw Error('Missing skinned animation ' + clipName);
  const mixer = new THREE.AnimationMixer(character);
  const action = mixer.clipAction(clip).setLoop(THREE.LoopOnce, 0);
  action.clampWhenFinished = true;
  action.play();
  const sample = fraction => {
    mixer.setTime(clip.duration * fraction);
    character.updateMatrixWorld(true);
    return skinned.flatMap(mesh => {
      const count = mesh.geometry.attributes.position.count;
      return Array.from({length: Math.min(count, 24)}, (_, i) => mesh.getVertexPosition(Math.floor(i * count / 24), new THREE.Vector3()));
    });
  };
  const from = sample(0);
  const to = sample(Number(query.get('fraction')));
  movement = Math.max(...to.map((p, i) => p.distanceTo(from[i])));
  if (!Number.isFinite(movement) || movement < .001) throw Error(clipName + ' did not deform sampled skinned surfaces');
  bodyFloor = Infinity;
  const vertex = new THREE.Vector3();
  body.traverse(mesh => {
    if (!mesh.isSkinnedMesh) return;
    for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
      mesh.getVertexPosition(i, vertex).applyMatrix4(mesh.matrixWorld);
      bodyFloor = Math.min(bodyFloor, vertex.y);
    }
  });
  if (!Number.isFinite(bodyFloor)) throw Error(clipName + ' has no finite skinned body positions');
}
renderer.render(scene, camera);
window.characterPreviewStats = {assetLoadMs, ...renderer.info.render, actions, skinnedMeshes:skinned.length, movement, bodyFloor};
window.ready = true;
</script>`;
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
const capturePlayer={id:'preview-player',...toNetwork(-28,-13),action:'idle',avatar:{style:'short',outfit:'#527a85',species:q.has('raccoon')?'raccoon':'human'}};
const world=await initWorld({container:document.querySelector('main'),onMove:(x,y)=>world.sync([{...capturePlayer,x,y}],capturePlayer.id),initialTime,initialSeason,monitor,compact:q.has('mobile'),breakHall:view==='break-hall',wishGrove:view==='wish-grove'||view==='insect-flight',calmTrial:view==='calm-trial',initialQuality:'high'});
if(q.has('street')) world.sync([capturePlayer],capturePlayer.id);
if(q.has('bridge')) world.frameAt(riverX(-16),.55,-16,.58);
else if(view==='character'||view==='character-walk') world.frameAt(-28,1.5,-13,.27);
else if(view==='market-detail') world.frameAt(-37,1.55,-14,.31);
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
if (q.has('street') && q.has('raccoon')) {
  while (!document.querySelector('canvas[data-player-model=overgrown-raccoon]')) await new Promise(requestAnimationFrame);
  if (q.has('residents')) {
    const canvas = document.querySelector('canvas.world-canvas');
    const expected = q.has('mobile') ? ['tea-host', 'paper-seller'] : ['tea-host', 'paper-seller', 'fruit-seller'];
    while (!expected.every(id => canvas.dataset.originalResidents?.split(',').includes(id))) await new Promise(requestAnimationFrame);
    window.residentReview = canvas.dataset.originalResidents.split(',');
  }
  await new Promise(requestAnimationFrame);
  samples.length = 0;
  last = undefined;
}
if(view==='character-walk'){
  world.travel('listen');
  await new Promise(resolve=>setTimeout(resolve,390));
}
if(monitor){
  while(samples.length<sampleCount+5) await new Promise(requestAnimationFrame);
  const frames=samples.slice(5,sampleCount+5);
  const sorted=frames.map(f=>f.dt).sort((a,b)=>a-b);
  const resources = performance.getEntriesByType('resource');
  window.profile={samples:frames.length,firstFrameMs,averageFps:1000*frames.length/frames.reduce((n,f)=>n+f.dt,0),firstMeasuredFrame:frames[0],p95FrameMs:sorted[Math.ceil(frames.length*.95)-1],meanCpuMs:frames.reduce((n,f)=>n+f.cpu,0)/frames.length,lastFrame:frames.at(-1),transferredBytes:resources.reduce((total,resource)=>total+resource.transferSize,0),residentIds:window.residentReview,playerDetail:document.querySelector('canvas.world-canvas')?.dataset.playerDetail};
}
window.ready=true;
</script>`;
const live = process.argv.includes('--live');
if (live && characterGlb) throw Error('Select either live game capture or a character GLB preview');
const testData = live ? await mkdtemp(path.join(tmpdir(),'beyond-game-qa-')) : null;
const server = live ? (await import('../server.mjs')).createApp({dataDir:testData}) : http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/') { res.setHeader('Content-Type', 'text/html'); return res.end(characterGlb ? characterPage : page); }
  if (url.pathname === '/capture-character.glb' && characterGlb) {
    try { res.setHeader('Content-Type', 'model/gltf-binary'); res.end(await readFile(characterGlb)); }
    catch { res.writeHead(404).end(); }
    return;
  }
  if (characterGlb && url.pathname === '/capture-draco/DRACOLoader.js') {
    try {
      const loader = await readFile(new URL('loaders/DRACOLoader.js', threeAddons), 'utf8');
      res.setHeader('Content-Type', 'text/javascript');
      return res.end(loader.replace(/from ['"]three['"]/g, "from '/vendor/three.module.js'"));
    } catch { return res.writeHead(404).end(); }
  }
  if (characterGlb && /^\/capture-draco\/(draco_decoder\.(js|wasm)|draco_wasm_wrapper\.js)$/.test(url.pathname)) {
    try {
      const file = await readFile(new URL('libs/draco/gltf/' + path.basename(url.pathname), threeAddons));
      res.setHeader('Content-Type', url.pathname.endsWith('.wasm') ? 'application/wasm' : 'text/javascript');
      return res.end(file);
    } catch { return res.writeHead(404).end(); }
  }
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
  const metrics = characterGlb ? {width:640,height:640,deviceScaleFactor:1,mobile:false}
    : mobile ? {width:390,height:844,deviceScaleFactor:2,mobile:true} : {width:1280,height:800,deviceScaleFactor:1,mobile:false};
  await call('Emulation.setDeviceMetricsOverride', metrics);
  await mkdir(output,{recursive:true});
  if (characterGlb) {
    const views = [];
    const animate = process.argv.includes('--animate-character');
    const shots = animate ? [
      {angle:17.4, clip:'Idle', fraction:.24}, {angle:17.4, clip:'Walk', fraction:.25},
      {angle:90, clip:'Walk', fraction:.75}, {angle:17.4, clip:'Run', fraction:.25},
      {angle:17.4, clip:'Turn', fraction:.25}, {angle:17.4, clip:'Sit', fraction:.73},
      {angle:17.4, clip:'StandUp', fraction:.72}, {angle:17.4, clip:'Greeting', fraction:.45},
      {angle:17.4, clip:'Talk', fraction:.16},
    ] : [17.4, 90, 180, 270].map(angle => ({angle}));
    for (const shot of shots) {
      const query = '?' + new URLSearchParams(Object.entries(shot)).toString();
      await call('Page.navigate', {url:'http://127.0.0.1:'+server.address().port+'/'+query});
      let ready = false;
      for (let attempt = 0; attempt < 120 && !ready; attempt++) {
        await delay(250);
        const {result} = await call('Runtime.evaluate', {expression:`window.ready === true && location.search === ${JSON.stringify(query)}`});
        ready = result.value;
      }
      if (!ready) throw Error('Character preview did not render ' + query);
      const {result} = await call('Runtime.evaluate', {expression:'window.characterPreviewStats',returnByValue:true});
      views.push({...shot, ...result.value});
      const {data} = await call('Page.captureScreenshot', {format:'png'});
      const name = shot.clip ? shot.clip.toLowerCase() + '-' + shot.angle : shot.angle;
      await writeFile(path.join(output, characterSpecies + '-' + name + '.png'), Buffer.from(data, 'base64'));
    }
    await writeFile(path.join(output, 'preview-results.json'), JSON.stringify({asset:path.basename(characterGlb), views}, null, 2) + '\n');
  }
  if (live) {
    const official = ['raccoon', 'hedgehog'].find(species => process.argv.includes('--official-' + species));
    const playerModel = official && 'overgrown-' + official;
    const base='http://127.0.0.1:'+server.address().port;
    const registration = await fetch(base+'/api/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'street_review',password:'Local-art-review-only-2026'})});
    if(!registration.ok) throw Error('Test registration failed: '+registration.status);
    const cookie=registration.headers.get('set-cookie').split(';')[0];
    const role=await fetch(base+'/api/characters',{method:'POST',headers:{'Content-Type':'application/json',cookie},body:JSON.stringify({name:'溪亭',avatar:{style:'short',outfit:'#527a85',...(official ? {species:official} : {})}})});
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
    let walkingDetected = false;
    const liveVenues = editSpecies ? [['world','']] : [['world',''],['wish','?venue=wish'],['break','?venue=break'],['calm','?trial=calm&room=overgrown-review']];
    for (const [venue,suffix] of liveVenues) {
      await call('Page.navigate',{url:base+'/play.html'+suffix});
      let ready=false;
      const readyExpression = "document.body.classList.contains('is-3d') && location.search==="+JSON.stringify(suffix)
        + (official ? ` && Boolean(document.querySelector('canvas[data-player-model=${playerModel}][data-player-pose=Idle]'))` : '');
      for(let i=0;i<120&&!ready;i++){await delay(250);ready=await evaluate(readyExpression);}
      if(!ready) throw Error('Game entry failed for '+venue);
      if(venue==='world'){
        if (editSpecies || official) await evaluate("document.querySelector('#visit-dismiss')?.click()");
        await call('Input.dispatchKeyEvent',{type:'keyDown',key:'F8',code:'F8',windowsVirtualKeyCode:119});
        await call('Input.dispatchKeyEvent',{type:'keyUp',key:'F8',code:'F8',windowsVirtualKeyCode:119});
        await evaluate("document.querySelector('#ecology-dev').open=true; for(const [id,value] of [['ecology-season','autumn'],['ecology-hour','15']]){const el=document.getElementById(id);el.value=value;el.dispatchEvent(new Event('change'));}document.querySelector('#preview-teahouse').click()");
        await delay(2500);
        if(!await evaluate("document.querySelector('#season-title').textContent.includes('秋')")) throw Error('Season preview did not apply');
        await evaluate("document.querySelector('#immersive-view').click()");
        if(!await evaluate("document.body.classList.contains('immersive')")) throw Error('Immersive mode failed');
        if (editSpecies || official) {
          await evaluate("document.querySelector('#visit-dismiss')?.click(); document.querySelector('#portrait-button').click()");
          await delay(500);
        }
        if (official) {
          await evaluate("document.activeElement?.blur()");
          for (const [key, code] of [['s', 83], ['a', 65], ['w', 87], ['d', 68]]) {
            const keyCode = 'Key' + key.toUpperCase();
            await call('Input.dispatchKeyEvent', {type:'keyDown',key,code:keyCode,windowsVirtualKeyCode:code});
            for (let attempt = 0; attempt < 12 && !walkingDetected; attempt++) {
              await delay(100);
              walkingDetected = await evaluate("Boolean(document.querySelector('canvas[data-player-pose=Walk]'))");
            }
            await delay(walkingDetected ? 750 : 0);
            await call('Input.dispatchKeyEvent', {type:'keyUp',key,code:keyCode,windowsVirtualKeyCode:code});
            if (walkingDetected) break;
          }
          if (!walkingDetected) throw Error('Keyboard input did not activate the official walking animation');
          await evaluate("document.querySelector('#locate-player').click(); document.querySelector('#portrait-button').click()");
          await delay(450);
        }
      }
      const {data}=await call('Page.captureScreenshot',{format:'png'});
      await writeFile(path.join(output,'play-'+venue+'.png'),Buffer.from(data,'base64'));
      if (official && venue === 'world') {
        await evaluate("const hour=document.querySelector('#ecology-hour'); hour.value='21'; hour.dispatchEvent(new Event('change'))");
        await delay(3000);
        const night = await call('Page.captureScreenshot', {format:'png'});
        await writeFile(path.join(output,'play-world-night.png'),Buffer.from(night.data,'base64'));
      }
      passed.push(venue);
    }
    await writeFile(path.join(output,'live-results.json'),JSON.stringify({registration:true,character:true,webglEntries:passed,...(editSpecies ? { editorSpecies: 'rabbit' } : {}),...(official ? {playerModel,walkingDetected} : {}),seasonPreview:true,immersive:true},null,2));
  }
  const matrix=process.argv.includes('--matrix');
  const venues=process.argv.includes('--venues');
  const selectedView = process.argv.find(arg => arg.startsWith('--view='))?.slice(7);
  const seasonNames = ['spring','summer','autumn','winter'];
  const requestedSeason = process.argv.find(arg => arg.startsWith('--season='))?.slice(9);
  if (requestedSeason && !seasonNames.includes(requestedSeason)) throw Error('Invalid capture season');
  const seasons = matrix || process.argv.includes('--seasons') ? seasonNames : [requestedSeason ?? 'autumn'];
  const views=selectedView ? [selectedView] : venues?['listen','library','home','letter','calm','mood','release','wish','break','wish-grove','calm-trial','break-hall']:[''];
  const requestedHours = process.argv.find(arg => arg.startsWith('--hours='))?.slice(8).split(',');
  if (requestedHours?.some(hour => !/^(?:[01]\d|2[0-3])$/.test(hour))) throw Error('Invalid capture hours');
  const hours = requestedHours ?? (matrix ? ['06','09','12','15','18','21','02']
    : venues || selectedView ? ['15'] : ['14','21']);
  for(const view of live || characterGlb ? [] : views) for(const season of seasons) for(const hour of hours) {
    const query='?'+(mobile?'mobile=1&':'')+(process.argv.includes('--soak')?'soak=1&':'')+'view='+view+'&season='+season+'&hour='+hour+(process.argv.includes('--profile')?'&profile=1':'')+(process.argv.includes('--street')?'&street=1':'')+(process.argv.includes('--bridge')?'&bridge=1':'')+(process.argv.includes('--official-raccoon')?'&raccoon=1':'')+(process.argv.includes('--verify-residents')?'&residents=1':'');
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
