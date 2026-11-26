import { venueIllustration } from './painted-street.js';
import * as THREE from './vendor/three.module.js';
import { RoundedBoxGeometry } from './vendor/addons/geometries/RoundedBoxGeometry.js';
import { BREAK_FLOOR, BREAK_SEATS } from './break-hall.js';
import { createChibiCharacter } from './chibi-character.js';

export function buildBreakLandscape(art) {
  const root = new THREE.Group();
  const box = new THREE.BoxGeometry();
  const materials = new Map();
  const occluders = [];
  function part(color, x, y, z, width, height, depth, luminous = false) {
    if (!materials.has(color)) materials.set(color, luminous
      ? new THREE.MeshBasicMaterial({ color })
      : new THREE.MeshLambertMaterial({ color }));
    const mesh = new THREE.Mesh(box, materials.get(color));
    mesh.position.set(x, y, z);
    mesh.scale.set(width, height, depth);
    root.add(mesh);
    return mesh;
  }

  part('#4b4a63', 0, -.54, 7, 66, .8, 59);
  const floorDepth = BREAK_FLOOR.south - BREAK_FLOOR.north;
  const floorCenter = (BREAK_FLOOR.north + BREAK_FLOOR.south) / 2;
  // Recess the grout slab so it never shares a depth with the tile faces at y = 0.
  const slab = part('#ae8567', 0, -.45, floorCenter, BREAK_FLOOR.halfWidth * 2, .8, floorDepth);
  slab.name = 'break-floor-slab';
  const tileFace = new THREE.PlaneGeometry(1.965, 1.965);
  tileFace.rotateX(-Math.PI / 2);
  const marble = new THREE.MeshLambertMaterial({ color: '#e0bd8e' });
  const tiles = new THREE.InstancedMesh(tileFace, marble, 16 * 27);
  tiles.name = 'break-floor-tiles';
  const tileMatrix = new THREE.Matrix4();
  const tint = new THREE.Color();
  for (let row = 0; row < 27; row++) for (let column = 0; column < 16; column++) {
    const i = row * 16 + column;
    tileMatrix.makeTranslation(column * 2 - 15, 0, row * 2 - 17);
    tiles.setMatrixAt(i, tileMatrix);
    tiles.setColorAt(i, tint.setHex((row + column) % 2 ? 0xffe8bc : 0x9b7f92));
  }
  root.add(tiles);
  if (art) {
    marble.map = art.flagstones;
    for (const x of [-12.8,12.8]) venueIllustration(root,art['lantern-frame'],x,1,-16,4.2,5.2);
  }
  for (const x of [-15.8, 15.8]) part('#775363', x, .12, 4, .8, .24, 43);
  for (const x of [-1.76, 1.76]) part('#e5b57e', x, .08, 6, .1, .025, 34);
  part('#a03d43', 0, .035, 6, 3.7, .07, 35);
  part('#2b3654', 0, .48, -16, 25, .96, 7);
  part('#a57571', 0, .23, -12.2, 8, .46, .85);
  const stageWall = part('#d49b79', 0, 5.8, -19.5, 34, 11.6, .7);
  const leftWall = part('#776784', -16.3, 4.8, 7, .55, 9.6, 53);
  part('#775363', 16.3, .7, .1, .5, 1.4, 39);
  part('#775363', 16.3, .7, 28, .5, 1.4, 11);

  const colors = ['#f3ae88', '#d88ed2', '#80c6d7', '#e7bc73'];
  const arch = new THREE.Shape();
  arch.moveTo(-.75, 0);
  arch.lineTo(.75, 0);
  arch.lineTo(.75, 3);
  arch.quadraticCurveTo(.75, 4.1, 0, 4.65);
  arch.quadraticCurveTo(-.75, 4.1, -.75, 3);
  arch.closePath();
  const glass = new THREE.ShapeGeometry(arch);
  const stageTrimStart = root.children.length;
  for (let i = 0; i < 9; i++) {
    const x = (i - 4) * 3.45;
    const window = new THREE.Mesh(glass, new THREE.MeshBasicMaterial({ color: colors[i % colors.length] }));
    window.position.set(x, 3.05, -19.12);
    root.add(window);
    part('#684d64', x, 4.8, -19.06, .08, 3.4, .08);
    part('#684d64', x, 5.1, -19.06, 1.48, .1, .08);
    part('#806276', x + 1.5, 4, -18.9, .42, 8, .54);
  }
  const stageTrim = root.children.slice(stageTrimStart);
  const upholstery = new RoundedBoxGeometry(1, 1, 1, 1, .26);
  const seatTransform = new THREE.Matrix4();
  for (const [tint, height, depthOffset, w, h, d] of [
    ['#493943', .27, 0, 2.45, .54, .95],
    ['#b56270', .576, 0, 2.36, .15, .86],
    ['#774657', .87, .46, 2.45, .69, .19]
  ]) {
    const cushions = new THREE.InstancedMesh(upholstery, new THREE.MeshLambertMaterial({ color: tint, flatShading: true }), BREAK_SEATS.length);
    BREAK_SEATS.forEach((seat, index) => {
      cushions.setMatrixAt(index, seatTransform.makeScale(w, h, d).setPosition(seat.x, height, seat.z + depthOffset));
    });
    root.add(cushions);
  }
  for (const x of [-14.2, 14.2]) for (const z of [-9, -4, 1, 6, 11, 16, 21]) {
    part('#725766', x, .75, z, .19, 1.5, .19);
    part('#ffd892', x, 1.59, z, .32, .32, .32, true);
  }

  const stone = new THREE.MeshLambertMaterial({ color: '#dac29e' });
  const archRows = [-13, -6, 1, 8, 15, 22];
  const archCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-15.8, 7.4, 0), new THREE.Vector3(-10, 10.7, 0),
    new THREE.Vector3(0, 13.2, 0), new THREE.Vector3(10, 10.7, 0),
    new THREE.Vector3(15.8, 7.4, 0)
  ]);
  const ribs = new THREE.InstancedMesh(new THREE.TubeGeometry(archCurve, 22, .16, 6, false), stone, archRows.length);
  archRows.forEach((z, index) => ribs.setMatrixAt(index, tileMatrix.makeTranslation(0, 0, z)));
  root.add(ribs);
  for (const z of archRows) {
    for (const x of [-15.8, 15.8]) {
      part('#c6a18e', x, .27, z, 1.45, .54, 1.45);
      occluders.push(part('#a49abd', x, 3.8, z, .68, 7, .68));
      part('#e1ba95', x, 7.25, z, 1.15, .34, 1.15);
      part('#ffd49a', x * .95, 4.7, z, .32, .48, .32, true);
    }
  }
  for (const x of [-7.5, 7.5]) {
    for (const z of [-3, 6, 15]) {
      part('#5c4257', x, 8.75, z, .055, 2.4, .055);
      part('#c99061', x, 7.55, z, 1.3, .12, 1.3);
      for (const dx of [-.46, .46]) for (const dz of [-.46, .46]) {
        part('#ffdca6', x + dx, 7.78, z + dz, .12, .35, .12, true);
      }
    }
    part('#523647', x * 1.37, 4.35, -18.5, 1.3, 6.6, .36);
    part('#b47583', x * 1.37, 6.9, -18.27, 1.42, .16, .1);
    part('#332d43', x * 1.34, 1.65, -15, 1.45, 1.4, .85);
    for (const dx of [-.38, 0, .38]) {
      part('#62816c', x * 1.25 + dx, 1.55, -13.8, .34, 1.05, .3);
      part('#e99bbb', x * 1.25 + dx, 2.08 + dx * .3, -13.8, .38, .34, .35);
    }
  }
  const singer = createChibiCharacter({ outfit: '#b55683', hair: '#4e324b', skin: '#f4c9ac', style: 'long', accessory: 'flower' });
  singer.position.set(0, 1, -15.5);
  singer.scale.setScalar(1.55);
  root.add(singer);
  part('#413346', 0, 1.95, -14.35, .08, 1.95, .08);
  part('#ceabc5', 0, 2.95, -14.33, .18, .15, .24);
  const spotlight = new THREE.PointLight('#ffc5e1', 48, 15);
  spotlight.position.set(0, 4.8, -13);
  root.add(spotlight);
  // Mount the rig to the ceiling ribs, leaving the nave open in the cutaway view.
  part('#5b425b', 0, 9.1, -12.6, 26, .24, .38);
  part('#5b425b', 0, 10.5, .8, 25, .22, .3);
  const palette = ['#f458a6', '#9567ff', '#43d9ff', '#64f1bb', '#ffbd57', '#f46b63'];
  const beamShape = new THREE.CylinderGeometry(.035, 1, 1, 20, 1, true);
  const up = new THREE.Vector3(0, 1, 0);
  const direction = new THREE.Vector3();
  const lights = palette.map((color, index) => {
    const onStage = index < 4;
    const x = onStage ? (index - 1.5) * 5.5 : (index === 4 ? -7 : 7);
    const z = onStage ? -12.6 : .8;
    const y = onStage ? 8.8 : 10.2;
    part('#302938', x, y, z, .55, .48, .55);
    part(color, x, y - .26, z, .38, .09, .38, true);

    const light = new THREE.SpotLight(color, 145, 27, .19, .72, 2);
    light.position.set(x, y - .3, z);
    const beam = new THREE.Mesh(beamShape, new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: .10, depthWrite: false,
      blending: THREE.AdditiveBlending, toneMapped: false
    }));
    root.add(light, light.target, beam);
    return { light, beam, x, onStage, phase: index * 1.37 };
  });

  function animateLights(time) {
    for (const { light, beam, x, onStage, phase } of lights) {
      const target = light.target.position;
      target.set(
        x * .72 + Math.sin(time * .65 + phase) * (onStage ? 3 : 4),
        onStage ? 1 : .1,
        (onStage ? -16 : 6) + Math.cos(time * .46 + phase) * 2.3
      );
      light.intensity = 145 + 35 * Math.sin(time * 1.5 + phase);
      direction.subVectors(light.position, target);
      const length = direction.length();
      beam.position.copy(target).lerp(light.position, .5);
      beam.quaternion.setFromUnitVectors(up, direction.normalize());
      beam.scale.set(Math.tan(light.angle) * length, length, Math.tan(light.angle) * length);
    }
  }
  animateLights(0);
  const exit = { type: 'break-exit', name: '侧门出口', x: 15.8, y: 3.8, z: 21 };
  const doorX = 16.3;
  for (const offset of [-1.45, 1.45]) {
    part('#c29a84', doorX, 1.58, exit.z + offset, .42, 3.16, .27);
    part('#ffdca6', doorX - .24, 2.48, exit.z + offset, .12, .27, .16, true);
  }
  part('#776784', doorX, 3.65, exit.z, .5, 1.16, 3.5);
  part('#c29a84', doorX, 3.1, exit.z, .52, .24, 3.24);
  part('#67485f', doorX + .11, 1.47, exit.z, .16, 2.94, 2.63);
  part('#ffdca6', doorX - .02, 1.4, exit.z + .79, .12, .16, .2, true);
  part('#907280', doorX - .35, .08, exit.z, .8, .16, 2.92);
  const exitBounds = new THREE.Box3(
    new THREE.Vector3(doorX - .45, 0, exit.z - 1.56),
    new THREE.Vector3(doorX + .4, 3.35, exit.z + 1.56)
  );
  // Keep cutaway pieces independent and batch repeated seats and decorative boxes.
  const independent = new Set([slab, leftWall, stageWall, ...stageTrim, ...occluders]);
  const staticBoxes = new Map();
  for (const mesh of root.children) {
    if (!mesh.isMesh || mesh.isInstancedMesh || mesh.geometry !== box || independent.has(mesh)) continue;
    const lit = mesh.material.isMeshLambertMaterial;
    if (!staticBoxes.has(lit)) staticBoxes.set(lit, []);
    staticBoxes.get(lit).push(mesh);
  }
  const retiredMaterials = new Set();
  function batchColored(shape, lit, boxes) {
    const material = lit ? new THREE.MeshLambertMaterial() : new THREE.MeshBasicMaterial();
    const batch = new THREE.InstancedMesh(shape, material, boxes.length);
    boxes.forEach((mesh, index) => {
      mesh.updateMatrix();
      batch.setMatrixAt(index, mesh.matrix);
      batch.setColorAt(index, mesh.material.color);
      retiredMaterials.add(mesh.material);
    });
    batch.computeBoundingSphere();
    batch.matrixAutoUpdate = false;
    root.remove(...boxes);
    root.add(batch);
    return batch;
  }
  for (const [lit, boxes] of staticBoxes) batchColored(box, lit, boxes);
  const stageWindows = batchColored(glass, false, stageTrim.filter(mesh => mesh.geometry === glass));
  const stageFrame = batchColored(box, true, stageTrim.filter(mesh => mesh.geometry === box));
  const columns = batchColored(box, true, occluders);
  occluders.splice(0, occluders.length, columns);
  const retainedMaterials = new Set();
  root.traverse(node => { if (node.isMesh) retainedMaterials.add(node.material); });
  for (const material of retiredMaterials) if (!retainedMaterials.has(material)) material.dispose();
  function updateCutaway(camera) {
    leftWall.visible = camera.x > -15.75;
    stageWall.visible = camera.z > -18.8;
    stageWindows.visible = stageFrame.visible = stageWall.visible;
  }
  return { root, occluders, singer, spotlight, animateLights, updateCutaway, exitBounds, landmarks: [exit], water: [], clouds: [], setSeason() {} };
}
