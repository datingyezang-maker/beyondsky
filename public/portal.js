import { normalizeAvatarSpecies, overgrownSpecies } from './animal-resident.js';
import { avatarIcon } from './avatar-icon.js';
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let user = null, mode = 'login', previewDispose, photoURL, toastTimer, editorEpoch = 0;
const adminRequested = new URLSearchParams(location.search).get('next') === 'admin';
const defaults = { species: 'human', hair: '#504237', outfit: '#709d99', skin: '#f7d6bd', style: 'bob', accessory: 'none' };
async function request(route, data) { const r = await fetch(route, { method: data === undefined ? 'GET' : 'POST', headers: data === undefined ? {} : {'Content-Type':'application/json'}, body: data === undefined ? undefined : JSON.stringify(data), signal: AbortSignal.timeout(12000) }); const result = await r.json(); if (!r.ok) { if (r.status === 401 && !['/api/login','/api/register'].includes(route)) location.replace('/login'); throw Error(result.error || '操作暂时未能完成'); } return result; }
function toast(message) { $('#portal-toast').textContent = message; $('#portal-toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => $('#portal-toast').hidden = true, 4000); }
function activeCharacter() { return user.characters.find(c => c.id === user.activeCharacterId) || user.characters[0]; }
function nav() { $('#portal-nav').innerHTML = user ? `<a href="/" ${location.pathname === '/' ? 'class="active"' : ''}>游戏大厅</a><a href="/characters" ${location.pathname === '/characters' ? 'class="active"' : ''}>我的角色</a><a href="/settings" ${location.pathname === '/settings' ? 'class="active"' : ''}>个人设置</a>${user.isAdmin?'<a href="/admin">统计后台</a>':''}<span class="account-tag">${esc(user.displayName)}</span><button id="logout">退出</button>` : '<span class="muted">一处属于你的山间世界</span>'; if(user) $('#logout').onclick = async()=>{try{await request('/api/logout',{});location.replace('/login');}catch(e){toast(e.message);}}; }
function mountLandscape() {
  if ($('.portal-landscape')) return;
  document.body.insertAdjacentHTML('afterbegin', '<div class="portal-landscape"><img src="/assets/mountain-gate-pixel-v1.jpg" alt="像素山水间的青瓦山门、石阶与粉色许愿树" width="768" height="512" fetchpriority="high"></div>');
}
const worldIntro = `<div class="story-title">
      <p>人间熙熙，皆有所求。</p>
      <p>有人为名，有人为利，有人为一日三餐。</p>
      <p>而在天地尽头，有一处不问来历、不问归期的地方。</p>
      <h1 id="world-intro-title">世人称之为——天外天</h1>
    </div>`;

function authView() {
  mountLandscape();
  $('#portal-main').innerHTML = `<section class="login-layout"><div class="login-story">${worldIntro}</div><div class="login-panel"><h2>${mode==='login'?'欢迎回到天外天':'从这里，遇见另一个自己'}</h2><p class="muted">${mode==='login'?'登录账号，继续你的山间旅程。':'创建账号，拥有自己的角色与庭院记忆。'}</p><div class="login-tabs"><button id="login-tab" class="${mode==='login'?'selected':''}">登录</button><button id="register-tab" class="${mode==='register'?'selected':''}">注册账号</button></div><form id="auth-form"><label class="field"><span>账号</span><input id="username" name="username" autocomplete="username" minlength="3" maxlength="24" pattern="[A-Za-z0-9_]{3,24}" required placeholder="3～24 位字母、数字或下划线"></label><label class="field"><span>密码</span><div class="password-row"><input id="password" type="password" name="password" autocomplete="${mode==='login'?'current-password':'new-password'}" minlength="8" maxlength="128" required placeholder="至少 8 位"><button id="show-password" type="button">显示</button></div></label>${mode==='register'?'<label class="field"><span>确认密码</span><input id="confirm-password" type="password" autocomplete="new-password" minlength="8" maxlength="128" required placeholder="再次输入密码"></label>':''}<div class="form-error" id="auth-error" role="alert"></div><button class="primary" id="auth-submit">${mode==='login'?'登录 · 回到山间':'创建账号 · 开启旅程'}</button></form><p class="privacy">账号与角色保存在运行此游戏的本地服务器。密码采用加盐哈希保存。当前版本未接入邮箱验证与找回密码，请妥善保管账号。</p></div></section>`;
  $('#login-tab').onclick=()=>{mode='login';authView();};$('#register-tab').onclick=()=>{mode='register';authView();};
  $('#show-password').onclick=()=>{const input=$('#password');input.type=input.type==='password'?'text':'password';$('#show-password').textContent=input.type==='password'?'显示':'隐藏';};
  $('#auth-form').onsubmit=async e=>{e.preventDefault();$('#auth-error').textContent='';if(mode==='register'&&$('#password').value!==$('#confirm-password').value){$('#auth-error').textContent='两次输入的密码不一致';return;}const button=$('#auth-submit');button.disabled=true;try{const result=await request(mode==='login'?'/api/login':'/api/register',{username:$('#username').value.trim(),password:$('#password').value,touchScreen:navigator.maxTouchPoints>1});location.assign(adminRequested && result.user.isAdmin ? '/admin' : result.user.characters.length ? '/' : '/characters?new=1');}catch(error){$('#auth-error').textContent=error.message;button.disabled=false;}};
}
function lobby() {
  mountLandscape();
  const character = activeCharacter();
  const destination = character ? '/play.html' : '/characters?new=1';
  const action = character ? '进入山间世界' : '创建第一位角色';
  $('#portal-main').innerHTML = `
    <div class="page-container lobby-page">
      <section class="lobby-hero" aria-labelledby="world-intro-title">
        <div class="lobby-copy">
          ${worldIntro}
          <div class="lobby-actions"><a class="primary" href="${destination}">${action}<span class="lobby-arrow" aria-hidden="true"></span></a></div>
        </div>
      </section>
      <div class="lobby-role">
        <span>当前角色</span>
        <strong>${character ? esc(character.name) : '尚未创建'}</strong>
        ${character ? '<a href="/characters">更换角色</a>' : ''}
      </div>
    </div>`;
}
function characters() {
  editorEpoch++;
  previewDispose?.();previewDispose=null;
  $('#portal-main').innerHTML=`<section class="page-container"><div class="page-title panel-heading"><div><h1>以自己的模样，走进山间。</h1><p class="muted">每个账号可拥有三位角色。选择一位，开启今天的旅程。</p></div><a href="/" class="panel-close" aria-label="返回大厅" title="返回大厅">×</a></div>${!user.characters.length?'<div class="welcome-banner"><div><strong>山间的第一位你，还在等一个名字。</strong><p>先创建角色，再进入多人世界。</p></div></div>':''}<div class="character-grid">${user.characters.map(c=>`<article class="character-card ${c.id===user.activeCharacterId?'current':''}">${c.id===user.activeCharacterId?'<span class="tag">当前角色</span>':''}<div class="portrait">${avatarIcon(c.avatar,esc(c.name))}</div><h2>${esc(c.name)}</h2><span class="muted">创建于 ${new Date(c.createdAt).toLocaleDateString('zh-CN')}</span><div class="card-actions"><button class="secondary" data-edit="${c.id}">调整外观</button><button class="primary" data-play="${c.id}">进入世界</button></div></article>`).join('')}${Array.from({length:3-user.characters.length},(_,i)=>`<button class="character-card empty-slot" data-new="${i}"><span>＋</span><strong>创建新角色</strong><p>一个名字，一段新的山间故事。</p></button>`).join('')}</div><div id="character-editor"></div></section>`;
  $$('[data-new]').forEach(b=>b.onclick=()=>editCharacter(undefined,b));$$('[data-edit]').forEach(b=>b.onclick=()=>editCharacter(user.characters.find(c=>c.id===b.dataset.edit),b));$$('[data-play]').forEach(b=>b.onclick=async()=>{b.disabled=true;try{await request('/api/characters/'+b.dataset.play,{});location.assign('/play.html');}catch(e){toast(e.message);b.disabled=false;}});
  const params=new URLSearchParams(location.search);if(params.has('new')&&user.characters.length<3)editCharacter();else if(params.has('edit')){const c=user.characters.find(c=>c.id===params.get('edit'));if(c)editCharacter(c);}
}
function editCharacter(character, trigger) {
  const epoch = ++editorEpoch;
  previewDispose?.();previewDispose=null;if(photoURL){URL.revokeObjectURL(photoURL);photoURL=null;}
  const a={...defaults,...character?.avatar}, editor=$('#character-editor');
  a.species = character ? normalizeAvatarSpecies(a.species) : 'raccoon';
  editor.innerHTML=`<section class="editor"><div class="panel-heading"><h2 class="editor-title">${character?'调整角色 · '+esc(character.name):'创建一位山间来客'}</h2><button class="panel-close" id="editor-close" type="button" aria-label="关闭角色编辑">×</button></div><form id="character-form"><div class="editor-layout"><div class="editor-preview" id="editor-preview">${avatarIcon(a,'角色预览')}</div><div><label class="field"><span>角色名字</span><input id="character-name" maxlength="12" required placeholder="怎么称呼山间的你？" value="${esc(character?.name||'')}"></label><label class="field"><span>外形</span><select id="character-species"><option value="human">人形</option><option value="fox">狐狸</option><option value="rabbit">兔子</option></select></label><label class="field"><span>发型</span><select id="character-style"><option value="short">清爽短发</option><option value="bob">轻盈齐发</option><option value="long">柔软长发</option></select></label>${[['hair','发色'],['outfit','衣裳颜色'],['skin','肤色']].map(([k,n])=>`<label class="field"><span>${n}</span><div class="color-row"><input type="color" id="color-${k}" value="${a[k]}" aria-label="${n}"><div class="swatches">${(k==='hair'?['#393446','#654b3e','#a3876a','#d9d5c4']:k==='skin'?['#f7d6bd','#e9bd9b','#cf9c78','#795642']:['#709d99','#a5b77d','#c58d91','#8d92b5']).map(c=>`<button type="button" class="swatch" data-color="${k}" data-value="${c}" style="--color:${c}" aria-label="${n} ${c}"></button>`).join('')}</div></div></label>`).join('')}<label class="field"><span>小配饰</span><select id="character-accessory"><option value="none">自然</option><option value="glasses">眼镜</option><option value="flower">小花</option></select></label><label class="field photo-upload"><span>可选：用全身照参考衣裳配色</span><input type="file" id="character-photo" accept="image/png,image/jpeg,image/webp"><small>仅本机预览与取色，最大 8 MB；尚未接入 AI 生成人物。</small></label><div class="upload-note" id="photo-note"></div></div></div><div class="form-error" id="character-error" role="alert"></div><div class="editor-actions"><button type="button" class="secondary" id="editor-cancel">取消</button><button class="primary" id="character-save">${character?'保存角色':'创建角色'}</button></div></form></section>`;
  $('#character-species').prepend(new Option('浣熊 · OVERGROWN', 'raccoon'), new Option('刺猬 · OVERGROWN', 'hedgehog'));
  $('#character-species').value = a.species;
  $('#character-style').value=a.style;$('#character-accessory').value=a.accessory;
  const humanFields = ['character-style','color-hair','color-skin','character-accessory']
    .map(id => $('#' + id).closest('.field'));
  const updateAppearanceFields = () => {
    for (const field of humanFields) field.style.display = a.species === 'human' ? '' : 'none';
    for (const field of [$('#color-outfit').closest('.field'), $('#character-photo').closest('.field')]) {
      field.style.display = overgrownSpecies.includes(a.species) ? 'none' : '';
    }
  };
  updateAppearanceFields();
  let factory=null; const refresh=()=>{previewDispose?.();previewDispose=null;const p=$('#editor-preview');p.innerHTML=avatarIcon(a,'角色预览');if(factory)try{previewDispose=factory(p,a);}catch{p.classList.remove('has-portrait');}};

  $('#character-species').onchange = event => {
    a.species = normalizeAvatarSpecies(event.target.value);
    updateAppearanceFields();
    refresh();
  };
  for(const k of ['hair','outfit','skin'])$('#color-'+k).oninput=e=>{a[k]=e.target.value;refresh();};
  $$('[data-color]').forEach(b=>b.onclick=()=>{a[b.dataset.color]=b.dataset.value;$('#color-'+b.dataset.color).value=b.dataset.value;refresh();});
  $('#character-style').onchange=e=>{a.style=e.target.value;refresh();};$('#character-accessory').onchange=e=>{a.accessory=e.target.value;refresh();};
  const closeEditor = () => {
    editorEpoch++;
    previewDispose?.();
    previewDispose = null;
    if (photoURL) URL.revokeObjectURL(photoURL);
    photoURL = null;
    editor.replaceChildren();
    history.replaceState(null, '', '/characters');
    (trigger ?? $('.character-grid button'))?.focus();
  };
  $('#editor-close').onclick = $('#editor-cancel').onclick = closeEditor;
  $('#character-photo').onchange=async e=>{const file=e.target.files[0];if(!file)return;if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>8*1024*1024){toast('请选择 8 MB 以内的 JPG、PNG 或 WebP');e.target.value='';return;}if(photoURL)URL.revokeObjectURL(photoURL);photoURL=URL.createObjectURL(file);const selectedURL=photoURL;try{const image=new Image();image.src=selectedURL;await image.decode();if(photoURL!==selectedURL||!$('#photo-note'))return;const c=document.createElement('canvas');c.width=c.height=16;const ctx=c.getContext('2d');ctx.drawImage(image,0,0,16,16);const p=ctx.getImageData(6,7,4,5).data;let r=0,g=0,b=0;for(let i=0;i<p.length;i+=4){r+=p[i];g+=p[i+1];b+=p[i+2];}a.outfit='#'+[r,g,b].map(v=>Math.round(v/(p.length/4)).toString(16).padStart(2,'0')).join('');$('#color-outfit').value=a.outfit;refresh();$('#photo-note').innerHTML=`<img src="${selectedURL}" alt="本机照片参考"><p>已提取照片中央区域的参考色，关闭此页后照片不保留。</p>`;}catch{toast('照片无法读取，请换一张');}};
  $('#character-form').onsubmit=async e=>{e.preventDefault();const button=$('#character-save');button.disabled=true;$('#character-error').textContent='';try{const result=await request(character?'/api/characters/'+character.id:'/api/characters',{name:$('#character-name').value.trim(),avatar:a});user=result.user;if(epoch !== editorEpoch && editor.childElementCount) return;history.replaceState(null,'','/characters');characters();toast(character?'角色已保存':'角色已创建，选择进入世界吧');}catch(error){if(epoch !== editorEpoch)return;$('#character-error').textContent=error.message;button.disabled=false;}};
  void import('./world3d.js').then(({ createPortrait }) => {
    if (epoch !== editorEpoch) return;
    factory = createPortrait;
    refresh();
  }).catch(() => {
    if (epoch === editorEpoch) toast('当前使用静态预览，仍可创建角色');
  });
  editor.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'});
}
function settings() {
  $('#portal-main').innerHTML=`<section class="page-container"><div class="page-title panel-heading"><div><h1>把这里，调成喜欢的样子。</h1><p class="muted">个人账号与游戏偏好。人物名字和外观请在角色管理中调整。</p></div><a href="/" class="panel-close" aria-label="返回大厅" title="返回大厅">×</a></div><div class="settings-layout"><aside class="settings-menu"><strong>${esc(user.displayName)}</strong><p>账号：${esc(user.username)}</p><p>已创建 ${user.characters.length} 位角色</p><a class="secondary" href="/characters">管理角色</a></aside><div><section class="settings-card"><h2>个人资料与游戏偏好</h2><form id="settings-form"><div class="row"><label class="field"><span>显示名称</span><input id="display-name" maxlength="24" required value="${esc(user.displayName)}"></label><label class="field"><span>默认画质</span><select id="settings-quality"><option value="auto">自动 · 随帧率调节</option><option value="medium">均衡 · 适中分辨率和阴影</option><option value="high">高清 · 阴影开启</option><option value="ultra">极致 · 高分辨率和精细阴影</option><option value="low">流畅 · 降低渲染开销</option></select></label></div><label class="field"><span>个人简介</span><textarea id="settings-bio" maxlength="200" rows="3" placeholder="一句话，介绍此刻的自己。">${esc(user.settings.bio)}</textarea><small>当前仅在个人设置页展示。</small></label><label class="check"><input type="checkbox" id="settings-sound" ${user.settings.sound?'checked':''}>进入游戏后开启环境音（浏览器可能需要点击页面授权播放）</label><div class="form-error" id="settings-error" role="alert"></div><button class="primary" id="settings-save">保存设置</button></form></section><section class="settings-card"><h2>账号安全</h2><form id="password-form"><div class="row"><label class="field"><span>当前密码</span><input id="current-password" type="password" autocomplete="current-password" required maxlength="128"></label><label class="field"><span>新密码</span><input id="new-password" type="password" autocomplete="new-password" required minlength="8" maxlength="128"></label></div><div class="form-error" id="password-error" role="alert"></div><button class="secondary" id="password-save">更新密码并退出其他会话</button></form><p class="privacy">当前为本地账号系统，暂不支持邮件找回密码。更改密码会使其他登录会话失效，并断开已进入世界的角色连接。</p></section><p class="settings-notice">游戏账号、角色和设置保存于服务器；心情、心愿、信件等私人记录目前仍按账号保存在当前浏览器。</p></div></div></section>`;
  $('#settings-quality').value=user.settings.quality;
  $('#settings-form').onsubmit=async e=>{e.preventDefault();$('#settings-save').disabled=true;try{user=(await request('/api/settings',{displayName:$('#display-name').value.trim(),bio:$('#settings-bio').value,sound:$('#settings-sound').checked,quality:$('#settings-quality').value})).user;nav();toast('设置已保存，下次进入游戏时生效');}catch(error){$('#settings-error').textContent=error.message;}finally{$('#settings-save').disabled=false;}};
  $('#password-form').onsubmit=async e=>{e.preventDefault();$('#password-save').disabled=true;$('#password-error').textContent='';try{await request('/api/password',{currentPassword:$('#current-password').value,password:$('#new-password').value});$('#password-form').reset();toast('密码已更新，其他会话已退出');}catch(error){$('#password-error').textContent=error.message;}finally{$('#password-save').disabled=false;}};
}
async function boot(){try{const r=await fetch('/api/account');if(r.status===401){if(location.pathname!=='/login')history.replaceState(null,'','/login');nav();authView();return;}if(!r.ok)throw Error('服务暂时不可用');user=(await r.json()).user;if(location.pathname==='/login'){location.replace(adminRequested && user.isAdmin ? '/admin' : '/');return;}nav();if(location.pathname==='/characters')characters();else if(location.pathname==='/settings')settings();else lobby();}catch(e){$('#portal-main').innerHTML='<div class="loading">暂时连不上山间服务器，请确认服务已启动后刷新。</div>';}}
window.addEventListener('pagehide',()=>{previewDispose?.();if(photoURL)URL.revokeObjectURL(photoURL);});
if (['/', '/login', '/index.html', '/portal.html'].includes(location.pathname)) mountLandscape();
boot();
