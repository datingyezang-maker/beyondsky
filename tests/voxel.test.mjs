import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createCharacter, createLandscape, pixelTexture } from '../public/voxel-scene.js';
import { toWorld, toNetwork, walkable, findPath, nearestWalkable, canMoveStraight, advanceRoute, WALK_SPEED } from '../public/navigation.js';
import { BREAK_STEPS, COURTYARD_BENCHES, ENTRANCE_LAMPS, HOME_FENCES, MAILBOXES, MOOD_RAIL, LANDMARKS, WORLD, mainGroundHeight } from '../public/world-layout.js';
import { seasonById } from '../public/seasons.js';
import { buildBreakLandscape } from '../public/break-landscape.js';
import { BREAK_HALL } from '../public/break-hall.js';
import { CHIBI_MOUTH, poseCharacter } from '../public/chibi-character.js';
import { createSceneryVisibility, addOccludedAvatarSilhouette } from '../public/world-visibility.js';
import { createInkPass } from '../public/ink-pass.js';

test('movement covers the same distance at different frame rates, including a route turn', () => {
  function walk(frameCount) {
    const position = { x: 0, z: 0 };
    const path = [{ x: 1, z: 0 }, { x: 1, z: 2 }, { x: 10, z: 2 }];
    for (let frame = 0; frame < frameCount; frame++) advanceRoute(position, path, WALK_SPEED / frameCount);
    return position;
  }
  for (const frames of [12, 30, 60]) {
    const position = walk(frames);
    assert.ok(Math.abs(position.x - 6) < .000001);
    assert.equal(position.z, 2);
  }
});

test('break hall checkerboard tiles sit above the exposed grout slab', () => {
  const { root } = buildBreakLandscape();
  root.updateMatrixWorld(true);
  const slab = root.getObjectByName('break-floor-slab');
  const tiles = root.getObjectByName('break-floor-tiles');
  const ray = new THREE.Raycaster(new THREE.Vector3(-15, 10, 29), new THREE.Vector3(0, -1, 0));
  const tileHit = ray.intersectObject(tiles)[0];
  const slabHit = ray.intersectObject(slab)[0];
  assert.ok(Math.abs(tileHit.point.y) < 1e-6, 'the tile surface stays at walking height');
  assert.ok(tileHit.point.y - slabHit.point.y >= .04, 'the slab cannot compete with the tiles in the depth buffer');
  assert.equal(tiles.geometry.index.count, 6, 'each tile needs only two triangles');
});

