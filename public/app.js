import { normalizeAvatarSpecies } from './animal-resident.js';
import { avatarIcon } from './avatar-icon.js';
import { toWorld, toNetwork, walkable, canMoveStraight } from './navigation.js';
import { WORLD, LANDMARKS } from './world-layout.js';
import { seasonAt, seasonById } from './seasons.js';
import { BREAK_FLOOR, BREAK_HOST_SEAT, BREAK_SEATS, breakWalkable } from './break-hall.js';
import { WISH_GROVE, wishWalkable, wishLineClear } from './wish-grove.js';
import { PUBLIC_SPACES } from './world-spaces.js';
import { createHabitatAudio } from './habitat-audio.js';
import { createPerformanceMonitor } from './performance-monitor.js';
import { CALM_TRIAL, WORLD_CALM_HALL, calmSeats, nearCalmHall, trialWalkable } from './calm-trial.js';
const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const escape = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let dataNamespace = 'sky:unassigned:';
const storage = { get(key, fallback) { try { return JSON.parse(localStorage.getItem(dataNamespace + key)) ?? fallback; } catch { return fallback; } }, set(key, value) { try { localStorage.setItem(dataNamespace + key, JSON.stringify(value)); return true; } catch { toast('设备存储空间不足，本次内容未能保存'); return false; } } };
const defaultAvatar = { hair: '#464445', outfit: '#71958b', skin: '#f7d6bd', style: 'bob', accessory: 'flower' };
const validColor = (v, fallback) => /^#[0-9a-f]{6}$/i.test(v) ? v : fallback;
function sanitizeAvatar(v = {}) { return { species: normalizeAvatarSpecies(v.species), hair: validColor(v.hair, defaultAvatar.hair), outfit: validColor(v.outfit, defaultAvatar.outfit), skin: validColor(v.skin, defaultAvatar.skin), style: ['short', 'bob', 'long'].includes(v.style) ? v.style : 'bob', accessory: ['none', 'glasses', 'flower'].includes(v.accessory) ? v.accessory : 'none' }; }
let profile = storage.get('profile', { name: '', avatar: defaultAvatar });
profile.avatar = sanitizeAvatar(profile.avatar);
let draft = structuredClone(profile.avatar);
let self = null, token = null, source = null, generation = 0;
let people = new Map(), messages = [], blocked = new Set(storage.get('blocked', []));
let selectedMood = '平静', photoURL = null, toastTimer, movementTimer;
const gameQuery = new URLSearchParams(location.search);
const breakHall = gameQuery.get('venue') === 'break';
const wishGrove = gameQuery.get('venue') === 'wish';
const calmTrial = !breakHall && !wishGrove && gameQuery.get('trial') === 'calm';
const fallbackBounds = breakHall
  ? { left: -BREAK_FLOOR.halfWidth, right: BREAK_FLOOR.halfWidth, north: BREAK_FLOOR.north, south: BREAK_FLOOR.south }
  : wishGrove ? WISH_GROVE.bounds : calmTrial ? CALM_TRIAL.bounds : null;
const fallbackStart = fallbackBounds ? toNetwork(fallbackBounds.left, fallbackBounds.north) : { x: 0, y: 0 };
const fallbackEnd = fallbackBounds ? toNetwork(fallbackBounds.right, fallbackBounds.south) : { x: 100, y: 100 };
function setFallbackPosition(element, x, y) {
  element.style.left = (x - fallbackStart.x) / (fallbackEnd.x - fallbackStart.x) * 100 + '%';
  element.style.top = (y - fallbackStart.y) / (fallbackEnd.y - fallbackStart.y) * 100 + '%';
}
const hallSeats = calmSeats(calmTrial);
const trialCode = () => crypto.getRandomValues(new Uint32Array(1))[0].toString(16).padStart(8, '0');
const trialRoom = calmTrial ? gameQuery.get('room')?.trim().slice(0, 24) || '听风-' + trialCode() : null;
const sceneName = trialRoom || PUBLIC_SPACES[wishGrove ? 'wish' : breakHall ? 'break' : 'world'];
let joining = false, audio = null, soundOn = false, breathTimer = null, breathStarted = 0;
const modal = $('#modal');
const performanceMonitor = createPerformanceMonitor($('#performance-monitor'), async () => {
  const response = await fetchWithDeadline('/api/health', { cache: 'no-store' }, 3000);
  if (!response.ok) throw Error('监控探测失败');
  await response.arrayBuffer();
});
const touchClient = matchMedia('(pointer: coarse), (any-pointer: coarse) and (max-width: 950px)').matches;
let world3d = null;
let predictedMove = null, queuedMove = null, sendingMove = false, moveRequest, moveId = 0, lastActionSent = -Infinity;
let pendingActions = 0;
let gameAccount = null, activeRole = null;
let worldClockSkew = 0;
function setImmersive(active) {
  document.body.classList.toggle('immersive',active);
  $('#leave-immersive').hidden = !active;
  $('#game-menu').open = false;
  if (active) $('#leave-immersive').focus();
}
$('#immersive-view').onclick = () => setImmersive(true);
$('#leave-immersive').onclick = () => setImmersive(false);
window.addEventListener('keydown',e => { if (e.key === 'Escape' && document.body.classList.contains('immersive')) setImmersive(false); });
let shownSeason, shownPhase, shownWeather;
$('#preview-teahouse').addEventListener('click', () => {
  if (!breakHall && !wishGrove && !calmTrial) world3d?.frameAt(-29,4.8,-18,.65);
});
function updateWorldClock() {
  const now = Date.now() + worldClockSkew;
  const debug = performanceMonitor.ecologyDebug();
  const previewHour = debug?.hour;
  const displayTime = previewHour ? now - ((now + 8*3600000) % 86400000) + Number(previewHour)*3600000 : now;
  const season = seasonAt(displayTime);
  if (debug?.season || previewHour) Object.assign(season,seasonById(debug?.season || seasonAt(now).id));
  if (debug?.weather) {
    season.rain = debug.weather === 'rain';
    season.snow = debug.weather === 'snow';
    season.weather = {clear:'晴',rain:'雨',snow:'雪'}[debug.weather];
  }
  world3d?.setWorldTime(season);
  if (soundOn) habitatAudio?.update(world3d?.playerPosition(), breakHall ? 'break' : wishGrove ? 'wish' : calmTrial ? 'calm' : 'world', season);
  if (shownSeason !== season.id) {
    if (shownSeason) document.body.classList.remove('season-' + shownSeason);
    document.body.classList.add('season-' + season.id);
    $('#season-symbol').textContent = ({ spring:'✿', summer:'☂', autumn:'❧', winter:'❄' })[season.id];
  }
  if (shownSeason !== season.id || shownPhase !== season.solar.name || shownWeather !== season.weather) {
    $('#season-title').textContent = season.name + ' · ' + season.solar.name + ' · ' + season.title;
    $('#season-weather').textContent = season.weather + ' · ' + season.solar.range;
    shownSeason = season.id;
    shownPhase = season.solar.name;
    shownWeather = season.weather;
  }
  const minutes = Math.ceil((season.nextChangeAt - now) / 60_000);
  const duration = minutes >= 60 ? Math.floor(minutes / 60) + '时' + minutes % 60 + '分' : minutes + '分';
  const change = '换季';
  const label = debug?.season || previewHour || debug?.weather ? '开发环境预览' : '北京时间 · ' + duration + '后' + change;
  const clock = $('#season-clock');
  if (clock.textContent !== label) clock.textContent = label;
}
function syncWorldClock(serverTime) {
  if (!Number.isFinite(serverTime)) return;
  worldClockSkew = serverTime - Date.now();
  updateWorldClock();
}
function setupWorldMap() {
  const project = (x,z) => ({x: (x/WORLD.halfWidth+1)*160+15, y:(z/WORLD.halfDepth+1)*115+15});
  $('#world-map-drawing').innerHTML = `<svg class="map-svg" viewBox="0 0 350 260" role="img" aria-label="天外天地点分布"><path d="M175 24V240M23 130H327M75 53H275V207H75Z" stroke="#bdcfaa" stroke-width="11" fill="none"/><path d="M39 176H105V225H39Z" fill="#a3c8be"/>${LANDMARKS.map(l=>{const p=project(l.x,l.z);return `<g class="map-place" data-destination="${l.type}" tabindex="0" role="button" aria-label="前往${l.name}"><circle cx="${p.x}" cy="${p.y}" r="8"/><text x="${p.x}" y="${p.y+22}" text-anchor="middle">${l.name}</text></g>`;}).join('')}<circle class="map-player" id="world-map-player" cx="175" cy="130" r="5"/></svg>`;
  $('#map-landmarks').innerHTML=LANDMARKS.map(l=>`<button data-destination="${l.type}">${l.name}<small>${l.subtitle}</small></button>`).join('');
  const travel = type => {
    if (type === 'calm') travelToCalmHall();
    else if (world3d) world3d.travel(type);
    else if (type === 'break') {
      openBreakHall();
    }
    else {
      const place = LANDMARKS.find(landmark => landmark.type === type);
      if (!place || !self) return toast('请先进入世界');
      const point = toNetwork(place.entrance.x, place.entrance.z);
      move(point.x, point.y);
      openPanel(type);
    }
    setPanelOpen('world-map-panel', 'world-map-toggle', false);
  };
  $$('[data-destination]').forEach(el=>{el.addEventListener('click',()=>travel(el.dataset.destination));el.addEventListener('keydown',e=>{if(e.key==='Enter'&&el.tagName.toLowerCase()==='g'){e.preventDefault();travel(el.dataset.destination);}});});
  const toggle = () => {
    const open = $('#world-map-panel').hidden;
    setPanelOpen('world-map-panel', 'world-map-toggle', open);
    if (open) setSocialPanel(false);
  };
  $('#world-map-toggle').onclick = toggle;
  $('#world-map-close').onclick = () => {
    setPanelOpen('world-map-panel', 'world-map-toggle', false);
    $('#world-map-toggle').focus();
  };
  document.addEventListener('keydown', event => {
    if (event.key.toLowerCase() !== 'm' || modal.open || event.target.closest('input,textarea,select,[contenteditable="true"]')) return;
    event.preventDefault();
    toggle();
  });
  const timer = setInterval(() => {
    const position = world3d?.playerPosition() || (self && toWorld(self.x, self.y));
    if (!position) return;
    const point = project(position.x, position.z);
    $('#world-map-player').setAttribute('cx', point.x);
    $('#world-map-player').setAttribute('cy', point.y);
  }, 500);
  window.addEventListener('pagehide',()=>clearInterval(timer),{once:true});
}
let portraitFactory = null, disposePortrait = null;
function mountPortrait() {
  disposePortrait?.(); disposePortrait = null;
  const container = $('#avatar-preview');
  if (container && portraitFactory) try { disposePortrait = portraitFactory(container, draft); } catch (e) { console.warn('Portrait fallback:', e); }
}

