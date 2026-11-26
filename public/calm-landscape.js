import { venueIllustration } from './painted-street.js';
import * as THREE from './vendor/three.module.js';
import { buildLanternPools } from './lantern-light.js';
import { CALM_SEATS } from './calm-trial.js';
import { pixelTexture } from './pixel-texture.js';
import { createCanopyGeometry, createEaveGeometry } from './garden-forms.js';

// The visit is a single, self-contained scene with a shared path and two seats.
export function buildCalmLandscape(initialSeason,art) {
  const root = new THREE.Group();
  const batches = new Map();
  const surface = new THREE.PlaneGeometry().rotateX(-Math.PI / 2);
  const cube = new THREE.BoxGeometry();
  const canopy = createCanopyGeometry();
  const eaves = createEaveGeometry();
  const staticColors = { stone:'#b0b9ac', wood:'#80604a', paper:'#f5e7c9', red:'#a3614b', edge:'#657c70' };
  function part(kind, x, y, z, width, height, depth) {
    if (!batches.has(kind)) batches.set(kind, []);
    batches.get(kind).push({x,y,z,width,height,depth});
  }
  part('ground', 0, 0, -9, 20, 1, 46);
  part('edge', 0, -1.1, -9, 20, 2.14, 46);
  for (let z = -30; z <= 12; z += 2) {
    part('stone', 0, -.04, z, 4.6, .1, 1.98);
    if (z % 8 === 0) for (const x of [-3.2, 3.2]) {
      part('wood', x, .65, z, .14, 1.3, .14);
      part('paper', x, 1.45, z, .43, .45, .43);
      part('roof', x, 1.72, z, .55, .12, .55);
    }
  }
  for (const x of [-3, 3]) {
    part('stone', x, .27, 7.5, .8, .55, .8);
    part('red', x, 2, 7.5, .38, 3.6, .38);
  }
  part('wood', 0, 3.58, 7.5, 6.8, .35, .54);
  part('eaves', 0, 3.91, 7.5, 7.5, 1.22, 2.05);
  part('stone', 0, .02, -27, 9.5, .08, 8);
  for (const x of [-4.4, 4.4]) for (const z of [-23.4, -30.6]) {
    part('wood', x, 1.94, z, .38, 3.88, .38);
    part('paper', x * .81, 2.85, z, .48, .55, .48);
  }
  part('eaves', 0, 3.88, -27, 10.7, 2.12, 9.2);
  part('wood', 0, .55, -27, 1.12, .17, 1.55);
  part('wood', 0, .24, -27, .25, .48, .45);
  part('paper', -.22, .71, -27, .21, .16, .22);
  part('paper', .22, .71, -27, .21, .16, .22);
  for (const seat of CALM_SEATS) {
    part('wood', seat.x, .37, seat.z, 1.1, .74, 1.15);
    part('red', seat.x, .76, seat.z, 1.03, .12, 1.03);
  }
  for (let i = 0; i < 11; i++) {
    const x = (i % 2 ? -1 : 1) * (7.7 + i % 3 * .6), z = 11 - i * 4;
    if (art) {
      venueIllustration(root,art.bamboo,x,0,z,4+i%3,5.7+i%4);
      continue;
    }
    part('wood', x, 1.55, z, .5, 3.2, .5);
    part('leaf', x - .54, 3.65, z, 2.65, 1.56, 2.7);
    part('leaf', x + .63, 4.23, z + .32, 2.23, 1.49, 2.0);
    part('leaf', x, 4.62, z - .57, 1.8, 1.28, 1.75);
  }
  const materials = new Map();
  const matrix = new THREE.Matrix4();
  const occluders = [];
  for (const [kind, pieces] of batches) {
    const material = new THREE.MeshLambertMaterial({ color: staticColors[kind] || '#ffffff', flatShading: true });
    const shape = { ground: surface, leaf: canopy, eaves }[kind] ?? cube;
    const mesh = new THREE.InstancedMesh(shape, material, pieces.length);
    pieces.forEach(({x,y,z,width,height,depth}, index) => {
      mesh.setMatrixAt(index, matrix.makeScale(width,height,depth).setPosition(x,y,z));
    });
    mesh.computeBoundingSphere();
    root.add(mesh);
    if (['roof', 'eaves', 'wood', 'leaf', 'red'].includes(kind)) occluders.push(mesh);
    materials.set(kind, material);
  }
  function setSeason(season) {
    if (art) {
      const ground = art['ground-'+season.id];
      ground.repeat.set(3,7);
      materials.get('ground').map = ground;
      materials.get('stone').map = art.flagstones;
    } else {
      materials.get('ground').color.set(season.grass[0]);
      materials.get('leaf').color.set(season.blossom[0]);
    }
    for (const kind of ['roof', 'eaves']) {
      const roof = materials.get(kind);
      roof.map?.dispose();
      roof.map = pixelTexture(season.roof, 17, 'tile');
      roof.needsUpdate = true;
    }
  }
  const lanternPools = buildLanternPools(batches.get('paper').filter(lamp => lamp.y > 1));
  root.add(lanternPools);
  function setNight(night) {
    lanternPools.visible = night;
    const lanterns = materials.get('paper');
    lanterns.emissive.set('#f4ac55');
    lanterns.emissiveIntensity = night ? 1.8 : .03;
  }
  setSeason(initialSeason);
  return {
    root, occluders, setSeason, setNight, clouds: [], water: [],
    landmarks: [{ type:'calm', name:'静心堂', x:0,y:6.05,z:-27 }, { type:'gate', name:'山门', x:0,y:5.35,z:7.5 }]
  };
}
