import {test} from 'node:test';
import assert from 'node:assert/strict';
import {seasonAt} from '../public/seasons.js';
import {daylightAt} from '../public/daylight.js';
import {createApp} from '../server.mjs';
import {once} from 'node:events';

test('four seasons follow Beijing six-hour boundaries, including midnight and year change',()=>{
  for(const[iso,id]of[['2026-11-24T00:00:00+08:00','spring'],['2026-11-24T05:59:59+08:00','spring'],['2026-11-24T06:00:00+08:00','summer'],['2026-11-24T12:00:00+08:00','autumn'],['2026-11-24T18:00:00+08:00','winter'],['2026-12-31T23:59:59+08:00','winter'],['2027-01-01T00:00:00+08:00','spring']]){const now=Date.parse(iso),s=seasonAt(now);assert.equal(s.id,id);assert.ok(s.nextChangeAt>now);assert.ok(s.nextChangeAt-now<=6*3600000);assert.equal(s.timezone,'Asia/Shanghai');}
});

test('each Beijing season starts three two-hour phases on exact boundaries', () => {
  const dayStart = Date.parse('2026-12-31T00:00:00+08:00');
  const hour = 3_600_000;
  const phaseIds = ['morning', 'noon', 'evening'];
  const seasonIds = ['spring', 'summer', 'autumn', 'winter'];
  const format = value => String(value).padStart(2, '0') + ':00';
  for (let slot = 0; slot < 12; slot++) {
    const startHour = slot * 2;
    const now = dayStart + startHour * hour;
    const current = seasonAt(now);
    assert.equal(seasonAt(now - 1).nextPhaseAt, now);
    assert.equal(current.id, seasonIds[Math.floor(slot / 3)]);
    assert.equal(current.phase.id, phaseIds[slot % 3]);
    assert.equal(current.phase.range, format(startHour) + '–' + format(startHour + 2));
    assert.equal(current.nextPhaseAt, now + 2 * hour);
    assert.equal(current.nextPhaseAt === current.nextChangeAt, slot % 3 === 2);
  }
  const nextDay = seasonAt(dayStart + 24 * hour);
  assert.equal(nextDay.phase.id, 'morning');
  assert.equal(nextDay.phase.range, '00:00–02:00');
});

test('morning mist follows the continuous solar clock independently of season subdivisions', () => {
  const time = hour => Date.parse(`2026-11-28T${hour}:00+08:00`);
  assert.equal(seasonAt(time('12:00')).phase.id, 'morning');
  assert.equal(daylightAt(time('12:00')).morningMist, 0);
  assert.equal(daylightAt(time('00:45')).morningMist, 0);
  assert.equal(daylightAt(time('06:00')).morningMist, 1);
  assert.ok(daylightAt(time('07:15')).morningMist > 0 && daylightAt(time('07:15')).morningMist < 1);
  assert.equal(daylightAt(time('08:00')).morningMist, 0);
});

test('world clock endpoint uses server time and is available before entering a room',async()=>{
  const server=createApp();server.listen(0,'127.0.0.1');await once(server,'listening');try{const r=await fetch(`http://127.0.0.1:${server.address().port}/api/world`),data=await r.json();assert.equal(r.status,200);assert.ok(Math.abs(data.serverTime-Date.now())<5000);assert.deepEqual(data,seasonAt(data.serverTime));}finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
});