function avatarSVG(v, label = '') { return avatarIcon(sanitizeAvatar(v), escape(label || 'Cloud-robed traveler')); }
function toast(message) { clearTimeout(toastTimer); $('#toast').textContent = message; $('#toast').hidden = false; toastTimer = setTimeout(() => $('#toast').hidden = true, 3600); }
const privateThreads = new Map();
const messagesToggle = $('#messages-toggle');
let privateRead = {};
let privateNoticeTimer;
const privateNotice = document.createElement('button');
privateNotice.type = 'button';
privateNotice.className = 'private-message-notice';
privateNotice.hidden = true;

function showPrivateNotice(id, name) {
  clearTimeout(privateNoticeTimer);
  (modal.open ? modal : document.body).append(privateNotice);
  privateNotice.textContent = `收到一条私聊 · ${name}`;
  privateNotice.hidden = false;
  privateNotice.onclick = () => {
    privateNotice.hidden = true;
    openPrivateChat(id, name);
  };
  privateNoticeTimer = setTimeout(() => { privateNotice.hidden = true; }, 6000);
}
function unreadIn(thread) {
  return thread.messages.filter(message => message.sender === thread.id && message.at > (privateRead[thread.id] || 0)).length;
}
function updateInbox() {
  const count = [...privateThreads.values()].reduce((total, thread) => total + unreadIn(thread), 0);
  messagesToggle.textContent = count ? `消息 · ${count}` : '消息';
  const back = $('#private-back');
  if (back) back.textContent = count ? `返回消息列表 · ${count} 条未读` : '返回消息列表';
  if (modal.open && $('#private-inbox')) renderInbox();
}
function receivePrivate(message, live = false) {
  // Older running servers only send room-session IDs.
  const sender = message.sender || message.personId;
  const recipient = message.recipient || message.recipientId;
  if (!sender || !recipient) return;
  const own = sender === (self.chatId || self.id);
  const id = own ? recipient : sender;
  const sessionId = own ? message.recipientId : message.personId;
  if (blocked.has(sessionId) || blocked.has(id)) return;
  message = { ...message, sender, recipient };
  const name = (own ? message.recipientName : message.name)
    || people.get(sessionId)?.name || privateThreads.get(id)?.name || '庭院来客';
  const thread = privateThreads.get(id) || { id, name, messages: [] };
  thread.name = name;
  if (!thread.messages.some(item => item.id === message.id)) thread.messages.push(message);
  privateThreads.set(id, thread);
  if (!live) return;
  if (modal.open && $('#private-chat-form')?.dataset.peer === id) renderPrivateMessages(id);
  if (!own) showPrivateNotice(id, name);
  updateInbox();
}
messagesToggle.onclick = openInbox;
let chatOnline = false, sendingChat = false, unreadChat = 0;
const chatInput = $('#chat-input');
const chatSend = $('#chat-form button');
const chatToggle = $('#social-toggle');

function updateChatControls() {
  chatInput.disabled = !chatOnline;
  chatSend.disabled = !chatOnline || sendingChat || !chatInput.value.trim();
}
function updateChatBadge() {
  chatToggle.textContent = unreadChat ? `同游与聊天 · ${Math.min(unreadChat, 99)}${unreadChat > 99 ? '+' : ''}` : '同游与聊天';
}
function status(text, online = false) {
  $('#connection-label').textContent = text;
  $('.connection').classList.toggle('online', online);
  chatOnline = online;
  updateChatControls();
}

let visitPromptShown = false;
function welcomeVisit() {
  if (calmTrial || wishGrove) return;
  if (visitPromptShown) return;
  visitPromptShown = true;
  if (storage.get('visit-intro-seen', false) || modal.open) return;
  storage.set('visit-intro-seen', true);
  openPanel('visit');
}
async function fetchWithDeadline(path, options = {}, milliseconds = 10000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), milliseconds);
  try {
    return await fetch(path, { ...options, signal: controller.signal });
  } catch (error) {
    if (controller.signal.aborted) throw new Error('网络请求超时，请检查连接后重试');
    throw error;
  } finally { clearTimeout(timer); }
}

