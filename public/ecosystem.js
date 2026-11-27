import * as THREE from './vendor/three.module.js';
import { createBirdWing } from './bird-geometry.js';
import { drawLandAnimal } from './land-animal.js';
import { habitat, residents, residentModels, residentPath, residentStateAt } from './ecology-config.js';
import { createChibiCharacter, createChibiGeometry, poseCharacter } from './chibi-character.js';
import { mainGroundHeight } from './world-layout.js';
import { canMoveStraight, nearestWalkable, walkable } from './navigation.js';
import { wishLineClear, wishWalkable } from './wish-grove.js';

const species = {
  sparrow: ['bird', '#ad825e', '#493e36'], swallow: ['bird', '#303e56', '#d9dad3'],
  egret: ['bird', '#f5efe2', '#738e8f'], crow: ['bird', '#424154', '#272532'],
  butterfly: ['insect', '#d67a91', '#f8c98e'], bee: ['insect', '#ecc16a', '#5b4c3d'],
  dragonfly: ['insect', '#74b6aa', '#b6e3da'], firefly: ['insect', '#ffdb73', '#ffe9a4'],
  cat: ['land', '#e4ad7e', '#fff0d9'], dog: ['land', '#bb8766', '#4f4239'],
  rabbit: ['land', '#d5ced0', '#fcdece'], deer: ['land', '#a87754', '#e6c399'],
  squirrel: ['land', '#b86b48', '#ebc9ae'], frog: ['land', '#649b59', '#a9bf72'],
  koi: ['fish', '#e78764', '#fbd8a6'], minnow: ['fish', '#a8c1b6', '#638c8c'],
  goldfish: ['fish', '#efae57', '#f8d177'], duck: ['fish', '#c9ae80', '#487a6a']
};
const names = { cat: '猫咪', dog: '小狗', rabbit: '野兔', deer: '小鹿', squirrel: '松鼠', frog: '青蛙' };
const noise = seed => { const n = Math.sin(seed * 127.1) * 43758.5453; return n - Math.floor(n); };
const turnTo = (current, desired, blend) => current + Math.atan2(Math.sin(desired - current), Math.cos(desired - current)) * blend;


