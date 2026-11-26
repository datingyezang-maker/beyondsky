import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { rm, utimes, writeFile } from 'node:fs/promises';
import { createApp } from '../server.mjs';
import { toNetwork } from '../public/navigation.js';
import { PUBLIC_SPACES } from '../public/world-spaces.js';

test('legacy room names share main-world movement and chat while separate venues stay isolated', async () => {
  const server = createApp({ allowGuests: true }); server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = async (route, data, token) => { const r = await fetch(base + route, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(data) }); return { status: r.status, data: await r.json() }; };
  let reader;
  try {
    const home = await fetch(base); assert.equal(home.status, 200); assert.match(await home.text(), /天外天/);
    const a = (await post('/api/join', { name: '小青', room: '测试庭院' })).data;
    const b = (await post('/api/join', { name: '小白', room: '另一庭院' })).data;
    const c = (await post('/api/join', { name: '小紫', room: '另一庭院', venue: 'wish' })).data;
    assert.equal(b.people.length, 2); assert.equal(c.people.length, 1);
    assert.equal(b.self.room, PUBLIC_SPACES.world);
    assert.ok(b.people.some(person => person.id === a.self.id));
    assert.equal(b.people[0].token, undefined);
    const stream = await fetch(base + '/api/events?token=' + b.token); reader = stream.body.getReader(); const decoder = new TextDecoder();
    const initial = decoder.decode((await reader.read()).value); assert.match(initial, /snapshot/); assert.match(initial, /小青/);
    const accepted = await post('/api/action', { type: 'move', x: 500, y: 1, moveId: 9 }, a.token);
    assert.equal(accepted.status, 200);
    assert.deepEqual(accepted.data.move, { x: 88, y: 53, moveId: 9 });
    const movement = decoder.decode((await reader.read()).value); assert.match(movement, /"x":88/); assert.match(movement, /"y":53/);
    assert.match(movement, /"moveId":9/);
    const beforeRepeat = await (await fetch(base + '/api/poll', { headers: { Authorization: `Bearer ${b.token}` } })).json();
    await new Promise(resolve => setTimeout(resolve, 90));
    const repeated = await post('/api/action', { type: 'move', x: 88, y: 53, moveId: 10 }, a.token);
    assert.deepEqual(repeated.data.move, { x: 88, y: 53, moveId: 10 });
    const afterRepeat = await (await fetch(base + '/api/poll?after=' + beforeRepeat.cursor, { headers: { Authorization: `Bearer ${b.token}` } })).json();
    assert.deepEqual(afterRepeat.events, []);
    for (const gesture of ['wave', 'tea']) {
      await new Promise(resolve => setTimeout(resolve, 90));
      assert.equal((await post('/api/action', { type: 'emote', action: gesture }, a.token)).status, 200);
      const event = decoder.decode((await reader.read()).value);
      assert.match(event, /event: person/);
      assert.ok(event.includes(`"action":"${gesture}"`));
    }
    await new Promise(r => setTimeout(r, 90));
    const text = '<img src=x onerror=alert(1)> 你好';
    assert.equal((await post('/api/action', { type: 'chat', text }, a.token)).status, 200);
    assert.match(decoder.decode((await reader.read()).value), /你好/);
    await new Promise(r => setTimeout(r, 90));
    assert.equal((await post('/api/action', { type: 'chat', text: 'spam' }, a.token)).status, 429);
    const reply = await post('/api/action', { type: 'chat', text: 'See you at the gate!' }, b.token);
    assert.equal(reply.status, 200);
    assert.match(decoder.decode((await reader.read()).value), /See you at the gate!/);
    const sameRoom = (await post('/api/join', { name: 'D', room: '任何旧房间' })).data;
    const otherRoom = (await post('/api/join', { name: 'E', venue: 'break' })).data;
    assert.deepEqual(sameRoom.messages.map(message => message.text), [text, 'See you at the gate!']);
    assert.deepEqual(otherRoom.messages, []);
    assert.match(decoder.decode((await reader.read()).value), /event: person/);

    assert.equal((await post('/api/action', { type: 'move', x: 50, y: 60 }, 'invalid')).status, 401);
    assert.equal((await post('/api/action', { type: 'move', x: 'oops', y: 60 }, c.token)).status, 400);
    await new Promise(r => setTimeout(r, 90));
    assert.equal((await post('/api/action', { type: 'move', ...toNetwork(-30,23) }, a.token)).status, 400);
    await post('/api/leave', {}, a.token);
    assert.match(decoder.decode((await reader.read()).value), /leave/);
    const privateStream = await fetch(base + '/api/events?token=' + sameRoom.token);
    const privateReader = privateStream.body.getReader();
    try {
      assert.match(decoder.decode((await privateReader.read()).value), /event: snapshot/);
      const whisper = { type: 'whisper', text: 'Meet by the pond' };
      assert.equal((await post('/api/action', { ...whisper, recipientId: c.self.id }, sameRoom.token)).status, 409);
      await new Promise(r => setTimeout(r, 90));
      assert.equal((await post('/api/action', { ...whisper, recipientId: b.self.id }, sameRoom.token)).status, 200);
      for (const participant of [reader, privateReader]) {
        const event = decoder.decode((await participant.read()).value);
        assert.match(event, /event: whisper/);
        assert.match(event, /Meet by the pond/);
      }
      const history = (await post('/api/join', { name: 'F', room: b.self.room })).data.messages;
      assert.deepEqual(history.map(message => message.text), [text, 'See you at the gate!']);
    } finally { await privateReader.cancel(); }
    await post('/api/leave', {}, c.token);
    await reader.cancel(); reader = null;
  } finally { await reader?.cancel(); server.closeAllConnections(); await new Promise(r => server.close(r)); }
});