async function api(path, data, auth = token) {
  const started = path === '/api/action' && performanceMonitor.active ? performance.now() : null;
  const response = await fetchWithDeadline(path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${auth}` } : {}) }, body: JSON.stringify(data) });
  if (started !== null) performanceMonitor.action(performance.now() - started);
  const result = await response.json(); if (!response.ok) { if (!calmTrial && response.status === 401 && path !== '/api/leave') { const account = await fetchWithDeadline('/api/account'); if (account.status === 401) location.replace('/login'); } throw new Error(result.error || '暂时无法连接'); } return result;
}
let lastRoster = '';
const visiblePlayers = () => [...people.values()].filter(person => !blocked.has(person.id));
function syncWorldPlayers(players = visiblePlayers()) {
  if (!world3d) return;
  world3d.sync(predictedMove ? players.map(person => person.id === self?.id
    ? { ...person, x: predictedMove.x, y: predictedMove.y, action: 'idle', seatId: null, seatedAt: null }
    : person) : players, self?.id);
}
function syncWorldPlayer(person) {
  if (!world3d || !person) return;
  if (blocked.has(person.id)) return world3d.removePlayer(person.id);
  const prediction = person.id === self?.id && predictedMove;
  world3d.syncPlayer(prediction ? {
    ...person, x: prediction.x, y: prediction.y, action: 'idle', seatId: null, seatedAt: null
  } : person);
}
function clearMovePrediction() {
  clearTimeout(predictedMove?.timer);
  predictedMove = null;
}
function applySelf(person) {
  if (person.id === self?.id && Number.isSafeInteger(person.moveId) && person.moveId < (self.moveId ?? 0)) return false;
  self = person;
  if (predictedMove && person.moveId === predictedMove.id) clearMovePrediction();
  return true;
}
const playerNodes = new Map();
function renderPeople(changed = null, rosterChanged = true) {
  const visiblePeople = changed ? [...changed].map(id => people.get(id)).filter(person => person && !blocked.has(person.id)) : visiblePlayers();
  if (!changed) syncWorldPlayers(visiblePeople);
  if (rosterChanged) {
    $('#online-count').textContent = self ? `${people.size} 人同游` : '尚未入院';
    $('#people-badge').textContent = String(people.size);
  }
  const layer = $('#people-layer');
  for (const id of changed ?? playerNodes.keys()) {
    if (people.has(id) && !blocked.has(id)) continue;
    playerNodes.get(id)?.remove();
    playerNodes.delete(id);
    if (changed) world3d?.removePlayer(id);
  }
  for (const p of visiblePeople) {
    let node = playerNodes.get(p.id);
    const isNew = !node;
    if (!node) { node = document.createElement('div'); node.className = 'world-person'; node.dataset.id = p.id; node.innerHTML = avatarSVG(p.avatar, p.name) + `<span class="name-tag"></span>`; node.tabIndex = 0; node.setAttribute('role', 'button'); node.addEventListener('click', e => { e.stopPropagation(); if (p.id !== self?.id) openPerson(p.id); }); node.addEventListener('keydown', e => { if (e.key === 'Enter') node.click(); }); layer.append(node); }
    if (isNew) playerNodes.set(p.id, node);
    if (changed) syncWorldPlayer(p);
    const isSelf = p.id === self?.id;
    if (isNew || rosterChanged) {
      node.tabIndex = isSelf ? -1 : 0;
      if (isSelf) node.removeAttribute('role');
      else node.setAttribute('role', 'button');
      node.setAttribute('aria-label', p.name + (isSelf ? '，自己' : '，查看互动'));
      node.classList.toggle('self', isSelf);
      $('.name-tag', node).textContent = p.name + (isSelf ? ' · 我' : '');
    }
    if (!world3d) {
      const previousLeft = node.style.left, previousTop = node.style.top;
      setFallbackPosition(node, p.x, p.y);
      const moved = !isNew && (node.style.left !== previousLeft || node.style.top !== previousTop);
      if (moved) { node.classList.add('moving'); clearTimeout(node.walkTimer); node.walkTimer = setTimeout(() => node.classList.remove('moving'), 1000); }
      node.style.display = ''; node.style.zIndex = String(Math.round(p.y));
    }
    if (node.dataset.action !== p.action) node.dataset.action = p.action;
  }
  if (!rosterChanged) return;
  const rosterPeople = changed ? visiblePlayers() : visiblePeople;
  const roster = JSON.stringify([self?.id, rosterPeople.map(({id, name, action, avatar}) => [id, name, action, avatar])]);
  if (roster === lastRoster) return;
  lastRoster = roster;
  $('#people-list').innerHTML = rosterPeople.length ? rosterPeople.map(p => `<div class="person-row"><div class="person-icon">${avatarSVG(p.avatar)}</div><div><strong>${escape(p.name)} ${p.id === self?.id ? '<small>· 我</small>' : ''}</strong><small>${({ idle: '在庭院漫步', wave: '向你打招呼', sit: '坐看云起', tea: '正在喝咖啡' })[p.action] || '山间来客'}</small></div>${p.id !== self?.id ? `<button data-person="${p.id}" aria-label="与${escape(p.name)}互动">···</button>` : ''}</div>`).join('') : '<div class="empty-people">庭院很安静<br><small>入院后，就能看见同游的人。</small></div>';
}
function showBubble(id, text) {
  const node = playerNodes.get(id); if (!node) return;
  $('.bubble', node)?.remove(); const bubble = document.createElement('span'); bubble.className = 'bubble'; bubble.textContent = text; node.append(bubble); setTimeout(() => bubble.remove(), 5000);
}
function renderMessages() {
  const list = $('#chat-list');
  list.innerHTML = '<div class="chat-welcome"><span>❧</span><p>山中相逢，先道一声好。<br>有话就说，坐一会儿也好。</p></div>' + messages.filter(m => !blocked.has(m.personId)).map(m => `<div class="chat-message ${m.personId === self?.id ? 'own' : ''}"><div class="meta"><span>${escape(m.name)}</span><time>${new Date(m.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}</time></div><p>${escape(m.text)}</p></div>`).join('');
  list.scrollTop = list.scrollHeight;
}
function showEntryError(message) {
  status('连接尚未建立');
  queuedMove = null;
  clearMovePrediction();
  syncWorldPlayers();
  const entry = $('#entry-overlay');
  entry.querySelector('strong').textContent = message;
  entry.querySelector('p').textContent = '你可以在这里重试连接。';
  $('#entry-retry').hidden = false;
  entry.hidden = false;
  if (breakHall) $('#break-hall-progress').textContent = message;
}
$('#entry-retry').onclick = () => (calmTrial || activeRole ? join() : enterWorld());

function applyRoomSnapshot(data) {
  people = new Map(data.people.map(person => [person.id, person]));
  messages = data.messages;
  if (!applySelf(people.get(self.id) || self)) people.set(self.id, self);
  privateRead = storage.get('private-read:' + (self.chatId || self.id), {});
  for (const message of data.privateMessages || []) receivePrivate(message);
  const openPeer = modal.open && $('#private-chat-form')?.dataset.peer;
  if (openPeer) renderPrivateMessages(openPeer);
  updateInbox();
  renderPeople();
  renderMessages();
  status('已连上山间庭院', true);
  $('#entry-overlay').hidden = true;
  welcomeVisit();
  if (wishGrove) void refreshWishGrove();
}

let peopleFrame = null;
const pendingWaves = new Set();
const changedPeople = new Set();
let rosterDirty = false;
function schedulePeopleRender(id, changedRoster) {
  changedPeople.add(id);
  rosterDirty ||= changedRoster;
  if (peopleFrame !== null) return;
  peopleFrame = requestAnimationFrame(() => {
    peopleFrame = null;
    renderPeople(changedPeople, rosterDirty);
    changedPeople.clear();
    rosterDirty = false;
    for (const id of pendingWaves) showBubble(id, '你好呀，山间有缘人 ✧');
    pendingWaves.clear();
  });
}

function applyRoomEvent(type, data) {
  performanceMonitor.message();
  if (type === 'pond-feed') {
    world3d?.feedPond(data.x, data.z);
    return;
  }
  if (type === 'wishes' && wishGrove) {
    void refreshWishGrove();
    return;
  }
  if (type === 'person') {
    const previous = people.get(data.id);
    if (data.id === self?.id && !applySelf(data)) return;
    people.set(data.id, data);
    if (data.action === 'wave') pendingWaves.add(data.id);
    schedulePeopleRender(data.id, !previous || previous.name !== data.name || previous.action !== data.action
      || JSON.stringify(previous.avatar) !== JSON.stringify(data.avatar));
  } else if (type === 'leave') {
    people.delete(data.id);
    pendingWaves.delete(data.id);
    schedulePeopleRender(data.id, true);
  } else if (type === 'chat') {
    messages = [...messages, data].slice(-40);
    if (blocked.has(data.personId)) return;
    renderMessages();
    showBubble(data.personId, data.text);
    if (data.personId !== self?.id && !document.body.classList.contains('social-open')) {
      unreadChat++;
      updateChatBadge();
    }
  } else if (type === 'whisper' && self) {
    receivePrivate(data, true);
  }
}

function connectRoom(current, roomToken) {
  let stream, timer, closed = false, triedStream = false, triedPoll = false;
  let cursor, failureCount = 0;
  const isCurrent = () => !closed && current === generation;
  function close() {
    closed = true;
    clearTimeout(timer);
    stream?.close();
  }
  function failConnection(message) {
    if (!isCurrent()) return;
    close();
    showEntryError(message);
  }
  async function poll() {
    if (!isCurrent()) return;
    triedPoll = true;
    try {
      const started = performance.now();
      const query = cursor === undefined ? '' : '?after=' + cursor + '&wait=3500';
      const response = await fetchWithDeadline('/api/poll' + query, { headers: { Authorization: 'Bearer ' + roomToken } });
      if (!isCurrent()) return;
      if (response.status === 404 && !triedStream) return startStream();
      if (response.status === 401) return failConnection('庭院连接已失效，请重新连接');
      if (!response.ok) throw new Error('未能同步庭院');
      const data = await response.json();
      if (!isCurrent()) return;
      failureCount = 0;
      cursor = data.cursor;
      syncWorldClock(data.serverTime);
      if (data.snapshot) applyRoomSnapshot(data.snapshot);
      else if (!chatOnline) status('已连上山间庭院', true);
      for (const { type, data: payload } of data.events) applyRoomEvent(type, payload);
      const delay = data.snapshot || data.events.length ? 0 : Math.max(0, 550 - (performance.now() - started));
      timer = setTimeout(poll, document.hidden ? 2500 : delay);
    } catch (error) {
      if (!isCurrent()) return;
      if (++failureCount >= 3) return failConnection(error.message);
      status('正在重新同步庭院…');
      timer = setTimeout(poll, 1400);
    }
  }
  function startStream() {
    triedStream = true;
    if (typeof EventSource !== 'function') {
      if (!triedPoll) void poll();
      else failConnection('未能连接庭院，请重新连接');
      return;
    }
    const connection = stream = new EventSource('/api/events?token=' + encodeURIComponent(roomToken));
    const streamActive = () => isCurrent() && stream === connection;
    const onFailure = () => {
      if (!streamActive()) return;
      clearTimeout(timer);
      connection.close();
      stream = null;
      if (triedPoll) return failConnection('未能连接庭院，请重新连接');
      void poll();
    };
    timer = setTimeout(onFailure, 4500);
    connection.onerror = onFailure;
    connection.addEventListener('world', event => {
      if (streamActive()) syncWorldClock(JSON.parse(event.data).serverTime);
    });
    connection.addEventListener('snapshot', event => {
      if (!streamActive()) return;
      clearTimeout(timer);
      applyRoomSnapshot(JSON.parse(event.data));
    });
    connection.addEventListener('replaced', () => {
      if (!streamActive()) return;
      token = null;
      failConnection('此角色已在另一个页面进入，可点击重新连接');
    });
    for (const type of ['person', 'leave', 'chat', 'whisper', 'wishes', 'pond-feed']) {
      connection.addEventListener(type, event => {
        if (streamActive()) applyRoomEvent(type, JSON.parse(event.data));
      });
    }
  }
  if (touchClient) void poll();
  else startStream();
  return { close };
}

async function join() {
  if (joining) return; joining = true;
  generation++; const current = generation;
  status('正在叩响山门…');
  $('#entry-retry').hidden = true;
  $('#entry-overlay strong').textContent = wishGrove ? '正在进入许愿树庭院…' : breakHall ? '正在连接商K内场…' : '正在为你推开山门…';
  $('#entry-overlay p').textContent = '正在加载庭院和同游资料。';
  sendingChat = false;
  privateThreads.clear();
  privateNotice.hidden = true;
  updateInbox();
  unreadChat = 0;
  updateChatBadge();
  source?.close(); source = null;
  queuedMove = null;
  clearMovePrediction();
  if (peopleFrame !== null) cancelAnimationFrame(peopleFrame);
  peopleFrame = null;
  pendingWaves.clear();
  changedPeople.clear();
  rosterDirty = false;
  const oldToken = token; token = null; self = null; people.clear(); messages = []; renderPeople(); renderMessages();
  if (oldToken) void api('/api/leave', {}, oldToken).catch(() => {});
  try {
    const venue = wishGrove ? 'wish' : breakHall ? 'break' : undefined;
    const trial = calmTrial ? { trial: 'calm', room: trialRoom } : {};
    const data = await api('/api/join', { characterId: activeRole?.id, venue, touchScreen: navigator.maxTouchPoints > 1, ...trial }, null);
    if (current !== generation) return;
    if (breakHall && !data.self.breakHall) {
      await api('/api/leave', {}, data.token).catch(() => {});
      throw new Error('服务尚未加载商K内场，请重启 BeyondSky 服务后再进入');
    }
    if (wishGrove && !data.self.wishGrove) {
      await api('/api/leave', {}, data.token).catch(() => {});
      throw new Error('服务尚未加载许愿树庭院，请重启 BeyondSky 服务后再进入');
    }
    token = data.token; self = data.self; people = new Map(data.people.map(p => [p.id, p])); messages = data.messages;
    $('#entry-overlay strong').textContent = '正在连接庭院…';
    source = connectRoom(current, token);
    renderPeople(); renderMessages();
    const url = new URL(location.href);
    if (calmTrial) url.searchParams.set('room', trialRoom);
    else url.searchParams.delete('room');
    if (url.href !== location.href) history.replaceState(null, '', url);
  } catch (error) { if (current === generation) showEntryError(error.message); }
  finally { joining = false; }
}
async function action(data) {
  if (!self || !token) { openPanel('avatar'); return; }
  const actionToken = token;
  pendingActions++;
  try {
    if (moveRequest) await moveRequest.catch(() => {});
    const delay = lastActionSent + 80 - performance.now();
    if (delay > 0) await new Promise(resolve => setTimeout(resolve, delay));
    if (actionToken !== token) return;
    lastActionSent = performance.now();
    await api('/api/action', data, actionToken);
  } catch (error) {
    if (actionToken === token) toast(error.message);
  } finally {
    pendingActions--;
    if (!pendingActions && !sendingMove && queuedMove) void sendPredictedMoves();
  }
}

async function sendPredictedMoves() {
  sendingMove = true;
  try {
    while (queuedMove && !pendingActions) {
      const delay = lastActionSent + 80 - performance.now();
      if (delay > 0) await new Promise(resolve => setTimeout(resolve, delay));
      if (pendingActions) break;
      const move = queuedMove;
      queuedMove = null;
      if (!move || move.token !== token) continue;
      lastActionSent = performance.now();
      try {
        moveRequest = api('/api/action', { type: 'move', x: move.x, y: move.y, moveId: move.id }, move.token);
        const { move: accepted } = await moveRequest;
        if (token !== move.token) continue;
        if (accepted && self && (self.moveId ?? 0) < move.id) {
          const activityChanged = self.action !== 'idle';
          const confirmed = { ...self, ...accepted, action: 'idle', seatId: null, seatedAt: null };
          applySelf(confirmed);
          people.set(confirmed.id, confirmed);
          schedulePeopleRender(confirmed.id, activityChanged);
        } else if (!accepted && move === predictedMove) {
          // Older servers only acknowledge moves on the event stream.
          move.timer = setTimeout(() => {
            if (move !== predictedMove) return;
            clearMovePrediction();
            syncWorldPlayer(self);
          }, 4000);
        }
      } catch (error) {
        if (move !== predictedMove) continue;
        clearMovePrediction();
        syncWorldPlayer(self);
        toast(error.message);
      } finally { moveRequest = null; }
    }
  } finally { sendingMove = false; }
}

function move(x, y) {
  if (!self) return toast('正在连接庭院，请稍候');
  if (world3d || calmTrial || breakHall || wishGrove) { const point = toWorld(x, y); if (!(wishGrove ? wishWalkable : breakHall ? breakWalkable : calmTrial ? trialWalkable : walkable)(point.x, point.z)) return toast('沿着山间小路走走吧'); }
  if (y < 53 || y > 86 || x < 12 || x > 88) return toast('沿着院中的石板路走走吧');
  if (!world3d) {
    const target = $('#destination');
    setFallbackPosition(target, x, y);
    target.hidden = false;
    clearTimeout(movementTimer);
    movementTimer = setTimeout(() => target.hidden = true, 1000);
  }
  world3d?.follow();
  if (world3d && token) {
    clearMovePrediction();
    predictedMove = queuedMove = { id: ++moveId, x, y, token };
    syncWorldPlayer(self);
    if (!sendingMove && !pendingActions) void sendPredictedMoves();
  } else {
    void action({ type: 'move', x, y });
  }
}
function travelToCalmHall() {
  if (!self) return toast('请先进入世界');
  if (world3d) return world3d.travel('calm');
  const point = calmTrial ? CALM_TRIAL.approach : WORLD_CALM_HALL.entrance;
  const { x, y } = toNetwork(point.x, point.z);
  move(x, y);
}
$('.place-calm').onclick = travelToCalmHall;
$('#world').addEventListener('click', event => {
  if (world3d || !self || event.target.closest('button,.world-person')) return;
  const rect = $('#world-surface').getBoundingClientRect();
  const u = (event.clientX - rect.left) / rect.width, v = (event.clientY - rect.top) / rect.height;
  if (u < 0 || u > 1 || v < 0 || v > 1) return;
  move(fallbackStart.x + u * (fallbackEnd.x - fallbackStart.x), fallbackStart.y + v * (fallbackEnd.y - fallbackStart.y));
});
let lastKey = 0;
chatInput.addEventListener('input', updateChatControls);
$('#chat-form').addEventListener('submit', async event => {
  event.preventDefault();
  const draft = chatInput.value;
  const text = draft.trim();
  if (!text || !chatOnline || sendingChat || !token) return;
  const current = generation;
  sendingChat = true;
  updateChatControls();
  try {
    await api('/api/action', { type: 'chat', text });
    if (current === generation && chatInput.value === draft) chatInput.value = '';
  } catch (error) {
    if (current === generation) toast(error.message);
  } finally {
    if (current === generation) {
      sendingChat = false;
      updateChatControls();
    }
  }
});
document.addEventListener('click', event => { const open = event.target.closest('[data-open]'); if (open) openPanel(open.dataset.open); const emote = event.target.closest('[data-action]'); if (emote) { action({ type: 'emote', action: emote.dataset.action }); if (self) toast(({ wave: '向庭院里的大家打个招呼', sit: '坐一会儿，看云慢慢走', tea: '喝口咖啡，歇一会儿' })[emote.dataset.action]); } const person = event.target.closest('[data-person]'); if (person) openPerson(person.dataset.person); const mood = event.target.closest('#quick-moods [data-mood]'); if (mood) { selectedMood = mood.dataset.mood; openPanel('mood'); } });
function closeModal() { disposePortrait?.(); disposePortrait = null; clearInterval(breathTimer); breathTimer = null; modal.close(); if (photoURL) { URL.revokeObjectURL(photoURL); photoURL = null; } }
$('#close-modal').onclick = closeModal;
modal.addEventListener('cancel', event => { event.preventDefault(); closeModal(); });
modal.addEventListener('click', event => { if (event.target === modal) { const r = modal.getBoundingClientRect(); if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) closeModal(); } });
function panel(title, subtitle, content) {
  disposePortrait?.(); disposePortrait = null;
  clearInterval(breathTimer); breathTimer = null;
  if (photoURL) { URL.revokeObjectURL(photoURL); photoURL = null; }
  $('#modal-body').innerHTML = `<h2 class="modal-title">${title}</h2><p class="modal-subtitle">${subtitle}</p>${content}`;
  if (!modal.open) modal.showModal();
}
async function openWildlife(item) {
  if (item.type === 'npc') {
    world3d?.interactWildlife(item, 'greet');
    try {
      const result = await api('/api/action', { type: 'resident', id: item.id });
      toast(`${result.name}：${result.line}`);
    } catch (error) { toast(error.message); }
    return;
  }
  if (item.type === 'pond') {
    panel('放下池', '鱼儿循着水纹聚到岸边。', '<button class="primary" id="pond-feed">投一小撮鱼食</button>');
    $('#pond-feed').onclick = () => { action({ type: 'pond-feed', x: item.x, z: item.z }); closeModal(); };
    return;
  }
  const pets = ['cat', 'dog'].includes(item.entity?.type);
  panel(escape(item.name), '它停下脚步，转过头来看你。', `<div class="modal-actions">
    <button class="primary" data-wildlife="greet">打招呼</button>
    ${pets ? '<button class="secondary" data-wildlife="pet">轻轻抚摸</button><button class="secondary" data-wildlife="feed">放一小份食物</button>' : ''}
  </div>`);
  $$('[data-wildlife]', modal).forEach(button => button.onclick = () => {
    world3d?.interactWildlife(item, button.dataset.wildlife);
    if (soundOn) habitatAudio?.animal(item.entity?.type, item.x - (world3d?.playerPosition()?.x ?? item.x));
    closeModal();
    toast(item.name + (button.dataset.wildlife === 'feed' ? '低头闻了闻食物。' : '朝你抬了抬头。'));
  });
}
function openPanel(kind) {
  if (kind === 'visit') {
    const season = seasonAt(Date.now() + worldClockSkew).id;
    const question = {
      spring: '最近，有什么小事正在悄悄开始？',
      summer: '如果今天能留出一点空闲，你想怎么度过？',
      autumn: '这段时间，有哪一件小事值得记下来？',
      winter: '今天，有谁或什么事让你觉得暖了一点？'
    }[season];
    panel('山路还长，今日可以慢走。', '选一处歇脚，或沿山路随意走走。', `
      <div class="visit-choices">
        <button type="button" data-visit="listen"><strong>说说话</strong><small>去忘忧阁，写下心里话。</small></button>
        <button type="button" data-visit="wish"><strong>留个心愿</strong><small>去许愿树，留下一件想做的小事。</small></button>
        <button type="button" data-visit="together"><strong>找个伴</strong><small>看看这处庭院里还有谁。</small></button>
      </div>
      <div class="visit-note"><small>四季手记</small><p>${question}</p><button type="button" data-visit="mood">去观心台记一笔</button></div>
      <div class="modal-actions"><button id="visit-dismiss" class="secondary" type="button">先随便走走</button></div>`);
    $('#visit-dismiss').onclick = closeModal;
    $$('[data-visit]', modal).forEach(button => {
      button.onclick = () => {
        closeModal();
        setPanelOpen('game-functions', 'functions-toggle', false);
        const place = button.dataset.visit;
        if (place === 'together') {
          if (!document.body.classList.contains('social-open')) $('#social-toggle').click();
        } else if (world3d && self) world3d.travel(place);
        else openPanel(place);
      };
    });
    return;
  }
  if (kind === 'world') { closeModal(); $('#world').focus(); return; }
  if (kind === 'avatar') return avatarPanel();
  if (kind === 'mood') return moodPanel();
  if (kind === 'calm') return calmPanel();
  if (kind === 'wish') return wishGrove ? wishPanel() : openWishGrove();
  if (kind === 'letter') return letterPanel();
  if (kind === 'library') return libraryPanel();
  if (kind === 'release') return releasePanel();
  if (kind === 'home') return homePanel();
  if (kind === 'listen') {
    panel('忘忧阁 · 先听见自己', '有些话说不出口，就先写给自己。', '<div class="inline-notice">初见版暂未接入 AI 对话。这里是一处私人书写空间，内容只保存在当前浏览器，不会发送到公共庭院。</div><textarea id="listen-text" maxlength="3000" placeholder="我想从这件事说起…"></textarea><div class="modal-actions"><button class="secondary" id="listen-delete">清空草稿</button><button class="primary" id="listen-save">保存给自己</button></div>');
    $('#listen-text').value = storage.get('listen', '');
    $('#listen-save').onclick = () => { if (storage.set('listen', $('#listen-text').value)) toast('话语已经妥善留在这里'); };
    $('#listen-delete').onclick = () => { if (storage.set('listen', '')) { $('#listen-text').value = ''; toast('草稿已清空'); } }; return;
  }
}
function avatarPanel() { location.assign('/characters?edit=' + encodeURIComponent(activeRole?.id || '')); }
function swatches(colors, selected) { return colors.map(c => `<button class="swatch ${c === selected ? 'selected' : ''}" style="--swatch:${c}" data-value="${c}" aria-label="选择颜色 ${c}"></button>`).join(''); }
function dateText(at) { return new Date(at).toLocaleString('zh-CN', { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' }); }
function recordMarkup(record, content) { return `<article class="record"><header><span>${escape(record.title || '')}</span><time>${dateText(record.at)}</time></header><p>${escape(content)}</p><button data-delete="${escape(record.id)}">删除记录</button></article>`; }
function bindDeletes(key, rerender) { $$('[data-delete]').forEach(b => b.onclick = () => { if (storage.set(key, storage.get(key, []).filter(r => r.id !== b.dataset.delete))) { rerender(); toast('这条记录已删除'); } }); }
function moodPanel() {
  const records = storage.get('moods', []);
  panel('观心台 · 看见此刻的自己', '今日心上是晴是雨，都可以照实记下。', `<div class="mood-options" id="modal-moods">${[['晴朗', '☀'], ['平静', '☁'], ['低落', '☂'], ['有点累', '☾'], ['说不清', '✧']].map(([m, icon]) => `<button data-value="${m}" class="${selectedMood === m ? 'selected' : ''}"><span>${icon}</span>${m}</button>`).join('')}</div><textarea id="mood-note" maxlength="1000" placeholder="今天发生了一件小事…（可以留空）"></textarea><div class="modal-actions"><button class="primary" id="save-mood">收好此刻的心情</button></div><p class="privacy-note">仅保存在当前浏览器，不公开，也不会在设备之间同步。清理浏览器数据会删除这些记录。</p><div class="records">${records.length ? records.slice().reverse().map(r => recordMarkup(r, r.text || '今天也照顾了一下自己。')).join('') : '<div class="empty-record">第一笔心情，就从今天开始。</div>'}</div>`);
  $('#modal-moods').onclick = e => { const b = e.target.closest('button'); if (!b) return; selectedMood = b.dataset.value; $$('button', $('#modal-moods')).forEach(x => x.classList.toggle('selected', x === b)); };
  $('#save-mood').onclick = () => { if (storage.set('moods', [...records, { id: crypto.randomUUID(), title: selectedMood, text: $('#mood-note').value.trim(), at: Date.now() }])) { moodPanel(); toast('此刻的心情，已经轻轻收好'); } };
  bindDeletes('moods', moodPanel);
}
let wishCount = null, latestWishPage = null, wishRefreshInFlight = false, wishRefreshPending = false;
async function fetchWishPage(before) {
  const query = before ? '?before=' + before : '';
  const response = await fetchWithDeadline('/api/wishes' + query, { headers: { Authorization: 'Bearer ' + token } });
  const result = await response.json();
  if (!response.ok) throw Error(result.error || '暂时无法读取心愿');
  return result;
}
async function refreshWishGrove() {
  if (!token) return;
  if (wishRefreshInFlight) {
    wishRefreshPending = true;
    return;
  }
  wishRefreshInFlight = true;
  const activeToken = token;
  try {
    const page = await fetchWishPage();
    if (activeToken !== token) return;
    wishCount = page.total;
    latestWishPage = page;
    $('#wish-grove-count').textContent = wishCount + ' 枚心愿签';
    world3d?.setWishCount(wishCount);
    const wall = $('#wish-wall');
    if (wall && !wall.dataset.older) renderWishWall(page);
  } catch (error) {
    if (activeToken === token && wishCount === null) $('#wish-grove-count').textContent = '心愿未加载';
    if (activeToken === token && $('#wish-wall') && wishCount === null) $('#wish-wall').textContent = error.message;
  } finally {
    wishRefreshInFlight = false;
    if (wishRefreshPending) {
      wishRefreshPending = false;
      void refreshWishGrove();
    }
  }
}
function renderWishWall({ wishes, nextBefore }, older = false) {
  const wall = $('#wish-wall');
  wall.dataset.older = older ? '1' : '';
  wall.innerHTML = wishes.length ? wishes.map(wish => `<article class="wish-entry"><strong>${escape(wish.name)}</strong><p>${escape(wish.text)}</p></article>`).join('')
    : '<div class="empty-record">枝头还空着，等第一枚心愿签。</div>';
  const more = $('#wish-older');
  more.hidden = nextBefore === null;
  more.dataset.before = nextBefore ?? '';
  $('#wish-latest').hidden = !older;
}
function openWishGrove() {
  if (!self) return toast('请先进入庭院');
  location.assign('/play.html?venue=wish');
}
function wishPanel() {
  if (!token) return toast('正在连接庭院，请稍候');
  panel('许愿树', '挂一枚心愿在枝头，给未来留一份盼望。', `
    <form id="wish-form">
      <label class="form-field" for="wish-text">你的公开心愿</label>
      <textarea id="wish-text" maxlength="180" required placeholder="愿接下来的日子……"></textarea>
      <p class="privacy-note">心愿和角色名会公开给许愿树庭院的所有来客。</p>
      <div class="modal-actions"><button class="primary" type="submit">挂上心愿</button></div>
    </form>
    <h3>枝头的心愿</h3>
    <div id="wish-wall" class="records">正在读取心愿…</div>
    <div class="modal-actions"><button id="wish-latest" class="secondary" type="button" hidden>回到最新</button><button id="wish-older" class="secondary" type="button" hidden>查看更早的心愿</button></div>`);
  const form = $('#wish-form');
  form.onsubmit = async event => {
    event.preventDefault();
    const field = $('#wish-text');
    const text = field.value.trim();
    if (!text) return toast('先写下一个心愿');
    const button = form.querySelector('button');
    button.disabled = true;
    try {
      await api('/api/wishes', { text });
      if (form.isConnected) {
        field.value = '';
        $('#wish-wall').dataset.older = '';
      }
      void refreshWishGrove();
      toast('心愿已挂上枝头');
    } catch (error) { toast(error.message); }
    finally { button.disabled = false; }
  };
  const more = $('#wish-older');
  more.onclick = async () => {
    more.disabled = true;
    try {
      const page = await fetchWishPage(Number(more.dataset.before));
      if (more.isConnected) renderWishWall(page, true);
    } catch (error) { toast(error.message); }
    finally { more.disabled = false; }
  };
  $('#wish-latest').onclick = () => renderWishWall(latestWishPage);
  if (latestWishPage) renderWishWall(latestWishPage);
  void refreshWishGrove();
}
function letterPanel() {
  const records = storage.get('letters', []); const today = new Date(); const next = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1); const minDate = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}`;
  panel('时间信箱 · 写给未来的你', '把今天的寻常事写进信里，留给某一天的自己。', `<label class="form-field"><span>哪一天，重新读到这封信？</span><input class="text-input" id="letter-date" type="date" min="${minDate}" value="${minDate}"></label><textarea id="letter-text" maxlength="3000" placeholder="亲爱的未来的我…"></textarea><div class="modal-actions"><button class="primary" id="save-letter">封好这封信</button></div><p class="privacy-note">信件保存在当前浏览器，到期后回到这里阅读。不会发送邮件，也不具备加密封存能力。</p><div class="records">${records.length ? records.slice().reverse().map(r => recordMarkup({ ...r, title: '开启日期 · ' + r.date }, new Date(r.date + 'T00:00:00').getTime() <= Date.now() ? r.text : '信已封好，等那一天的你。')).join('') : '<div class="empty-record">未来的你，也许会喜欢今天的这份惦念。</div>'}</div>`);
  $('#save-letter').onclick = () => { const date = $('#letter-date').value, text = $('#letter-text').value.trim(); if (!text || !date || date < minDate) return toast('写好信，再选择一个未来的日期'); if (storage.set('letters', [...records, { id: crypto.randomUUID(), date, text, at: Date.now() }])) { letterPanel(); toast('信已封好，留给未来的你'); } }; bindDeletes('letters', letterPanel);
}
function calmPanel() {
  panel('静心堂 · 随呼吸，慢下来', '找个舒服的姿势。可以跟随节奏，也可以只是安静待着。', '<div class="breathe-orb" id="breathe-orb">准备好了</div><p class="calm-timer" id="calm-timer">三分钟，留给自己</p><div class="calm-controls"><button class="primary" id="breathe-start">开始静坐</button><button class="secondary" id="calm-sound">开关山间风声</button></div><p class="privacy-note">呼吸保持舒适即可，如感到不适，随时恢复自然呼吸。声音由浏览器合成，默认关闭。</p>');
  $('#breathe-start').onclick = () => {
    if (breathTimer) { clearInterval(breathTimer); breathTimer = null; $('#breathe-orb').classList.remove('running'); $('#breathe-orb').textContent = '歇一歇'; $('#breathe-start').textContent = '重新开始'; return; }
    breathStarted = Date.now(); $('#breathe-orb').classList.add('running'); $('#breathe-start').textContent = '结束静坐';
    const tick = () => { const elapsed = (Date.now() - breathStarted) / 1000, phase = elapsed % 12, left = Math.max(0, 180 - Math.floor(elapsed)); $('#breathe-orb').textContent = phase < 4 ? '轻轻吸气' : phase < 6 ? '自然停留' : '缓缓呼气'; $('#calm-timer').textContent = `${Math.floor(left / 60)} : ${String(left % 60).padStart(2, '0')}`; if (!left) { clearInterval(breathTimer); breathTimer = null; $('#breathe-orb').classList.remove('running'); $('#breathe-orb').textContent = '此刻，安好'; $('#breathe-start').textContent = '再坐一会'; toast('谢谢你，给自己留了三分钟'); } };
    tick(); breathTimer = setInterval(tick, 300);
  }; $('#calm-sound').onclick = toggleSound;
}
function libraryPanel() {
  const quotes = [{ text: '行到水穷处，\n坐看云起时。', source: '王维 ·《终南别业》', question: '今天，有没有一刻，你愿意放慢脚步？' }, { text: '采菊东篱下，\n悠然见南山。', source: '陶渊明 ·《饮酒·其五》', question: '你身边有哪些一直在、却很少留意的小美好？' }, { text: '明月松间照，\n清泉石上流。', source: '王维 ·《山居秋暝》', question: '如果心里也有一处山间，它会是什么样子？' }]; let index = Math.floor(Math.random() * quotes.length);
  const render = () => { const q = quotes[index]; panel('藏书楼 · 读一小段山水', '翻到哪一页，就在哪一句喜欢的话里停一会儿。', `<div class="book-quote">${q.text}<div class="quote-source">${q.source}</div></div><p class="inline-notice">${q.question}</p><div class="modal-actions"><button class="secondary" id="another-quote">再读一笺</button><button class="primary" id="quote-mood">记下此刻所想</button></div>`); $('#another-quote').onclick = () => { index = (index + 1) % quotes.length; render(); }; $('#quote-mood').onclick = moodPanel; }; render();
}
function releasePanel() {
  panel('放下池 · 让心事随水流', '把心事写在一片叶上，看它顺着水漂远。', '<textarea id="release-text" maxlength="1000" placeholder="此刻，我想暂时放下…"></textarea><p class="privacy-note">这里的文字不会保存，也不会发送到服务器。关闭窗口或放下后即从页面移除。</p><div class="modal-actions"><button class="primary" id="release-save">让它随水漂远</button></div>');
  $('#release-save').onclick = () => { if (!$('#release-text').value.trim()) return toast('先把想放下的事写在叶子上吧'); $('#release-text').value = ''; $('#modal-body').innerHTML = '<h2 class="modal-title">这片叶子，替你走一段。</h2><div class="release-leaf">❧</div><p class="modal-subtitle">此刻，先让自己歇一歇。文字没有保存。</p><div class="modal-actions"><button class="primary" id="release-close">回到庭院</button></div>'; $('#release-close').onclick = closeModal; };
}
function homePanel() {
  const privateWishes = storage.get('wishes', []);
  panel('我的小院 · 日子留下的痕迹', '旧日的心情、挂过的心愿和写过的信，都在这里。', `<div class="avatar-preview" style="min-height:190px">${avatarSVG(profile.avatar)}<small>${escape(profile.name || '山间来客')}</small></div><div class="home-stats" style="margin-top:20px"><div><b>${storage.get('moods', []).length}</b>笔心情</div><div><b>${storage.get('wishes', []).length}</b>枚心愿</div><div><b>${storage.get('letters', []).length}</b>封未来来信</div></div><p class="privacy-note">这是初见版的个人记录入口，尚未开放庭院自由装饰。记录只保存在当前浏览器，公共庭院中的其他用户无法查看。</p><div class="modal-actions"><button class="secondary" id="export-records">导出私人记录</button><button class="primary" id="home-mood">去观心台坐坐</button></div>`);
  $('#home-mood').onclick = moodPanel;
  if (privateWishes.length) {
    const details = document.createElement('details');
    details.innerHTML = `<summary>过往私人心愿</summary><div class="records">${privateWishes.toReversed().map(wish =>
      recordMarkup({ ...wish, title: '私人心愿' }, wish.text + (wish.step ? '\n小小行动：' + wish.step : ''))
    ).join('')}</div>`;
    $('#modal-body').append(details);
    bindDeletes('wishes', homePanel);
  }
  $('#export-records').onclick = () => { const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), moods: storage.get('moods', []), wishes: storage.get('wishes', []), letters: storage.get('letters', []), notes: storage.get('listen', '') }, null, 2)], { type: 'application/json' }); const url = URL.createObjectURL(blob), link = document.createElement('a'); link.href = url; link.download = '天外天-私人记录.json'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); toast('私人记录已导出，请妥善保管'); };
}
function renderInbox() {
  const inbox = $('#private-inbox');
  const threads = [...privateThreads.values()]
    .filter(thread => !blocked.has(thread.id))
    .sort((a, b) => b.messages.at(-1).at - a.messages.at(-1).at);
  inbox.replaceChildren();
  if (!threads.length) {
    inbox.textContent = '还没有私聊。点击同庭玩家的头像即可开始对话。';
    return;
  }
  for (const thread of threads) {
    const button = document.createElement('button');
    button.className = 'secondary private-thread';
    const title = document.createElement('strong');
    const unread = unreadIn(thread);
    title.textContent = unread ? `${thread.name} · ${unread} 条未读` : thread.name;
    const preview = document.createElement('span');
    preview.textContent = thread.messages.at(-1).text;
    button.append(title, preview);
    button.onclick = () => openPrivateChat(thread.id, thread.name);
    inbox.append(button);
  }
}
function openInbox() {
  panel('消息', '查看你的私聊会话。', '<div id="private-inbox"></div>');
  renderInbox();
}

