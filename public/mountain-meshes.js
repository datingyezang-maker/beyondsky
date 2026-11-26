import * as THREE from './vendor/three.module.js';
import { WORLD, terrainHeight } from './world-layout.js';
import { BRIDGES, bridgeHeight, islandContains, RIVER_Y, riverHalfWidth, riverX, trailDistance } from './mountain-terrain.js';

function surface(points, uv, indices, material, name) {
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  shape.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  shape.setIndex(indices);
  shape.computeVertexNormals();
  const mesh = new THREE.Mesh(shape, material);
  mesh.name = name;
  mesh.matrixAutoUpdate = false;
  return mesh;
}

function groundBlend(grass, pathMap) {
  const width = 384, height = 320;
  const pixels = new Uint8Array(width * height * 4);
  const bankTint = new THREE.Color('#756750');
  const smooth = THREE.MathUtils.smoothstep;
  for (let row = 0; row < height; row++) {
    const z = WORLD.islandDepth * (2 * (row + .5) / height - 1);
    const riverCenter = riverX(z), riverWidth = riverHalfWidth(z);
    for (let column = 0; column < width; column++) {
      const x = WORLD.islandWidth * (2 * (column + .5) / width - 1);
      const variation = .23 * Math.sin(x * 4.6 + z * 5.3) + .10 * Math.cos(x * 10 - z * 9);
      const distance = trailDistance(x, z) + variation;
      const bank = Math.abs(x - riverCenter) - riverWidth;
      const offset = (row * width + column) * 4;
      pixels[offset] = Math.round(255 * (1 - smooth(distance, -.7, .55)));
      pixels[offset + 1] = Math.round(255 * (1 - smooth(bank + variation, -.3, 2.1)));
    }
  }
  const mask = new THREE.DataTexture(pixels, width, height);
  mask.magFilter = mask.minFilter = THREE.LinearFilter;
  mask.needsUpdate = true;
  pathMap.wrapS = pathMap.wrapT = THREE.RepeatWrapping;
  grass.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, {
      groundMask: { value: mask }, roadMap: { value: pathMap }, bankTint: { value: bankTint },
    });
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D groundMask;
        uniform sampler2D roadMap;
        uniform vec3 bankTint;`)
      .replace('#include <map_fragment>', `
        vec2 groundWeights = texture2D(groundMask, vMapUv).rg;
        vec2 groundMetres = vMapUv * vec2(${WORLD.islandWidth * 2}.0, ${WORLD.islandDepth * 2}.0);
        vec3 meadow = texture2D(map, groundMetres * .33).rgb;
        vec3 paving = texture2D(roadMap, groundMetres * .36).rgb;
        vec3 riverbank = mix(meadow * .74, bankTint, .55);
        diffuseColor.rgb *= mix(mix(meadow, riverbank, groundWeights.g), paving,
          groundWeights.r * (1.0 - groundWeights.g * .85));`);
  };
  grass.addEventListener('dispose', () => {
    pathMap.dispose();
    mask.dispose();
  });
}

export function buildIslandSkirt() {
  const positions = [], indices = [], colors = [];
  const earth = new THREE.Color('#847456');
  const rock = new THREE.Color('#4d514b');
  const tint = new THREE.Color();
  const { islandWidth, islandDepth } = WORLD;
  const hasCell = (x, z) => x >= -islandWidth && x < islandWidth
    && z >= -islandDepth && z < islandDepth && islandContains(x + 1, z + 1);
  const vertices = new Map();
  function vertex(x, z, row) {
    const key = `${x},${z},${row}`;
    if (vertices.has(key)) return vertices.get(key);
    const index = positions.length / 3;
    vertices.set(key, index);
    const surfaceY = terrainHeight(x, z);
    const shoulder = .38 + .21 * Math.sin(x * 1.24 + z * .76);
    const offset = row === 0 ? 0 : row === 1 ? shoulder : 1.45 - shoulder * .55;
    const y = row === 0 ? surfaceY : row === 1 ? surfaceY - 1.0 - shoulder : -5.6;
    const nx = (x / islandWidth) ** 3 / islandWidth;
    const nz = (z / islandDepth) ** 3 / islandDepth;
    const length = Math.hypot(nx, nz);
    positions.push(x + nx / length * offset, y, z + nz / length * offset);
    tint.copy(earth).lerp(rock, row / 2).multiplyScalar(.92 + shoulder * .21);
    colors.push(tint.r, tint.g, tint.b);
    return index;
  }
  function edge(ax, az, bx, bz) {
    for (let row = 0; row < 2; row++) {
      const a = vertex(ax, az, row), b = vertex(bx, bz, row);
      const c = vertex(ax, az, row + 1), d = vertex(bx, bz, row + 1);
      indices.push(a, c, b, b, c, d);
    }
  }
  for (let x = -islandWidth; x < islandWidth; x += 2) for (let z = -islandDepth; z < islandDepth; z += 2) {
    if (!hasCell(x, z)) continue;
    if (!hasCell(x - 2, z)) edge(x, z, x, z + 2);
    if (!hasCell(x + 2, z)) edge(x + 2, z + 2, x + 2, z);
    if (!hasCell(x, z - 2)) edge(x + 2, z, x, z);
    if (!hasCell(x, z + 2)) edge(x, z + 2, x + 2, z + 2);
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  shape.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  shape.setIndex(indices);
  shape.computeVertexNormals();
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const skirt = new THREE.Mesh(shape, material);
  skirt.name = 'island-bedrock';
  skirt.receiveShadow = true;
  return skirt;
}

export function buildGround(grass, pathMap, stone) {
  const ground = [];
  groundBlend(grass, pathMap);
  for (let sector = 0; sector < 4; sector++) {
    const points = [], uv = [], indices = [], normals = [];
    for (let x = -WORLD.islandWidth; x < WORLD.islandWidth; x += 2) for (let z = -WORLD.islandDepth; z < WORLD.islandDepth; z += 2) {
      if (2 * Number(x >= 0) + Number(z >= 0) !== sector) continue;
      if (!islandContains(x + 1, z + 1)) continue;
      const first = points.length / 3;
      for (const [dx, dz] of [[0, 0], [2, 0], [0, 2], [2, 2]]) {
        const px = x + dx, pz = z + dz;
        points.push(px, terrainHeight(px, pz), pz);
        // Neighbouring chunks and materials sample the same surface gradient.
        const nx = terrainHeight(px - .5, pz) - terrainHeight(px + .5, pz);
        const nz = terrainHeight(px, pz - .5) - terrainHeight(px, pz + .5);
        const length = Math.hypot(nx, 1, nz);
        normals.push(nx / length, 1 / length, nz / length);
        uv.push(px / (2 * WORLD.islandWidth) + .5, pz / (2 * WORLD.islandDepth) + .5);
      }
      indices.push(first, first + 2, first + 1, first + 1, first + 2, first + 3);
    }
    const mesh = surface(points, uv, indices, grass, `terrain-${sector}`);
    mesh.geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    ground.push(mesh);
  }
  const points = [], uv = [], indices = [];
  for (const center of BRIDGES) {
    for (let i = 0; i < 12; i++) {
      const a = riverX(center) - 6.6 + i * 1.1, b = a + 1.1;
      const first = points.length / 3;
      for (const [x, z] of [[a, center - 2.6], [b, center - 2.6], [a, center + 2.6], [b, center + 2.6]]) {
        points.push(x, bridgeHeight(x, center) ?? .22, z);
        uv.push((x - riverX(center)) / 3.3, (z - center) / 3.3);
      }
      indices.push(first, first + 2, first + 1, first + 1, first + 2, first + 3);
    }
  }
  ground.push(surface(points, uv, indices, stone, 'arched-stone-bridges'));
  for (const mesh of ground) mesh.receiveShadow = true;
  return ground;
}

export function buildFlowingWater() {
  const time = { value: 0 }, sky = { value: new THREE.Color('#b9d8d6') }, detail = { value: 1 };
  const material = new THREE.MeshLambertMaterial({ color: '#68aeb1', side: THREE.DoubleSide, emissive: '#3b6c75', emissiveIntensity: .27 });
  const animateSurface = shader => {
    Object.assign(shader.uniforms, { flowTime: time, reflectedSky: sky, rippleDetail: detail });
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 flowUv;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nflowUv = uv;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>',
      '#include <common>\nvarying vec2 flowUv; uniform float flowTime, rippleDetail; uniform vec3 reflectedSky;')
      .replace('#include <opaque_fragment>', `
        float crossCurrent = flowUv.x * 9.4;
        float downstream = flowUv.y * 92.0;
        float wave = sin(downstream * 5.6 - flowTime * 1.8 + crossCurrent * 1.7);
        wave += .49 * sin(downstream * 3.1 - flowTime * 1.22 - crossCurrent * 2.4);
        float glint = smoothstep(.95, 1.46, wave) * rippleDetail;
        float margin = smoothstep(.42, .88, abs(flowUv.x * 2.0 - 1.0));
        vec3 waterTone = mix(outgoingLight * .71, outgoingLight * 1.05, margin);
        float reflection = .13 + glint * (.18 - margin * .06);
        outgoingLight = mix(waterTone, reflectedSky, reflection);
        #include <opaque_fragment>
      `);
  };
  material.onBeforeCompile = animateSurface;
  const points = [], uv = [], indices = [];
  for (let row = 0; row <= 46; row++) {
    const z = -46 + row * 2;
    for (const side of [-1, 1]) {
      // Continue underneath the sloped terrain so the visible shoreline follows its profile.
      points.push(riverX(z) + side * (riverHalfWidth(z) + 2.1), RIVER_Y, z);
      uv.push((side + 1) / 2, row / 46);
    }
    if (row < 46) {
      const i = row * 2;
      indices.push(i, i + 2, i + 1, i + 1, i + 2, i + 3);
    }
  }
  const river = surface(points, uv, indices, material, 'mountain-river');
  const fall = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 6.7), material);
  fall.name = 'mountain-waterfall';
  fall.rotation.z = Math.PI;
  fall.position.set(riverX(-42), 3.02, -42);
  return {
    objects: [river, fall],
    reflect(surfaceMaterial) { surfaceMaterial.onBeforeCompile = animateSurface; },
    setSeason(season) { material.color.set(season.water); },
    update(t, color, quality) {
      time.value = t;
      sky.value.copy(color);
      detail.value = quality === 'low' ? .4 : 1;
    }
  };
}
