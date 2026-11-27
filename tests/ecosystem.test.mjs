import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import * as THREE from '../public/vendor/three.module.js';
import { createEcosystem } from '../public/ecosystem.js';
import { residents, residentStateAt } from '../public/ecology-config.js';
import { terrainHeight, mainGroundHeight, LANDMARKS, STREET_PROPS, WORLD } from '../public/world-layout.js';
import { BRIDGES, BRIDGE_RAIL_OFFSET, RIVER_Y, bridgeHeight, isTrail, riverX } from '../public/mountain-terrain.js';
import { canMoveStraight, findPath, nearestWalkable, toNetwork, walkable } from '../public/navigation.js';
import { seasonAt, seasonById } from '../public/seasons.js';
import { buildLargeLandscape } from '../public/large-landscape.js';
import { createApp } from '../server.mjs';

test('terrain, pickable surfaces and navigation agree at the lake and stone bridges', () => {
  const world = buildLargeLandscape();
  world.root.updateMatrixWorld(true);
  assert.ok(terrainHeight(47, -35) > 6);
  const pond = world.root.getObjectByName('release-pond-water');
  const poolRay = (x, z) => new THREE.Raycaster(new THREE.Vector3(x, 20, z), new THREE.Vector3(0, -1, 0))
    .intersectObject(pond)[0]?.point;
  assert.ok(Math.abs(poolRay(-30, 23).y + .14) < 1e-5);
  assert.equal(poolRay(-39, 31), undefined, 'the pool no longer fills the rectangular corners');
  assert.ok(terrainHeight(-30, 32.2) > poolRay(-30, 32.2).y, 'the visible shore is cut by raised terrain');
  const deck = world.root.getObjectByName('arched-stone-bridges');
  const materialShader = { uniforms: {}, fragmentShader: '#include <common>\n#include <map_fragment>' };
  world.materials.grassSurface.onBeforeCompile(materialShader);
  assert.equal(deck.material.map, materialShader.uniforms.roadMap.value);
  const uv = deck.geometry.getAttribute('uv');
  const xyz = deck.geometry.getAttribute('position');
  assert.ok(Math.abs(uv.getX(0) - (xyz.getX(0) + WORLD.islandWidth) * .36) < 1e-5);
  assert.ok(Math.abs(uv.getY(0) - (xyz.getZ(0) + WORLD.islandDepth) * .36) < 1e-5);
  const skirt = world.root.getObjectByName('island-bedrock');
  const edge = new THREE.Raycaster(new THREE.Vector3(-63, -2.5, 0), new THREE.Vector3(1, 0, 0));
  assert.ok(edge.intersectObject(skirt).length > 0, 'the west wall is visible from outside the island');
  const points = skirt.geometry.getAttribute('position');
  let westSeam = false;
  for (let i = 0; i < points.count; i++) {
    if (points.getX(i) === -58 && points.getZ(i) === 0) {
      westSeam = Math.abs(points.getY(i) - terrainHeight(-58, 0)) < 1e-5;
    }
  }
  assert.ok(westSeam, 'the rocky wall meets the original walking surface');
  assert.equal(walkable(riverX(-6), -6), false);
  assert.equal(walkable(-30, 23), false);
  const rails = world.root.getObjectByName('bridge-stone-railings');
  for (const z of BRIDGES) {
    const x = riverX(z);
    for (const side of [-1, 1]) {
      const railZ = z + side * BRIDGE_RAIL_OFFSET;
      assert.equal(walkable(x, railZ), false);
      const summit = new THREE.Raycaster(new THREE.Vector3(x, 20, railZ), new THREE.Vector3(0, -1, 0));
      const approach = new THREE.Raycaster(new THREE.Vector3(x + 6.6, 20, railZ), new THREE.Vector3(0, -1, 0));
      for (const [px, ray] of [[x, summit], [x + 6.6, approach]]) {
        const base = Math.max(bridgeHeight(px, z) ?? .22, terrainHeight(px, railZ));
        const hit = ray.intersectObject(rails)[0].point.y;
        assert.ok(Math.abs(hit - base - .8175) < .01, 'the rail cap maintains clearance above the bridge and bank');
      }
    }
    const passage = new THREE.Raycaster(new THREE.Vector3(x, 20, z), new THREE.Vector3(0, -1, 0));
    assert.equal(passage.intersectObject(rails).length, 0);
    const hit = new THREE.Raycaster(new THREE.Vector3(x, 30, z), new THREE.Vector3(0, -1, 0))
      .intersectObjects(world.ground)[0].point;
    assert.ok(Math.abs(hit.y - mainGroundHeight({ x, z })) < .025);
    assert.equal(walkable(x, z), true);
    for (const side of [-1, 1]) assert.ok(isTrail(x + side * 6.8, z), "road meets each bridge approach");
  }
  const origin = nearestWalkable({ x: -22, z: -6 });
  const goal = nearestWalkable({ x: -7, z: -6 });
  assert.equal(canMoveStraight(origin, goal), false);
  const path = findPath(origin, goal);
  assert.ok(path.length > 1);
  assert.deepEqual(path.at(-1), goal);
  assert.ok(path.every((point, index) => canMoveStraight(path[index - 1] ?? origin, point)));
  for (const { entrance } of LANDMARKS) assert.ok(walkable(entrance.x, entrance.z));
});