function renderPrivateMessages(id) {
  const list = $('#private-chat-log');
  const thread = privateThreads.get(id);
  const messages = thread?.messages || [];
  list.innerHTML = messages.map(message => `<div class="chat-message ${message.sender === (self?.chatId || self?.id) ? 'own' : ''}"><div class="meta"><span>${escape(message.name)}</span><time>${new Date(message.at).toLocaleString('zh-CN')}</time></div><p>${escape(message.text)}</p></div>`).join('');
  list.scrollTop = list.scrollHeight;
  if (thread && unreadIn(thread)) {
    privateRead[id] = thread.messages.at(-1).at;
    if (activeRole && !calmTrial && self.chatId) storage.set('private-read:' + self.chatId, privateRead);
    updateInbox();
  }
}

function openPrivateChat(id, name) {
  const subtitle = activeRole && !calmTrial ? '对话记录随角色保存。与同庭在线玩家可以继续聊天。' : '当前游览会话内可查看对话。';
  panel('私聊 · ' + escape(name), subtitle, `
    <button class="secondary" id="private-back" type="button">返回消息列表</button>
    <div id="private-chat-log" class="chat-list" role="log" aria-live="polite"></div>
    <form id="private-chat-form">
      <div class="chat-input-wrap">
        <input class="text-input" aria-label="私聊消息" placeholder="输入私聊消息…" maxlength="160" autocomplete="off" required>
        <button type="submit">发送</button>
      </div>
      <p id="private-chat-error" class="privacy-note" role="status"></p>
    </form>`);
  $('#private-back').onclick = openInbox;
  const form = $('#private-chat-form');
  form.dataset.peer = id;
  const input = form.querySelector('input');
  const button = form.querySelector('button');
  const error = $('#private-chat-error');
  renderPrivateMessages(id);
  updateInbox();
  input.focus();
  form.onsubmit = async event => {
    event.preventDefault();
    const draft = input.value;
    const text = draft.trim();
    if (!text || button.disabled) return;
    const recipient = [...people.values()].find(person => (person.chatId || person.id) === id);
    if (!chatOnline || !recipient || blocked.has(id)) {
      error.textContent = '对方需要在线且与你在同一庭院';
      return;
    }
    button.disabled = true;
    error.textContent = '';
    try {
      await api('/api/action', { type: 'whisper', recipientId: recipient.id, text });
      if (input.value === draft) input.value = '';
      error.textContent = '已发送';
    } catch (failure) {
      error.textContent = failure.message;
    } finally {
      button.disabled = false;
    }
  };
}

