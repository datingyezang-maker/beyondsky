import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createApp } from '../server.mjs';
import { buildWishLandscape } from '../public/wish-landscape.js';
import { findWishPath, wishLineClear } from '../public/wish-grove.js';
import { toNetwork } from '../public/navigation.js';

test('wish grove routes around the tree and draws one ornament per saved wish', () => {
  const start = { x: 0, z: 3 }, target = { x: 0, z: -16 };
  const route = findWishPath(start, target);
  assert.ok(route.length > 1);
  assert.deepEqual(route.at(-1), target);
  assert.ok(route.every((point, index) => wishLineClear(index ? route[index - 1] : start, point)));
  const grove = buildWishLandscape();
  grove.setWishCount(2);
  assert.equal(grove.root.getObjectByName('wish-ornaments').count, 6);
  grove.setWishCount(43);
  assert.equal(grove.root.getObjectByName('wish-ornaments').count, 129);
  const detailed = grove.root.getObjectByName('wish-ornaments');
  const reduced = grove.root.getObjectByName('distant-wish-tags');
  grove.updateDetail(detailed.position.clone().set(0, 50, 50), 'high');
  assert.equal(detailed.visible, false);
  assert.equal(reduced.visible, true);
  assert.equal(reduced.count, 43);
  grove.updateDetail(detailed.position.clone(), 'high');
  assert.equal(detailed.visible, true);
  assert.equal(reduced.visible, false);
});

test('the single public grove shares wishes and preserves them across server restarts', async () => {
  const dataDir = await mkdtemp(path.join(tmpdir(), 'beyondsky-wishes-'));
  let server, origin;
  async function start() {
    server = createApp({ dataDir, allowGuests: true });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    origin = 'http://127.0.0.1:' + server.address().port;
  }
  async function stop() {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
  const request = (route, data, token) => fetch(origin + route, {
    method: data === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: data === undefined ? undefined : JSON.stringify(data)
  });
  const join = async (room, name, venue = 'wish') => (await request('/api/join', { room, name, venue })).json();
  try {
    await start();
    const a = await join('wish-test-a', '小青');
    const b = await join('wish-test-b', '小白');
    const world = await join('wish-test-a', '小木', 'world');
    assert.ok(a.self.wishGrove);
    assert.equal(b.people.length, 2);
    assert.equal(world.people.length, 1);
    assert.equal((await request('/api/wishes', { text: '不能从主世界写入' }, world.token)).status, 403);
    assert.equal((await request('/api/action', { type: 'move', ...toNetwork(0, -7) }, a.token)).status, 400);
    const initial = await (await request('/api/poll', undefined, b.token)).json();
    assert.equal((await request('/api/wishes', { text: '  ' }, a.token)).status, 400);
    assert.equal((await request('/api/wishes', { text: '愿山间常有好消息。' }, a.token)).status, 201);
    const update = await (await request('/api/poll?after=' + initial.cursor, undefined, b.token)).json();
    assert.ok(update.events.some(event => event.type === 'wishes'));
    assert.equal((await request('/api/wishes', { text: '愿心里常有风。' }, b.token)).status, 201);
    const list = await (await request('/api/wishes', undefined, b.token)).json();
    assert.equal(list.total, 2);
    assert.deepEqual(list.wishes.map(wish => wish.name), ['小白', '小青']);
    const older = await (await request('/api/wishes?before=' + list.wishes[0].id, undefined, b.token)).json();
    assert.deepEqual(older.wishes.map(wish => wish.name), ['小青']);
    for (const person of [a,b,world]) await request('/api/leave', {}, person.token);
    await stop();
    await start();
    const visitor = await join('wish-test-reload', '小山');
    assert.deepEqual(await (await request('/api/wishes', undefined, visitor.token)).json(), list);
    await request('/api/leave', {}, visitor.token);
  } finally {
    if (server?.listening) await stop();
    await rm(dataDir, { recursive: true, force: true });
  }
});

test('the wish tree changes season on the same 3D canopy and keeps the ornaments', () => {
  const grove = buildWishLandscape({ id: 'spring' });
  const canopy = grove.root.getObjectByName('wish-canopy');
  const initialColors = canopy.instanceColor.array.slice();
  const fullCount = canopy.count;
  grove.updateDetail(canopy.position.clone().set(0, 50, 50), 'high');
  assert.equal(canopy.count, fullCount / 2);
  grove.updateDetail(canopy.position.clone(), 'high');
  assert.equal(canopy.count, fullCount);
  grove.setWishCount(3);
  grove.setSeason({ id: 'summer' });
  assert.notDeepEqual(canopy.instanceColor.array, initialColors);
  assert.equal(canopy.visible, true);
  grove.setSeason({ id: 'winter' });
  assert.equal(canopy.visible, false);
  assert.equal(grove.root.getObjectByName('wish-ornaments').count, 9);
  grove.setSeason({ id: 'spring' });
  assert.deepEqual(canopy.instanceColor.array, initialColors);
  assert.equal(canopy.visible, true);
});
