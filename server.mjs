import http from 'node:http';
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { normalizeAvatarSpecies, overgrownSpecies } from './public/animal-resident.js';
import { accountStore } from './accounts.mjs';
import { createMysqlRepository, loadLocalEnv, databaseError } from './database.mjs';
import { seasonAt } from './public/seasons.js';
import { toWorld, toNetwork, walkable, nearestWalkable } from './public/navigation.js';
import { BREAK_HOST_SEAT, BREAK_SEATS, BREAK_SPAWN, breakWalkable, breakSeatApproach } from './public/break-hall.js';
import { CALM_TRIAL, calmSeats, trialWalkable, nearCalmHall } from './public/calm-trial.js';
import { WISH_GROVE, wishWalkable } from './public/wish-grove.js';
import { PUBLIC_SPACES } from './public/world-spaces.js';
import { residents, residentStateAt } from './public/ecology-config.js';
import { createActivityStore, deviceType, devices } from './activity.mjs';

const root = path.resolve(fileURLToPath(new URL('./public/', import.meta.url)));
const maxPendingEvents = 128;
const maxBufferedStreamBytes = 1024 * 1024;
const joinTimeout = 15000;
const transportTimeout = 35000;
const maxPollWait = 4000;
const maxCachedAssets = 24;
const maxCachedAssetSize = 2 * 1024 * 1024;
const compress = promisify(gzip);
const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.glb': 'model/gltf-binary', '.ico': 'image/x-icon' };
const portalBackground = 'assets/mountain-gate-pixel-v1.jpg';
Object.assign(mime, { '.gltf': 'model/gltf+json', '.glb': 'model/gltf-binary', '.bin': 'application/octet-stream', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8' });
const portalBackgroundPages = new Set(['/', '/login', '/index.html', '/portal.html']);
const publicPerson = ({ token, stream, sync, lastAction, lastChat, lastWish, lastPondFeed, accountId, characterId, roomKey, activity, ...person }) => ({ ...person, chatId: characterId || person.id });
const eventPacket = (event, data) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
function writeEvent(stream, packet) {
  if (stream.destroyed || stream.writableEnded) return;
  if (stream.writableLength > maxBufferedStreamBytes) {
    stream.destroy();
    return;
  }
  stream.write(packet);
}
function send(stream, event, data) { writeEvent(stream, eventPacket(event, data)); }
function deliver(person, type, data, packet) {
  const { sync, stream } = person;
  sync.events.push({ cursor: ++sync.cursor, type, data });
  if (sync.events.length > maxPendingEvents) sync.events.shift();
  sync.wake?.();
  if (stream) writeEvent(stream, packet ?? eventPacket(type, data));
}
function broadcast(room, type, data) {
  let packet;
  for (const person of room.people.values()) {
    if (person.stream) packet ??= eventPacket(type, data);
    deliver(person, type, data, packet);
  }
}
function json(res, status, body) { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); }
function fail(message, status = 400) { throw Object.assign(new Error(message), { status }); }
async function body(req) {
  let result = ''; for await (const part of req) { result += part; if (result.length > 12000) fail('请求过大', 413); }
  try { return JSON.parse(result || '{}'); } catch { fail('请求格式不正确'); }
}
function appearance(input = {}) {
  const color = (v, fallback) => /^#[0-9a-f]{6}$/i.test(v) ? v : fallback;
  return { species: normalizeAvatarSpecies(input.species), hair: color(input.hair, '#393446'), outfit: color(input.outfit, '#709d99'), skin: color(input.skin, '#f7d6bd'), style: ['short', 'bob', 'long'].includes(input.style) ? input.style : 'bob', accessory: ['none', 'glasses', 'flower'].includes(input.accessory) ? input.accessory : 'none' };
}
function acceptsGzip(header = '') {
  let wildcard = false;
  for (const encoding of header.toLowerCase().split(',')) {
    const [name, ...parameters] = encoding.split(';').map(part => part.trim());
    const weight = parameters.find(part => part.startsWith('q='));
    const accepted = weight === undefined || Number(weight.slice(2)) > 0;
    if (name === 'gzip') return accepted;
    if (name === '*') wildcard = accepted;
  }
  return wildcard;
}
function waitForRoomEvent(person, response, duration) {
  // A reconnect can supersede a pending request for the same player.
  person.sync.wake?.();
  return new Promise(resolve => {
    const wake = () => {
      clearTimeout(timer);
      response.off('close', wake);
      person.sync.wake = null;
      resolve();
    };
    const timer = setTimeout(wake, duration).unref();
    person.sync.wake = wake;
    response.once('close', wake);
  });
}
export function createApp({ dataDir = path.resolve('data'), allowGuests = false, repository = null, adminUsername = '' } = {}) {
  const admin = adminUsername.trim().toLowerCase();
  if (admin && !/^[a-z0-9_]{3,24}$/.test(admin)) throw Error('ADMIN_USERNAME 必须是一个有效的游戏用户名');
  const accounts = accountStore(dataDir, repository);
  const activity = createActivityStore(dataDir, repository);
  const isAdmin = user => Boolean(admin && user?.username === admin);
  const rooms = new Map();
  const sessions = new Map();
  const characterSessions = new Map();
  function roomFor(key) {
    if (!rooms.has(key)) rooms.set(key, { people: new Map(), messages: [] });
    return rooms.get(key);
  }
  function disconnect(person) {
    if (!sessions.delete(person.token)) return;
    clearTimeout(person.sync.timer);
    if (person.characterId) characterSessions.delete(person.characterId);
    const room = rooms.get(person.roomKey);
    room.people.delete(person.id);
    person.sync.wake?.();
    broadcast(room, 'leave', { id: person.id });
    if (!room.people.size) rooms.delete(person.roomKey);
  }
  function expireWhenIdle(person, duration) {
    clearTimeout(person.sync.timer);
    person.sync.timer = setTimeout(() => {
      if (!person.stream) disconnect(person);
    }, duration).unref();
  }
  const staticAssets = new Map();
  async function versionedAsset(filename) {
    const file = await stat(filename, { bigint: true });
    const version = `${file.ino}:${file.size}:${file.mtimeNs}:${file.ctimeNs}`;
    const cached = staticAssets.get(filename);
    if (cached?.version === version) return cached.asset;

    const asset = readFile(filename).then(data => ({
      data, etag: `W/"${createHash('sha256').update(data).digest('base64url')}"`, gzip: null
    }));
    staticAssets.delete(filename);
    if (file.size <= maxCachedAssetSize) {
      if (staticAssets.size >= maxCachedAssets) staticAssets.delete(staticAssets.keys().next().value);
      staticAssets.set(filename, { version, asset });
    }
    try {
      return await asset;
    } catch (error) {
      if (staticAssets.get(filename)?.asset === asset) staticAssets.delete(filename);
      throw error;
    }
  }
  const whisperFile = path.join(dataDir, 'private-messages.jsonl');
  let whisperHistory;
  function history() {
    if (whisperHistory) return whisperHistory;
    try {
      whisperHistory = readFileSync(whisperFile, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      whisperHistory = [];
    }
    return whisperHistory;
  }
  const wishFile = path.join(dataDir, 'public-wishes.jsonl');
  let fileWishes;
  function localWishes() {
    if (fileWishes) return fileWishes;
    try {
      fileWishes = readFileSync(wishFile, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      fileWishes = [];
    }
    return fileWishes;
  }
  function snapshot(person, room) {
    const privateMessages = person.characterId
      ? history().filter(item => item.sender === person.characterId || item.recipient === person.characterId)
      : person.sync.events.filter(event => event.type === 'whisper').map(event => event.data);
    return {
      people: [...room.people.values()].map(publicPerson),
      messages: room.messages, privateMessages, chatId: person.characterId || person.id
    };
  }
  const disconnectUser = id => { for (const p of sessions.values()) if (p.accountId === id) { disconnect(p); p.stream?.end(); } };
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (req.method === 'POST' && req.headers.origin && req.headers.origin !== `http://${req.headers.host}` && req.headers.origin !== `https://${req.headers.host}`) fail('请求来源不允许', 403);
      if (req.method === 'GET' && url.pathname === '/api/health') return json(res, 200, { ok: true });
      if (req.method === 'GET' && url.pathname === '/api/world') return json(res, 200, seasonAt());
      if (req.method === 'GET' && url.pathname === '/api/admin/activity') {
        const user = await accounts.current(req);
        if (!user) fail('请先登录天外天', 401);
        if (!isAdmin(user)) fail('此账号没有后台访问权限', 403);
        const days = Number(url.searchParams.get('days') ?? 7);
        if (![1, 7, 30].includes(days)) fail('仅支持今天、近 7 天或近 30 天');
        const now = Date.now();
        const online = [...sessions.values()].filter(person => person.sync.connected)
          .map(person => ({ name: person.name, room: person.room, ...person.activity }))
          .sort((a, b) => b.joinedAt - a.joinedAt);
        const onlineDevices = Object.fromEntries(devices.map(device => [device, 0]));
        for (const player of online) onlineDevices[player.device]++;
        return json(res, 200, { ...(await activity.report(days, now)), online, onlineDevices, updatedAt: now });
      }
      if (/^\/api\/(register|login|logout|account|characters|settings|password)(\/|$)/.test(url.pathname)) {
        const data = req.method === 'POST' ? await body(req) : {};
        const signIn = req.method === 'POST' && (url.pathname === '/api/login' || url.pathname === '/api/register');
        if (signIn && url.pathname === '/api/register' && isAdmin({ username: String(data.username ?? '').trim().toLowerCase() })) {
          fail('这个账号已被使用', 409);
        }
        const result = await accounts.route(req, res, url, data, appearance, disconnectUser);
        if (result !== false) {
          if (result.user) result.user.isAdmin = isAdmin(result.user);
          if (signIn) {
            const { username, displayName } = result.user;
            await activity.record({ username, displayName, device: deviceType(req.headers, data.touchScreen), kind: url.pathname.slice(5), at: Date.now() })
              .catch(() => console.error('登录统计写入失败'));
          }
          return json(res, 200, result);
        }
      }
      if (req.method === 'POST' && url.pathname === '/api/join') {
        const data = await body(req);
        const trial = data.trial === 'calm';
        const breakHall = !trial && data.venue === 'break';
        const wishGrove = !trial && data.venue === 'wish';
        const account = accounts.current(req);
        const signedIn = await (trial ? account.catch(() => null) : account);
        const user = trial ? null : signedIn;
        if (!user && !allowGuests && !trial) fail('请先登录天外天', 401);
        const character = user?.characters.find(c => c.id === (data.characterId || user.activeCharacterId));
        if (user && !character) fail('请先创建并选择角色', 409);
        const space = breakHall ? 'break' : wishGrove ? 'wish' : 'world';
        const roomName = trial ? String(data.room ?? '').trim().slice(0, 24) || '听风试玩' : PUBLIC_SPACES[space];
        const roomKey = trial ? 'calm:' + roomName : space;
        if (trial && roomFor(roomKey).people.size >= 2) fail('这处双人试玩已满', 409);
        const old = character && characterSessions.get(character.id);
        if (old) {
          if (old.stream) send(old.stream, 'replaced', {});
          disconnect(old);
          old.stream?.end();
        }
        const activeRoom = roomFor(roomKey);
        const spawn = wishGrove ? toNetwork(WISH_GROVE.spawn.x, WISH_GROVE.spawn.z)
          : breakHall ? toNetwork(BREAK_SPAWN.x, BREAK_SPAWN.z) : trial ? toNetwork(activeRoom.people.size ? 1 : -1, CALM_TRIAL.spawn.z) : { x: 46 + Math.random() * 12, y: 65 + Math.random() * 9 };
        if (!wishGrove && !breakHall && !trial) {
          const point = toWorld(spawn.x, spawn.y);
          if (!walkable(point.x, point.z)) {
            const safe = nearestWalkable(point);
            Object.assign(spawn, toNetwork(safe.x, safe.z));
          }
        }
        const guestName = trial ? (activeRoom.people.size ? '同游来客' : '山间来客') : '山间来客';
        let guestAvatar = data.avatar;
        if (trial) {
          // The private trial can reuse the selected model while keeping its guest identity.
          const selected = signedIn?.characters.find(role => role.id === signedIn.activeCharacterId)?.avatar?.species;
          guestAvatar = { species: overgrownSpecies.includes(selected) ? selected : 'raccoon', outfit: activeRoom.people.size ? '#a37978' : '#709d99' };
        }
        const p = { id: randomUUID(), token: randomBytes(24).toString('hex'), accountId: user?.id, characterId: character?.id, name: character?.name || (trial ? guestName : String(data.name || guestName).trim().slice(0, 12) || guestName), room: roomName, roomKey, trial, breakHall, seatId: null, seatedAt: null, avatar: appearance(character?.avatar || guestAvatar), ...spawn, action: 'idle', lastAction: 0, stream: null,
          sync: { cursor: 0, events: [], timer: null, connected: false, wake: null } };
        p.wishGrove = wishGrove;
        p.activity = { username: user?.username ?? null, device: deviceType(req.headers, data.touchScreen), joinedAt: Date.now() };
        activeRoom.people.set(p.id, p); sessions.set(p.token, p);
        if (character) characterSessions.set(character.id, p);
        json(res, 200, { token: p.token, self: publicPerson(p), people: [...activeRoom.people.values()].map(publicPerson), messages: activeRoom.messages });
        broadcast(activeRoom, 'person', publicPerson(p));
        // Unconnected joins cannot occupy a slot indefinitely.
        expireWhenIdle(p, joinTimeout);
        return;
      }
      if (url.pathname.startsWith('/api/')) {
        // EventSource cannot attach an Authorization header; tokens are never logged.
        const authorization = /^Bearer (.+)$/i.exec(req.headers.authorization || '')?.[1];
        const token = authorization || (url.pathname !== '/api/poll' && url.searchParams.get('token'));
        const p = sessions.get(token);
        if (!p) fail('连接已过期，请重新进入庭院', 401);
        if (p.accountId && accounts.sessionAccountId(req) !== p.accountId) fail('登录状态已失效', 401);
        const room = rooms.get(p.roomKey);
        if (url.pathname === '/api/wishes') {
          if (!p.wishGrove) fail('请先进入许愿树场景', 403);
          if (req.method === 'GET') {
            const before = Number(url.searchParams.get('before') ?? Number.MAX_SAFE_INTEGER);
            if (!Number.isSafeInteger(before) || before < 1) fail('心愿分页位置无效');
            const pageSize = 24;
            let result;
            if (repository) result = await repository.listWishes(before, pageSize + 1);
            else {
              const records = localWishes();
              const end = Math.min(records.length, before - 1);
              result = { total: records.length, wishes: records.slice(Math.max(0, end - pageSize - 1), end).reverse() };
            }
            const wishes = result.wishes.slice(0, pageSize);
            const nextBefore = result.wishes.length > pageSize ? wishes.at(-1).id : null;
            return json(res, 200, { total: result.total, wishes, nextBefore });
          }
          if (req.method === 'POST') {
            const { text } = await body(req);
            const message = typeof text === 'string' ? text.trim() : '';
            if (!message || Array.from(message).length > 180) fail('请输入 1 到 180 字的心愿');
            const now = Date.now();
            if (now - (p.lastWish || 0) < 1200) fail('请稍等片刻再挂一枚心愿签', 429);
            p.lastWish = now;
            const wish = { name: p.name, text: message, at: now };
            if (repository) await repository.addWish(wish);
            else {
              const records = localWishes();
              wish.id = records.length + 1;
              mkdirSync(dataDir, { recursive: true });
              appendFileSync(wishFile, JSON.stringify(wish) + '\n', { mode: 0o600, flush: true });
              records.push(wish);
            }
            broadcast(room, 'wishes', {});
            return json(res, 201, { ok: true });
          }
        }
        if (req.method === 'GET' && url.pathname === '/api/poll') {
          const rawCursor = url.searchParams.get('after');
          const after = rawCursor === null ? null : Number(rawCursor);
          if (rawCursor !== null && (!/^\d+$/.test(rawCursor) || !Number.isSafeInteger(after))) {
            fail('同步位置无效');
          }
          const rawWait = url.searchParams.get('wait');
          const wait = rawWait === null ? 0 : Number(rawWait);
          if (rawWait !== null && (!/^\d+$/.test(rawWait) || !Number.isSafeInteger(wait))) fail('等待时间无效');
          p.sync.connected = true;
          if (!p.stream) expireWhenIdle(p, transportTimeout);
          if (wait > 0 && after === p.sync.cursor) {
            await waitForRoomEvent(p, res, Math.min(wait, maxPollWait));
            if (res.destroyed || res.writableEnded) return;
            if (sessions.get(p.token) !== p) fail('连接已过期，请重新进入庭院', 401);
          }
          const { cursor, events } = p.sync;
          const earliest = events[0]?.cursor ?? cursor + 1;
          const stale = after === null || after < earliest - 1 || after > cursor;
          return json(res, 200, {
            ...(stale ? { snapshot: snapshot(p, room) } : {}),
            events: stale ? [] : events.filter(event => event.cursor > after).map(({ type, data }) => ({ type, data })),
            cursor,
            serverTime: Date.now()
          });
        }
        if (req.method === 'GET' && url.pathname === '/api/events') {
          const state = snapshot(p, room);
          if (p.stream) p.stream.end();
          res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
          p.stream = res;
          p.sync.connected = true;
          clearTimeout(p.sync.timer);
          send(res, 'snapshot', state);
          send(res, 'world', seasonAt());
          const heartbeat = setInterval(() => send(res, 'world', seasonAt()), 12000);
          req.on('close', () => {
            clearInterval(heartbeat);
            if (p.stream === res && sessions.has(p.token)) {
              p.stream = null;
              expireWhenIdle(p, transportTimeout);
            }
          });
          return;
        }
        if (req.method === 'POST' && url.pathname === '/api/action') {
          const data = await body(req);
          const now = Date.now();
          if (now - p.lastAction < 70) fail('请稍慢一些', 429);
          p.lastAction = now;
          if (data.type === 'move') {
            if (!Number.isFinite(data.x) || !Number.isFinite(data.y)) fail('位置无效');
            const x = Math.max(12, Math.min(88, data.x)), y = Math.max(53, Math.min(86, data.y)), point = toWorld(x,y);
            if (!(p.wishGrove ? wishWalkable : p.breakHall ? breakWalkable : p.trial ? trialWalkable : walkable)(point.x,point.z)) fail('该位置不可通行');
            const changed = p.x !== x || p.y !== y || p.action !== 'idle' || p.seatId !== null;
            p.x = x; p.y = y; p.action = 'idle'; p.seatId = null; p.seatedAt = null;
            p.moveId = Number.isSafeInteger(data.moveId) && data.moveId > 0 ? data.moveId : undefined;
            if (changed) broadcast(room, 'person', publicPerson(p));
            return json(res, 200, { ok: true, move: { x, y, moveId: p.moveId } });
          } else if (data.type === 'seat') {
            const seat = (p.breakHall ? BREAK_SEATS : calmSeats(p.trial)).find(item => item.id === data.seatId);
            if (!seat) fail('未找到这个座位');
            if (p.breakHall && seat.id === BREAK_HOST_SEAT.id) fail('冬梨正在这个座位听歌', 409);
            const position = toWorld(p.x, p.y);
            if (!p.breakHall && !nearCalmHall(position, p.trial)) fail('请先走到静心堂');
            if ([...room.people.values()].some(person => person !== p && person.seatId === seat.id)) fail('这个座位已有来客', 409);
            if (p.seatId !== seat.id) {
              Object.assign(p, toNetwork(seat.x, seat.z), { seatId: seat.id, seatedAt: now, action: 'sit' });
              broadcast(room, 'person', publicPerson(p));
            }
          } else if (data.type === 'resident') {
            const scene = p.trial ? 'calm' : p.roomKey;
            const resident = residents[scene]?.find(item => item.id === data.id);
            if (!resident) fail('这位居民不在当前场景', 404);
            const environment = seasonAt(now);
            const position = residentStateAt(scene, resident, now, environment);
            const player = toWorld(p.x, p.y);
            if (Math.hypot(position.x - player.x, position.z - player.z) > (resident.promptRadius ?? 7)) fail('走近一点再打招呼');
            return json(res, 200, {
              name: resident.name, job: resident.job, state: position.state,
              line: environment.rain && !resident.seat ? '雨过之后，山路会更凉快些。' : resident.line
            });
          } else if (data.type === 'pond-feed') {
            const point = toWorld(p.x, p.y);
            if (p.roomKey !== 'world' || Math.hypot(point.x + 30, point.z - 23) > 14) fail('请先走到放下池岸边');
            if (!Number.isFinite(data.x) || !Number.isFinite(data.z)
              || Math.hypot((data.x + 30) / 7.2, (data.z - 23) / 5.7) >= 1) fail('请选择池里的水面');
            if (now - (p.lastPondFeed || 0) < 5000) fail('等鱼儿吃一会儿再投喂', 429);
            p.lastPondFeed = now;
            broadcast(room, 'pond-feed', { x: data.x, z: data.z });
          } else if (data.type === 'emote') {
            if (!['wave', 'sit', 'tea', 'idle'].includes(data.action)) fail('动作无效');
            if (p.trial && data.action === 'sit') fail('请在静心堂选择座位');
            if (p.breakHall && !p.seatId && data.action === 'sit') fail('????????');
            if (p.breakHall && p.seatId) {
              const seat = BREAK_SEATS.find(item => item.id === p.seatId);
              const approach = breakSeatApproach(seat);
              Object.assign(p, toNetwork(approach.x, approach.z));
            }
            p.seatId = null; p.seatedAt = null;
            p.action = data.action === 'sit' && p.breakHall ? 'idle' : data.action; broadcast(room, 'person', publicPerson(p));
          } else if (data.type === 'chat' || data.type === 'whisper') {
            const message = String(data.text || '').trim().slice(0, 160);
            if (!message) fail('写下一句话再发送');
            if (now - (p.lastChat || 0) < 900) fail('稍等一会儿再发送', 429);
            const recipient = data.type === 'whisper' ? room.people.get(data.recipientId) : null;
            if (data.type === 'whisper' && (!recipient?.sync.connected || recipient === p || !p.sync.connected)) {
              fail('对方当前无法接收私聊', 409);
            }
            p.lastChat = now;
            const item = { id: randomUUID(), personId: p.id, name: p.name, text: message, at: now };
            if (recipient) {
              const whisper = {
                ...item, recipientId: recipient.id, recipientName: recipient.name,
                sender: p.characterId || p.id, recipient: recipient.characterId || recipient.id
              };
              if (p.characterId || recipient.characterId) {
                const records = history();
                mkdirSync(dataDir, { recursive: true });
                appendFileSync(whisperFile, JSON.stringify(whisper) + '\n', { mode: 0o600, flush: true });
                records.push(whisper);
              }
              deliver(recipient, 'whisper', whisper);
              deliver(p, 'whisper', whisper);
              return json(res, 200, { ok: true });
            }
            room.messages.push(item); room.messages = room.messages.slice(-40); broadcast(room, 'chat', item);
          } else fail('未知操作');
          return json(res, 200, { ok: true });
        }
        if (req.method === 'POST' && url.pathname === '/api/leave') { disconnect(p); p.stream?.end(); return json(res, 200, { ok: true }); }
        fail('接口不存在', 404);
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') fail('不支持此方法', 405);
      const name = url.pathname === '/admin' ? 'admin.html'
        : ['/', '/login', '/characters', '/settings'].includes(url.pathname) ? 'index.html' : decodeURIComponent(url.pathname.slice(1));
      const filename = path.resolve(root, name);
      if (!filename.startsWith(root + path.sep)) fail('禁止访问', 403);
      const extension = path.extname(filename);
      const canGzip = extension === '.js' || extension === '.css';
      const isPortalBackground = name === portalBackground;
      const asset = canGzip || isPortalBackground ? await versionedAsset(filename) : null;
      let data = asset ? asset.data : await readFile(filename);
      const headers = { 'Content-Type': mime[extension] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-cache' };
      if (portalBackgroundPages.has(url.pathname)) {
        headers.Link = `</${portalBackground}>; rel=preload; as=image; fetchpriority=high`;
      }
      if (isPortalBackground) headers['Cache-Control'] = 'public, max-age=31536000, immutable';
      if (asset) {
        const canCompress = canGzip && data.length >= 16 * 1024;
        if (canCompress) headers.Vary = 'Accept-Encoding';
        headers.ETag = asset.etag;
        const validators = req.headers['if-none-match']?.split(',').map(value => value.trim()) || [];
        if (validators.includes(headers.ETag) || validators.includes('*')) {
          res.writeHead(304, headers);
          return res.end();
        }
        if (canCompress && acceptsGzip(req.headers['accept-encoding'])) {
          asset.gzip ??= compress(data).catch(error => {
            asset.gzip = null;
            throw error;
          });
          data = await asset.gzip;
          headers['Content-Encoding'] = 'gzip';
        }
      }
      headers['Content-Length'] = data.length;
      res.writeHead(200, headers);
      res.end(req.method === 'HEAD' ? undefined : data);
    } catch (error) { if (!res.headersSent) json(res, error.status || (error.code === 'ENOENT' ? 404 : 500), { error: error.status ? error.message : error.code === 'ENOENT' ? '页面不存在' : '服务暂时出现问题' }); else res.end(); }
  });
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  loadLocalEnv();
  const driver = process.env.ACCOUNT_STORAGE || 'mysql';
  if (!['mysql', 'json'].includes(driver)) throw Error('ACCOUNT_STORAGE 只能为 mysql 或 json');
  const repository = driver === 'mysql' ? createMysqlRepository() : null;
  try {
    await repository?.init();
    const server = createApp({ repository, adminUsername: process.env.ADMIN_USERNAME });
    server.listen(Number(process.env.PORT || 3000), process.env.HOST || '127.0.0.1', () => console.log(`天外天已开启：http://localhost:${server.address().port} · storage=${driver}`));
    const shutdown = () => { server.closeAllConnections(); server.close(async () => { await repository?.close(); process.exit(0); }); };
    process.once('SIGINT', shutdown); process.once('SIGTERM', shutdown);
  } catch (error) { console.error(databaseError(error)); process.exitCode = 1; }
}