function openPerson(id) {
  const p = people.get(id); if (!p) return;
  panel('山间相逢 · ' + escape(p.name), '温柔地打个招呼，也尊重彼此的空间。', `<div class="avatar-preview" style="min-height:180px">${avatarSVG(p.avatar)}<small>${escape(p.name)}</small></div><div class="modal-actions"><button class="secondary" id="block-person">在本机屏蔽此人</button><button class="primary" id="private-person">私聊</button><button class="secondary" id="wave-person">向对方挥手</button></div><p class="privacy-note">屏蔽会在本浏览器隐藏这个会话的人物与消息。初见版尚未接入平台举报处理，重新入院的人可能获得新的会话身份。</p>`);
  $('#block-person').onclick = () => { blocked.add(id); if (p.chatId) blocked.add(p.chatId); privateThreads.delete(p.chatId || p.id); updateInbox(); storage.set('blocked', [...blocked]); renderPeople(); renderMessages(); closeModal(); toast('已在当前浏览器隐藏此会话'); };
  $('#private-person').onclick = () => openPrivateChat(p.chatId || p.id, p.name);
  $('#wave-person').onclick = () => { action({ type: 'emote', action: 'wave' }); closeModal(); };
}
$('#invite-button').onclick = async () => {
  const url = new URL('/play.html', location.origin);
  if (calmTrial) {
    url.searchParams.set('trial', 'calm');
    url.searchParams.set('room', trialRoom);
  } else if (wishGrove || breakHall) {
    url.searchParams.set('venue', wishGrove ? 'wish' : 'break');
  }
  try {
    await navigator.clipboard.writeText(url.href);
    toast('同游链接已复制');
  } catch {
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    panel('邀友同游', '朋友打开链接即可进入' + escape(sceneName) + '。', `<input class="text-input" id="invite-url" aria-label="同游链接" readonly value="${escape(url.href)}">${local ? '<p class="privacy-note">本机链接仅能在这台电脑打开。跨设备请使用服务器的可访问地址。</p>' : ''}`);
    $('#invite-url').select();
  }
};
let habitatAudio;
const ambienceVolume = $('#ambience-volume');
ambienceVolume.value = storage.get('ambience-volume', .6);
ambienceVolume.oninput = () => {
  habitatAudio?.volume(ambienceVolume.valueAsNumber);
  storage.set('ambience-volume', ambienceVolume.valueAsNumber);
};
async function toggleSound() {
  try {
    if (!audio) {
      audio = new AudioContext();
      habitatAudio = createHabitatAudio(audio);
      habitatAudio.volume(ambienceVolume.valueAsNumber);
    }
    soundOn = !soundOn; if (soundOn) await audio.resume(); else await audio.suspend();
    $('#sound-toggle').textContent = soundOn ? '环境音 · 开启' : '环境音 · 关闭';
    $('#trial-sound').textContent = soundOn ? '关闭风声' : '开启风声';
    $('#trial-sound').setAttribute('aria-pressed', String(soundOn));
  } catch { toast('当前浏览器暂不支持环境音'); }
}
$('#sound-toggle').onclick = toggleSound;
window.addEventListener('pagehide', () => { source?.close(); if (token) { fetch('/api/leave', { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: '{}', keepalive: true }).catch(() => {}); } });
function disposeWorldGraphics() {
  world3d?.dispose();
  world3d = null;
  portraitFactory = null;
  mountPortrait();
  document.body.classList.remove('is-3d');
  document.body.classList.toggle('calm-trial-2d', calmTrial);
  $('#world .world-canvas')?.remove();
  $('#world .landmark-labels')?.remove();
  for (const button of $$('#portrait-button, #quality-button, #locate-player, #overview-world, #depth-preview, #break-hall-reset-view')) {
    button.disabled = true;
  }
  renderPeople();
}