test('the river reflection mirrors the orthographic camera and restores renderer state', () => {
  const world = buildLargeLandscape();
  const river = world.root.getObjectByName('mountain-river');
  const waterfall = world.root.getObjectByName('mountain-waterfall');
  const scene = new THREE.Scene();
  scene.add(world.root);
  scene.updateMatrixWorld(true);
  const source = new THREE.OrthographicCamera(-20, 20, 15, -15, .1, 180);
  source.position.set(0, 18, 15);
  source.lookAt(riverX(-16), 0, -16);
  source.updateMatrixWorld();
  const clippingPlanes = [];
  let captures = 0, currentTarget = null, disposed = false;
  const renderer = {
    shadowMap: { needsUpdate: true }, clippingPlanes,
    getRenderTarget: () => currentTarget,
    setRenderTarget: target => { currentTarget = target; },
    render(input, mirror) {
      captures++;
      assert.equal(input, scene);
      assert.equal(mirror.position.y, 2 * RIVER_Y - source.position.y);
      assert.equal(river.visible, false);
      assert.equal(waterfall.visible, false);
      assert.ok(this.clippingPlanes[0].distanceToPoint(new THREE.Vector3(0, RIVER_Y - 1, 0)) < 0);
      assert.equal(this.shadowMap.needsUpdate, false);
      currentTarget.addEventListener('dispose', () => { disposed = true; });
    },
  };
  world.renderReflection(renderer, scene, source, 0, true);
  world.renderReflection(renderer, scene, source, 40, true);
  world.renderReflection(renderer, scene, source, 200, false);
  assert.equal(captures, 1);
  assert.equal(currentTarget, null);
  assert.equal(renderer.clippingPlanes, clippingPlanes);
  assert.equal(renderer.shadowMap.needsUpdate, true);
  assert.equal(river.visible, true);
  assert.equal(waterfall.visible, true);
  river.material.dispose();
  assert.equal(disposed, true);
});

test('market models occupy the existing street obstacles and change tree detail', () => {
  const world = buildLargeLandscape(seasonById('autumn'));
  world.root.updateMatrixWorld(true);
  for (const prop of STREET_PROPS) {
    assert.equal(walkable(prop.x, prop.z), false);
    const ray = new THREE.Raycaster(new THREE.Vector3(prop.x, 30, prop.z), new THREE.Vector3(0, -1, 0));
    assert.ok(ray.intersectObject(world.root, true).some(({ point }) => point.y > terrainHeight(prop.x, prop.z) + 1));
  }
  const cloth = world.root.getObjectByName('market-stall-awning');
  const [awning, baskets] = cloth.geometry.groups;
  const { position } = cloth.geometry.attributes;
  function heightRange({start, count}) {
    const heights = Array.from({length:count}, (_, i) => position.getY(cloth.geometry.index.getX(start + i)));
    return [Math.min(...heights), Math.max(...heights)];
  }
  const [hem, ridge] = heightRange(awning);
  const [, fruitTop] = heightRange(baskets);
  assert.ok(ridge - hem > .5, 'the fabric has a pitched ridge and hanging valance');
  assert.ok(fruitTop < hem, 'the baskets are below the awning');
  assert.ok(cloth.castShadow);
  const tiles = world.materials.eaves.map.image;
  const roofLine = (tiles.width * 120) * 4;
  assert.notDeepEqual(tiles.data.slice(roofLine, roofLine + 64), tiles.data.slice(roofLine + 64, roofLine + 128));
  const leaves = world.root.getObjectByName('ginkgo-leaves');
  const blossoms = world.root.getObjectByName('market-peach-blossoms');
  const meadow = world.root.getObjectByName('market-meadow');
  assert.ok(meadow.count > 70);
  assert.equal(world.materials.grassSurface.map.image.width, 128);
  const originalMeadowCount = meadow.count;
  const transform = new THREE.Matrix4(), tuft = new THREE.Vector3();
  for (let i = 0; i < meadow.count; i++) {
    meadow.getMatrixAt(i, transform);
    tuft.setFromMatrixPosition(transform);
    assert.equal(walkable(tuft.x, tuft.z), true);
    assert.ok(Math.abs(tuft.y + .018 - terrainHeight(tuft.x, tuft.z)) < .001);
  }
  assert.equal(blossoms.visible, false);
  const count = leaves.count;
  world.updateDetail(new THREE.Vector3(100, 30, 100), 'high');
  assert.ok(leaves.count < count);
  assert.ok(meadow.count < originalMeadowCount);
  world.setSeason(seasonById('winter'));
  assert.equal(leaves.visible, false);
  assert.equal(meadow.visible, false);
  world.setSeason(seasonById('spring'));
  assert.equal(leaves.visible, true);
  assert.equal(blossoms.visible, true);
});