test('voxel landscape uses instanced geometry, softly filtered textures and interactive landmarks', () => {
  const world = createLandscape(seasonById('summer'));
  const instances = world.root.children.filter(n => n.isInstancedMesh);
  const visibleMeshes = [];
  world.root.traverseVisible(node => { if (node.isMesh) visibleMeshes.push(node); });
  assert.ok(visibleMeshes.length <= 36, 'hillside tiles, river and summer scenery need a bounded number of batches');
  assert.ok(visibleMeshes.filter(mesh => mesh.castShadow).length <= 12, 'the market scenery and bridge rails fit the shadow budget');
  for (const cloud of world.clouds) {
    assert.ok(cloud.renderOrder < 0, 'clouds draw before the playable scenery');
    assert.equal(cloud.material.transparent, false, 'clouds belong to the opaque render queue');
    assert.equal(cloud.material.depthTest, false);
    assert.equal(cloud.material.depthWrite, false, 'clouds cannot mask scenery in the depth buffer');
  }
  const triangles = visibleMeshes.filter(mesh => !world.clouds.includes(mesh)).reduce((total, mesh) => total + mesh.geometry.index.count / 3 * (mesh.count ?? 1), 0);
  assert.ok(triangles < 61_000, 'terrain, market trees and layered foothills fit the main-world triangle budget');
  assert.ok(instances.reduce((n, m) => n + m.count, 0) > 750);
  const fullRidgeChunks = world.activeChunks();
  world.updateChunks({ intersectsBox: bounds => bounds.max.z < 0 });
  assert.ok(world.activeChunks() > 0 && world.activeChunks() < fullRidgeChunks);
  world.updateChunks({ intersectsBox: () => true });
  assert.equal(world.activeChunks(), fullRidgeChunks);
  assert.equal(world.ground.length, 5);
  assert.ok(world.ground.slice(0, 4).every(mesh => mesh.material === world.materials.grassSurface));
  assert.ok(world.root.getObjectByName('mountain-river'));
  const fall = world.root.getObjectByName('mountain-waterfall');
  fall.geometry.computeBoundingBox();
  const { min, max } = fall.geometry.boundingBox;
  assert.ok(max.z - min.z > 3, 'the falling water curves out into the pool');
  assert.ok(Math.abs(min.y + .3) < .04, 'the falling water reaches river level');
  assert.ok(world.root.getObjectByName('waterfall-rock'));
  assert.deepEqual(world.landmarks.map(l => l.type).sort(), ['break','calm','home','letter','library','listen','mood','release','wish']);
  for (const m of instances) {
    if (m.material.map) assert.equal(m.material.map.magFilter, THREE.LinearFilter);
    assert.ok(m.boundingSphere.radius > 0);
  }
  const a = pixelTexture(['#709d99', '#a4b87a'], 42), b = pixelTexture(['#709d99', '#a4b87a'], 42);
  assert.deepEqual(a.image.data, b.image.data); assert.ok(a.image.data.some(v => v > 0 && v < 255));
});
test('avatar options preserve jointed limbs, scaled facial features, outfit drape and accessories', () => {
  for (const style of ['short', 'bob', 'long']) for (const accessory of ['none', 'glasses', 'flower']) {
    const avatar = createCharacter({ style, accessory, outfit: '#709d99' }); assert.equal(avatar.userData.arms.length, 2); assert.equal(avatar.userData.legs.length, 2);
    let batches = 0;
    avatar.traverseVisible(node => { if (node.isInstancedMesh) batches++; });
    assert.ok(batches >= 8 && batches <= 12);
    const head = avatar.userData.head;
    assert.ok(head.children.some(mesh => mesh.geometry.type === 'SphereGeometry'));
    assert.ok(head.scale.x < .7);
    assert.ok(avatar.userData.legs.every(leg => leg.children.some(mesh => mesh.isSkinnedMesh)));
    avatar.traverse(n => { if (n.isMesh) assert.ok([...n.geometry.attributes.position.array].every(Number.isFinite)); });
  }
});

test('robe skinning bends the hem at the knee while keeping the waist attached', () => {
  const avatar = createCharacter();
  const hem = avatar.userData.legs[0].getObjectByName('skinned-robe-panel');
  const points = hem.geometry.getAttribute('position');
  let lower = 0, upper = 0;
  for (let i = 1; i < points.count; i++) {
    if (points.getY(i) < points.getY(lower)) lower = i;
    if (points.getY(i) > points.getY(upper)) upper = i;
  }
  avatar.updateMatrixWorld(true);
  const before = hem.getVertexPosition(lower, new THREE.Vector3());
  const waist = hem.getVertexPosition(upper, new THREE.Vector3());
  poseCharacter(avatar, 'idle', true, Math.PI / 6);
  avatar.updateMatrixWorld(true);
  assert.ok(hem.getVertexPosition(lower, new THREE.Vector3()).distanceTo(before) > .08);
  assert.ok(hem.getVertexPosition(upper, new THREE.Vector3()).distanceTo(waist) < 1e-6);
  poseCharacter(avatar, 'sit', false, 0);
  assert.ok(avatar.userData.knees[0].rotation.x > 0);
  const show = addOccludedAvatarSilhouette(avatar);
  show(true);
  const outline = hem.parent.children.find(child => child.isSkinnedMesh && child !== hem);
  assert.equal(outline.skeleton, hem.skeleton);
  assert.equal(outline.visible, true);
});