const graphicsNotice = $('#graphics-notice');
const retryGraphics = $('#enable-3d');
let graphicsNoticeDismissed = false;
function graphicsStatus(text, { show = true, retry = false } = {}) {
  $('#render-status').textContent = text;
  if (!show) graphicsNoticeDismissed = false;
  graphicsNotice.hidden = !show || graphicsNoticeDismissed;
  $('span', graphicsNotice).textContent = text;
  $('#graphics-retry').hidden = !retry;
  retryGraphics.hidden = !retry;
}
let graphicsLoading = false, graphicsModuleFailed = false;
const qualityLabels = { ultra:'极致', high: '高清', medium: '均衡', low: '流畅', auto: '自动' };
function showQuality(quality) { $('#quality-button').textContent = '画质 · ' + qualityLabels[quality]; }
$('#graphics-close').onclick = () => {
  graphicsNoticeDismissed = true;
  graphicsNotice.hidden = true;
  $('#world').focus();
};
retryGraphics.onclick = $('#graphics-retry').onclick = () => {
  if (graphicsModuleFailed) location.reload();
  else void boot3D();
};
async function boot3D() {
  if (graphicsLoading) return;
  graphicsLoading = true;
  graphicsNoticeDismissed = false;
  if (world3d) disposeWorldGraphics();
  let engineLoaded = false;
  graphicsStatus('正在加载 3D 场景…');
  const slowTimer = setTimeout(() => graphicsStatus('仍在下载 3D 资源，请稍候…'), 6000);
  try {
    const { initWorld, createPortrait } = await import('./world3d.js');
    engineLoaded = true;
    graphicsModuleFailed = false;
    clearTimeout(slowTimer);
    portraitFactory = createPortrait;
    world3d = await initWorld({
      container: $('#world'), onMove: move, onPlace: type => {
        if (type === 'calm' || calmTrial) updateCalmHall();
        else if (type === 'break') openBreakHall();
        else if (type === 'break-exit' || type === 'wish-exit') returnToWorld();
        else if (type === 'wish-tree') wishPanel();
        else openPanel(type);
      },
      initialTime: Date.now() + worldClockSkew, onTravelStatus: toast,
      onPerson: id => { if (id !== self?.id) openPerson(id); },
      onWildlife: openWildlife,
      onReady: text => graphicsStatus(text, { show: false }),
      onContextLost: () => graphicsStatus('3D 图形连接中断，正在尝试恢复…', { retry: true }),
      overlayOpen: () => modal.open, calmTrial, breakHall, wishGrove,
      onInputFrame: updateKeyboardMovement, monitor: performanceMonitor,
      compact: touchClient, initialQuality: gameAccount?.settings.quality
    });
    document.body.classList.add('is-3d');
    document.body.classList.remove('calm-trial-2d');
    $('#world-hint-text').textContent = touchClient ? '点击移动 · 单指旋转 · 双指缩放' : '点击移动 · 拖动环顾 · 滚轮缩放';
    const depthPreview = $('#depth-preview');
    depthPreview.disabled = matchMedia('(prefers-reduced-motion: reduce)').matches;
    depthPreview.onclick = () => {
      gameMenu.open = false;
      world3d.previewDepth();
    };
    if (breakHall) $('#break-hall-reset-view').disabled = false;
    if (wishGrove && wishCount !== null) world3d.setWishCount(wishCount);
    world3d.setHero(profile.avatar); mountPortrait();
    syncWorldPlayers();
    $('#portrait-button').disabled = false; $('#quality-button').disabled = false;
    $('#locate-player').disabled=false;$('#overview-world').disabled=false;$('#locate-player').onclick=()=>world3d.locate();$('#overview-world').onclick=()=>world3d.overview();
    $('#portrait-button').onclick = () => { world3d.portrait(); $('#portrait-button').classList.toggle('selected'); };
    $('#quality-button').onclick = () => showQuality(world3d.quality());
    showQuality(world3d.currentQuality());
    updateWorldClock();
  } catch (error) {
    console.error('3D initialization failed:', error);
    graphicsModuleFailed = !engineLoaded;
    disposeWorldGraphics();
    const message = !engineLoaded ? '3D 资源未能加载，请重试'
      : /(?:WebGL|context)/i.test(error.message) ? '当前浏览器未能启动 WebGL 2，请重试或用系统浏览器打开'
      : '3D 场景启动失败，请重试';
    graphicsStatus(message, { retry: true });
  } finally {
    clearTimeout(slowTimer);
    graphicsLoading = false;
  }
}
async function initializeGame() {
  try {
    $('#room-label').textContent = sceneName;
    if (wishGrove || breakHall || calmTrial) {
      const exit = $('#scene-exit');
      const destination = calmTrial ? '/' : '/play.html';
      const label = calmTrial ? '结束试玩，返回大厅' : '返回主世界';
      exit.href = destination;
      exit.title = label;
      exit.setAttribute('aria-label', label);
      exit.hidden = false;
      $('#entry-close').href = destination;
      $('#entry-back').href = destination;
      $('#entry-back').textContent = label;
    }
    if (wishGrove) {
      document.body.classList.add('in-wish-grove');
      setWishGrovePanel(true);
      $('#wish-grove-close').onclick = () => {
        setWishGrovePanel(false);
        $('#wish-grove-toggle').focus();
      };
      $('#wish-grove-toggle').onclick = () => {
        setWishGrovePanel(true);
        $('#wish-grove-close').focus();
      };
      $('#wish-grove-open').onclick = wishPanel;
      $('#wish-grove-exit').onclick = returnToWorld;
    } else setupCalmHall();
    if (breakHall) {
      document.body.classList.add('in-break-hall');
      setupBreakHall();
    }
    requestAnimationFrame(() => setTimeout(boot3D, 0));
    updateWorldClock();
    const clockTimer = setInterval(updateWorldClock, 1000);
    window.addEventListener('pagehide', event => {
      if (!event.persisted) clearInterval(clockTimer);
    });
    if (calmTrial) {
      document.body.classList.add('calm-trial', 'calm-trial-2d');
      $('#trial-title').textContent = '静心堂 · 双人试玩';
      updateCalmHall();
      await join();
      return;
    }
    await enterWorld();
  } catch (error) {
    showEntryError(error.message);
  }
}

