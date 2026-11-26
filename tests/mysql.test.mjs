import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import mysql from 'mysql2/promise';
import { createMysqlRepository, mysqlConfig, loadLocalEnv } from '../database.mjs';

test('MySQL persists accounts, Unicode characters, settings and room updates transactionally', { skip: process.env.RUN_MYSQL_TESTS !== '1' }, async () => {
  loadLocalEnv(); const config = mysqlConfig(), repository = createMysqlRepository(config), id = randomUUID();
  const user = { id, username: 'dbtest_' + randomBytes(6).toString('hex'), displayName: '山间测试', salt: randomBytes(16).toString('hex'), hash: randomBytes(64).toString('hex'), activeCharacterId: null, createdAt: Date.now(), settings: { sound: true, quality: 'low', bio: '竹风与月色' }, characters: [] };
  let connection, reloaded;
  try {
    await repository.init(); await repository.saveUser(user);
    const role = { id: randomUUID(), name: '小青竹', avatar: { hair: '#393446', outfit: '#709d99', skin: '#f7d6bd', style: 'bob', accessory: 'flower' }, lastRoom: '听雨一庭', createdAt: Date.now() };
    user.characters.push(role); user.activeCharacterId = role.id; await repository.saveUser(user);
    await repository.saveRoom(user, role, '云间二庭');
    reloaded = createMysqlRepository(config);
    const persisted = await reloaded.findById(id); assert.equal(persisted.displayName, '山间测试'); assert.equal(persisted.settings.bio, '竹风与月色'); assert.equal(persisted.characters[0].lastRoom, '云间二庭'); assert.deepEqual(persisted.characters[0].avatar, role.avatar); assert.equal(persisted.hash, user.hash);
    assert.equal((await repository.findByUsername(user.username)).id, id);
    await assert.rejects(repository.saveUser({ ...user, id: randomUUID(), characters: [], activeCharacterId: null }), e => e.status === 409);
    assert.equal((await repository.findById(id)).displayName, '山间测试');
  } finally {
    // Only delete records created by this test's random UUID and test-prefixed username.
    connection = await mysql.createConnection(config);
    const [rows] = await connection.execute('SELECT username FROM beyondsky_accounts WHERE id=?', [id]);
    if (rows[0]?.username === user.username && user.username.startsWith('dbtest_')) {
      await connection.beginTransaction();
      try { await connection.execute('DELETE FROM beyondsky_settings WHERE account_id=?', [id]); await connection.execute('DELETE FROM beyondsky_characters WHERE account_id=?', [id]); await connection.execute('DELETE FROM beyondsky_accounts WHERE id=? AND username=?', [id,user.username]); await connection.commit(); } catch(error) { await connection.rollback(); throw error; }
    }
    await connection.end(); await reloaded?.close(); await repository.close();
  }
});