test('all scenes have running ecology and shared resident timelines', () => {
  const time = Date.parse('2026-11-26T04:00:00Z');
  const camera = new THREE.PerspectiveCamera(55, 1.5, .1, 150);
  camera.position.set(22, 22, 38);
  camera.lookAt(0, 1, -2);
  camera.updateMatrixWorld(true);
  for (const [scene, people] of Object.entries(residents)) {
    const system = createEcosystem(scene);
    assert.ok(people.length > 0);
    const poses = people.map(resident => residentStateAt(scene, resident, time, seasonAt(time)));
    assert.deepEqual(poses, people.map(resident => residentStateAt(scene, resident, time, seasonAt(time))));
    for (const resident of people) for (let offset = 0; offset < 120_000; offset += 2000) {
      const at = time + offset;
      const position = residentStateAt(scene, resident, at, seasonAt(at));
      assert.ok(Number.isFinite(position.x) && Number.isFinite(position.z));
      if (scene === 'world') assert.equal(walkable(position.x, position.z), true);
    }
    let visible = 0;
    for (let frame = 0; frame < 90; frame++) {
      const at = time + frame * 34;
      const metrics = system.update(frame * .034, .034, at, seasonAt(at), camera, { x: 0, z: 0 }, 'high', true, true);
      visible += metrics?.visible ?? 0;
    }
    if (scene !== 'break') assert.ok(visible > 0);
  }
  const reader = residents.world.find(resident => resident.id === 'reader');
  const midnight = Date.parse('2026-11-26T00:45:00+08:00');
  const morning = Date.parse('2026-11-26T09:45:00+08:00');
  assert.equal(residentStateAt('world', reader, midnight, seasonAt(midnight)).state, '睡觉');
  const work = residentStateAt('world', reader, morning, { rain: true });
  assert.equal(work.state, '休息避雨');
  assert.ok(Math.hypot(work.x - reader.work.x, work.z - reader.work.z) < 2);
});

test('break hall host stays seated while turning toward a greeting and waving', () => {
  const ecosystem = createEcosystem('break');
  const model = ecosystem.root.children.find(child => child.userData.resident?.id === 'hall-host');
  const { seat } = model.userData.resident;
  const camera = new THREE.PerspectiveCamera(55, 1.5, .1, 100);
  camera.position.set(12, 10, 15);
  camera.lookAt(seat.x, 1, seat.z);
  camera.updateMatrixWorld(true);
  const player = { x: 0, z: seat.z };
  const now = Date.parse('2026-11-26T04:00:00Z');
  ecosystem.update(0, .04, now, seasonAt(now), camera, player, 'high', true, true);
  const direction = new THREE.Vector3(seat.x, model.position.y + 1.5, seat.z).sub(camera.position).normalize();
  const picked = ecosystem.pick(new THREE.Ray(camera.position, direction));
  assert.equal(picked.id, 'hall-host');
  ecosystem.interact(picked, 0, 'greet');
  ecosystem.update(.05, .05, now + 50, seasonAt(now + 50), camera, player, 'high', true, true);
  assert.equal(model.position.x, seat.x);
  assert.equal(model.position.z, seat.z);
  assert.equal(model.userData.legs[0].rotation.x, -Math.PI / 2);
  assert.ok(model.userData.arms[1].rotation.x < -.5);
  assert.notEqual(model.userData.head.rotation.y, 0);
});