async function enterWorld() {
  try {
    $('#entry-retry').hidden = true;
    const response = await fetchWithDeadline('/api/account'); if (response.status === 401) return location.replace('/login'); if (!response.ok) throw Error('账号服务暂不可用');
    gameAccount = (await response.json()).user; activeRole = gameAccount.characters.find(c => c.id === gameAccount.activeCharacterId);
    if (!activeRole) return location.replace('/characters?new=1');
    dataNamespace = 'sky:account:' + gameAccount.id + ':'; blocked = new Set(storage.get('blocked', []));
    profile = { name: activeRole.name, avatar: sanitizeAvatar(activeRole.avatar) };
    world3d?.setHero(profile.avatar);
    if (world3d) showQuality(world3d.quality(gameAccount.settings.quality ?? world3d.currentQuality()));
    renderPeople(); $('#game-character-name').textContent = activeRole.name;
    await join();
    if (gameAccount.settings.sound) document.addEventListener('pointerdown', () => { if (!soundOn) toggleSound(); }, { once: true });
  } catch (error) { showEntryError(error.message); }
}
let calmGuideDismissed = false;
function setupCalmHall() {
  $('#calm-guide-close').onclick = () => {
    calmGuideDismissed = true;
    updateCalmHall();
    $('#calm-guide-toggle').focus();
  };
  $('#calm-guide-toggle').onclick = () => {
    calmGuideDismissed = false;
    updateCalmHall();
    $('#calm-guide-close').focus();
  };
  $('#trial-walk').onclick = travelToCalmHall;
  $('#trial-invite').onclick = () => $('#invite-button').click();
  $('#trial-stand').onclick = () => action({ type: 'emote', action: 'idle' });
  $('#trial-sound').onclick = toggleSound;
  $('#hall-breathe').onclick = () => openPanel('calm');
  $$('[data-trial-seat]').forEach(button => {
    button.onclick = () => action({ type: 'seat', seatId: button.dataset.trialSeat });
  });
  const timer = setInterval(() => {
    if (breakHall) updateBreakHall();
    else updateCalmHall();
  }, 250);
  window.addEventListener('pagehide', event => {
    if (!event.persisted) clearInterval(timer);
  });
}
function updateCalmHall() {
  const networkPosition = self && toWorld(self.x, self.y);
  const position = world3d?.playerPosition() || networkPosition;
  const online = Boolean(self && !$('#chat-input').disabled);
  const atHall = online && nearCalmHall(position, calmTrial) && nearCalmHall(networkPosition, calmTrial);
  const available = calmTrial || atHall;
  if (!available) calmGuideDismissed = false;
  setPanelOpen('calm-trial-guide', 'calm-guide-toggle', available && !calmGuideDismissed);
  $('#calm-guide-toggle').hidden = !available || !calmGuideDismissed;
  if (!available || calmGuideDismissed) return;
  const seated = [...people.values()].filter(person => person.seatedAt && hallSeats.some(seat => seat.id === person.seatId));
  const ownSeat = seated.find(person => person.id === self?.id)?.seatId;
  const progress = !online ? '正在连接庭院…'
    : !atHall ? '从山门沿石路往北走，或点击「沿路去静心堂」。'
    : seated.length === 2 ? togetherMessage(seated)
    : ownSeat ? '已经落座，给朋友留了另一席。'
    : '亭里有两席。坐下来，听风过瓦檐。';
  const note = $('#trial-progress');
  if (note.textContent !== progress) note.textContent = progress;
  $('#trial-walk').disabled = !online;
  $('#trial-walk').hidden = !calmTrial || atHall;
  $('#trial-invite').disabled = !online;
  $('#trial-seats').hidden = !atHall;
  $('#trial-stand').hidden = !ownSeat;
  $('#trial-sound').hidden = !atHall;
  $('#hall-breathe').hidden = calmTrial || !atHall;
  $$('[data-trial-seat]').forEach(button => {
    const seat = hallSeats.find(item => item.id === button.dataset.trialSeat);
    const taken = seated.some(person => person.seatId === seat.id);
    button.disabled = taken;
    const label = seat.id === ownSeat ? seat.name + ' · 我' : taken ? seat.name + ' · 已有人' : '坐' + seat.name;
    if (button.textContent !== label) button.textContent = label;
  });
}
function openBreakHall() {
  location.assign('/play.html?venue=break');
}
function returnToWorld() {
  location.assign('/play.html');
}
function setWishGrovePanel(open) {
  setPanelOpen('wish-grove-shortcuts', 'wish-grove-toggle', open);
  $('#wish-grove-toggle').hidden = open;
}

