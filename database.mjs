import mysql from 'mysql2/promise';
import { readFile } from 'node:fs/promises';
import { loadEnvFile } from 'node:process';

export function loadLocalEnv() {
  try { loadEnvFile(new URL('./.env', import.meta.url)); } catch (e) { if (e.code !== 'ENOENT') throw e; }
}
export function mysqlConfig(env = process.env) {
  const database = env.MYSQL_DATABASE || 'BeyondSky';
  if (!/^[A-Za-z0-9_]{1,64}$/.test(database)) throw Error('MYSQL_DATABASE 只能包含字母、数字或下划线');
  const port = Number(env.MYSQL_PORT || 3307), connectionLimit = Number(env.MYSQL_CONNECTION_LIMIT || 5);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('MYSQL_PORT 无效');
  if (!Number.isInteger(connectionLimit) || connectionLimit < 1 || connectionLimit > 30) throw Error('MYSQL_CONNECTION_LIMIT 需为 1～30');
  return { host: env.MYSQL_HOST || 'localhost', port, user: env.MYSQL_USER || 'root', password: env.MYSQL_PASSWORD || '', database, connectionLimit, waitForConnections: true, queueLimit: 50, charset: 'utf8mb4', connectTimeout: 5000, multipleStatements: false };
}
export function databaseError(error) {
  return ({ ER_ACCESS_DENIED_ERROR: 'MySQL 拒绝登录，请检查 .env 中的 MYSQL_USER 和 MYSQL_PASSWORD。', ECONNREFUSED: '无法连接 MySQL，请确认本地服务运行且端口为 3307。', ENOTFOUND: 'MySQL 主机地址无法解析，请检查 MYSQL_HOST。', ER_BAD_DB_ERROR: 'BeyondSky 数据库不存在，请先执行 npm.cmd run db:init。', ER_DBACCESS_DENIED_ERROR: '数据库账号没有访问或建库权限，请检查 BeyondSky 的授权。', ER_TABLEACCESS_DENIED_ERROR: '数据库账号没有所需的建表或读写权限。' })[error.code] || `数据库操作失败（${/^[A-Z0-9_]+$/.test(error.code || '') ? error.code : 'UNKNOWN'}），请检查 MySQL 配置。`;
}
export function createMysqlRepository(config = mysqlConfig()) {
  let pool, initialized;
  async function init() {
    if (!initialized) initialized = (async () => {
      const { database, connectionLimit, waitForConnections, queueLimit, ...connectionConfig } = config;
      const connection = await mysql.createConnection(connectionConfig);
      try { await connection.query(`CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`); } finally { await connection.end(); }
      pool = mysql.createPool(config);
      const sql = await readFile(new URL('./db/schema.sql', import.meta.url), 'utf8');
      for (const statement of sql.split(';').map(s => s.trim()).filter(Boolean)) await pool.query(statement);
    })().catch(async error => { if (pool) await pool.end(); pool = null; initialized = null; throw error; });
    await initialized;
  }
  async function hydrate(row) {
    if (!row) return null;
    const [characters] = await pool.execute('SELECT id, name, appearance, last_room, created_at FROM beyondsky_characters WHERE account_id = ? ORDER BY created_at, id', [row.id]);
    const [settings] = await pool.execute('SELECT sound_enabled, quality, bio FROM beyondsky_settings WHERE account_id = ?', [row.id]);
    return { id: row.id, username: row.username, displayName: row.display_name, salt: row.password_salt, hash: row.password_hash, activeCharacterId: row.active_character_id, createdAt: Number(row.created_at), characters: characters.map(c => ({ id: c.id, name: c.name, avatar: typeof c.appearance === 'string' ? JSON.parse(c.appearance) : c.appearance, lastRoom: c.last_room, createdAt: Number(c.created_at) })), settings: { sound: Boolean(settings[0]?.sound_enabled), quality: settings[0]?.quality || 'high', bio: settings[0]?.bio || '' } };
  }
  async function findById(id) { await init(); const [rows] = await pool.execute('SELECT * FROM beyondsky_accounts WHERE id = ?', [id]); return hydrate(rows[0]); }
  async function findByUsername(username) { await init(); const [rows] = await pool.execute('SELECT * FROM beyondsky_accounts WHERE username = ?', [username]); return hydrate(rows[0]); }
  async function saveUser(user) {
    await init(); const c = await pool.getConnection();
    try {
      await c.beginTransaction();
      const [existing] = await c.execute('SELECT id FROM beyondsky_accounts WHERE id = ? FOR UPDATE', [user.id]);
      if (existing.length) await c.execute('UPDATE beyondsky_accounts SET display_name=?, password_salt=?, password_hash=?, active_character_id=? WHERE id=?', [user.displayName, user.salt, user.hash, user.activeCharacterId, user.id]);
      else await c.execute('INSERT INTO beyondsky_accounts (id,username,display_name,password_salt,password_hash,active_character_id,created_at) VALUES (?,?,?,?,?,?,?)', [user.id,user.username,user.displayName,user.salt,user.hash,user.activeCharacterId,user.createdAt]);
      const [saved] = await c.execute('SELECT id FROM beyondsky_characters WHERE account_id=?', [user.id]);
      const ids = new Set(saved.map(x => x.id));
      if (saved.length + user.characters.filter(x => !ids.has(x.id)).length > 3) throw Object.assign(Error('每个账号最多三位角色'), { status: 409 });
      for (const role of user.characters) {
        if (ids.has(role.id)) await c.execute('UPDATE beyondsky_characters SET name=?, appearance=?, last_room=? WHERE id=? AND account_id=?', [role.name,JSON.stringify(role.avatar),role.lastRoom,role.id,user.id]);
        else await c.execute('INSERT INTO beyondsky_characters (id,account_id,name,appearance,last_room,created_at) VALUES (?,?,?,?,?,?)', [role.id,user.id,role.name,JSON.stringify(role.avatar),role.lastRoom,role.createdAt]);
      }
      await c.execute('INSERT INTO beyondsky_settings (account_id,sound_enabled,quality,bio) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE sound_enabled=?,quality=?,bio=?', [user.id,Number(user.settings.sound),user.settings.quality,user.settings.bio,Number(user.settings.sound),user.settings.quality,user.settings.bio]);
      await c.commit();
    } catch (error) { await c.rollback(); if (error.code === 'ER_DUP_ENTRY') throw Object.assign(Error('账号或角色已存在，请刷新后重试'), { status: 409 }); throw error; } finally { c.release(); }
  }
  async function saveRoom(user, role, room) { await init(); await pool.execute('UPDATE beyondsky_characters SET last_room=? WHERE id=? AND account_id=?', [room,role.id,user.id]); }
  async function addWish(wish) {
    await init();
    await pool.execute('INSERT INTO beyondsky_wishes (author, wish_text, created_at) VALUES (?, ?, ?)', [wish.name, wish.text, wish.at]);
  }
  async function listWishes(before, limit) {
    await init();
    const [[counts], [rows]] = await Promise.all([
      pool.query('SELECT COUNT(*) AS total FROM beyondsky_wishes'),
      pool.query('SELECT id, author AS name, wish_text AS text, created_at AS at FROM beyondsky_wishes WHERE id < ? ORDER BY id DESC LIMIT ?', [before, limit])
    ]);
    return { total: Number(counts[0].total), wishes: rows };
  }
  async function close() { if (pool) await pool.end(); pool = null; initialized = null; }
  async function recordSignIn({ username, displayName, device, kind, at }) {
    await init();
    await pool.execute('INSERT INTO beyondsky_sign_ins (username, display_name, device, kind, created_at) VALUES (?, ?, ?, ?, ?)',
      [username, displayName, device, kind, at]);
  }
  async function signInStats(from, to, dayOffset, dayLength) {
    await init();
    const window = 'FROM beyondsky_sign_ins WHERE created_at BETWEEN ? AND ?';
    const [[daily], [counts], [latest]] = await Promise.all([
      pool.query(`SELECT (created_at + ?) DIV ? AS dayIndex, device, COUNT(*) AS count ${window} GROUP BY dayIndex, device`,
        [dayOffset, dayLength, from, to]),
      pool.execute(`SELECT COUNT(DISTINCT username) AS total ${window}`, [from, to]),
      pool.execute(`SELECT username, display_name AS displayName, device, kind, created_at AS at ${window} ORDER BY created_at DESC, id DESC LIMIT 100`, [from, to])
    ]);
    return { daily, unique: Number(counts[0].total), latest: latest.map(row => ({ ...row, at: Number(row.at) })) };
  }
  async function stats() { await init(); const [rows] = await pool.query('SELECT (SELECT COUNT(*) FROM beyondsky_accounts) AS accounts, (SELECT COUNT(*) FROM beyondsky_characters) AS characters'); return rows[0]; }
  return { init, findById, findByUsername, saveUser, saveRoom, listWishes, addWish, recordSignIn, signInStats, close, stats };
}