export function createEcosystem(sceneKey, loadResident) {
  const root = new THREE.Group();
  const roster = residents[sceneKey];
  const avatarGeometry = createChibiGeometry();
  const people = roster.map((resident, index) => {
    const model = createChibiCharacter({ outfit: ['#52877d','#a86351','#858dab'][index % 3], hair: '#493944', style: index % 2 ? 'long' : 'short', species: resident.species }, avatarGeometry);
    if (resident.seat) model.scale.setScalar(1.4);
    model.userData.resident = resident;
    root.add(model);
    return { resident, model, next: {}, initial: true, greetAt: -Infinity, phase: index * 1.71, poseElapsed: 0 };
  });
  let disposed = false;
  function mountResident(person, time) {
    const species = residentModels[person.resident.id];
    if (!loadResident || !species || person.loading || time < (person.retryAt ?? 0)) return;
    person.loading = true;
    void loadResident(species).then(figure => {
      if (disposed) { figure.dispose(); return; }
      person.figure = figure;
      for (const child of person.model.children) child.visible = false;
      person.model.add(figure.model);
      figure.update('Idle', 0);
    }).catch(error => {
      person.loading = false;
      person.retryAt = time + 12;
      if (!disposed) console.warn('OVERGROWN resident asset failed', error);
    });
  }
  const entities = habitat[sceneKey].flatMap(([type, count, cx, cz, radius]) => Array.from({ length: count }, (_, i) => {
    const ground = sceneKey === 'world' ? nearestWalkable({ x: cx, z: cz }) : { x: cx, z: cz };
    const aquatic = species[type][0] === 'fish';
    const start = aquatic ? { x: cx, z: cz } : ground;
    const y = aquatic ? -.2 : species[type][0] === 'bird' ? 9.5 : 0;
    return { type, index: i, cx, cz, radius, seed: i * 1.71 + cx * 2.41 + cz,
      x: start.x, y, z: start.z, target: start, home: start, next: 0, yaw: 0, scale: 0, state: 'idle' };
  }));
  function wildlifeBatch(geometry, material, capacity, name) {
    const mesh = new THREE.InstancedMesh(geometry, material, capacity);
    mesh.name = name;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0;
    mesh.frustumCulled = false;
    root.add(mesh);
    return mesh;
  }
  const swimmers = entities.filter(entity => species[entity.type][0] === 'fish').length;
  const birds = entities.filter(entity => species[entity.type][0] === 'bird').length;
  const landAnimals = entities.filter(entity => species[entity.type][0] === 'land').length;
  const insects = entities.filter(entity => species[entity.type][0] === 'insect').length;
  const fireflies = entities.filter(entity => entity.type === 'firefly').length;
  const roundedMaterial = swimmers || birds || landAnimals || insects ? new THREE.MeshLambertMaterial() : null;
  const roundedBody = roundedMaterial ? new THREE.SphereGeometry(.5, 8, 5) : null;
  const pondBatch = swimmers ? wildlifeBatch(roundedBody, roundedMaterial, swimmers * 12, 'pond-wildlife') : null;
  const birdBody = birds ? wildlifeBatch(roundedBody, roundedMaterial, birds * 7, 'bird-bodies') : null;
  const wings = birds ? [-1, 1].map(side => wildlifeBatch(createBirdWing(side), roundedMaterial, birds,
    side < 0 ? 'bird-left-wings' : 'bird-right-wings')) : [];
  const landBatch = landAnimals ? wildlifeBatch(roundedBody, roundedMaterial, landAnimals * 22, 'land-animals') : null;
  const insectBatch = insects ? wildlifeBatch(roundedBody, roundedMaterial, insects * 8, 'insect-models') : null;
  const glimmers = fireflies ? wildlifeBatch(roundedBody,
    new THREE.MeshLambertMaterial({ emissive: '#cdb544', emissiveIntensity: .8 }), fireflies, 'firefly-lights') : null;
  const wildlifeBatches = [pondBatch, birdBody, landBatch, insectBatch, glimmers, ...wings].filter(Boolean);
  const animated = new THREE.Object3D();
  const color = new THREE.Color();
  const projected = new THREE.Matrix4();
  const frustum = new THREE.Frustum();
  const sphere = new THREE.Sphere(new THREE.Vector3(), 2);
  const hit = new THREE.Vector3();
  const playerPoint = new THREE.Vector3();
  const ripples = new THREE.InstancedMesh(new THREE.RingGeometry(.8, 1, 12),
    new THREE.MeshBasicMaterial({ color: '#deead0', transparent: true, opacity: .34, side: THREE.DoubleSide, depthWrite: false }), 12);
  ripples.frustumCulled = false;
  ripples.count = 0;
  root.add(ripples);
  let nearby = [], feed = null, nextDraw = 0, last, overlays;
  const floor = (x, z) => sceneKey === 'world' ? mainGroundHeight({ x, z }) : 0;
  function showRanges(debug) {
    if (debug?.ranges && !overlays) {
      const positions = [];
      function line(a, b) {
        positions.push(a.x, floor(a.x, a.z) + .12, a.z, b.x, floor(b.x, b.z) + .12, b.z);
      }
      for (const resident of roster) {
        const path = residentPath(sceneKey, resident);
        for (let i = 1; i < path.length; i++) line(path[i - 1], path[i]);
      }
      for (const [, , x, z, radius] of habitat[sceneKey]) {
        const point = i => ({ x: x + Math.cos(i * Math.PI / 12) * radius, z: z + Math.sin(i * Math.PI / 12) * radius });
        for (let i = 0; i < 24; i++) line(point(i), point(i + 1));
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      overlays = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: '#ffd67f', depthTest: false, transparent: true, opacity: .75 }));
      overlays.renderOrder = 4;
      root.add(overlays);
    }
    if (overlays) overlays.visible = Boolean(debug?.ranges);
  }
  const canCross = (a, b) => sceneKey === 'world' ? canMoveStraight(a, b)
    : sceneKey === 'wish' ? wishWalkable(b.x, b.z) && wishLineClear(a, b) : true;
  function part(entity, tint, x, y, z, sx, sy, sz, wing = 0, tailYaw = 0, mesh, pitch = 0) {
    const a = entity.yaw, k = entity.scale;
    animated.position.set(entity.x + (x * Math.cos(a) + z * Math.sin(a)) * k,
      entity.y + y * k, entity.z + (z * Math.cos(a) - x * Math.sin(a)) * k);
    animated.rotation.set(pitch, a + tailYaw, wing, 'YXZ');
    animated.scale.set(sx * k, sy * k, sz * k);
    animated.updateMatrix();
    mesh.setMatrixAt(mesh.count, animated.matrix);
    mesh.setColorAt(mesh.count++, color.set(tint));
  }
  function land(entity, t, dt, near, environment, player) {
    if (t >= entity.next) {
      const chance = noise(entity.seed + Math.floor(t));
      const towards = player && near < 3.5 && (entity.type === 'cat' || entity.type === 'dog');
      const away = player && near < 2.8 && !towards;
      const angle = away ? Math.atan2(entity.z - player.z, entity.x - player.x) : chance * Math.PI * 2;
      const target = towards ? { x: player.x - 1.35, z: player.z - 1.15 }
        : environment.rain && entity.type === 'cat' ? entity.home
          : { x: entity.cx + Math.cos(angle) * entity.radius * .8, z: entity.cz + Math.sin(angle) * entity.radius * .8 };
      if (canCross(entity, target)) entity.target = target;
      entity.state = away ? 'escape' : towards ? 'follow' : chance < .24 ? 'sleep' : chance < .38 ? 'eat' : 'wander';
      entity.next = t + (near < 26 ? 1.8 + chance * 4 : 5 + chance * 5);
    }
    if (t < (entity.interactUntil ?? 0)) entity.state = entity.interaction;
    const dx = entity.target.x - entity.x, dz = entity.target.z - entity.z;
    const distance = Math.hypot(dx, dz);
    if (distance > .07 && ['wander', 'follow', 'escape'].includes(entity.state)) {
      const travel = Math.min(distance, dt * (entity.state === 'escape' ? 4 : 1.8));
      entity.stride = (entity.stride ?? 0) + travel;
      entity.x += dx / distance * travel;
      entity.z += dz / distance * travel;
      entity.yaw = turnTo(entity.yaw, Math.atan2(dx, dz), dt * 6);
    } else {
      entity.stride = 0;
    }
    entity.y = floor(entity.x, entity.z) + (entity.stride && (entity.type === 'rabbit' || entity.type === 'frog') ? Math.abs(Math.sin(t * 4.3 + entity.seed)) * .16 : 0);
  }
  function update(t, dt, now, environment, camera, player, quality, showNpc, showAnimals, debug) {
    const step = quality === 'low' ? 1 / 24 : 1 / 42;
    if (t < nextDraw) return;
    nextDraw = t + step;
    const elapsed = Math.min(.12, last === undefined ? dt : t - last);
    last = t;
    showRanges(debug);
    projected.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(projected);
    const night = environment.solar?.night ?? (environment.phase?.id === 'evening');
    const limit = (quality === 'low' ? .45 : quality === 'medium' ? .72 : 1) * (debug?.density ?? 1);
    const typeCounts = debug ? {} : null;
    const states = debug ? [] : null;
    for (const mesh of wildlifeBatches) mesh.count = 0;
    nearby = [];
    let visible = 0, npc = 0, rippleCount = 0;
    const originalResidents = [];
    for (const person of people) {
      person.model.visible = showNpc;
      if (!showNpc) continue;
      const { resident, model, next } = person;
      residentStateAt(sceneKey, resident, now, environment, next);
      if (debug) states.push(resident.name + ' · ' + next.state);
      const range = player ? Math.hypot(next.x - player.x, next.z - player.z) : Infinity;
      const interactive = range < (resident.promptRadius ?? 5);
      const waving = t - person.greetAt < 2.8;
      model.position.set(next.x, 0, next.z);
      const yawToPlayer = interactive ? Math.atan2(player.x - next.x, player.z - next.z) : next.yaw;
      const facing = waving && !next.seated && !next.walking ? yawToPlayer : next.yaw;
      model.rotation.y = person.initial ? facing : turnTo(model.rotation.y, facing, Math.min(1, elapsed * 8));
      person.initial = false;
      if (!person.figure) poseCharacter(model, waving ? 'wave' : 'idle', next.walking, waving ? t - person.greetAt : t, next.seated);
      model.position.y += floor(next.x, next.z) - (next.seated ? .11 : 0);
      const turn = yawToPlayer - model.rotation.y;
      const look = interactive ? THREE.MathUtils.clamp(Math.atan2(Math.sin(turn), Math.cos(turn)), -.9, .9) : Math.sin(t * .73 + person.phase) * .14;
      if (!person.figure) {
        model.userData.head.rotation.y += (look - model.userData.head.rotation.y) * Math.min(1, elapsed * 7);
        model.userData.head.rotation.z = Math.sin(t * 1.15 + person.phase) * .035;
        if (!next.walking && !waving) model.userData.arms[0].rotation.x = Math.sin(t * 1.4 + person.phase) * .05;
      }
      sphere.center.copy(model.position);
      model.visible = frustum.intersectsSphere(sphere);
      if (model.visible) {
        if (person.figure) {
          originalResidents.push(resident.id);
          person.poseElapsed += elapsed;
          if (person.poseElapsed >= (range < 12 ? 0 : .1)) {
            const clip = next.walking ? 'Walk' : waving ? 'Greeting' : next.seated ? 'Sit' : 'Idle';
            person.figure.update(clip, person.poseElapsed);
            person.poseElapsed = 0;
          }
        } else mountResident(person, t);
        npc++;
        if (interactive)
          nearby.push({ id: resident.id, type: 'npc', name: resident.name, x: next.x, y: model.position.y + 1.5, z: next.z });
      }
    }
    for (const entity of entities) {
      // Distant habitat populations wake when the camera approaches; no per-frame work off-screen.
      if ((entity.cx - camera.position.x) ** 2 + (entity.cz - camera.position.z) ** 2 > (96 + entity.radius) ** 2) continue;
      const [group, base, accent] = species[entity.type];
      let chance = limit;
      if (group === 'insect' && entity.type !== 'firefly') chance *= environment.snow ? .04 : environment.rain ? .29 : night ? .14 : 1;
      if (entity.type === 'firefly') chance *= night && !environment.snow ? 1 : 0;
      const enabled = showAnimals && !debug?.disabled.has(group) && noise(entity.seed + 50) <= chance;
      entity.scale += ((enabled ? 1 : 0) - entity.scale) * Math.min(1, elapsed * 4);
      if (entity.scale < .025) continue;
      const phi = t * (group === 'bird' ? .25 : .62) + entity.seed * .37;
      const near = player ? Math.hypot(entity.x - player.x, entity.z - player.z) : Infinity;
      if (group === 'land') {
        land(entity, t, elapsed, near, environment, player);
      } else if (group === 'fish') {
        const feeding = feed && t - feed.at < 9;
        const avoid = !feeding && player && near < 6 ? .24 : 0;
        const centerX = feeding ? feed.x : entity.cx + (avoid ? (entity.x - player.x) * avoid : 0);
        const centerZ = feeding ? feed.z : entity.cz + (avoid ? (entity.z - player.z) * avoid : 0);
        const dx = Math.cos(phi) * entity.radius * (feeding ? .23 : .85);
        const dz = Math.sin(phi) * entity.radius * (feeding ? .23 : .85);
        const radius = Math.hypot((centerX + dx + 30) / 6.8, (centerZ + dz - 23) / 5.5);
        const weight = Math.max(1, radius);
        const stepX = (-30 + (centerX + dx + 30) / weight - entity.x) * elapsed * 2.8;
        const stepZ = (23 + (centerZ + dz - 23) / weight - entity.z) * elapsed * 2.8;
        entity.x += stepX;
        entity.z += stepZ;
        entity.y = entity.type === 'duck' ? -.04 + Math.sin(phi * 3) * .027 : -.26 + Math.sin(phi * 2) * .045;
        if (Math.abs(stepX) + Math.abs(stepZ) > .0001) {
          entity.yaw = turnTo(entity.yaw, Math.atan2(stepX, stepZ), Math.min(1, elapsed * 5));
        }
      } else {
        const resting = group === 'bird' && near > 4 && (night || environment.rain || Math.sin(t * .076 + entity.seed) > .78);
        const height = group === 'bird' ? 10.2 : .76;
        const spread = entity.radius * (resting ? .16 : .75);
        const evade = group === 'insect' && player && near < 2.4 ? .55 : 0;
        const newX = entity.cx + Math.cos(phi) * spread + (group === 'insect' ? Math.sin(phi * 3.4) * .6 : 0)
          + (evade ? (entity.x - player.x) * evade : 0);
        const newZ = entity.cz + Math.sin(phi) * spread + (evade ? (entity.z - player.z) * evade : 0);
        const free = sceneKey === 'world' ? walkable(newX, newZ) : sceneKey !== 'wish' || wishWalkable(newX, newZ);
        const nextY = floor(newX, newZ) + (resting && free ? 2.9 : height) + Math.sin(phi * 2.1) * (group === 'bird' ? 1.1 : .47);
        if (group === 'bird' || free) {
          const x = entity.x + (newX - entity.x) * elapsed * 2.5;
          const z = entity.z + (newZ - entity.z) * elapsed * 2.5;
          if (group === 'bird' || (sceneKey === 'world' ? walkable(x, z) : sceneKey !== 'wish' || wishWalkable(x, z))) {
            entity.x = x;
            entity.z = z;
            entity.y += (nextY - entity.y) * elapsed * 2.1;
          }
        }
        entity.yaw = turnTo(entity.yaw, group === 'bird' ? -phi : -phi + Math.PI, Math.min(1, elapsed * 7));
        entity.state = resting ? 'rest' : 'fly';
      }
      sphere.center.set(entity.x, entity.y, entity.z);
      if (!frustum.intersectsSphere(sphere) || camera.position.distanceToSquared(sphere.center) > (quality === 'low' ? 58 ** 2 : 96 ** 2)) continue;
      visible++;
      if (debug) typeCounts[entity.type] = (typeCounts[entity.type] ?? 0) + 1;
      if (group === 'bird') {
        const egret = entity.type === 'egret', swallow = entity.type === 'swallow';
        const size = egret ? 1.16 : entity.type === 'crow' ? .82 : .61;
        const resting = entity.state === 'rest';
        const flap = resting ? -.65 : Math.sin(t * (egret ? 5.1 : 8.7) + entity.seed) * .69;
        const smallPart = (tint, x, y, z, w, h, d, roll = 0, yaw = 0) =>
          part(entity, tint, x * size, y * size, z * size, w * size, h * size, d * size, roll, yaw, birdBody);
        smallPart(base, 0, 0, 0, .38, .39, .91);
        smallPart(base, 0, egret ? .19 : .12, .32, .27, egret ? .52 : .28, .29);
        smallPart(base, 0, egret ? .35 : .18, .43, .31, .28, .32);
        smallPart(egret ? '#b68e4a' : '#836d52', 0, egret ? .33 : .16, egret ? .64 : .57,
          .105, .08, egret ? .34 : .15);
        for (const side of [-1, 1]) {
          smallPart(accent, side * .088, .005, -.55, .14, .065, swallow ? .47 : .35, 0, side * .23);
          const spread = resting ? .39 : egret ? .92 : swallow ? .81 : .68;
          part(entity, egret ? base : accent, side * .16 * size, .05 * size, .055 * size,
            size * spread, size, size * (egret ? 1.05 : .82), side * flap, side * (resting ? .48 : .07),
            wings[(side + 1) / 2]);
        }
      } else if (group === 'insect') {
        const butterfly = entity.type === 'butterfly', dragonfly = entity.type === 'dragonfly';
        const firefly = entity.type === 'firefly';
        const flap = Math.sin(t * (butterfly ? 19 : dragonfly ? 36 : 28) + entity.seed)
          * (butterfly ? .95 : .34);
        const insectPart = (tint, x, y, z, w, h, d, roll = 0, yaw = 0) =>
          part(entity, tint, x, y, z, w, h, d, roll, yaw, insectBatch);
        insectPart(butterfly ? accent : base, 0, 0, 0,
          butterfly || dragonfly ? .062 : .11, .08, dragonfly ? .36 : .19);
        if (firefly) {
          const glow = .07 + .041 * (.5 + .5 * Math.sin(t * 3.1 + entity.seed)) ** 2;
          part(entity, accent, 0, 0, -.10, glow, glow, glow * 1.3, 0, 0, glimmers);
        } else {
          insectPart(accent, 0, .015, dragonfly ? .16 : .082, .082, .067, .09);
          for (const side of [-1, 1]) {
            const span = butterfly ? .145 : dragonfly ? .19 : .108;
            const roll = side * flap;
            const wingX = side * span * Math.cos(flap);
            const wingY = span * Math.sin(flap);
            insectPart(butterfly ? base : '#c7ddd4', wingX, wingY, .05,
              span * 2.03, .018, butterfly ? .205 : .064, roll, side * .20);
            if (butterfly || dragonfly) {
              insectPart(butterfly ? accent : '#9ebfc0', wingX * .82, wingY * .82, -.079,
                span * 1.62, .017, butterfly ? .16 : .049, roll, side * -.27);
            }
          }
          if (entity.type === 'bee') insectPart(accent, 0, .010, -.035, .119, .084, .038);
        }
      } else if (group === 'fish') {
        const swimPart = (tint, x, y, z, w, h, d, roll = 0, yaw = 0) =>
          part(entity, tint, x, y, z, w, h, d, roll, yaw, pondBatch);
        if (entity.type === 'duck') {
          swimPart(base, 0, .03, -.09, .60, .38, .96);
          swimPart('#6c5843', 0, .16, -.25, .59, .17, .68);
          swimPart('#6c5843', 0, .12, -.48, .34, .18, .34);
          swimPart('#e2d4b3', 0, .25, .29, .24, .39, .25);
          swimPart(accent, 0, .46, .38, .34, .30, .38);
          swimPart('#bd8b41', 0, .42, .60, .23, .088, .26);
          for (const side of [-1, 1]) {
            swimPart('#5e6672', side * .26, .13, -.18, .16, .21, .64, side * .2);
            swimPart('#242327', side * .148, .49, .46, .045, .045, .049);
          }
        } else {
          const size = entity.type === 'minnow' ? .28 : .51;
          const sway = Math.sin(t * 7 + entity.seed) * .42;
          const koi = entity.type === 'koi';
          swimPart(koi ? accent : base, 0, 0, 0, size * .60, size * .42, size * 1.53);
          swimPart(accent, 0, .005, size * .48, size * .46, size * .34, size * .48);
          if (koi) {
            swimPart(base, -.07, .075, size * .27, .20, .10, .24, .22);
            swimPart('#a65747', .035, .076, -size * .27, .20, .12, .25, -.18);
          }
          for (const side of [-1, 1]) {
            swimPart(accent, side * size * .20 + sway * size * .23, -.005, -size * .80,
              size * .37, size * .063, size * .52, 0, sway - side * .42);
            swimPart(base, side * size * .27, -.035, size * .08,
              size * .30, size * .06, size * .43, .30 * side, side * .4);
          }
        }
        if ((entity.type === 'duck' || entity.index % 3 === 0) && rippleCount < 10) {
          const wave = .22 + ((phi * .29 + entity.index) % 1 + 1) % 1 * .75;
          animated.position.set(entity.x, -.116, entity.z - .3);
          animated.rotation.set(-Math.PI / 2, 0, 0);
          animated.scale.set(wave, wave * .7, 1);
          animated.updateMatrix();
          ripples.setMatrixAt(rippleCount++, animated.matrix);
        }
      } else {
        drawLandAnimal(entity, base, accent, t, (tint, x, y, z, w, h, d, roll, yaw, pitch) =>
          part(entity, tint, x, y, z, w, h, d, roll, yaw, landBatch, pitch));
        if (near < 4) nearby.push({ entity, type: 'animal', name: names[entity.type], x: entity.x, y: entity.y + .5, z: entity.z });
      }
    }
    if (feed && t - feed.at < 9) {
      const wave = .4 + (t - feed.at) * .36;
      animated.position.set(feed.x, -.111, feed.z);
      animated.rotation.set(-Math.PI / 2, 0, 0);
      animated.scale.set(wave, wave, 1);
      animated.updateMatrix();
      ripples.setMatrixAt(rippleCount++, animated.matrix);
    }
    ripples.count = rippleCount;
    for (const mesh of wildlifeBatches) if (mesh.count) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
    }
    if (rippleCount) ripples.instanceMatrix.needsUpdate = true;
    return { visible, npc, typeCounts, states, sleeping: entities.length - visible, originalResidents };
  }
  return {
    root, update,
    dispose() {
      disposed = true;
      for (const person of people) {
        if (!person.figure) continue;
        person.model.remove(person.figure.model);
        person.figure.dispose();
      }
    },
    pick(ray) {
      let found, distance = Infinity;
      for (const item of nearby) {
        sphere.center.set(item.x, item.y, item.z);
        sphere.radius = item.type === 'npc' ? .9 : .63;
        if (!ray.intersectSphere(sphere, hit)) continue;
        const length = hit.distanceToSquared(ray.origin);
        if (length < distance) { found = item; distance = length; }
      }
      sphere.radius = 2;
      return found;
    },
    interact(item, t, interaction) {
      if (item.type === 'npc') {
        const person = people.find(({ resident }) => resident.id === item.id);
        if (person) person.greetAt = t;
        return;
      }
      if (!item.entity) return;
      item.entity.interactUntil = t + 4;
      item.entity.interaction = interaction === 'feed' ? 'eat' : 'interact';
    },
    feed(x, z, t) { feed = { x, z, at: t }; }
  };
}