function setupBreakHall() {
  $('#break-hall-exit').onclick = returnToWorld;
  $('#break-hall-reset-view').onclick = () => world3d?.overview();
  $('#break-hall-shortcuts').hidden = false;
  $('#break-hall-toggle').onclick = () => setBreakHallPanel($('#break-hall-guide').hidden);
  $('#break-hall-close').onclick = () => {
    setBreakHallPanel(false);
    $('#break-hall-toggle').focus();
  };
  const fullscreen = $('#break-hall-fullscreen');
  if (document.fullscreenEnabled) {
    fullscreen.hidden = false;
    fullscreen.onclick = async () => {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await document.documentElement.requestFullscreen();
      } catch {
        toast('当前浏览器无法切换全屏');
      }
    };
    document.addEventListener('fullscreenchange', () => {
      fullscreen.textContent = document.fullscreenElement ? '退出全屏' : '全屏';
    });
  }
  $('#break-hall-section').onchange = updateBreakHall;
  $('#break-hall-music').onclick = async event => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      const { toggleBreakSong } = await import('./break-song.js');
      const playing = await toggleBreakSong();
      button.textContent = playing ? '静音演唱' : '听晚棠演唱';
      button.setAttribute('aria-pressed', playing);
    } catch {
      toast('暂时无法播放演唱');
    } finally { button.disabled = false; }
  };
  const list = $('#break-hall-seats');
  const floor = $('#break-floor-fallback');
  for (const seat of BREAK_SEATS) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = seat.name;
    button.disabled = true;
    button.hidden = seat.section !== 0;
    button.onclick = () => action({ type: 'seat', seatId: seat.id });
    list.append(button);
    const marker = document.createElement('i');
    const point = toNetwork(seat.x, seat.z);
    setFallbackPosition(marker, point.x, point.y);
    floor.append(marker);
  }
  $('#break-hall-stand').onclick = () => action({ type: 'emote', action: 'idle' });
}

function setBreakHallPanel(open) {
  setPanelOpen('break-hall-guide', 'break-hall-toggle', open);
  $('#break-hall-toggle').textContent = open ? '收起选座' : '选座';
  if (open) updateBreakHall();
}
function updateBreakHall() {
  const guide = $('#break-hall-guide');
  if (guide.hidden) return;
  if (!chatOnline || !self) {
    for (const seat of $('#break-hall-seats').children) seat.disabled = true;
    $('#break-hall-stand').hidden = true;
    return;
  }
  const occupied = new Map([...people.values()].filter(person => person.seatId).map(person => [person.seatId, person.id]));
  occupied.set(BREAK_HOST_SEAT.id, 'hall-host');
  const own = BREAK_SEATS.some(seat => seat.id === self.seatId);
  const seconds = own ? Math.max(0, Math.floor((Date.now() + worldClockSkew - self.seatedAt) / 1000)) : 0;
  const progress = own
    ? `已摸鱼 ${Math.floor(seconds / 60)} 分 ${seconds % 60} 秒`
    : `挑一个空席坐下 · ${BREAK_SEATS.length - occupied.size} / ${BREAK_SEATS.length} 席可用`;
  const label = $('#break-hall-progress');
  if (label.textContent !== progress) label.textContent = progress;
  $('#break-hall-stand').hidden = !own;
  [...$('#break-hall-seats').children].forEach((button, index) => {
    const seat = BREAK_SEATS[index];
    const occupant = occupied.get(seat.id);
    const text = seat.name + (occupant === 'hall-host' ? ' · 冬梨' : occupant === self.id ? ' · 我' : occupant ? ' · 已有人' : '');
    if (button.textContent !== text) button.textContent = text;
    button.hidden = seat.section !== Number($('#break-hall-section').value);
    button.disabled = Boolean(occupant);
  });
}

function togetherMessage(players) {
  const since = Math.max(...players.map(player => player.seatedAt));
  const remaining = Math.max(0, Math.ceil(CALM_TRIAL.quietSeconds - (Date.now() + worldClockSkew - since) / 1000));
  return remaining ? '两人已同坐，留 ' + remaining + ' 秒听风。' : '一起坐了片刻。可以再待一会儿，也可以起身继续走走。';
}
function setPanelOpen(panelId, triggerId, open) {
  const panel = document.getElementById(panelId);
  if (panel.hidden === !open) return;
  panel.hidden = !open;
  document.getElementById(triggerId).setAttribute('aria-expanded', String(open));
}
function setSocialPanel(open) {
  document.body.classList.toggle('social-open', open);
  setPanelOpen('social-panel', 'social-toggle', open);
  if (!open) return;
  unreadChat = 0;
  updateChatBadge();
  setPanelOpen('world-map-panel', 'world-map-toggle', false);
  const list = $('#chat-list');
  list.scrollTop = list.scrollHeight;
  if (chatOnline) chatInput.focus();
}
chatToggle.onclick = () => setSocialPanel($('#social-panel').hidden);
$('#social-close').onclick = () => {
  setSocialPanel(false);
  $('#world').focus();
};
$('#functions-toggle').onclick = () => setPanelOpen('game-functions', 'functions-toggle', $('#game-functions').hidden);
$('#functions-close').onclick = () => {
  setPanelOpen('game-functions', 'functions-toggle', false);
  $('#functions-toggle').focus();
};
$('#game-functions').addEventListener('click', event => {
  if (event.target.closest('[data-open]')) setPanelOpen('game-functions', 'functions-toggle', false);
});
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || modal.open) return;
  setPanelOpen('game-functions', 'functions-toggle', false);
  setPanelOpen('world-map-panel', 'world-map-toggle', false);
  setSocialPanel(false);
  if (breakHall) setBreakHallPanel(false);
});
const arrowAliases = { arrowup: 'w', arrowdown: 's', arrowleft: 'a', arrowright: 'd' };
const directions = { w: [0,-1], a: [-1,0], s: [0,1], d: [1,0] };
const heldKeys = new Map();
function movementInputBlocked(target = document.activeElement) {
  return document.hidden || modal.open || gameMenu.open
    || Boolean(target?.closest('input,textarea,select,[contenteditable="true"]'));
}
function updateKeyboardMovement(now) {
  if (!heldKeys.size || !self || now - lastKey < 100) return;
  if (movementInputBlocked()) {
    heldKeys.clear();
    return;
  }
  let dx = 0, dz = 0;
  for (const key of new Set(heldKeys.values())) {
    dx += directions[key][0];
    dz += directions[key][1];
  }
  const length = Math.hypot(dx, dz);
  if (!length) return;
  dx /= length;
  dz /= length;
  lastKey = now;
  const position = world3d?.playerPosition();
  if (position) {
    for (const step of [1.3, .62, .28]) {
      const point = { x: position.x + dx * step, z: position.z + dz * step };
      const valid = wishGrove ? wishWalkable(point.x, point.z) && wishLineClear(position, point)
        : breakHall ? breakWalkable(point.x, point.z) : calmTrial ? trialWalkable(point.x, point.z) : canMoveStraight(position, point);
      if (!valid) continue;
      const target = toNetwork(point.x, point.z);
      const destination = predictedMove || self;
      if (Math.hypot(destination.x - target.x, destination.y - target.y) < .001) return;
      world3d.cancelTravel();
      move(target.x, target.y);
      return;
    }
  } else {
    move(Math.max(12, Math.min(88, self.x + dx * 3)), Math.max(53, Math.min(86, self.y + dz * 3)));
  }
}
document.addEventListener('keydown', event => {
  if (event.ctrlKey || event.metaKey || event.altKey || movementInputBlocked(event.target)) return;
  const key = event.key.toLowerCase();
  const direction = arrowAliases[key] ?? key;
  if (!Object.hasOwn(directions, direction)) return;
  event.preventDefault();
  if (event.repeat && world3d) return;
  heldKeys.set(key, direction);
  if (!event.repeat) lastKey = -Infinity;
  updateKeyboardMovement(performance.now());
});
window.addEventListener('keyup', event => heldKeys.delete(event.key.toLowerCase()));
window.addEventListener('blur', () => heldKeys.clear());
document.addEventListener('visibilitychange', () => { if (document.hidden) heldKeys.clear(); });
const gameMenu = $('#game-menu');
const menuTrigger = gameMenu.querySelector('summary');
$('#game-menu-close').onclick = () => {
  gameMenu.open = false;
  menuTrigger.focus();
};
gameMenu.addEventListener('click', event => {
  if (event.target.closest('a,button') && !event.target.closest('#quality-button,#sound-toggle')) gameMenu.open = false;
});
document.addEventListener('pointerdown', event => {
  if (!gameMenu.contains(event.target)) gameMenu.open = false;
});
window.addEventListener('keydown', event => {
  if (!gameMenu.open) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopImmediatePropagation();
    gameMenu.open = false;
    menuTrigger.focus();
  }
}, true);
if (!calmTrial && !breakHall && !wishGrove) setupWorldMap();
initializeGame();
