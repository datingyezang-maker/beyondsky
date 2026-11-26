import * as THREE from '../public/vendor/three.module.js';
import { seasonById } from '../public/seasons.js';
import { buildLargeLandscape } from '../public/large-landscape.js';
import { buildCalmLandscape } from '../public/calm-landscape.js';
import { buildBreakLandscape } from '../public/break-landscape.js';
import { buildWishLandscape } from '../public/wish-landscape.js';

function wishGrove() {
  const world = buildWishLandscape();
  world.setWishCount(2000);
  return world;
}

const cases = [
  ['world-summer', () => buildLargeLandscape(seasonById('summer')), [24, 23, 29], [0, 1, 0]],
  ['world-winter', () => buildLargeLandscape(seasonById('winter')), [24, 23, 29], [0, 1, 0]],
  ['calm', () => buildCalmLandscape(seasonById('summer')), [11, 12, 26], [0, .8, 9]],
  ['break', buildBreakLandscape, [12, 15, 31], [0, .8, 11]],
  ['wish-near', wishGrove, [15, 20, 20], [0, 5, -3]],
  ['wish-far', wishGrove, [25, 45, 47], [0, 5, -3]]
];
const results = [];
for (const [name, build, eye, target] of cases) {
  const started = performance.now();
  const world = build();
  const buildMs = Number((performance.now() - started).toFixed(2));
  const camera = new THREE.PerspectiveCamera(43, 16 / 9, .1, 280);
  camera.position.set(...eye);
  camera.lookAt(...target);
  camera.updateMatrixWorld(true);
  world.root.updateMatrixWorld(true);
  const view = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const frustum = new THREE.Frustum().setFromProjectionMatrix(view);
  world.updateCutaway?.(camera.position);
  if (!process.argv.includes('--full-detail')) {
    world.updateChunks?.(frustum);
    world.updateDetail?.(camera.position, 'high');
  }

  const geometries = new Set(), materials = new Set(), textures = new Set();
  let meshes = 0, triangles = 0;
  world.root.traverseVisible(mesh => {
    if (!mesh.isMesh) return;
    const { geometry, material } = mesh;
    geometries.add(geometry);
    materials.add(material);
    if (material.map) textures.add(material.map);
    if (mesh.frustumCulled && !frustum.intersectsObject(mesh)) return;
    meshes++;
    triangles += (geometry.index?.count ?? geometry.attributes.position.count) / 3 * (mesh.count ?? 1);
  });
  results.push({ name, meshes, triangles, geometries: geometries.size, materials: materials.size, textures: textures.size, buildMs });
}
console.table(results);