test('market fox and rabbit use the shared rig and keep their resident identities', () => {
  const system = createEcosystem('world');
  const people = Object.fromEntries(system.root.children
    .filter(child => child.userData.resident)
    .map(child => [child.userData.resident.id, child]));
  for (const [id, species] of [['tea-host', 'fox'], ['fruit-seller', 'rabbit']]) {
    const resident = people[id];
    assert.equal(resident.userData.resident.species, species);
    assert.equal(resident.userData.head.name, species + '-resident-head');
    assert.equal(resident.userData.tail.name, species + '-resident-tail');
    assert.ok(resident.userData.legs.every(leg => leg.getObjectByName('skinned-robe-panel')));
  }
  assert.equal(people['paper-seller'].userData.tail, undefined);
});

test('main-world original residents retain their schedules and release their independent rigs', async () => {
  const figures = [];
  const system = createEcosystem('world', async species => {
    const model = new THREE.Group();
    const figure = { species, model, clips: [], disposed: false,
      update(clip) { this.clips.push(clip); }, dispose() { this.disposed = true; } };
    figures.push(figure);
    return figure;
  });
  const camera = new THREE.OrthographicCamera(-17, 17, 13, -13, .1, 100);
  camera.position.set(-5, 25, 11);
  camera.lookAt(-29, 3, -18);
  camera.updateMatrixWorld(true);
  const now = Date.parse('2026-11-28T12:00:00+08:00');
  const update = t => system.update(t, .05, now, seasonById('spring'), camera, {x:-29,z:-16}, 'high', true, false);
  const first = update(0);
  assert.equal(first.originalResidents.length, 0);
  await Promise.resolve();
  const active = update(.05);
  for (const [id, selected] of [['tea-host','raccoon'], ['paper-seller','hedgehog'], ['fruit-seller','hedgehog']]) {
    assert.ok(active.originalResidents.includes(id));
    const figure = figures.find(candidate => candidate.model.parent?.userData.resident.id === id);
    assert.equal(figure.species, selected);
    assert.ok(figure.clips.length >= 2);
    assert.ok(figure.model.parent.children.every(child => child === figure.model || !child.visible));
  }
  system.dispose();
  assert.ok(figures.every(figure => figure.disposed && !figure.model.parent));
});

test('land animals render articulated models and follow nearby players', () => {
  const system = createEcosystem('world');
  const camera = new THREE.OrthographicCamera(-8, 8, 6, -6, .1, 60);
  camera.position.set(-21, 10, -5);
  camera.lookAt(-28, 1, -15);
  camera.updateMatrixWorld(true);
  const time = Date.parse('2026-11-26T04:00:00Z');
  const debug = { disabled: new Set() };
  const environment = seasonAt(time);
  const step = t => system.update(t, .064, time + t * 1000, environment, camera,
    { x: -26.65, z: -12.35 }, 'high', false, true, debug);
  assert.ok(step(.1).typeCounts.cat > 0);
  const models = system.root.getObjectByName('land-animals');
  assert.equal(models.geometry.type, 'SphereGeometry');
  assert.ok(models.count >= 12);
  const first = models.instanceMatrix.array.slice(0, models.count * 16);
  step(.21);
  const after = models.instanceMatrix.array;
  assert.ok(Math.hypot(after[12] - first[12], after[14] - first[14]) > .02);
});

test('butterflies animate their wing instances and fireflies glow only at night', () => {
  const system = createEcosystem('wish');
  const camera = new THREE.OrthographicCamera(-16, 16, 12, -12, .1, 80);
  camera.position.set(11, 13, 12);
  camera.lookAt(4, 1, -5);
  camera.updateMatrixWorld(true);
  const time = Date.parse('2026-11-26T04:00:00Z');
  const debug = { density: 3, disabled: new Set() };
  const step = (t, night) => system.update(t, .064, time + t * 1000,
    { ...seasonAt(time), rain: false, snow: false, solar: { night } }, camera, null, 'high', false, true, debug);
  const models = system.root.getObjectByName('insect-models');
  const glimmers = system.root.getObjectByName('firefly-lights');
  assert.ok(step(.1, false).typeCounts.butterfly > 0);
  assert.equal(glimmers.count, 0);
  const first = models.instanceMatrix.array.slice(0, models.count * 16);
  step(.2, false);
  assert.notDeepEqual(models.instanceMatrix.array.slice(0, models.count * 16), first);
  assert.ok(step(.4, true).typeCounts.firefly > 0);
  assert.ok(glimmers.count > 0 && glimmers.material.emissiveIntensity > 0);
});

