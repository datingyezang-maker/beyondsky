import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { createApp } from '../server.mjs';

test('accounts persist; roles belong to users; sessions, settings and password rotation work', async () => {
  const testRoot = path.resolve('.test-data'); await mkdir(testRoot, { recursive: true }); const dataDir = await mkdtemp(path.join(testRoot, 'auth-'));
  let server, base;
  async function start() { server = createApp({ dataDir }); server.listen(0, '127.0.0.1'); await once(server, 'listening'); base = 'http://127.0.0.1:' + server.address().port; }
  async function call(url, data, cookie = '', extra = {}) { const r = await fetch(base + url, { method: data === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie, ...extra }, body: data === undefined ? undefined : JSON.stringify(data) }); return { status: r.status, body: await r.json(), cookie: r.headers.get('set-cookie')?.split(';')[0] }; }
  try {
    await start(); assert.equal((await call('/api/join', {})).status, 401);
    const alice = await call('/api/register', { username: 'alice_test', password: 'a-valid-test-password' }); assert.equal(alice.status, 200); assert.ok(alice.cookie); assert.equal(alice.body.user.hash, undefined);
    assert.equal((await call('/api/register', { username: 'alice_test', password: 'another-password' })).status, 409);
    assert.equal((await call('/api/join', {}, alice.cookie)).status, 409);
    const bob = await call('/api/register', { username: 'bob_test', password: 'b-valid-test-password' });
    const role = await call('/api/characters', { name: 'Alice', avatar: { outfit: '#709d99' } }, alice.cookie); assert.equal(role.status, 200); const roleId = role.body.character.id;
    assert.equal(role.body.character.avatar.species, 'human');
    assert.equal((await call('/api/characters/' + roleId, { name: 'Stolen' }, bob.cookie)).status, 404);
    const edited = await call('/api/characters/' + roleId, { avatar: { species: 'fox', outfit: '#709d99' } }, alice.cookie);
    assert.equal(edited.body.character.avatar.species, 'fox');
    const official = await call('/api/characters/' + roleId, { avatar: { species: 'raccoon', outfit: '#709d99' } }, alice.cookie);
    assert.equal(official.body.character.avatar.species, 'raccoon');
    assert.equal((await call('/api/join', { characterId: roleId }, bob.cookie)).status, 409);
    const joined = await call('/api/join', { name: 'Spoofed', avatar: { outfit: '#ff0000' } }, alice.cookie); assert.equal(joined.body.self.name, 'Alice'); assert.equal(joined.body.self.avatar.outfit, '#709d99');
    assert.equal(joined.body.self.avatar.species, 'raccoon');
    const bobRole = await call('/api/characters', { name: 'Bob', avatar: { species: ['rabbit'] } }, bob.cookie);
    assert.equal(bobRole.body.character.avatar.species, 'human');
    const hedgehog = await call('/api/characters/' + bobRole.body.character.id, { avatar: { species: 'hedgehog' } }, bob.cookie);
    assert.equal(hedgehog.body.character.avatar.species, 'hedgehog');
    const bobJoined = await call('/api/join', {}, bob.cookie);
    assert.equal(bobJoined.body.self.avatar.species, 'hedgehog');
    assert.equal(bobJoined.body.people.find(person => person.name === 'Alice').avatar.species, 'raccoon');
    await call('/api/leave', {}, bob.cookie, { Authorization: 'Bearer ' + bobJoined.body.token });
    assert.equal((await call('/api/action', { type: 'emote', action: 'wave' }, bob.cookie, { Authorization: 'Bearer ' + joined.body.token })).status, 401);
    await call('/api/leave', {}, alice.cookie, { Authorization: 'Bearer ' + joined.body.token });
    const settings = await call('/api/settings', { displayName: 'Traveler', quality: 'low', sound: true, bio: 'Hello mountains' }, alice.cookie); assert.equal(settings.body.user.settings.quality, 'low'); assert.equal(settings.body.user.displayName, 'Traveler');
    assert.equal((await call('/api/settings', {}, alice.cookie, { Origin: 'https://other.example' })).status, 403);
    const anotherSession = await call('/api/login', { username: 'alice_test', password: 'a-valid-test-password' });
    const changed = await call('/api/password', { currentPassword: 'a-valid-test-password', password: 'new-strong-password' }, alice.cookie); assert.equal(changed.status, 200);
    assert.equal((await call('/api/account', undefined, anotherSession.cookie)).status, 401);
    assert.equal((await call('/api/login', { username: 'alice_test', password: 'a-valid-test-password' })).status, 401);
    assert.equal((await call('/api/account', undefined, changed.cookie)).status, 200);
    await call('/api/characters', { name: 'Two' }, changed.cookie); await call('/api/characters', { name: 'Three' }, changed.cookie); assert.equal((await call('/api/characters', { name: 'Four' }, changed.cookie)).status, 400);
    const disk = await readFile(path.join(dataDir, 'accounts.json'), 'utf8'); assert.ok(!disk.includes('a-valid-test-password')); assert.ok(!disk.includes('new-strong-password')); assert.ok(disk.includes('salt'));
    server.closeAllConnections(); await new Promise(r => server.close(r)); await start();
    assert.equal((await call('/api/account', undefined, changed.cookie)).status, 401);
    const rejoined = await call('/api/login', { username: 'alice_test', password: 'new-strong-password' }); assert.equal(rejoined.status, 200); assert.equal(rejoined.body.user.characters.length, 3); assert.equal(rejoined.body.user.settings.quality, 'low');
    assert.equal(rejoined.body.user.characters.find(role => role.id === roleId).avatar.species, 'raccoon');
    await call('/api/logout', {}, rejoined.cookie); assert.equal((await call('/api/account', undefined, rejoined.cookie)).status, 401);
    const portal = await fetch(base + '/characters'); assert.equal(portal.status, 200); assert.match(await portal.text(), /portal.js/);
    const game = await fetch(base + '/play.html'); assert.equal(game.status, 200); assert.match(await game.text(), /game.css/);
  } finally { if (server?.listening) { server.closeAllConnections(); await new Promise(r => server.close(r)); } assert.ok(path.resolve(dataDir).startsWith(testRoot + path.sep)); await rm(dataDir, { recursive: true, force: true }); }
});