test('greeting swings along the front axis and coffee follows one hand only while drinking', () => {
  const avatar = createCharacter();
  const [otherArm, gestureArm] = avatar.userData.arms;
  const { coffeeCup } = avatar.userData;
  assert.equal(coffeeCup.parent, gestureArm);
  assert.equal(coffeeCup.visible, false);

  const hand = new THREE.Vector3(0, -.49, 0);
  poseCharacter(avatar, 'wave', false, Math.PI / 14);
  const first = gestureArm.localToWorld(hand.clone());
  poseCharacter(avatar, 'wave', false, 3 * Math.PI / 14);
  const second = gestureArm.localToWorld(hand.clone());
  assert.ok(Math.abs(first.x - second.x) < 1e-6);
  assert.ok(Math.abs(first.z - second.z) > .15);

  poseCharacter(avatar, 'tea', false, Math.PI / 1.5);
  assert.equal(coffeeCup.visible, true);
  assert.equal(otherArm.rotation.x, 0);
  const holdingHeight = coffeeCup.getWorldPosition(new THREE.Vector3()).y;
  poseCharacter(avatar, 'tea', false, 0);
  assert.ok(coffeeCup.getWorldPosition(new THREE.Vector3()).y > holdingHeight + .24);
  const rim = coffeeCup.localToWorld(new THREE.Vector3(0, .25, 0));
  const mouth = avatar.userData.head.localToWorld(new THREE.Vector3(CHIBI_MOUTH.x, CHIBI_MOUTH.y, CHIBI_MOUTH.z));
  assert.ok(Math.abs(rim.y - mouth.y) < .07 && rim.z > mouth.z, 'the cup reaches the mouth from the front');
  poseCharacter(avatar, 'idle', true, 1);
  assert.equal(coffeeCup.visible, false);
  poseCharacter(avatar, 'idle', false, 1);
  assert.equal(gestureArm.rotation.z, 0);
});
test('multiplayer coordinates round trip and paths avoid water and buildings', () => {
  for (const [x, y] of [[12, 53], [50, 70], [88, 86]]) { const p = toWorld(x, y), q = toNetwork(p.x, p.z); assert.ok(Math.abs(q.x - x) < .0001); assert.ok(Math.abs(q.y - y) < .0001); }
  assert.equal(walkable(-30, 23), false); assert.equal(walkable(35, -1), false);
  assert.ok(canMoveStraight({ x: .4, z: .2 }, { x: 2, z: 0 }));
  assert.equal(canMoveStraight({ x: -40, z: 23 }, { x: -20, z: 23 }), false);
  assert.equal(canMoveStraight({ x: 35, z: -8 }, { x: 35, z: 7 }), false);
  assert.equal(canMoveStraight({ x: 48, z: 0 }, { x: 49, z: 0 }), false);
  const target = nearestWalkable({ x: -30, z: 23 }); assert.equal(walkable(target.x, target.z), true);
  const path = findPath({ x: -40, z: 23 }, { x: -20, z: 23 }); assert.ok(path.length > 20);
  for (let i = 0; i < path.length; i++) { assert.ok(walkable(path[i].x, path[i].z)); if (i) assert.equal(Math.abs(path[i].x - path[i-1].x) + Math.abs(path[i].z - path[i-1].z), WORLD.grid); }
  assert.ok(WORLD.halfWidth*2>=96&&WORLD.halfDepth*2>=72);
  for(const landmark of LANDMARKS){const route=findPath({x:0,z:0},landmark.entrance);assert.ok(route.length>0,landmark.name+' must be reachable');assert.deepEqual(route.at(-1),landmark.entrance);}
});

test('main courtyard routes avoid the break hall gate posts and nearby props', () => {
  const { x, z, entrance, postOffset } = BREAK_HALL;
  for (const post of [-1, 1].map(side => ({ x: x + side * postOffset, z }))) {
    assert.equal(walkable(post.x, post.z), false);
    const from = { x: post.x + .12, z: z + 2.4 };
    const to = { x: Math.round(post.x), z: z - 3 };
    assert.equal(canMoveStraight(from, to), false);
    const route = findPath(from, to);
    assert.deepEqual(route.at(-1), to);
    assert.ok(route.every((point, index) => canMoveStraight(index ? route[index - 1] : from, point)));
  }
  assert.ok(canMoveStraight({ x, z: z - 3 }, entrance), 'the arch remains open');
  assert.equal(mainGroundHeight({ x: BREAK_STEPS.x, z: BREAK_STEPS.z }), BREAK_STEPS.top);
  assert.equal(mainGroundHeight(entrance), 0);
  assert.ok([...COURTYARD_BENCHES, ...ENTRANCE_LAMPS, ...HOME_FENCES, ...MAILBOXES, MOOD_RAIL].every(prop => !walkable(prop.x, prop.z)));
});

