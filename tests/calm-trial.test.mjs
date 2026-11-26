import { BREAK_HOST_SEAT, BREAK_SEATS } from '../public/break-hall.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import { createApp } from '../server.mjs';
import { findPath, toNetwork, toWorld } from '../public/navigation.js';
import { CALM_TRIAL, WORLD_CALM_HALL, calmSeats } from '../public/calm-trial.js';

test('two guests walk from the gate, reserve separate seats and release them in a private trial room', async () => {
  const server = createApp();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  async function post(path, body, token) {
    const response = await fetch(base + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: JSON.stringify(body)
    });
    return { status: response.status, data: await response.json() };
  }
  const join = (room = '两人试玩测试') => post('/api/join', { trial:'calm', room });
  const action = (token, args) => post('/api/action', args, token);
  let reader;
  try {
    const first = await join();
    const second = await join();
    assert.equal(first.status, 200);
    assert.equal(second.data.people.length, 2);
    const a = first.data.token, b = second.data.token;
    assert.ok(Math.abs(toWorld(first.data.self.x, first.data.self.y).z - CALM_TRIAL.spawn.z) < .00001);
    assert.equal((await join()).status, 409);
    const other = await join('另一个试玩房间');
    assert.equal(other.data.people.length, 1);
    assert.equal((await post('/api/join', {room:'两人试玩测试'})).status, 401);
    assert.equal((await action(a, { type:'seat', seatId:'west' })).status, 400);
    await wait(75);
    assert.equal((await action(a, { type:'move', ...toNetwork(20, 0) })).status, 400);
    await wait(75);
    for (const token of [a,b]) assert.equal((await action(token, { type:'move', ...toNetwork(CALM_TRIAL.approach.x, CALM_TRIAL.approach.z) })).status, 200);
    await wait(75);
    assert.equal((await action(a, {type:'seat',seatId:'west'})).status, 200);
    assert.equal((await action(b, {type:'seat',seatId:'west'})).status, 409);
    await wait(75);
    assert.equal((await action(b, {type:'seat',seatId:'east'})).status, 200);
    const response = await fetch(base + '/api/events?token=' + b);
    reader = response.body.getReader();
    const decoder = new TextDecoder();
    let snapshot = '';
    while (!snapshot.includes('\n\n')) snapshot += decoder.decode((await reader.read()).value);
    const state = JSON.parse(snapshot.split('\n').find(line => line.startsWith('data: ')).slice(6));
    assert.deepEqual(state.people.map(person => person.seatId).sort(), ['east','west']);
    assert.ok(state.people.every(person => person.action === 'sit' && Number.isFinite(person.seatedAt)));
    await post('/api/leave', {}, a);
    await wait(75);
    assert.equal((await action(b, {type:'seat',seatId:'west'})).status, 200);
    await post('/api/leave', {}, other.data.token);
  } finally {
    await reader?.cancel();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});

test('main world visitors can walk into the hall and share its seats in their existing room', async () => {
  const server = createApp({ allowGuests: true });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  async function post(path, body, token) {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    const response = await fetch(base + path, { method: 'POST', headers, body: JSON.stringify(body) });
    return { status: response.status, data: await response.json() };
  }
  const room = 'main-hall-test';
  const action = (token, body) => post('/api/action', body, token);
  const enter = { type: 'move', ...toNetwork(WORLD_CALM_HALL.entrance.x, WORLD_CALM_HALL.entrance.z) };
  const left = { type: 'seat', seatId: 'west' };
  const right = { type: 'seat', seatId: 'east' };
  try {
    const first = await post('/api/join', { name: 'First', room });
    const second = await post('/api/join', { name: 'Second', room });
    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    const a = first.data.token, b = second.data.token;
    assert.equal((await action(a, left)).status, 400);
    await wait(75);
    for (const token of [a,b]) assert.equal((await action(token, enter)).status, 200);
    await wait(75);
    assert.equal((await action(a, left)).status, 200);
    assert.equal((await action(b, left)).status, 409);
    await wait(75);
    assert.equal((await action(b, right)).status, 200);
    const snapshot = await post('/api/join', { room });
    for (const seat of calmSeats(false)) {
      const occupant = snapshot.data.people.find(person => person.seatId === seat.id);
      assert.ok(occupant.seatedAt);
      assert.equal(occupant.action, 'sit');
      assert.deepEqual(findPath(WORLD_CALM_HALL.entrance, seat).at(-1), { x: seat.x, z: seat.z });
      assert.deepEqual({ x: occupant.x, y: occupant.y }, toNetwork(seat.x, seat.z));
    }
    assert.equal((await action(a, { type: 'emote', action: 'idle' })).status, 200);
    await wait(75);
    assert.equal((await action(b, left)).status, 200);
    for (const token of [a, b, snapshot.data.token]) await post('/api/leave', {}, token);
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});

test('break hall has an isolated map with shared seats that free on standing', async () => {
  const server = createApp({ allowGuests: true });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const post = (path, data, token) => fetch(base + path, {
    method: 'POST',
    headers: token ? { Authorization: 'Bearer ' + token } : {},
    body: JSON.stringify(data)
  });
  const room = 'break-hall-test';
  try {
    const a = await (await post('/api/join', { room, venue: 'break' })).json();
    const b = await (await post('/api/join', { room, venue: 'break' })).json();
    const seat = { type: 'seat', seatId: BREAK_SEATS[0].id };
    const outside = await (await post('/api/join', { room })).json();
    assert.equal(BREAK_SEATS.length, 72);
    assert.equal(outside.people.length, 1);
    assert.equal(b.people.length, 2);
    assert.equal((await post('/api/action', { type: 'move', ...toNetwork(13, 34) }, b.token)).status, 200);
    assert.equal((await post('/api/action', seat, outside.token)).status, 400);
    assert.equal((await post('/api/action', { type: 'move', ...toNetwork(20, 0) }, a.token)).status, 400);
    await wait(75);
    assert.equal((await post('/api/action', seat, a.token)).status, 200);
    assert.equal((await post('/api/action', seat, b.token)).status, 409);
    const snapshot = await (await post('/api/join', { room, venue: 'break' })).json();
    const occupant = snapshot.people.find(person => person.id === a.self.id);
    assert.equal(occupant.seatId, seat.seatId);
    assert.ok(occupant.seatedAt);
    await wait(75);
    assert.equal((await post('/api/action', { type: 'emote', action: 'idle' }, a.token)).status, 200);
    assert.equal((await post('/api/action', seat, b.token)).status, 200);
    await wait(75);
    assert.equal((await post('/api/action', { type: 'seat', seatId: BREAK_HOST_SEAT.id }, a.token)).status, 409);
    await wait(75);
    assert.equal((await post('/api/action', { type: 'move', ...toNetwork(0, BREAK_HOST_SEAT.z) }, a.token)).status, 200);
    await wait(75);
    const hello = await post('/api/action', { type: 'resident', id: 'hall-host' }, a.token);
    assert.equal(hello.status, 200);
    const greeting = await hello.json();
    assert.equal(greeting.name, '冬梨');
    assert.equal(greeting.state, '坐着听歌');
    assert.match(greeting.line, /你好/);
    for (const player of [a, b, snapshot, outside]) await post('/api/leave', {}, player.token);
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});