test('birds render mirrored wing geometry and update their flight transforms', () => {
  const system = createEcosystem('world');
  const camera = new THREE.OrthographicCamera(-22, 22, 16, -16, .1, 100);
  camera.position.set(-18, 22, 42);
  camera.lookAt(-30, 8, 23);
  camera.updateMatrixWorld(true);
  const time = Date.parse('2026-11-26T04:00:00Z');
  const environment = { ...seasonAt(time), rain: false, snow: false, solar: { night: false } };
  const step = t => system.update(t, .064, time + t * 1000, environment, camera, null, 'high', false, true);
  step(.1);
  const left = system.root.getObjectByName('bird-left-wings');
  const right = system.root.getObjectByName('bird-right-wings');
  assert.ok(left.count > 0);
  assert.equal(left.count, right.count);
  assert.equal(system.root.getObjectByName('bird-bodies').count, left.count * 6);
  left.geometry.computeBoundingBox();
  right.geometry.computeBoundingBox();
  assert.equal(left.geometry.boundingBox.min.x, -right.geometry.boundingBox.max.x);
  const initial = left.instanceMatrix.array.slice(0, left.count * 16);
  step(.21);
  assert.notDeepEqual(left.instanceMatrix.array.slice(0, left.count * 16), initial);
});

test('pond wildlife batches rounded models and updates their swimming transforms', () => {
  const system = createEcosystem('world');
  const camera = new THREE.OrthographicCamera(-15, 15, 12, -12, .1, 100);
  camera.position.set(-21, 18, 40);
  camera.lookAt(-30, 0, 23);
  camera.updateMatrixWorld(true);
  const time = Date.parse('2026-11-26T04:00:00Z');
  const season = seasonAt(time);
  const debug = { disabled: new Set() };
  const step = t => system.update(t, .064, time + t * 1000, season, camera, null, 'high', false, true, debug);
  const frame = step(.1);
  assert.ok(frame.typeCounts.duck > 0 && frame.typeCounts.koi > 0);
  const batch = system.root.getObjectByName('pond-wildlife');
  assert.equal(batch.geometry.type, 'SphereGeometry');
  assert.ok(batch.count > frame.typeCounts.duck + frame.typeCounts.koi);
  const before = batch.instanceMatrix.array.slice(0, batch.count * 16);
  system.feed(-28, 23, .14);
  step(.21);
  assert.notDeepEqual(batch.instanceMatrix.array.slice(0, batch.count * 16), before);
});

test('a pond feed is validated at the shore and delivered to other players', async () => {
  const server = createApp({ allowGuests: true });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const endpoint = `http://127.0.0.1:${server.address().port}`;
  const post = (url, body, token) => fetch(endpoint + url, {
    method: 'POST', headers: token ? { Authorization: 'Bearer ' + token } : {},
    body: JSON.stringify(body)
  });
  try {
    const a = await (await post('/api/join', { name: 'A' })).json();
    const b = await (await post('/api/join', { name: 'B' })).json();
    const shore = await post('/api/action', { type: 'move', ...toNetwork(-30, 13) }, a.token);
    assert.equal(shore.status, 200);
    const headers = { Authorization: 'Bearer ' + b.token };
    const before = await (await fetch(endpoint + '/api/poll', { headers })).json();
    await new Promise(resolve => setTimeout(resolve, 90));
    assert.equal((await post('/api/action', { type: 'pond-feed', x: -29, z: 23 }, a.token)).status, 200);
    const after = await (await fetch(endpoint + '/api/poll?after=' + before.cursor, { headers })).json();
    assert.ok(after.events.some(event => event.type === 'pond-feed' && event.data.x === -29));
    assert.equal((await post('/api/action', { type: 'pond-feed', x: 0, z: 0 }, b.token)).status, 400);
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});