test('one main world admits more than the old 20-player cap and validates avatars', async () => {
  const server = createApp({ allowGuests: true }); server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`; const tokens = [];
  try {
    for (let i = 0; i < 64; i++) {
      const response = await fetch(base + '/api/join', { method: 'POST', body: JSON.stringify({
        room: '旧房间 ' + i, avatar: { hair: '"><script>', style: 'invalid' }
      }) });
      assert.equal(response.status, 200);
      const data = await response.json();
      tokens.push(data.token);
      assert.equal(data.self.avatar.hair, '#393446');
      assert.equal(data.people.length, i + 1);
      assert.ok(data.people.every(person => person.room === PUBLIC_SPACES.world));
    }
    const poll = await fetch(base + '/api/poll', { headers: { Authorization: `Bearer ${tokens[0]}` } });
    assert.equal((await poll.json()).snapshot.people.length, 64);
  } finally { for (const token of tokens) await fetch(base + '/api/leave', { method: 'POST', headers: { Authorization: `Bearer ${token}` } }); server.closeAllConnections(); await new Promise(r => server.close(r)); }
});

test('HTTP polling receives room events, reconnects after SSE, and keeps whispers private', async () => {
  const server = createApp({ allowGuests: true });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const room = 'transport-poll-test';
  const tokens = [];
  let reader;
  const post = (route, data, token) => fetch(base + route, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(data)
  });
  const poll = async (token, after) => {
    const response = await fetch(base + '/api/poll' + (after === undefined ? '' : '?after=' + after), {
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(response.status, 200);
    return response.json();
  };
  const join = async name => {
    const response = await post('/api/join', { name, room });
    assert.equal(response.status, 200);
    const result = await response.json();
    tokens.push(result.token);
    return result;
  };
  try {
    const a = await join('Poll');
    const start = await poll(a.token);
    assert.deepEqual(start.snapshot.people.map(person => person.id), [a.self.id]);
    assert.deepEqual(start.events, []);
    assert.equal(start.snapshot.people[0].sync, undefined);
    assert.ok(Number.isSafeInteger(start.serverTime));
    assert.equal((await fetch(base + '/api/poll?token=' + a.token)).status, 401);
    assert.equal((await fetch(base + '/api/poll?after=invalid', { headers: { Authorization: `Bearer ${a.token}` } })).status, 400);

    const b = await join('SSE');
    const c = await join('Bystander');
    const other = await poll(c.token);
    const stream = await fetch(base + '/api/events?token=' + b.token);
    reader = stream.body.getReader();
    const first = new TextDecoder().decode((await reader.read()).value);
    assert.match(first, /event: snapshot/);
    assert.equal((await post('/api/action', { type: 'whisper', recipientId: a.self.id, text: 'private' }, b.token)).status, 200);
    const update = await poll(a.token, start.cursor);
    assert.deepEqual(update.events.map(event => event.type), ['person', 'person', 'whisper']);
    assert.deepEqual(update.events.slice(0, 2).map(event => event.data.id), [b.self.id, c.self.id]);
    assert.equal(update.events[2].data.text, 'private');
    assert.deepEqual((await poll(c.token, other.cursor)).events, []);
    assert.deepEqual((await poll(a.token, update.cursor)).events, []);

    await reader.cancel();
    reader = null;
    const resumed = await poll(b.token);
    assert.ok(resumed.snapshot.people.some(person => person.id === b.self.id));
    assert.deepEqual(resumed.snapshot.privateMessages.map(message => message.text), ['private']);
    const stale = await poll(a.token, update.cursor + 1000);
    assert.deepEqual(stale.snapshot.privateMessages.map(message => message.text), ['private']);
    assert.deepEqual(stale.events, []);
  } finally {
    await reader?.cancel();
    for (const token of tokens) await post('/api/leave', {}, token);
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});

test('waiting polls wake on movement, expire when idle, and close on leave', async () => {
  const server = createApp({ allowGuests: true });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  let headers;
  function observeRequest(path) {
    return new Promise(resolve => {
      const observe = request => {
        if (request.url !== path) return;
        server.off('request', observe);
        resolve();
      };
      server.on('request', observe);
    });
  }
  try {
    const joined = await fetch(base + '/api/join', { method: 'POST', body: JSON.stringify({ room: 'wait-room' }) });
    const { token } = await joined.json();
    headers = { Authorization: `Bearer ${token}` };
    const initial = await (await fetch(base + '/api/poll?wait=3500', { headers })).json();
    assert.ok(initial.snapshot);
    const pendingPath = `/api/poll?after=${initial.cursor}&wait=3500`;
    const observed = observeRequest(pendingPath);
    const pending = fetch(base + pendingPath, { headers, signal: AbortSignal.timeout(1600) });
    await observed;
    const action = await fetch(base + '/api/action', {
      method: 'POST', headers,
      body: JSON.stringify({ type: 'move', ...toNetwork(0, 0), moveId: 42 })
    });
    assert.equal(action.status, 200);
    const { events, cursor } = await (await pending).json();
    assert.equal(events[0].type, 'person');
    assert.equal(events[0].data.moveId, 42);

    const waitStart = Date.now();
    const idle = await (await fetch(base + `/api/poll?after=${cursor}&wait=100`, { headers })).json();
    assert.ok(Date.now() - waitStart >= 90);
    assert.deepEqual(idle.events, []);
    assert.equal(idle.cursor, cursor);

    const leavePath = `/api/poll?after=${cursor}&wait=3500`;
    const leaving = observeRequest(leavePath);
    const onLeave = fetch(base + leavePath, { headers, signal: AbortSignal.timeout(1600) });
    await leaving;
    assert.equal((await fetch(base + '/api/leave', { method: 'POST', headers })).status, 200);
    assert.equal((await onLeave).status, 401);
    headers = null;
  } finally {
    if (headers) await fetch(base + '/api/leave', { method: 'POST', headers });
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});

test('home and login preload the same cacheable landscape', async () => {
  const server = createApp();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const [home, login, settings, script, original] = await Promise.all(
      ['/', '/login', '/settings', '/portal.js', '/assets/mountain-gate-pixel.png'].map(path => fetch(base + path))
    );
    const preload = home.headers.get('link');
    assert.match(preload, /^<\/assets\/mountain-gate-pixel-v\d+\.jpg>; rel=preload; as=image/);
    assert.equal(login.headers.get('link'), preload);
    assert.equal(settings.headers.get('link'), null);
    const imagePath = preload.slice(1, preload.indexOf('>'));
    assert.ok((await script.text()).includes(`src="${imagePath}"`));
    const image = await fetch(base + imagePath, { method: 'HEAD' });
    assert.equal(image.status, 200);
    assert.equal(image.headers.get('content-type'), 'image/jpeg');
    assert.equal(image.headers.get('cache-control'), 'public, max-age=31536000, immutable');
    assert.ok(Number(image.headers.get('content-length')) < Number(original.headers.get('content-length')) / 4);
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});

test('large decoded static assets match originals and can be revalidated after gzip delivery', async () => {
  const server = createApp();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = `http://127.0.0.1:${server.address().port}/app.js`;
  try {
    const plain = await fetch(url, { headers: { 'Accept-Encoding': 'gzip;q=0, *;q=1' } });
    assert.equal(plain.headers.get('content-encoding'), null);
    const encoded = await fetch(url, { headers: { 'Accept-Encoding': 'gzip' } });
    assert.equal(encoded.headers.get('content-encoding'), 'gzip');
    assert.equal(encoded.headers.get('vary'), 'Accept-Encoding');
    assert.deepEqual(await encoded.text(), await plain.text());
    const etag = encoded.headers.get('etag');
    assert.ok(etag);
    const unchanged = await fetch(url, { headers: { 'Accept-Encoding': 'gzip', 'If-None-Match': etag } });
    assert.equal(unchanged.status, 304);
    assert.equal(unchanged.headers.get('vary'), 'Accept-Encoding');
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});

test('static asset validators and cached gzip are refreshed after a file changes', async () => {
  const server = createApp();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const name = `asset-cache-test-${randomUUID()}.js`;
  const filename = new URL('../public/' + name, import.meta.url);
  const url = `http://127.0.0.1:${server.address().port}/${name}`;
  const firstContent = `/*${'a'.repeat(17000)}*/`;
  const newContent = `/*${'b'.repeat(17000)}*/`;
  try {
    await writeFile(filename, firstContent, { flag: 'wx' });
    const first = await fetch(url, { headers: { 'Accept-Encoding': 'gzip' } });
    assert.equal(first.headers.get('content-encoding'), 'gzip');
    assert.equal(await first.text(), firstContent);
    const oldTag = first.headers.get('etag');
    assert.ok(oldTag);
    await writeFile(filename, newContent);
    const changedTime = new Date(Date.now() - 2000);
    await utimes(filename, changedTime, changedTime);

    const changed = await fetch(url, { headers: { 'Accept-Encoding': 'gzip', 'If-None-Match': oldTag } });
    assert.equal(changed.status, 200);
    assert.equal(changed.headers.get('content-encoding'), 'gzip');
    assert.notEqual(changed.headers.get('etag'), oldTag);
    assert.equal(await changed.text(), newContent);
  } finally {
    await rm(filename, { force: true });
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});
