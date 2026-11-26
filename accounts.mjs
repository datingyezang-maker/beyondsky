import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import path from 'node:path';
import { randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
const scrypt = promisify(scryptCallback);
const err = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
export function accountStore(directory, repository = null) {
  const filename = path.join(directory, 'accounts.json'); let db, loading, queue = Promise.resolve();
  async function read() { if (!db) { loading ||= (async () => { if (repository) { await repository.init(); db = { users: [] }; return; } await mkdir(directory, { recursive: true }); try { db = JSON.parse(await readFile(filename, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; db = { users: [] }; } })().catch(error => { loading = null; throw error; }); await loading; } return db; }
  const save = async user => { if (repository) return repository.saveUser(user); const content = JSON.stringify(db, null, 2); queue = queue.catch(() => {}).then(async () => { await writeFile(filename + '.tmp', content, { mode: 0o600 }); await rename(filename + '.tmp', filename); }); await queue; };
  const findByUsername = async name => repository ? repository.findByUsername(name) : db.users.find(u => u.username === name);
  const sessions = new Map(), attempts = new Map();
  const publicUser = u => ({ id: u.id, username: u.username, displayName: u.displayName, settings: u.settings, characters: u.characters, activeCharacterId: u.activeCharacterId, createdAt: u.createdAt });
  function throttle(req) { const key = req.socket.remoteAddress, now = Date.now(), record = attempts.get(key); if (record && now - record.at < 60000) { if (++record.count > 20) err('操作过于频繁，请一分钟后重试', 429); } else attempts.set(key, { at: now, count: 1 }); if (attempts.size > 1000) for (const [key, r] of attempts) if (now - r.at > 60000) attempts.delete(key); }
  function cookie(res, value, maxAge = 604800) { res.setHeader('Set-Cookie', `sky_session=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${process.env.COOKIE_SECURE === '1' ? '; Secure' : ''}`); }
  function start(res, id) { for (const [k, s] of sessions) if (s.expires < Date.now()) sessions.delete(k); const token = randomBytes(32).toString('hex'); sessions.set(token, { id, expires: Date.now() + 7 * 86400000 }); cookie(res, token); }
  function sessionAccountId(req) {
    const token = /(?:^|;\s*)sky_session=([a-f0-9]+)/.exec(req.headers.cookie || '')?.[1];
    const session = sessions.get(token);
    if (!session || session.expires < Date.now()) {
      sessions.delete(token);
      return null;
    }
    return session.id;
  }
  async function current(req) {
    const id = sessionAccountId(req);
    if (!id) return null;
    await read();
    return repository ? repository.findById(id) : db.users.find(u => u.id === id) || null;
  }
  async function register(username, password) {
    if (!/^[a-z0-9_]{3,24}$/.test(username)) err('账号需为 3～24 位字母、数字或下划线');
    if (password.length < 8 || password.length > 128) err('密码长度需为 8～128 位');
    await read();
    const salt = randomBytes(16).toString('hex');
    const hash = (await scrypt(password, salt, 64)).toString('hex');
    if (await findByUsername(username)) err('这个账号已被使用', 409);
    const user = { id: randomUUID(), username, displayName: username, salt, hash, characters: [], activeCharacterId: null, settings: { sound: false, quality: 'auto', bio: '' }, createdAt: Date.now() };
    if (!repository) db.users.push(user);
    await save(user);
    return user;
  }
  async function route(req, res, url, data, appearance, disconnectUser) {
    if (!['/api/register', '/api/login', '/api/logout', '/api/account', '/api/characters', '/api/settings', '/api/password'].includes(url.pathname) && !url.pathname.startsWith('/api/characters/')) return false;
    await read();
    if (req.method === 'POST' && ['/api/register', '/api/login'].includes(url.pathname)) {
      throttle(req); const username = String(data.username || '').trim().toLowerCase(), password = String(data.password || '');
      if (!/^[a-z0-9_]{3,24}$/.test(username)) err('账号需为 3～24 位字母、数字或下划线');
      if (password.length < 8 || password.length > 128) err('密码长度需为 8～128 位');
      let user;
      if (url.pathname === '/api/register') {
        user = await register(username, password);
      } else {
        user = await findByUsername(username);
        const candidate = await scrypt(password, user?.salt || 'invalid-login-salt', 64);
        if (!user || !timingSafeEqual(Buffer.from(user.hash, 'hex'), candidate)) err('账号或密码不正确', 401);
      }
      start(res, user.id); return { user: publicUser(user) };
    }
    const user = await current(req); if (!user) err('请先登录天外天', 401);
    if (req.method === 'GET' && url.pathname === '/api/account') return { user: publicUser(user) };
    if (req.method === 'POST' && url.pathname === '/api/logout') { const token = /(?:^|;\s*)sky_session=([a-f0-9]+)/.exec(req.headers.cookie || '')?.[1]; sessions.delete(token); cookie(res, '', 0); disconnectUser(user.id); return { ok: true }; }
    if (req.method === 'POST' && url.pathname === '/api/characters') {
      if (user.characters.length >= 3) err('每个账号最多保留三位角色');
      const name = String(data.name || '').trim(); if (!name || name.length > 12) err('角色名字需为 1～12 个字');
      const character = { id: randomUUID(), name, avatar: appearance(data.avatar), createdAt: Date.now(), lastRoom: '听雨一庭' }; user.characters.push(character); user.activeCharacterId = character.id; await save(user); return { user: publicUser(user), character };
    }
    if (req.method === 'POST' && url.pathname.startsWith('/api/characters/')) {
      const character = user.characters.find(c => c.id === url.pathname.split('/').pop()); if (!character) err('角色不存在', 404);
      if (data.name !== undefined) { const name = String(data.name).trim(); if (!name || name.length > 12) err('角色名字需为 1～12 个字'); character.name = name; }
      if (data.avatar) character.avatar = appearance(data.avatar); user.activeCharacterId = character.id; await save(user); return { user: publicUser(user), character };
    }
    if (req.method === 'POST' && url.pathname === '/api/settings') {
      user.displayName = String(data.displayName || user.username).trim().slice(0, 24); user.settings = { sound: data.sound === true, quality: ['low', 'medium', 'high', 'ultra', 'auto'].includes(data.quality) ? data.quality : 'high', bio: String(data.bio || '').slice(0, 200) }; await save(user); return { user: publicUser(user) };
    }
    if (req.method === 'POST' && url.pathname === '/api/password') {
      throttle(req); const old = await scrypt(String(data.currentPassword || '').slice(0, 128), user.salt, 64); if (!timingSafeEqual(Buffer.from(user.hash, 'hex'), old)) err('当前密码不正确', 401);
      const password = String(data.password || ''); if (password.length < 8 || password.length > 128) err('新密码长度需为 8～128 位');
      user.salt = randomBytes(16).toString('hex'); user.hash = (await scrypt(password, user.salt, 64)).toString('hex'); await save(user);
      for (const [k, s] of sessions) if (s.id === user.id) sessions.delete(k); start(res, user.id); disconnectUser(user.id); return { ok: true };
    }
    err('接口不存在', 404);
  }
  let operations = Promise.resolve();
  const serializedRoute = (...args) => { const next = operations.catch(() => {}).then(() => route(...args)); operations = next.catch(() => {}); return next; };
  const saveRoom = async (user, character, room) => { character.lastRoom = room; if (repository) return repository.saveRoom(user, character, room); return save(user); };
  return { route: serializedRoute, current, sessionAccountId, publicUser, saveRoom, register };
}