test('main world camera detection preserves every break hall roof and post transform', () => {
  const { root, occluders, materials } = createLandscape(seasonById('summer'));
  root.updateMatrixWorld(true);
  const { x, z } = BREAK_HALL;
  const building = [];
  const matrix = new THREE.Matrix4();
  const center = new THREE.Vector3();
  for (const mesh of occluders) {
    if (![materials.slate, materials.lacquer, materials.wall].includes(mesh.material)) continue;
    for (let index = 0; index < mesh.count; index++) {
      mesh.getMatrixAt(index, matrix);
      center.setFromMatrixPosition(matrix);
      if (Math.abs(center.x - x) < 2 && Math.abs(center.z - z) < .001) building.push({ mesh, index, original: matrix.clone() });
    }
  }
  assert.equal(building.length, 7);
  const avatar = createCharacter();
  avatar.scale.setScalar(1.4);
  avatar.position.y = BREAK_STEPS.top + .04;
  const headTop = new THREE.Box3().setFromObject(avatar).max.y;
  const box = new THREE.Box3();
  for (const { mesh, original } of building.filter(part => part.mesh.material !== materials.wall)) {
    mesh.geometry.computeBoundingBox();
    box.copy(mesh.geometry.boundingBox).applyMatrix4(original);
    assert.ok(box.min.y > headTop);
  }
  const visibility = createSceneryVisibility(occluders);
  const target = new THREE.Vector3(x, 0, z - 3);
  assert.equal(visibility.isObscured(new THREE.Vector3(x, 8, z + 4), target), true);
  assert.equal(visibility.isObscured(new THREE.Vector3(x, 8, z + 7), new THREE.Vector3(x, 0, z + 4)), false);
  const insideRoof = new THREE.Vector3(x, 4.36, z);
  visibility.keepCameraOutside(insideRoof, target);
  assert.ok(insideRoof.distanceTo(new THREE.Vector3(x, 4.36, z)) > .15);
  for (const { mesh, index, original } of building) {
    mesh.getMatrixAt(index, matrix);
    assert.ok(matrix.equals(original));
  }
});

test('the obscured outline uses occluded depth and a depth-stencil ink target', () => {
  const model = createCharacter();
  const show = addOccludedAvatarSilhouette(model);
  const outline = model.children.find(child => child.isInstancedMesh && child.material.depthFunc === THREE.GreaterDepth);
  assert.equal(outline.visible, false);
  show(true);
  assert.equal(outline.visible, true);
  assert.equal(outline.material.depthWrite, false);
  assert.equal(outline.material.stencilFunc, THREE.NotEqualStencilFunc);
  let renderTarget;
  const renderer = {
    extensions: { has: () => false },
    debug: { onShaderError: null },
    setRenderTarget(target) { if (target) renderTarget = target; },
    render() {}
  };
  const ink = createInkPass(renderer, true);
  assert.equal(ink.render(model, new THREE.PerspectiveCamera()), true);
  assert.equal(renderTarget.stencilBuffer, true);
  assert.equal(renderTarget.depthTexture.format, THREE.DepthStencilFormat);
  ink.dispose();
});

test('a failed ink shader releases the screen for direct drawing', () => {
  const world = new THREE.Scene();
  const calls = [];
  const originalHandler = () => calls.push('reported');
  const renderer = {
    extensions: { has: () => false },
    debug: { onShaderError: originalHandler },
    setRenderTarget(target) { calls.push(target ? 'offscreen' : 'screen'); },
    render(scene) {
      if (scene === world) calls.push('world');
      else this.debug.onShaderError();
    }
  };
  const ink = createInkPass(renderer, true);
  const camera = new THREE.PerspectiveCamera();
  assert.equal(ink.render(world, camera), false);
  assert.deepEqual(calls, ['offscreen', 'world', 'screen', 'reported']);
  assert.equal(renderer.debug.onShaderError, originalHandler);
  assert.equal(ink.render(world, camera), false);
  assert.equal(calls.length, 4);
  ink.dispose();
});

test('seasons replace terrain and vegetation textures and toggle snow and lotus geometry without rebuilding the map',()=>{
  const world=createLandscape(seasonById('spring')),count=world.root.children.length;
  const grass=world.materials.grassSurface.map.image.data.slice(), leaves=world.materials.leaf.map.image.data.slice();
  world.setSeason(seasonById('summer'));assert.ok(world.summerPlants.every(p=>p.visible));assert.ok(world.snowCaps.every(p=>!p.visible));assert.notDeepEqual(world.materials.grassSurface.map.image.data,grass);
  world.setSeason(seasonById('autumn'));assert.notDeepEqual(world.materials.leaf.map.image.data,leaves);
  world.setSeason(seasonById('winter'));assert.ok(world.snowCaps.every(p=>p.visible));assert.ok(world.summerPlants.every(p=>!p.visible));assert.equal(world.water[0].material.opacity,.95);assert.equal(world.root.children.length,count);
});
