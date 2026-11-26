import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { accountStore } from '../accounts.mjs';
import { createActivityStore, deviceType } from '../activity.mjs';
import { createApp } from '../server.mjs';

test('sign-in history uses Beijing dates and can be read after restarting the store', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'beyond-activity-'));
  try {
    const store = createActivityStore(directory);
    const at = Date.parse('2026-11-25T16:00:00Z');
    await store.record({ username: 'wzhong', displayName: '山客', kind: 'login', device: 'mobile', at: at - 1 });
    await store.record({ username: 'wzhong', displayName: '山客', kind: 'login', device: 'desktop', at });
    const report = await createActivityStore(directory).report(2, at);
    assert.equal(report.unique, 1);
    assert.deepEqual(report.trend, [
      { date: '2026-11-25', mobile: 1, desktop: 0, unknown: 0 },
      { date: '2026-11-26', mobile: 0, desktop: 1, unknown: 0 }
    ]);
    assert.equal(report.latest[0].device, 'desktop');
    assert.equal(deviceType({ 'user-agent': 'Apple iPad', 'sec-ch-ua-mobile': '?0' }), 'mobile');
    assert.equal(deviceType({ 'sec-ch-ua-mobile': '?1' }), 'mobile');
    assert.equal(deviceType({}), 'unknown');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('only the configured admin can see login devices and confirmed online players', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'beyond-admin-'));
  const password = 'testing-only-password';
  await accountStore(directory).register('wzhong', password);
  const server = createApp({ dataDir: directory, adminUsername: 'wzhong' });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const send = (route, body, headers = {}) => fetch(base + route, {
    headers, ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) })
  });
  const cookie = res => res.headers.get('set-cookie').split(';')[0];
  try {
    assert.equal((await send('/admin')).status, 200);
    assert.equal((await send('/api/admin/activity')).status, 401);
    assert.equal((await send('/api/register', { username: 'WZHONG', password })).status, 409);
    const regular = await send('/api/register', { username: 'player', password }, { 'sec-ch-ua-mobile': '?1' });
    const player = { Cookie: cookie(regular), 'sec-ch-ua-mobile': '?1' };
    const denied = await send('/api/admin/activity', undefined, { ...player, 'x-admin-username': 'wzhong' });
    assert.equal(denied.status, 403);
    const authenticated = await send('/api/login', { username: 'wzhong', password }, { 'user-agent': 'Windows NT' });
    const admin = { Cookie: cookie(authenticated) };
    assert.equal((await authenticated.json()).user.isAdmin, true);
    assert.equal((await send('/api/login', { username: 'player', password: 'wrong-password' })).status, 401);

    await send('/api/characters', { name: '远山' }, player);
    const joined = await (await send('/api/join', {}, player)).json();
    assert.equal(joined.self.activity, undefined);
    const report = async () => {
      const response = await send('/api/admin/activity?days=1', undefined, admin);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      return response.json();
    };
    assert.equal((await report()).online.length, 0);
    const auth = { ...player, Authorization: 'Bearer ' + joined.token };
    assert.equal((await send('/api/poll', undefined, auth)).status, 200);
    const active = await report();
    assert.equal(active.online[0].username, 'player');
    assert.equal(active.online[0].name, '远山');
    assert.equal(active.onlineDevices.mobile, 1);
    assert.deepEqual(active.totals, { mobile: 1, desktop: 1, unknown: 0 });
    assert.equal(active.unique, 2);
    assert.deepEqual(active.latest.map(row => row.kind).sort(), ['login', 'register']);
    assert.ok(active.latest.every(row => row.password === undefined && row.token === undefined));
    assert.equal((await send('/api/leave', {}, auth)).status, 200);
    assert.equal((await report()).online.length, 0);
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    await rm(directory, { recursive: true, force: true });
  }
});
