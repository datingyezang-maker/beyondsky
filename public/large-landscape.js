import { addReadingGallery, addTeaHouse, firedTileTexture } from './song-gallery.js';
import * as THREE from './vendor/three.module.js';
import { buildLanternPools } from './lantern-light.js';
import { WORLD, LANDMARKS, BREAK_STEPS, ENTRANCE_LAMPS, COURTYARD_BENCHES, COURTYARD_LAMPS, COURTYARD_TREES, CALM_TABLE, HOME_FENCES, MAILBOXES, MOOD_RAIL, terrainHeight } from './world-layout.js';
import { buildGround, buildFlowingWater } from './mountain-meshes.js';
import { BRIDGES, riverX, riverBlocks, islandContains, isTrail } from './mountain-terrain.js';
import { seasonAt } from './seasons.js';
import { pixelTexture } from './pixel-texture.js';
import { addLandmarkDetails } from './landmark-details.js';
import { calmSeats } from './calm-trial.js';
import { createCanopyGeometry, createEaveGeometry } from './garden-forms.js';

import { addPaintedStreet, venueIllustration } from './painted-street.js';

export function buildLargeLandscape(initialSeason = seasonAt(), art = null) {
  const root = new THREE.Group(), batches = new Map(), water = [], clouds = [], summerPlants = [], snowCaps = [];
  root.matrixAutoUpdate = false;
  const put = (kind,x,y,z,w=1,h=1,d=1,turn=0) => { if(!batches.has(kind))batches.set(kind,[]); batches.get(kind).push({x,y,z,w,h,d,turn}); };
  const materials = {}, fixed = { dirt:['#987352','#a78058','#866247','#b48b62'], stone:['#acbba8','#bdc9b5','#9eaf9a','#d1d7bf'], darkstone:['#637b74','#728b7f','#566f68','#879d8b'], wood:['#a18055','#ad8e60','#8c6d48','#bb9968'], trunk:['#795b40','#896a47','#634d39','#9c7c53'], wall:['#ede5cc','#e5ddc1','#f4edd9','#d9d4b8'], sand:['#d5c59d','#e1d1ac','#cab990','#ebdbb8'] };
  const texturePatterns = { roof: 'tile', eaves: 'tile', wood: 'wood', trunk: 'wood', grass: 'moss', pathSurface: 'setts', leaf: 'canopy', pink: 'canopy' };
  const texture = (kind, colors) => pixelTexture(colors, kind.length * 123, texturePatterns[kind]);
  fixed.slate = ['#697e78', '#7d9286', '#627972', '#8a9f90'];
  fixed.lacquer = ['#ab6556', '#bd7865', '#92594f', '#cd8c72'];
  fixed.maple = ['#ae4640','#ca6250','#9e3944','#dc8863'];
  fixed.bamboo = ['#527b50','#80a965','#3b674a','#a1b873'];
  fixed.ridge = ['#729084', '#8d9b87', '#576f67', '#a0aa89'];
  const geometry = new THREE.BoxGeometry();

  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  const axis = new THREE.Vector3(0, 1, 0);
  const size = new THREE.Vector3();
  function batch(material, pieces, castsShadow = false, shape = geometry) {
    const mesh = new THREE.InstancedMesh(shape, material, pieces.length);
    pieces.forEach(({ x, y, z, w, h, d, turn = 0 }, index) => {
      matrix.compose(position.set(x, y, z), rotation.setFromAxisAngle(axis, turn), size.set(w, h, d));
      mesh.setMatrixAt(index, matrix);
    });
    mesh.castShadow = castsShadow;
    mesh.receiveShadow = castsShadow;
    mesh.computeBoundingSphere();
    mesh.matrixAutoUpdate = false;
    root.add(mesh);
    return mesh;
  }
  materials.grassSurface = new THREE.MeshLambertMaterial({ map: art?.['ground-'+initialSeason.id] || texture('grass', initialSeason.grass) });
  materials.pathSurface = new THREE.MeshLambertMaterial({ map: art?.flagstones || texture('pathSurface', fixed.stone) });
  const bridgeStone = new THREE.MeshLambertMaterial(art ? { map:art.flagstones } : {color:'#c8c0a1'});
  if (art) art.flagstones.wrapS = art.flagstones.wrapT = THREE.RepeatWrapping;
  const ground = buildGround(materials.grassSurface, materials.pathSurface, bridgeStone, Boolean(art));
  root.add(...ground);
  const flow = buildFlowingWater();
  root.add(...flow.objects);
  for (let i = 0; i < 72; i++) {
    const angle = i * Math.PI / 36;
    const x = Math.cos(angle) * 55, z = Math.sin(angle) * 43;
    if (!islandContains(x, z) || Math.abs(x - riverX(z)) < 5) continue;
    const top = terrainHeight(x, z) - .2;
    if (art && x < -25 && z < -10) {
      if (i % 3 === 0) {
        const rock = venueIllustration(root,art['pine-rockery'],x,top-1.8,z,12,6);
        rock.material.color.set('#d4d1ba');
      }
      continue;
    }
    put('darkstone', x, (top - 5.5) / 2, z, 4.2, top + 5.5, 4.25, -angle);
  }
  for (const z of BRIDGES) {
    const x = riverX(z);
    for (const side of [-1, 1]) for (let j = -5; j <= 5; j += 2) {
      const arch = .22 + .96 * Math.cos(j / 6.6 * Math.PI / 2);
      put('stone', x + j, arch + .24, z + side * 2.66, .55, .62, .5);
      if (j < 5) put('stone', x + j + 1, arch + .45, z + side * 2.66, 1.64, .21, .32);
    }
  }
  for (const side of [-1, 1]) for (let level = 0; level < 4; level++) {
    put('darkstone', riverX(-42) + side * (2.5 + level * .4), level * 1.44 - .32, -43.3, 2.7, 2.7, 4.1, side * .2);
  }
  put('darkstone', riverX(-42), 3.23, -44, 4.4, 7.1, 3.2);
  // Each named module has its own building, object and accessible entrance.
  function roof(x, y, z, w, d) {
    put('eaves', x, y, z, w, 2.25, d);
    put('slate', x, y + 1.59, z, w * .86, .14, .21);
  }
  function house(l,levels=1){ const {x,z}=l;put('wood',x,.15,z,11,.3,8);put('wall',x,1.9,z,10,3.5,7);for(const side of [-1,1]){put('wood',x+side*4.8,2,z+3.6,.28,3.8,.28);put('trunk',x+side*3,2,z+3.56,1.8,1.4,.09);for(let i=-2;i<=2;i++)put('wood',x+side*3+i*.32,2,z+3.64,.05,1.4,.04);}put('trunk',x,1.4,z+3.55,1.4,2.7,.1);roof(x,3.8,z,12.6,9);if(levels===2){put('wall',x,5.7,z,7,1.9,5);roof(x,6.7,z,9.5,7);} }
  function pavilion({x,z}) {
    put('wood',x,.12,z,10,.24,7.5);
    for (const dx of [-4,4]) for (const dz of [-3,3]) put('wood',x+dx,2.02,z+dz,.3,3.94,.3);
    roof(x,4.04,z,12,9);
    put('wood', x, .8, z, CALM_TABLE.width, .25, CALM_TABLE.depth);
    put('wood',x,.45,z,.4,.54,.5);
    for (const seat of calmSeats(false)) {
      put('wood',seat.x,.61,seat.z,1.1,.74,1.15);
      put('lacquer',seat.x,1,seat.z,1.03,.12,1.03);
    }
  }
  const groves = [];
  function tree(x, z, h, flower = false, maple = false) {
    const base = terrainHeight(x, z);
    if (art) {
      groves.push({art:'ginkgo', x,z, displayWidth:h*1.4,height:h*1.8});
      return;
    }
    put('trunk', x, base + h / 2, z, .65, h, .65);
    const foliage = flower ? 'pink' : maple ? 'maple' : 'leaf';
    const direction = (x + z) * .37;
    for (let index = 0; index < 6; index++) {
      const angle = direction + index * 2.4;
      const distance = index === 5 ? .1 : 1 + index % 3 * .24;
      const width = index === 5 ? 2.7 : 2.3 + index % 2 * .5;
      put(foliage, x + Math.sin(angle) * distance, base + h + .58 + index * .19,
        z + Math.cos(angle) * distance, width, 1.75, width * .79, angle);
    }
    put('snow', x, base + h + 2.33, z, 2.3, .34, 1.9, direction);
  }
  function breakEntrance({ x, z, postOffset, postWidth, postDepth }) {
    const steps = BREAK_STEPS;
    put('stone', steps.x, steps.top / 2, steps.z, steps.width, steps.top, steps.depth);
    for (const side of [-1, 1]) {
      put('wall', x + side * postOffset, 2.075, z, postWidth, 4.15, postDepth);
      put('glow', x + side * postOffset, 3.3, z + .47, .42, .44, .4);
    }
    put('lacquer', x, 4.03, z, 4.8, .35, .78);
    for (let tier = 0; tier < 4; tier++) {
      put('slate', x, 4.36 + tier * .19, z, 5.6 - tier * .85, .24, 1.65 - tier * .14);
    }
  }
  for(const l of LANDMARKS){
    if (art && ['house','library','post','home'].includes(l.kind)) continue;
    if (l.kind === 'library') addReadingGallery(put, roof, l);
    else if (l.kind === 'house') addTeaHouse(put, roof, l);
    else if (['post','home'].includes(l.kind)) house(l);
    else if(l.kind==='pavilion')pavilion(l);
    else if(l.kind==='breakHall')breakEntrance(l);
    else if(l.kind==='tree'){tree(l.x,l.z,6,true);for(let dx=-3;dx<=3;dx++)put('stone',l.x+dx,-.02,l.z+3,1,.12,1);}
    else if(l.kind==='platform'){put('stone',l.x,.01,l.z,12,.08,8);for(let i=-5;i<=5;i++)put('wood',MOOD_RAIL.x+i,.6,MOOD_RAIL.z,.12,1.2,.12);put('wood',MOOD_RAIL.x,1.2,MOOD_RAIL.z,10,.1,MOOD_RAIL.depth);}
    // Roofless welcome tile and lantern at each entrance.
    put('stone',l.entrance.x,-.01,l.entrance.z,3,.08,3);
  }
  for (const { x, z } of ENTRANCE_LAMPS) {
    put('wood', x, .85, z, .14, 1.7, .14);
    put('glow', x, 1.76, z, .42, .44, .42);
    put('roof', x, 2.04, z, .6, .12, .6);
  }
  const wm = new THREE.MeshLambertMaterial({color:initialSeason.water,transparent:true,opacity:.82});
  flow.reflect(wm);
  water.push(batch(wm, [{ x:-30, y:-.18, z:23, w:16, h:.08, d:14 }]));
  const lilyMat=new THREE.MeshLambertMaterial({color:'#6d9d6a'}),flowerMat=new THREE.MeshLambertMaterial({color:'#f1b6c0'});
  const lilyPads = [], lotusFlowers = [];
  for (let i = 0; i < 22; i++) {
    const x = -37 + (i * 2.7) % 14, z = 17 + (i * 3.3) % 12;
    lilyPads.push({ x, y: -.08, z, w: .7, h: .04, d: .7 });
    lotusFlowers.push({ x, y: .01, z, w: .32, h: .12, d: .32 });
    for (const [dx, dz] of [[.16, 0], [-.16, 0], [0, .16], [0, -.16]]) {
      lotusFlowers.push({ x: x + dx, y: .04, z: z + dz, w: .17, h: .12, d: .17 });
    }
  }
  summerPlants.push(batch(lilyMat, lilyPads), batch(flowerMat.clone(), lotusFlowers));
  // Post office: a line of mailboxes; home: a small fenced garden.
  for (const { x, z } of MAILBOXES) {
    put('wood', x, .8, z, .13, 1.6, .13);
    put('roof', x, 1.65, z, .7, .65, .5);
    put('wall', x, 1.65, z + .27, .5, .06, .025);
  }
  for (const fence of HOME_FENCES) for (let i = -6; i <= 6; i++) put('wood', fence.x + i, .5, fence.z, .12, 1, .12);
  // A circular-feeling plaza, benches and garden lights at the center.
  for (const { x, z, width, depth } of COURTYARD_BENCHES) {
    put('wood', x, .55, z, width, .2, depth);
    put('wood', x, .28, z, .2, .5, .4);
  }
  const glow=new THREE.MeshLambertMaterial({color:'#ffe6ad',emissive:'#d6a14d',emissiveIntensity:.4});
  for (const { x, z } of COURTYARD_LAMPS) {
    put('wood', x, 1, z, .16, 2, .16);
    put('glow', x, 2.2, z, .55, .7, .55);
    put('roof', x, 2.65, z, .8, .12, .8);
  }
  for (const { x, z, height, pink } of COURTYARD_TREES) tree(x, z, height, pink);
  // Fields in the four outer corners make the seasons visible at a glance.
  for (let i = 0; i < 114; i++) {
    const x = (i % 2 ? -44 : 14) + Math.sin(i * 12.87) * 8;
    const z = -33 + Math.cos(i * 8.41) * 9;
    if (!islandContains(x, z) || isTrail(x, z) || riverBlocks(x, z) || terrainHeight(x, z) < -.1) continue;
    const base = terrainHeight(x, z);
    if (i % 9 === 0 && (Math.abs(x) > 48 || z < -36)) tree(x, z, 3.9, false, true);
    else {
      const h = 2.6 + i % 4 * .55;
      put('bamboo', x, base + h / 2, z, .11, h, .11, i);
      for (const side of [-1, 1]) put('bamboo', x + side * .27, base + h - .36, z, .64, .105, .24, i + side);
    }
  }
  const fieldFlowers = [];
  for(let i=0;i<140;i++){const x=Math.sin(i*47.3)*51,z=Math.cos(i*21.7)*39;if(Math.abs(x)<40||Math.abs(z)<30)continue;fieldFlowers.push({ x,y:terrainHeight(x,z)+.2,z,w:.2,h:.25,d:.2 });}
  const flowers = batch(flowerMat, fieldFlowers);
  const cloudPieces = [];
  for (let i = 0; i < 16; i++) {
    const x = Math.sin(i * 2.3) * 78;
    const y = 18 + i % 3 * 3;
    const z = Math.cos(i * 2.3) * 70;
    cloudPieces.push(
      { x, y, z, w: 15, h: 2.4, d: 5 },
      { x: x - 3, y: y + .9, z, w: 6, h: 3.4, d: 4.5 },
      { x: x + .5, y: y + 1.8, z, w: 6.5, h: 4.5, d: 5 },
      { x: x + 4, y: y + .65, z, w: 5, h: 2.8, d: 4 }
    );
  }
  const cloudGeometry = new THREE.SphereGeometry(.5, 10, 6);
  const skyClouds = batch(new THREE.MeshLambertMaterial({
    color: '#fff7e6', emissive: '#faead9', emissiveIntensity: .22,
    depthTest: false, depthWrite: false
  }), cloudPieces, false, cloudGeometry);
  // Opaque sky decoration draws before world geometry and leaves depth untouched.
  skyClouds.renderOrder = -1;
  skyClouds.matrixAutoUpdate = true;
  clouds.push(skyClouds);
  for (let i = 0; i < 24; i++) {
    const angle = i / 24 * Math.PI * 2;
    const x = Math.sin(angle) * 99, z = Math.cos(angle) * 91;
    put('ridge', x, -6 + i % 4 * 2, z, 35 + i % 4 * 4, 20 + i % 5 * 5, 22, angle);
    put('ridge', x * 1.36, -3 + i % 3 * 2, z * 1.3, 44, 29 + i % 4 * 8, 28, angle + .4);
  }
  addLandmarkDetails(put, Boolean(art));
  const street = art && addPaintedStreet(root, art, initialSeason, groves);
  const occluders = [];
  const canopy = createCanopyGeometry();
  const eaves = createEaveGeometry();
  const trunk = new THREE.CylinderGeometry(.31, .5, 1, 7);
  const ridge = art ? new THREE.PlaneGeometry(1,1) : new THREE.ConeGeometry(.5, 1, 6);
  const breeze = { value: 0 };
  const ridgeChunks = [];
  let ridgeMesh, activeRidgeMask = -1, visibleRidgeChunks = 0;
  for (const [kind, list] of batches) {
    const textureKind = ({ pink: 'blossom', eaves: 'roof' }[kind] ?? kind);
    const colors = kind === 'snow' ? ['#f4f6ef'] : fixed[textureKind] || initialSeason[textureKind];
    const material = kind === 'glow' ? glow : new THREE.MeshLambertMaterial({ map: kind === 'eaves' ? firedTileTexture(initialSeason.snow) : texture(kind, colors), flatShading: kind !== 'eaves' });
    if (art && kind === 'ridge') {
      material.map.dispose();
      material.map = art['distant-peaks'];
      material.alphaTest = .18;
      material.side = THREE.DoubleSide;
    }
    if (['bamboo', 'leaf', 'maple'].includes(kind)) material.onBeforeCompile = shader => {
      shader.uniforms.breeze = breeze;
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float breeze;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          #ifdef USE_INSTANCING
            transformed.x += sin(breeze * 1.3 + instanceMatrix[3].x * .17 + instanceMatrix[3].z * .13)
              * max(0.0, position.y + .4) * .11;
          #endif
        `);
    };
    materials[kind] = material;
    const shape = ({ leaf: canopy, maple: canopy, pink: canopy, snow: canopy, eaves, trunk, ridge }[kind] ?? geometry);
    const inst = batch(material, list, ['wood', 'trunk', 'eaves', 'wall', 'leaf', 'pink', 'snow'].includes(kind), shape);
    if (kind === 'ridge') {
      ridgeMesh = inst;
      // Six pieces cover each angular sector. Compact visible sectors into one draw.
      const localBounds = new THREE.Box3();
      ridge.computeBoundingBox();
      for (let start = 0; start < list.length; start += 6) {
        const matrices = [];
        const bounds = new THREE.Box3();
        for (let index = start; index < Math.min(start + 6, list.length); index++) {
          const transform = new THREE.Matrix4();
          inst.getMatrixAt(index, transform);
          bounds.union(localBounds.copy(ridge.boundingBox).applyMatrix4(transform));
          matrices.push(transform);
        }
        ridgeChunks.push({ matrices, bounds });
      }
      visibleRidgeChunks = ridgeChunks.length;
      inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    }
    if (['wood', 'trunk', 'roof', 'eaves', 'wall', 'leaf', 'pink', 'snow', 'slate', 'lacquer'].includes(kind)) occluders.push(inst);
    inst.receiveShadow = kind !== 'glow';
    if (kind === 'snow') snowCaps.push(inst);
  }
  function updateChunks(frustum) {
    let mask = 0;
    for (let index = 0; index < ridgeChunks.length; index++) {
      if (frustum.intersectsBox(ridgeChunks[index].bounds)) mask |= 1 << index;
    }
    if (mask === activeRidgeMask) return;
    activeRidgeMask = mask;
    visibleRidgeChunks = 0;
    let count = 0;
    for (let index = 0; index < ridgeChunks.length; index++) {
      if (!(mask & (1 << index))) continue;
      visibleRidgeChunks++;
      for (const transform of ridgeChunks[index].matrices) ridgeMesh.setMatrixAt(count++, transform);
    }
    ridgeMesh.count = count;
    ridgeMesh.visible = count > 0;
    if (count) {
      ridgeMesh.instanceMatrix.clearUpdateRanges();
      ridgeMesh.instanceMatrix.addUpdateRange(0, count * 16);
      ridgeMesh.instanceMatrix.needsUpdate = true;
    }
  }
  function setSeason(season) {
    street?.season(season.id);
    for (const [kind, key] of [['grassSurface', 'grass'], ['leaf', 'leaf'], ['pink', 'blossom'], ['roof', 'roof'], ['eaves', 'roof']]) {
      const material = materials[kind];
      if (!material) continue;
      if (kind === 'grassSurface' && art) {
        material.map = art['ground-'+season.id];
        continue;
      }
      material.map.dispose();
      material.map = kind === 'eaves' ? firedTileTexture(season.snow) : texture(kind === 'grassSurface' ? 'grass' : kind, season[key]);
    }
    updateSeasonDetails(season);
  }
  function updateSeasonDetails(season) {
    flow.setSeason(season);
    wm.color.set(season.water);
    wm.opacity = season.snow ? .95 : .82;
    summerPlants.forEach(plant => { plant.visible = season.id === 'summer'; });
    snowCaps.forEach(cap => { cap.visible = season.snow; });
    flowers.visible = season.id === 'spring' || season.id === 'autumn';
    flowerMat.color.set(season.id === 'autumn' ? '#dca754' : '#f1b6c0');
  }
  const lanternPools = buildLanternPools(batches.get('glow').filter(lamp => lamp.y < 2.5));
  root.add(lanternPools);
  function setNight(night) {
    street?.night(night);
    lanternPools.visible = night;
    glow.emissiveIntensity = night ? 2.2 : .04;
    glow.color.set(night ? '#ffe6ad' : '#c4ad82');
  }
  updateSeasonDetails(initialSeason);
  water.push(...flow.objects);
  return{root,ground, faceStreet: street?.face, destination: street?.destination,updateWater: flow.update,updateWind: time => { breeze.value = time; },occluders,clouds,water,landmarks:LANDMARKS,wishLights:[],setSeason,setNight,materials,summerPlants,snowCaps,updateChunks,activeChunks: () => visibleRidgeChunks};
}
